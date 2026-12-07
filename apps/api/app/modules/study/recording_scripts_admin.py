"""Admin read/edit of live recording scripts (library_meta.recording_jobs).

SELECT/UPDATE only on study_lessons.library_meta_json (+ optional clip text sync).
Does not invent educational text.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import User
from app.models.study import StudyAudioClip, StudyLesson, StudyLessonVersion
from app.modules.study.access import require_study_admin
from app.modules.study.audio_lab import clip_out
from app.modules.study.recorder_routes import (
    _group_key,
    _legacy_purpose,
    _purpose,
)

router = APIRouter(tags=["study-recording-scripts"])


def _sha(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def _parse_meta(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _is_listening(meta: dict[str, Any], lesson: StudyLesson) -> bool:
    cid = str(meta.get("category_id") or "")
    if cid == "listening":
        return True
    cat = str(lesson.category or "")
    return "استماع" in cat or "محادثة" in cat


async def _clip_for_job(db: AsyncSession, job: dict[str, Any]) -> StudyAudioClip | None:
    text = str(job.get("text") or "")
    mode = str(job.get("mode") or "continuous")
    job_id = str(job.get("id") or "")
    purposes = [
        f"library_human:{job_id}"[:64],
        _legacy_purpose(job_id),
        _purpose(_group_key(text, mode)) if text.strip() else "",
    ]
    purposes = [p for p in purposes if p]
    if not purposes:
        return None
    rows = (
        await db.execute(
            select(StudyAudioClip).where(
                StudyAudioClip.purpose.in_(purposes),
                StudyAudioClip.status.in_(("pending", "review", "approved")),
            )
        )
    ).scalars().all()
    if not rows:
        # fallback: match vocalised text
        if text.strip():
            rows = (
                await db.execute(
                    select(StudyAudioClip).where(
                        StudyAudioClip.text_vocalised == text,
                        StudyAudioClip.provider.in_(("human", "upload")),
                        StudyAudioClip.status.in_(("pending", "review", "approved")),
                    )
                )
            ).scalars().all()
    best: StudyAudioClip | None = None
    for row in rows:
        if best is None or int(row.version or 1) >= int(best.version or 1):
            best = row
    return best


def _job_row(
    *,
    lesson: StudyLesson,
    meta: dict[str, Any],
    job: dict[str, Any],
    clip: StudyAudioClip | None,
) -> dict[str, Any]:
    return {
        "id": str(job.get("id") or ""),
        "text": str(job.get("text") or ""),
        "mode": job.get("mode") or "continuous",
        "visibility": job.get("visibility"),
        "target_ref": job.get("target_ref"),
        "recording_status": job.get("recording_status") or ("recorded" if clip else "not_recorded"),
        "alignment_status": job.get("alignment_status") or (clip.alignment_status if clip else "not_started"),
        "script_status": job.get("script_status"),
        "required_for_activity": bool(job.get("required_for_activity")),
        "must_review_before_recording": bool(job.get("must_review_before_recording")),
        "source": job.get("source"),
        "lesson_id": lesson.id,
        "external_id": lesson.external_id,
        "lesson_title": lesson.title,
        "lesson_status": lesson.status,
        "category": lesson.category,
        "category_id": meta.get("category_id"),
        "unit_ar": meta.get("unit_ar"),
        "level_id": meta.get("level_id"),
        "activity_id": job.get("activity_id") or lesson.external_id,
        "activity_title_ar": job.get("activity_title_ar") or lesson.title,
        "card_label_ar": job.get("card_label_ar") or job.get("text") or lesson.title,
        "recording_note_ar": job.get("recording_note_ar"),
        "is_listening": _is_listening(meta, lesson),
        "clip": clip_out(clip) if clip else None,
        "audio_url": (clip.public_url if clip else None),
        "script_sha256": job.get("script_sha256") or _sha(str(job.get("text") or "")),
    }


class ScriptPatch(BaseModel):
    text: str = Field(min_length=1)
    script_status: str | None = None
    mark_ready_to_record: bool = False


@router.get("/library/recording-scripts")
async def list_recording_scripts(
    q: str | None = None,
    listening_only: bool = Query(False),
    lesson_id: int | None = None,
    external_id: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_study_admin),
) -> dict:
    del user
    lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
    rows: list[dict[str, Any]] = []
    for lesson in lessons:
        if lesson_id is not None and int(lesson.id) != int(lesson_id):
            continue
        if external_id and str(lesson.external_id or "") != external_id:
            continue
        meta = _parse_meta(lesson.library_meta_json)
        jobs = meta.get("recording_jobs") or []
        if not isinstance(jobs, list):
            continue
        listening = _is_listening(meta, lesson)
        if listening_only and not listening:
            continue
        for job in jobs:
            if not isinstance(job, dict) or not job.get("id"):
                continue
            clip = await _clip_for_job(db, job)
            row = _job_row(lesson=lesson, meta=meta, job=job, clip=clip)
            if q:
                hay = " ".join(
                    [
                        str(row["id"]),
                        str(row["text"]),
                        str(row["lesson_title"]),
                        str(row["external_id"] or ""),
                        str(row["category"] or ""),
                        str(row["unit_ar"] or ""),
                    ]
                ).lower()
                if q.strip().lower() not in hay:
                    continue
            rows.append(row)

    # Listening first, then by external id / job id
    rows.sort(
        key=lambda r: (
            0 if r.get("is_listening") else 1,
            str(r.get("external_id") or ""),
            str(r.get("id") or ""),
        )
    )
    return {
        "total": len(rows),
        "listening_count": sum(1 for r in rows if r.get("is_listening")),
        "jobs": rows,
    }


@router.get("/library/recording-scripts/{job_id}")
async def get_recording_script(
    job_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_study_admin),
) -> dict:
    del user
    hit = await _find_job(db, job_id)
    if not hit:
        raise HTTPException(404, "نص التسجيل غير موجود")
    lesson, meta, job = hit
    clip = await _clip_for_job(db, job)
    return {"job": _job_row(lesson=lesson, meta=meta, job=job, clip=clip)}


async def _find_job(
    db: AsyncSession, job_id: str
) -> tuple[StudyLesson, dict[str, Any], dict[str, Any]] | None:
    lessons = (await db.execute(select(StudyLesson))).scalars().all()
    for lesson in lessons:
        meta = _parse_meta(lesson.library_meta_json)
        for job in meta.get("recording_jobs") or []:
            if isinstance(job, dict) and str(job.get("id") or "") == job_id:
                return lesson, meta, job
    return None


@router.patch("/library/recording-scripts/{job_id}")
async def patch_recording_script(
    job_id: str,
    body: ScriptPatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_study_admin),
) -> dict:
    """Update recording script text on every lesson that carries this job id."""
    new_text = body.text.strip()
    if not new_text:
        raise HTTPException(400, "النص فارغ")

    lessons = (await db.execute(select(StudyLesson))).scalars().all()
    updated_lessons: list[int] = []
    primary: dict[str, Any] | None = None

    for lesson in lessons:
        meta = _parse_meta(lesson.library_meta_json)
        jobs = meta.get("recording_jobs")
        if not isinstance(jobs, list):
            continue
        changed = False
        for job in jobs:
            if not isinstance(job, dict):
                continue
            if str(job.get("id") or "") != job_id:
                continue
            old = str(job.get("text") or "")
            job["text"] = new_text
            job["script_sha256"] = _sha(new_text)
            if body.script_status:
                job["script_status"] = body.script_status
            elif body.mark_ready_to_record:
                job["script_status"] = "ready_to_record"
                job["must_review_before_recording"] = False
            elif old != new_text:
                job["script_status"] = "pending_human_vocalization_approval"
                job["must_review_before_recording"] = True
                job["alignment_status"] = "not_started"
            changed = True
            primary = _job_row(
                lesson=lesson,
                meta=meta,
                job=job,
                clip=await _clip_for_job(db, job),
            )
        if changed:
            lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)
            updated_lessons.append(int(lesson.id))

    if not updated_lessons:
        raise HTTPException(404, "نص التسجيل غير موجود في قاعدة البيانات")

    clip = await _clip_for_job(db, {"id": job_id, "text": new_text, "mode": "continuous"})
    if clip and old_text_differs(clip.text_vocalised, new_text):
        clip.text_vocalised = new_text
        clip.text_raw = new_text
        clip.alignment_status = "none"
        clip.word_timings_json = None

    await db.commit()
    hit = await _find_job(db, job_id)
    if hit:
        lesson, meta, job = hit
        primary = _job_row(
            lesson=lesson,
            meta=meta,
            job=job,
            clip=await _clip_for_job(db, job),
        )

    return {
        "ok": True,
        "job_id": job_id,
        "updated_lesson_ids": updated_lessons,
        "job": primary,
        "note_ar": "تم حفظ النص في المكتبة الحية. غيّر الحالة إلى ready_to_record بعد مراجعة التشكيل إن لزم.",
    }


def old_text_differs(a: str | None, b: str) -> bool:
    return re.sub(r"\s+", " ", (a or "").strip()) != re.sub(r"\s+", " ", (b or "").strip())


class AttachAudioIn(BaseModel):
    audio_id: int
    approve_for_playback: bool = True


async def _attach_clip_to_job(
    db: AsyncSession,
    *,
    job_id: str,
    clip: StudyAudioClip,
    approve_for_playback: bool = True,
) -> dict[str, Any]:
    """Wire a human clip into live lesson page + recording_job so the player can play it."""
    lessons = (await db.execute(select(StudyLesson))).scalars().all()
    updated: list[int] = []
    primary: dict[str, Any] | None = None

    for lesson in lessons:
        meta = _parse_meta(lesson.library_meta_json)
        jobs = meta.get("recording_jobs")
        if not isinstance(jobs, list):
            continue
        hit_job: dict[str, Any] | None = None
        for job in jobs:
            if isinstance(job, dict) and str(job.get("id") or "") == job_id:
                hit_job = job
                break
        if not hit_job:
            continue

        hit_job["recording_status"] = "recorded"
        hit_job["audio_clip_id"] = int(clip.id)
        hit_job["audio_url"] = clip.public_url
        if approve_for_playback:
            hit_job["script_status"] = hit_job.get("script_status") or "ready_to_record"
        lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)

        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == (lesson.current_version or 1),
                )
            )
        ).scalar_one_or_none()
        if ver:
            try:
                content = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                content = {}
            if not isinstance(content, dict):
                content = {}
            pages = content.get("pages") if isinstance(content.get("pages"), list) else []
            if not pages:
                pages = [{"id": "p1", "kind": "visual_teaching"}]
            page0 = pages[0] if isinstance(pages[0], dict) else {"id": "p1"}
            # Listening: keep student-facing page text as instruction, not the hidden passage
            target = str(hit_job.get("target_ref") or "")
            vis = str(hit_job.get("visibility") or "")
            hidden = target == "hidden_listening_passage" or vis == "audio_only_before_answer"
            script = str(hit_job.get("text") or clip.text_vocalised or "")
            if hidden:
                instr = str(meta.get("instruction_ar") or "اسْتَمِعْ إِلَى التَّسْجِيلِ، ثُمَّ أَجِبْ.")
                page0["text"] = instr
                page0["recording_script_ar"] = script
                page0["student_transcript_visibility"] = "after_submission_only"
            else:
                if not str(page0.get("text") or "").strip():
                    page0["text"] = script
                page0["recording_script_ar"] = script
                page0.pop("student_transcript_visibility", None)
            page0["audio"] = clip.public_url
            page0["audio_url"] = clip.public_url
            page0["audio_clip_id"] = int(clip.id)
            if approve_for_playback:
                page0["audio_approved"] = True
                page0["audio_status"] = "approved"
                page0["audio_playback_allowed"] = True
                page0["timing_review_required"] = False
            # Sync existing timings from clip if present
            try:
                tw = json.loads(clip.word_timings_json or "{}")
            except json.JSONDecodeError:
                tw = {}
            words = tw.get("words") if isinstance(tw, dict) else None
            if isinstance(words, list) and words:
                page0["word_timings"] = words
                page0["alignment_status"] = clip.alignment_status or "review"
            pages[0] = page0
            content["pages"] = pages
            if isinstance(content.get("library_meta"), dict):
                content["library_meta"]["recording_jobs"] = jobs
            ver.content_json = json.dumps(content, ensure_ascii=False)

        updated.append(int(lesson.id))
        primary = _job_row(lesson=lesson, meta=meta, job=hit_job, clip=clip)

    if not updated:
        raise HTTPException(404, "نص التسجيل غير موجود في قاعدة البيانات")

    if approve_for_playback and clip.status in ("pending", "review"):
        clip.status = "approved"
        from datetime import datetime, timezone

        clip.approved_at = datetime.now(timezone.utc)

    # Attempt word alignment so تلوين الكلمات can work (never invent timings).
    align_info: dict[str, Any] | None = None
    try:
        from app.modules.study.audio_lab import align_clip_with_deepgram

        script_for_align = str(
            (primary or {}).get("text") or clip.text_vocalised or clip.text_raw or ""
        ).strip()
        align_info = await align_clip_with_deepgram(
            db, clip, original_text=script_for_align or None
        )
        words = None
        try:
            tw = json.loads(clip.word_timings_json or "{}")
            words = tw.get("words") if isinstance(tw, dict) else None
        except json.JSONDecodeError:
            words = None
        if isinstance(words, list) and words:
            for lesson_id in updated:
                lesson = await db.get(StudyLesson, lesson_id)
                if not lesson:
                    continue
                ver = (
                    await db.execute(
                        select(StudyLessonVersion).where(
                            StudyLessonVersion.lesson_id == lesson.id,
                            StudyLessonVersion.version == (lesson.current_version or 1),
                        )
                    )
                ).scalar_one_or_none()
                if not ver:
                    continue
                try:
                    content = json.loads(ver.content_json or "{}")
                except json.JSONDecodeError:
                    continue
                pages = content.get("pages") if isinstance(content.get("pages"), list) else []
                if pages and isinstance(pages[0], dict):
                    pages[0]["word_timings"] = words
                    pages[0]["alignment_status"] = clip.alignment_status or "review"
                    content["pages"] = pages
                    ver.content_json = json.dumps(content, ensure_ascii=False)
    except Exception as exc:  # noqa: BLE001 — attach still succeeds without alignment
        align_info = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}

    await db.commit()
    await db.refresh(clip)
    hit = await _find_job(db, job_id)
    if hit:
        lesson, meta, job = hit
        primary = _job_row(lesson=lesson, meta=meta, job=job, clip=clip)

    return {
        "ok": True,
        "job_id": job_id,
        "audio_id": int(clip.id),
        "updated_lesson_ids": updated,
        "job": primary,
        "clip": clip_out(clip),
        "alignment": {
            "status": clip.alignment_status,
            "detail": align_info,
        },
        "note_ar": "رُبط الصوت بالدرس — افتح المعاينة: النص + استمع + تلوين الكلمات عند توفر المزامنة",
    }


@router.post("/library/recording-scripts/{job_id}/attach-audio")
async def attach_recording_script_audio(
    job_id: str,
    body: AttachAudioIn,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(require_study_admin),
) -> dict:
    del user
    clip = await db.get(StudyAudioClip, int(body.audio_id))
    if not clip:
        raise HTTPException(404, "الصوت غير موجود")
    return await _attach_clip_to_job(
        db,
        job_id=job_id,
        clip=clip,
        approve_for_playback=bool(body.approve_for_playback),
    )


def register_recording_scripts_admin(parent: APIRouter) -> None:
    parent.include_router(router)
