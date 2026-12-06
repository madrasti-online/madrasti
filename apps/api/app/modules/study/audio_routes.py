"""DeepInfra TTS lab + educational audio library + student reading analysis routes."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.models.study import StudyAudioClip, StudyAttempt
from app.modules.study.access import (
    assert_can_play_lesson,
    require_study_access,
    require_study_admin,
    user_on_study_allowlist,
)
from app.modules.study.student_recordings import absolute_path as student_recording_path
from app.modules.study.student_recordings import save_student_recording
from app.modules.study import providers as provider_clients
from app.modules.study.audio_lab import (
    APPROVAL_CATEGORIES,
    AUDIO_LIBRARY_CATEGORIES,
    EVAL_CRITERIA,
    align_clip_with_deepgram,
    clip_out,
    compare_expected_recognised,
    generate_lab_audio,
    persist_audio_clip,
    pronunciation_test_dataset,
)


class DeepInfraSettingsIn(BaseModel):
    deepinfra_api_key: str | None = None
    deepinfra_tts_model: str | None = None
    deepinfra_tts_language: str | None = None
    deepinfra_tts_output_format: str | None = None
    deepinfra_tts_voice_id: str | None = None
    deepinfra_tts_enabled: bool | None = None
    deepinfra_max_cost_usd: float | None = None
    deepinfra_daily_limit_usd: float | None = None
    deepinfra_monthly_limit_usd: float | None = None


class TtsGenerateIn(BaseModel):
    text_vocalised: str = Field(min_length=1)
    display_text: str | None = None
    tts_input: str | None = None
    pronunciation_type: str | None = None
    pronunciation_context: str | None = None  # connected | stopping | isolated
    title_ar: str | None = None
    category: str = "القراءة"
    purpose: str | None = "reading"
    model: str | None = None
    voice_id: str | None = None
    output_format: str | None = None
    exaggeration: float | None = None
    cfg: float | None = None
    temperature: float | None = None
    force_new: bool = False
    confirm_spend: bool = False


class AudioEvalIn(BaseModel):
    criteria: dict[str, str] = Field(default_factory=dict)
    reviewer_notes: str | None = None
    approved_categories: list[str] = Field(default_factory=list)
    status: str = "review"  # review | approved | rejected


class TeacherReadingReviewIn(BaseModel):
    """Teacher pronunciation review — kept separate from automated word-match."""

    articulation: str | None = None  # صحيح | يحتاج مراجعة | غير صحيح
    diacritics: str | None = None
    grammatical_endings: str | None = None
    written_feedback: str | None = None
    request_another_attempt: bool = False
    approved: bool | None = None
    voice_correction_note: str | None = None


def register_audio_routes(router: APIRouter) -> None:
    @router.get("/audio-lab/dataset")
    async def audio_lab_dataset(user: User = Depends(require_study_admin)) -> dict:
        return {
            "categories": pronunciation_test_dataset(),
            "evaluation_criteria": EVAL_CRITERIA,
            "approval_categories": APPROVAL_CATEGORIES,
            "library_categories": AUDIO_LIBRARY_CATEGORIES,
            "chatterbox": provider_clients.DEEPINFRA_CHATTERBOX_PARAMS,
        }

    @router.get("/audio-lab/estimate")
    async def audio_lab_estimate(
        text: str = Query(..., min_length=1),
        user: User = Depends(require_study_admin),
    ) -> dict:
        return {
            "chars": len(text),
            "estimate_usd": provider_clients.estimate_deepinfra_tts_cost_usd(text),
            "model": settings.study_deepinfra_tts_model,
            "enabled": bool(settings.study_deepinfra_tts_enabled),
            "paid_generation_enabled": bool(settings.study_paid_generation_enabled),
        }

    @router.post("/audio-lab/generate")
    async def audio_lab_generate(
        body: TtsGenerateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        provider = (getattr(settings, "study_tts_provider", None) or "deepinfra").strip().lower()
        eleven_on = bool(settings.study_elevenlabs_tts_enabled and settings.study_elevenlabs_api_key)
        deep_on = bool(settings.study_deepinfra_tts_enabled and settings.study_deepinfra_api_key)
        if provider == "elevenlabs" and not eleven_on:
            provider = "deepinfra" if deep_on else "elevenlabs"
        if provider == "deepinfra" and not deep_on and eleven_on:
            provider = "elevenlabs"
        if provider == "elevenlabs" and not eleven_on:
            raise HTTPException(400, "ElevenLabs TTS معطّل — فعّله واختر صوتًا من إعدادات الذكاء الاصطناعي")
        if provider == "deepinfra" and not deep_on:
            raise HTTPException(400, "DeepInfra TTS معطّل — فعّله من إعدادات الذكاء الاصطناعي")
        if not settings.study_paid_generation_enabled and not body.force_new:
            # Still allow generate when admin explicitly confirms and TTS enabled —
            # but require confirm_spend to avoid silent spend
            pass
        # Keep تشكيل: send vocalised Arabic as-is to TTS (do not strip diacritics).
        tts = (body.tts_input or body.text_vocalised).strip()
        if not body.confirm_spend:
            if provider == "elevenlabs":
                est = provider_clients.estimate_elevenlabs_tts_cost_usd(
                    tts, body.model or settings.study_elevenlabs_tts_model
                )
                model = body.model or settings.study_elevenlabs_tts_model
            else:
                est = provider_clients.estimate_deepinfra_tts_cost_usd(tts)
                model = body.model or settings.study_deepinfra_tts_model
            return {
                "needs_confirmation": True,
                "estimate_usd": est,
                "chars": len(tts),
                "display_text": body.display_text or body.text_vocalised,
                "tts_input": tts,
                "model": model,
                "provider": provider,
                "keeps_tashkeel": True,
            }
        if not settings.study_paid_generation_enabled:
            raise HTTPException(400, "التوليد المدفوع متوقف — فعّل STUDY_PAID_GENERATION_ENABLED")
        try:
            result = await generate_lab_audio(
                db,
                text_vocalised=body.text_vocalised,
                display_text=body.display_text,
                tts_input=tts,
                pronunciation_type=body.pronunciation_type,
                pronunciation_context=body.pronunciation_context,
                title_ar=body.title_ar or body.text_vocalised[:80],
                category=body.category,
                purpose=body.purpose,
                user_id=user.id,
                model=body.model,
                voice_id=body.voice_id,
                output_format=body.output_format,
                exaggeration=body.exaggeration,
                cfg=body.cfg,
                temperature=body.temperature,
                force_new=body.force_new,
            )
        except Exception as e:
            raise HTTPException(400, str(e)) from e
        return result

    @router.get("/audio-library")
    async def list_audio_library(
        status: str | None = None,
        category: str | None = None,
        q: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        stmt = select(StudyAudioClip).order_by(StudyAudioClip.id.desc()).limit(200)
        if status:
            stmt = stmt.where(StudyAudioClip.status == status)
        if category:
            stmt = stmt.where(StudyAudioClip.category == category)
        rows = (await db.execute(stmt)).scalars().all()
        items = [clip_out(r) for r in rows]
        if q:
            qq = q.strip()
            items = [i for i in items if qq in (i.get("text_vocalised") or "") or qq in (i.get("title_ar") or "")]
        return {"items": items, "categories": AUDIO_LIBRARY_CATEGORIES}

    @router.post("/audio-library/{audio_id}/align")
    async def align_audio_words(
        audio_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Deepgram word timestamps → permanent timings on the clip (no invented pacing)."""
        row = await db.get(StudyAudioClip, audio_id)
        if not row:
            raise HTTPException(404, "الصوت غير موجود")
        try:
            result = await align_clip_with_deepgram(db, row)
            await db.commit()
            await db.refresh(row)
            result["clip"] = clip_out(row)
            return result
        except Exception as e:
            row.alignment_status = "failed"
            await db.commit()
            raise HTTPException(400, str(e)) from e

    @router.post("/audio-library/{audio_id}/evaluate")
    async def evaluate_audio(
        audio_id: int,
        body: AudioEvalIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = await db.get(StudyAudioClip, audio_id)
        if not row:
            raise HTTPException(404, "الصوت غير موجود")
        # validate criterion values
        allowed = {"صحيح", "يحتاج مراجعة", "غير صحيح"}
        for k, v in (body.criteria or {}).items():
            if v not in allowed:
                raise HTTPException(400, f"قيمة تقييم غير صالحة: {v}")
        row.evaluation_json = json.dumps(body.criteria or {}, ensure_ascii=False)
        row.reviewer_notes = body.reviewer_notes
        if body.status not in ("review", "approved", "rejected"):
            raise HTTPException(400, "حالة غير صالحة")
        row.status = body.status
        if body.status == "approved":
            # Do not auto-approve all educational categories
            row.approved_categories_json = json.dumps(body.approved_categories or [], ensure_ascii=False)
            row.approved_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(row)
        return clip_out(row)

    @router.post("/audio-library/upload")
    async def upload_human_audio(
        file: UploadFile = File(...),
        title_ar: str = Query(...),
        text_vocalised: str = Query(...),
        category: str = Query("القراءة"),
        purpose: str | None = Query(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        data = await file.read()
        if not data:
            raise HTTPException(400, "ملف فارغ")
        name = file.filename or "audio.webm"
        ext = "." + name.rsplit(".", 1)[-1].lower() if "." in name else ".webm"
        mime = file.content_type or "audio/webm"
        clip = await persist_audio_clip(
            db,
            audio_bytes=data,
            title_ar=title_ar,
            text_raw=text_vocalised,
            text_vocalised=text_vocalised,
            category=category,
            purpose=purpose,
            provider="human",
            model=None,
            voice_id=None,
            settings_obj={"source": "human_upload"},
            mime_type=mime,
            ext=ext if ext.startswith(".") else f".{ext}",
            cost_usd=0.0,
            user_id=user.id,
            status="pending",
        )
        await db.commit()
        await db.refresh(clip)
        return {"clip": clip_out(clip)}

    @router.post("/audio-library/{audio_id}/process")
    async def process_human_audio(
        audio_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Derive processed audio from immutable raw — edge silence + loudnorm only."""
        from pathlib import Path

        from app.modules.study.audio_process import process_human_recording

        clip = await db.get(StudyAudioClip, audio_id)
        if not clip:
            raise HTTPException(404, "Audio not found")
        if clip.provider != "human":
            raise HTTPException(400, "Processing endpoint is for human recordings only (no AI voice)")
        raw = Path(str(clip.file_path or ""))
        result = process_human_recording(raw)
        settings_obj = {}
        try:
            settings_obj = json.loads(clip.settings_json or "{}")
        except json.JSONDecodeError:
            settings_obj = {}
        settings_obj["processing"] = result
        clip.settings_json = json.dumps(settings_obj, ensure_ascii=False)
        if result.get("ok") and result.get("processed_path"):
            # Keep file_path as raw; store derived path in settings only
            settings_obj["processed_path"] = result["processed_path"]
            clip.settings_json = json.dumps(settings_obj, ensure_ascii=False)
        await db.commit()
        await db.refresh(clip)
        return {"clip": clip_out(clip), "processing": result}

    @router.post("/reading/analyze")
    async def reading_analyze(
        file: UploadFile = File(...),
        lesson_id: int = Form(...),
        expected_vocalised: str = Form(...),
        activity_id: int | None = Form(None),
        mime_type: str = Form("audio/webm"),
        lesson_version: int = Form(1),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        """Deepgram Arabic STT + word match only — not pronunciation scoring."""
        audio = await file.read()
        if not audio:
            raise HTTPException(400, "تسجيل فارغ")
        try:
            dg = await provider_clients.deepgram_transcribe_arabic(
                audio, mime_type=mime_type or file.content_type or "audio/webm"
            )
        except Exception as e:
            raise HTTPException(400, f"فشل التعرّف الصوتي: {e}") from e
        transcript = str(dg.get("transcript") or "").strip()
        if not transcript:
            raise HTTPException(400, "لم يتم التعرّف على كلام واضح — لا يُحتسب محاولة ناجحة")
        comparison = compare_expected_recognised(
            expected_vocalised=expected_vocalised, transcript=transcript
        )
        attempt = StudyAttempt(
            lesson_id=lesson_id,
            activity_id=activity_id,
            user_id=user.id,
            lesson_version=lesson_version,
            score=len(comparison["matching"]),
            max_score=max(len(comparison["expected_words"]), 1),
            passed=len(comparison["missing"]) == 0 and len(comparison["additional"]) == 0,
            result_json=json.dumps(
                {
                    "kind": "reading_word_match",
                    "expected_vocalised": expected_vocalised,
                    "transcript": transcript,
                    "confidence": dg.get("confidence"),
                    "comparison": comparison,
                    "model": dg.get("model"),
                    "assessment_note": dg.get("assessment_note"),
                },
                ensure_ascii=False,
            ),
        )
        db.add(attempt)
        await db.commit()
        await db.refresh(attempt)
        return {
            "attempt_id": attempt.id,
            "transcript": transcript,
            "confidence": dg.get("confidence"),
            "comparison": comparison,
            "words": dg.get("words") or [],
            "label": "تطابق الكلمات المقروءة",
            "not_pronunciation_accuracy": True,
        }

    @router.post("/reading/submit")
    async def reading_submit(
        file: UploadFile = File(...),
        lesson_id: int = Form(...),
        activity_id: int | None = Form(None),
        lesson_version: int = Form(1),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Student sends a read-and-record take to the teacher.

        Stores the audio privately and records a pending teacher-review attempt.
        No speech recognition and no comparison with the text happens here.
        """
        await assert_can_play_lesson(db, user, lesson_id)
        rel, mime, size, original = await save_student_recording(
            lesson_id=lesson_id, user_id=user.id, file=file
        )
        attempt = StudyAttempt(
            lesson_id=lesson_id,
            activity_id=activity_id,
            user_id=user.id,
            lesson_version=lesson_version,
            score=None,
            max_score=None,
            passed=None,
            result_json=json.dumps(
                {
                    "kind": "reading_recording_submitted",
                    "recording_path": rel,
                    "mime": mime,
                    "byte_size": size,
                    "original_filename": original,
                    "teacher_review_status": "pending",
                    "compared_with_text": False,
                    "submitted_at": datetime.now(timezone.utc).isoformat(),
                },
                ensure_ascii=False,
            ),
        )
        db.add(attempt)
        await db.commit()
        await db.refresh(attempt)
        return {"ok": True, "attempt_id": attempt.id, "teacher_review_status": "pending"}

    @router.get("/reading/submissions/{attempt_id}/audio")
    async def reading_submission_audio(
        attempt_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> FileResponse:
        """Private audio of a submitted take — the student who sent it or an allowlisted study admin."""
        row = await db.get(StudyAttempt, attempt_id)
        if not row:
            raise HTTPException(404, "التسجيل غير موجود")
        if row.user_id != user.id and not user_on_study_allowlist(user):
            raise HTTPException(403, "غير مسموح")
        try:
            payload = json.loads(row.result_json or "{}")
        except Exception:
            payload = {}
        rel = payload.get("recording_path")
        if payload.get("kind") != "reading_recording_submitted" or not rel:
            raise HTTPException(404, "لا يوجد تسجيل لهذه المحاولة")
        path = student_recording_path(str(rel))
        if not path.is_file():
            raise HTTPException(404, "ملف التسجيل غير موجود")
        return FileResponse(path, media_type=str(payload.get("mime") or "audio/webm"))

    @router.get("/reading/attempts")
    async def list_reading_attempts(
        lesson_id: int = Query(...),
        activity_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        stmt = (
            select(StudyAttempt)
            .where(StudyAttempt.lesson_id == lesson_id)
            .order_by(StudyAttempt.id.desc())
            .limit(100)
        )
        if activity_id is not None:
            stmt = stmt.where(StudyAttempt.activity_id == activity_id)
        rows = (await db.execute(stmt)).scalars().all()
        items = []
        for r in rows:
            try:
                payload = json.loads(r.result_json or "{}")
            except Exception:
                payload = {}
            if (
                payload.get("kind") not in ("reading_word_match", "reading_recording_submitted")
                and "comparison" not in payload
            ):
                continue
            if payload.get("kind") == "reading_recording_submitted":
                # Never expose the private storage path in listings.
                payload = {k: v for k, v in payload.items() if k != "recording_path"}
                payload["audio_endpoint"] = f"/reading/submissions/{r.id}/audio"
            items.append(
                {
                    "id": r.id,
                    "user_id": r.user_id,
                    "lesson_id": r.lesson_id,
                    "activity_id": r.activity_id,
                    "score": r.score,
                    "max_score": r.max_score,
                    "passed": r.passed,
                    "result": payload,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
            )
        return {"items": items}

    @router.post("/reading/attempts/{attempt_id}/teacher-review")
    async def teacher_reading_review(
        attempt_id: int,
        body: TeacherReadingReviewIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        row = await db.get(StudyAttempt, attempt_id)
        if not row:
            raise HTTPException(404, "المحاولة غير موجودة")
        try:
            payload = json.loads(row.result_json or "{}")
        except Exception:
            payload = {}
        allowed = {"صحيح", "يحتاج مراجعة", "غير صحيح", None, ""}
        for label, val in (
            ("articulation", body.articulation),
            ("diacritics", body.diacritics),
            ("grammatical_endings", body.grammatical_endings),
        ):
            if val not in allowed:
                raise HTTPException(400, f"قيمة غير صالحة لـ {label}")
        teacher = {
            "reviewed_by": user.id,
            "articulation": body.articulation,
            "diacritics": body.diacritics,
            "grammatical_endings": body.grammatical_endings,
            "written_feedback": body.written_feedback,
            "request_another_attempt": body.request_another_attempt,
            "approved": body.approved,
            "voice_correction_note": body.voice_correction_note,
            "separate_from_word_match": True,
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
        }
        payload["teacher_pronunciation_review"] = teacher
        # Keep automated word-match untouched
        row.result_json = json.dumps(payload, ensure_ascii=False)
        await db.commit()
        await db.refresh(row)
        return {"ok": True, "attempt_id": row.id, "teacher_pronunciation_review": teacher}
