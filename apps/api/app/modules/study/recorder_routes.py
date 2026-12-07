"""Mobile web recorder worklist — text + record/listen/save (overwrite).

Identical script text (+ mode) is recorded once and reused across activities.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import User
from app.models.study import StudyAudioClip, StudyLesson
from app.modules.study.access import require_study_access
from app.modules.study.audio_lab import _AUDIO_ROOT, _public_audio_url, clip_out
from app.modules.study.curriculum_batch_import import load_recording_queue, resolve_pack_root
from app.modules.study.recording_letter_cue import (
    is_letter_or_letter_segment_text,
    job_belongs_in_human_letter_cue,
    normalize_recording_text,
)

BucketId = Literal["listening", "texts", "words"]
ListFilter = Literal["todo", "done"]

PURPOSE_PREFIX = "rec:t:"
BUCKET_ORDER = ("listening", "texts", "words")


def _norm_text(text: str) -> str:
    """Canonicalize for reuse grouping (NFC so تَّ == تَّ; keep harakat)."""
    return normalize_recording_text(text)


def _cue_overrides_path() -> Path:
    return resolve_pack_root().parent / "exports" / "RECORDER_CUE_OVERRIDES.json"


def _load_cue_overrides() -> dict[str, Any]:
    """Ops overrides for the recorder cue.

    include_activity_ids: lessons whose recording_jobs all enter the cue (words/sentences too).
    dismissed: recorder groups removed from the cue (lesson recording_jobs stay untouched).
    """
    data: dict[str, Any] = {}
    try:
        path = _cue_overrides_path()
        if path.is_file():
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
    except (OSError, json.JSONDecodeError, FileNotFoundError):
        data = {}
    include = data.get("include_activity_ids")
    dismissed = data.get("dismissed")
    data["include_activity_ids"] = [str(x) for x in include] if isinstance(include, list) else []
    data["dismissed"] = [d for d in dismissed if isinstance(d, dict)] if isinstance(dismissed, list) else []
    return data


def _save_cue_overrides(data: dict[str, Any]) -> None:
    path = _cue_overrides_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def _cue_include_activity_ids() -> set[str]:
    return set(_load_cue_overrides()["include_activity_ids"])


def _is_listening_job(job: dict[str, Any]) -> bool:
    vis = str(job.get("visibility") or "")
    if vis == "audio_only_before_answer":
        return True
    if bool(job.get("audio_required")):
        return True
    if str(job.get("category_id") or "") == "listening":
        return True
    title = f"{job.get('activity_title_ar') or ''} {job.get('activity_id') or ''}"
    if "استماع" in title or "محادثة" in title:
        return True
    return False


def _bucket_for(job: dict[str, Any]) -> BucketId:
    if _is_listening_job(job):
        return "listening"
    mode = str(job.get("mode") or "")
    ref = str(job.get("target_ref") or "")
    if mode == "isolated" or ref == "lexical_audio_card":
        return "words"
    return "texts"


def _load_all_recording_jobs() -> list[dict[str, Any]]:
    """Merge queue file + recording_jobs from all authored batches (listening first)."""
    jobs: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(job: dict[str, Any], *, category_id: str | None = None, audio_required: bool = False) -> None:
        jid = str(job.get("id") or "").strip()
        if not jid or jid in seen:
            return
        seen.add(jid)
        row = dict(job)
        if category_id and not row.get("category_id"):
            row["category_id"] = category_id
        if audio_required:
            row["audio_required"] = True
        jobs.append(row)

    # Legacy Run01 queue
    try:
        raw = load_recording_queue(1)
        for j in raw.get("jobs") or []:
            if isinstance(j, dict):
                _add(j)
    except FileNotFoundError:
        pass

    # Batches 1–5 plus partial deliveries (batch-NNN-part-NN.json) authored recording_jobs
    # (human recorder only; no AI TTS)
    root = resolve_pack_root()
    batch_paths = [root / "batches" / f"batch-{n:03d}.json" for n in (1, 2, 3, 4, 5)]
    batch_paths += sorted((root / "batches").glob("batch-*-part-*.json"))
    for path in batch_paths:
        if not path.is_file():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for act in data.get("activities") or []:
            if not isinstance(act, dict):
                continue
            cat = str(act.get("category_id") or "")
            audio_req = bool(act.get("audio_required")) or cat == "listening"
            for j in act.get("recording_jobs") or []:
                if not isinstance(j, dict):
                    continue
                enriched = {
                    **j,
                    "activity_id": j.get("activity_id") or act.get("id"),
                    "activity_title_ar": j.get("activity_title_ar") or act.get("title_ar"),
                }
                _add(enriched, category_id=cat, audio_required=audio_req)

    # Human letter cue: isolated letters/syllables + scripts embedding them.
    # Full words and normal sentences are excluded unless the lesson is in
    # RECORDER_CUE_OVERRIDES.include_activity_ids.
    include = _cue_include_activity_ids()
    jobs = [j for j in jobs if _is_recorder_cue_job(j, include)]

    # Listening scripts first so recorder prioritizes student-blocking audio
    jobs.sort(key=lambda j: (0 if _is_listening_job(j) else 1, str(j.get("id") or "")))
    return jobs


def _group_key(text: str, mode: str) -> str:
    blob = f"{_norm_text(text)}|{mode or 'continuous'}"
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:24]


def _purpose(group_key: str) -> str:
    return f"{PURPOSE_PREFIX}{group_key}"[:64]


def _legacy_purpose(job_id: str) -> str:
    return f"rec:{job_id}"[:64]


def _clip_out_safe(clip: StudyAudioClip | None) -> dict[str, Any] | None:
    return clip_out(clip) if clip else None


def _group_jobs(raw_jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse queue rows that share the same vocalized text + mode."""
    groups: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    for job in raw_jobs:
        job_id = str(job.get("id") or "").strip()
        text = str(job.get("text") or "")
        if not job_id or not _norm_text(text):
            continue
        mode = str(job.get("mode") or "continuous")
        key = _group_key(text, mode)
        if key not in groups:
            order.append(key)
            act = str(job.get("activity_id") or "").strip()
            lid = job.get("lesson_id")
            groups[key] = {
                "id": job_id,  # stable primary id (first occurrence)
                "group_key": key,
                "text": text,
                "mode": mode,
                "bucket": _bucket_for(job),
                "card_label_ar": text,
                "activity_id": job.get("activity_id"),
                "activity_title_ar": job.get("activity_title_ar"),
                "target_ref": job.get("target_ref"),
                "recording_note_ar": job.get("recording_note_ar"),
                "member_ids": [job_id],
                "activity_ids": [act] if act else [],
                "activity_titles": [str(job.get("activity_title_ar") or "")],
                "lesson_ids": [lid] if lid is not None else [],
            }
        else:
            g = groups[key]
            g["member_ids"].append(job_id)
            title = str(job.get("activity_title_ar") or "")
            if title and title not in g["activity_titles"]:
                g["activity_titles"].append(title)
            act = str(job.get("activity_id") or "").strip()
            if act and act not in g["activity_ids"]:
                g["activity_ids"].append(act)
            lid = job.get("lesson_id")
            if lid is not None and lid not in g["lesson_ids"]:
                g["lesson_ids"].append(lid)
    out = []
    for key in order:
        g = groups[key]
        titles = [t for t in g["activity_titles"] if t]
        reuse = len(g["member_ids"])
        lesson_ids = []
        for lid in g.get("lesson_ids") or []:
            if lid is None:
                continue
            try:
                lesson_ids.append(int(lid))
            except (TypeError, ValueError):
                lesson_ids.append(lid)
        lesson_ids = list(dict.fromkeys(lesson_ids))
        try:
            lesson_ids = sorted(lesson_ids, key=lambda x: int(x))
        except Exception:
            pass
        numbers = "، ".join(str(x) for x in lesson_ids)
        out.append(
            {
                **g,
                "reuse_count": reuse,
                "activity_title_ar": titles[0] if titles else g.get("activity_title_ar"),
                "activity_titles": titles[:8],
                "activity_ids": [a for a in (g.get("activity_ids") or []) if a],
                "lesson_ids": lesson_ids,
                "lesson_id": lesson_ids[0] if lesson_ids else g.get("lesson_id"),
                "lesson_numbers_ar": numbers,
                "رقم_الدرس": numbers,
            }
        )
    return out


async def _clips_for_groups(
    db: AsyncSession, groups: list[dict[str, Any]]
) -> dict[str, StudyAudioClip]:
    purposes: list[str] = []
    for g in groups:
        purposes.append(_purpose(str(g["group_key"])))
        for mid in g.get("member_ids") or []:
            purposes.append(_legacy_purpose(str(mid)))
    purposes = list(dict.fromkeys(purposes))
    if not purposes:
        return {}
    rows = (
        await db.execute(
            select(StudyAudioClip).where(
                StudyAudioClip.purpose.in_(purposes),
                StudyAudioClip.provider == "human",
                StudyAudioClip.status.in_(("pending", "review", "approved")),
            )
        )
    ).scalars().all()

    by_purpose: dict[str, StudyAudioClip] = {}
    for row in rows:
        key = str(row.purpose or "")
        prev = by_purpose.get(key)
        if prev is None or int(row.version or 1) >= int(prev.version or 1):
            by_purpose[key] = row

    out: dict[str, StudyAudioClip] = {}
    for g in groups:
        gk = str(g["group_key"])
        clip = by_purpose.get(_purpose(gk))
        if not clip:
            for mid in g.get("member_ids") or []:
                clip = by_purpose.get(_legacy_purpose(str(mid)))
                if clip:
                    break
        if clip:
            out[gk] = clip
    return out


def _item_out(group: dict[str, Any], clip: StudyAudioClip | None) -> dict[str, Any]:
    done = clip is not None and clip.status != "archived"
    lesson_ids = list(group.get("lesson_ids") or [])
    numbers = str(group.get("lesson_numbers_ar") or group.get("رقم_الدرس") or "")
    if not numbers and lesson_ids:
        numbers = "، ".join(str(x) for x in lesson_ids)
    return {
        "id": group["id"],
        "group_key": group["group_key"],
        "activity_id": group.get("activity_id"),
        "activity_ids": group.get("activity_ids") or [],
        "activity_title_ar": group.get("activity_title_ar"),
        "activity_titles": group.get("activity_titles") or [],
        "lesson_id": group.get("lesson_id") or (lesson_ids[0] if lesson_ids else None),
        "lesson_ids": lesson_ids,
        "lesson_numbers_ar": numbers,
        "رقم_الدرس": numbers,
        "text": group.get("text") or "",
        "card_label_ar": group.get("text") or "",
        "mode": group.get("mode"),
        "target_ref": group.get("target_ref"),
        "bucket": group.get("bucket"),
        "reuse_count": int(group.get("reuse_count") or 1),
        "member_ids": group.get("member_ids") or [],
        "recording_status": "recorded" if done else "todo",
        "done": done,
        "clip": _clip_out_safe(clip),
        "recording_note_ar": group.get("recording_note_ar"),
    }


async def _db_human_letter_cue_jobs(db: AsyncSession) -> list[dict[str, Any]]:
    """Pull live library_meta recording_jobs that match the letter-cue rule."""
    rows = (
        await db.execute(
            select(StudyLesson).where(StudyLesson.external_id.like("MAD-AR-%"))
        )
    ).scalars().all()
    include = _cue_include_activity_ids()
    out: list[dict[str, Any]] = []
    for lesson in rows:
        try:
            meta = json.loads(lesson.library_meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        if not isinstance(meta, dict):
            continue
        lesson_included = str(lesson.external_id or "") in include
        jobs = meta.get("recording_jobs") if isinstance(meta.get("recording_jobs"), list) else []
        for job in jobs:
            if not isinstance(job, dict):
                continue
            if not (lesson_included or _is_recorder_cue_job(job, include)):
                continue
            out.append(
                {
                    **job,
                    "activity_id": job.get("activity_id") or lesson.external_id,
                    "activity_title_ar": job.get("activity_title_ar") or lesson.title,
                    "lesson_id": int(lesson.id),
                    "source": "human_recorder_only",
                    "ai_tts_forbidden": True,
                }
            )
    return out


def _load_human_letter_cue_file_jobs() -> list[dict[str, Any]]:
    """Prefer the synced HUMAN_LETTER_RECORDING_CUE.json (includes bare letters like ة)."""
    candidates = [
        Path("/www/madrasti/content/exports/audit-corrections/HUMAN_LETTER_RECORDING_CUE.json"),
        Path("/www/madrasti/content/exports/HUMAN_LETTER_RECORDING_CUE.json"),
    ]
    for path in candidates:
        if not path.is_file():
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        jobs = [j for j in (data.get("jobs") or []) if isinstance(j, dict)]
        if jobs:
            return jobs
    return []


def _is_recorder_cue_job(job: dict[str, Any], include: set[str]) -> bool:
    if job_belongs_in_human_letter_cue(job):
        return True
    return str(job.get("activity_id") or "").strip() in include


async def _load_enriched(db: AsyncSession) -> list[dict[str, Any]]:
    pack_jobs = _load_all_recording_jobs()
    db_jobs = await _db_human_letter_cue_jobs(db)
    cue_file_jobs = _load_human_letter_cue_file_jobs()
    overrides = _load_cue_overrides()
    include = set(overrides["include_activity_ids"])
    dismissed = {str(d.get("group_key") or "") for d in overrides["dismissed"]}
    # Map MAD-AR-* -> lesson_id so pack-only rows still carry رقم الدرس
    ext_to_lesson: dict[str, int] = {}
    for lesson in (
        await db.execute(select(StudyLesson).where(StudyLesson.external_id.like("MAD-AR-%")))
    ).scalars().all():
        ext = str(lesson.external_id or "").strip()
        if ext:
            ext_to_lesson[ext] = int(lesson.id)
    # Merge cue file + DB + packs (cue file is source of truth for bare-letter demos)
    merged: list[dict[str, Any]] = []
    seen: set[str] = set()
    for job in cue_file_jobs + db_jobs + pack_jobs:
        jid = str(job.get("id") or "").strip()
        if not jid or jid in seen:
            continue
        if not _is_recorder_cue_job(job, include):
            continue
        seen.add(jid)
        row = dict(job)
        if row.get("lesson_id") is None:
            act = str(row.get("activity_id") or "").strip()
            if act in ext_to_lesson:
                row["lesson_id"] = ext_to_lesson[act]
            lids = row.get("lesson_ids") or []
            if lids and row.get("lesson_id") is None:
                try:
                    row["lesson_id"] = int(lids[0])
                except (TypeError, ValueError):
                    pass
        merged.append(row)
    groups = [g for g in _group_jobs(merged) if str(g["group_key"]) not in dismissed]
    # Keep listening groups first after dedupe
    groups.sort(key=lambda g: (0 if g.get("bucket") == "listening" else 1, str(g.get("id") or "")))
    clips = await _clips_for_groups(db, groups)
    return [_item_out(g, clips.get(str(g["group_key"]))) for g in groups]


async def _overwrite_human_clip(
    db: AsyncSession,
    *,
    group: dict[str, Any],
    audio_bytes: bytes,
    mime_type: str,
    ext: str,
    user_id: int | None,
) -> StudyAudioClip:
    group_key = str(group["group_key"])
    purpose = _purpose(group_key)
    text = str(group.get("text") or "")
    primary_id = str(group.get("id") or "")
    title = f"{primary_id} · {group.get('activity_title_ar') or ''}".strip(" ·")
    if int(group.get("reuse_count") or 1) > 1:
        title = f"{_norm_text(text)[:40]} · ×{group['reuse_count']}"

    existing = (
        await db.execute(
            select(StudyAudioClip).where(
                StudyAudioClip.purpose == purpose,
                StudyAudioClip.provider == "human",
                StudyAudioClip.status.in_(("pending", "review", "approved")),
            )
        )
    ).scalar_one_or_none()

    # Prefer upgrading a legacy per-job clip if present
    if not existing:
        for mid in group.get("member_ids") or []:
            legacy = (
                await db.execute(
                    select(StudyAudioClip).where(
                        StudyAudioClip.purpose == _legacy_purpose(str(mid)),
                        StudyAudioClip.provider == "human",
                        StudyAudioClip.status.in_(("pending", "review", "approved")),
                    )
                )
            ).scalar_one_or_none()
            if legacy:
                existing = legacy
                existing.purpose = purpose
                break

    _AUDIO_ROOT.mkdir(parents=True, exist_ok=True)
    uid = uuid.uuid4().hex[:16]
    fname = f"{uid}{ext}"
    path = _AUDIO_ROOT / fname
    path.write_bytes(audio_bytes)
    rel = f"audio_library/{fname}"
    public = _public_audio_url(rel)

    meta_base = {
        "source": "mobile_recorder",
        "group_key": group_key,
        "member_ids": group.get("member_ids") or [],
        "reuse_count": int(group.get("reuse_count") or 1),
    }

    if existing:
        try:
            meta = json.loads(existing.meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        history = list(meta.get("previous_files") or [])
        if existing.file_path:
            history.append(
                {
                    "file_path": existing.file_path,
                    "public_url": existing.public_url,
                    "version": existing.version,
                }
            )
        meta.update(meta_base)
        meta["previous_files"] = history[-8:]
        existing.file_path = str(path)
        existing.public_url = public
        existing.mime_type = mime_type
        existing.title_ar = title[:300]
        existing.text_raw = text
        existing.text_vocalised = text
        existing.display_text = text
        existing.purpose = purpose
        existing.version = int(existing.version or 1) + 1
        existing.status = "pending"
        existing.alignment_status = "none"
        existing.word_timings_json = None
        existing.approved_at = None
        existing.evaluation_json = None
        existing.meta_json = json.dumps(meta, ensure_ascii=False)
        existing.created_by_user_id = user_id
        await db.flush()
        return existing

    row = StudyAudioClip(
        audio_uid=f"aud_{uid}",
        title_ar=title[:300],
        text_raw=text,
        text_vocalised=text,
        display_text=text,
        tts_input=text,
        pronunciation_type=None,
        pronunciation_context=str(group.get("mode") or "isolated"),
        reuse_key=f"rec-{group_key}",
        category="القراءة",
        purpose=purpose,
        language="ar",
        provider="human",
        model=None,
        voice_id=None,
        settings_json=json.dumps(meta_base, ensure_ascii=False),
        file_path=str(path),
        public_url=public,
        mime_type=mime_type,
        duration_ms=None,
        generation_cost_usd=0,
        status="pending",
        alignment_status="none",
        version=1,
        meta_json=json.dumps(meta_base, ensure_ascii=False),
        created_by_user_id=user_id,
    )
    db.add(row)
    await db.flush()
    return row


def _find_group(groups: list[dict[str, Any]], job_id: str) -> dict[str, Any] | None:
    for g in groups:
        if str(g.get("id")) == job_id:
            return g
        if job_id in [str(x) for x in (g.get("member_ids") or [])]:
            return g
        if str(g.get("group_key")) == job_id:
            return g
    return None


def register_recorder_routes(router: APIRouter) -> None:
    @router.get("/recorder/home")
    async def recorder_home(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        del user
        jobs = await _load_enriched(db)
        buckets: dict[str, dict[str, Any]] = {
            "listening": {
                "id": "listening",
                "title_ar": "الاستماع والمحادثة",
                "subtitle_ar": "أولوية — صوت يحتاجه الطالب قبل الإجابة",
                "todo": 0,
                "done": 0,
            },
            "texts": {
                "id": "texts",
                "title_ar": "النصوص",
                "subtitle_ar": "قصص وتعليمات وجمل للقراءة",
                "todo": 0,
                "done": 0,
            },
            "words": {
                "id": "words",
                "title_ar": "الكلمات والحروف",
                "subtitle_ar": "حروف ومفردات قصيرة",
                "todo": 0,
                "done": 0,
            },
        }
        for j in jobs:
            b = buckets[str(j["bucket"])]
            if j["done"]:
                b["done"] += 1
            else:
                b["todo"] += 1
        return {
            "buckets": [buckets[k] for k in BUCKET_ORDER],
            "total": len(jobs),
            "note_ar": "ابدأ بالاستماع والمحادثة أولاً — النص المتكرر يُسجَّل مرة واحدة فقط",
        }

    @router.get("/recorder/bucket/{bucket_id}")
    async def recorder_bucket(
        bucket_id: BucketId,
        status: ListFilter = Query("todo"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        del user
        jobs = await _load_enriched(db)
        want_done = status == "done"
        items = [j for j in jobs if j["bucket"] == bucket_id and bool(j["done"]) == want_done]
        bucket_jobs = [j for j in jobs if j["bucket"] == bucket_id]
        return {
            "bucket_id": bucket_id,
            "status": status,
            "todo": sum(1 for j in bucket_jobs if not j["done"]),
            "done": sum(1 for j in bucket_jobs if j["done"]),
            "items": [
                {
                    "id": j["id"],
                    "text": j["text"] or "",
                    "card_label_ar": j["text"] or "",
                    "text_preview": (j["text"] or "")[:80],
                    "done": j["done"],
                    "reuse_count": j.get("reuse_count") or 1,
                    "lesson_id": j.get("lesson_id"),
                    "lesson_ids": j.get("lesson_ids") or [],
                    "lesson_numbers_ar": j.get("lesson_numbers_ar") or j.get("رقم_الدرس") or "",
                    "رقم_الدرس": j.get("رقم_الدرس") or j.get("lesson_numbers_ar") or "",
                    "activity_ids": j.get("activity_ids") or [],
                }
                for j in items
            ],
        }

    @router.get("/recorder/jobs/{job_id}")
    async def recorder_job(
        job_id: str,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        del user
        jobs = await _load_enriched(db)
        hit = next(
            (
                j
                for j in jobs
                if str(j["id"]) == job_id
                or job_id in [str(x) for x in (j.get("member_ids") or [])]
                or str(j.get("group_key")) == job_id
            ),
            None,
        )
        if not hit:
            raise HTTPException(404, "مهمة التسجيل غير موجودة")
        return {"job": hit}

    @router.post("/recorder/jobs/{job_id}/dismiss")
    async def recorder_dismiss(
        job_id: str,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        hit = _find_group(await _load_enriched(db), job_id)
        if not hit:
            raise HTTPException(404, "مهمة التسجيل غير موجودة")
        overrides = _load_cue_overrides()
        group_key = str(hit["group_key"])
        if group_key not in {str(d.get("group_key") or "") for d in overrides["dismissed"]}:
            overrides["dismissed"].append(
                {
                    "group_key": group_key,
                    "id": hit["id"],
                    "text": hit.get("text") or "",
                    "member_ids": hit.get("member_ids") or [],
                    "lesson_numbers_ar": hit.get("lesson_numbers_ar") or "",
                    "dismissed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "dismissed_by_user_id": user.id,
                }
            )
            _save_cue_overrides(overrides)
        return {"ok": True, "group_key": group_key}

    @router.post("/recorder/jobs/{job_id}/save")
    async def recorder_save(
        job_id: str,
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        groups = _group_jobs(_load_all_recording_jobs())
        group = _find_group(groups, job_id)
        if not group:
            raise HTTPException(404, "مهمة التسجيل غير موجودة")
        data = await file.read()
        if not data:
            raise HTTPException(400, "ملف فارغ")
        name = file.filename or "audio.webm"
        ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ".webm"
        if not ext.startswith("."):
            ext = f".{ext}"
        mime = file.content_type or "audio/webm"
        clip = await _overwrite_human_clip(
            db,
            group=group,
            audio_bytes=data,
            mime_type=mime,
            ext=ext,
            user_id=user.id,
        )
        await db.commit()
        await db.refresh(clip)
        return {"ok": True, "clip": clip_out(clip), "job": _item_out(group, clip)}
