"""Async Muhaffiz recitation review. Self-study tracks do not spend review credits."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.family import FamilyChild
from app.models.quran import QuranProgramme, QuranRecording, QuranRecitationSubmission
from app.models.tutor import TutorProfile
from app.models.tutor_credits import StudentTutorBalance
from app.modules.quran import revision_engine as engine
from app.modules.quran.access import require_platform_admin, require_quran_personal_access, student_profile_for_user
from app.modules.quran.private_storage import save_recording_upload
from app.services.parent_alerts import notify_parent
from app.services.tutor_credits import review_credits_for_user, spend_review_credit

CREDIT_TRACKS = {"async_muhaffiz"}
REVIEW_STATUSES = {"approved", "needs_redo"}


def _audio_url(recording_id: int | None) -> str | None:
    if not recording_id:
        return None
    return f"/api/v1/modules/quran/recordings/{recording_id}/audio"


def submission_out(row: QuranRecitationSubmission) -> dict[str, Any]:
    return {
        "id": row.id,
        "user_id": row.user_id,
        "student_id": row.student_id,
        "muhaffiz_id": row.muhaffiz_id,
        "surah": row.surah,
        "ayah_from": row.ayah_from,
        "ayah_to": row.ayah_to,
        "student_audio_url": row.student_audio_url,
        "student_recording_id": row.student_recording_id,
        "status": row.status,
        "muhaffiz_audio_url": row.muhaffiz_audio_url,
        "muhaffiz_recording_id": row.muhaffiz_recording_id,
        "tajweed_notes": row.tajweed_notes,
        "track": row.track,
        "credit_spent": bool(row.credit_spent),
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "reviewed_at": row.reviewed_at.isoformat() if row.reviewed_at else None,
    }


async def _active_programme(db: AsyncSession, user_id: int) -> QuranProgramme | None:
    return (
        await db.execute(
            select(QuranProgramme)
            .where(QuranProgramme.user_id == user_id, QuranProgramme.status.in_(("active", "paused")))
            .order_by(QuranProgramme.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _tutor_for_user(db: AsyncSession, user: User) -> TutorProfile:
    tp = (await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
    if not tp:
        raise HTTPException(status_code=403, detail="Muhaffiz tutor profile required")
    return tp


async def _save_audio(
    db: AsyncSession,
    *,
    user_id: int,
    file: UploadFile,
    duration_ms: int | None,
) -> QuranRecording:
    from app.services.billing import charge_started_hour

    minutes = max(1, int((duration_ms or 60000) / 60000))
    await charge_started_hour(db, owner_user_id=user_id, learner_id=0, kind="recording", minutes=minutes)
    rel, mime, size, original = await save_recording_upload(
        organisation_id=0,
        assignment_id=0,
        student_id=user_id,
        file=file,
        duration_ms=duration_ms,
    )
    rec = QuranRecording(
        user_id=user_id,
        storage_relpath=rel,
        original_filename=original,
        mime_type=mime,
        byte_size=size,
        duration_ms=duration_ms,
        status="submitted",
        submitted_at=datetime.now(timezone.utc),
    )
    db.add(rec)
    await db.flush()
    return rec


def register_recitation_routes(router: APIRouter) -> None:
    @router.get("/muhaffiz")
    async def list_muhaffiz(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        rows = (
            await db.execute(
                select(TutorProfile)
                .where(TutorProfile.is_listed.is_(True), TutorProfile.is_verified.is_(True))
                .order_by(TutorProfile.display_name)
                .limit(100)
            )
        ).scalars().all()
        return {
            "muhaffiz": [
                {"id": t.id, "display_name": t.display_name, "slug": t.slug, "city": t.city}
                for t in rows
            ]
        }

    @router.post("/recitations", status_code=201)
    async def submit_recitation(
        file: UploadFile = File(...),
        surah: int = Form(...),
        ayah_from: int = Form(...),
        ayah_to: int = Form(...),
        muhaffiz_id: int | None = Form(None),
        duration_ms: int | None = Form(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        if surah < 1 or surah > 114 or ayah_from < 1 or ayah_to < ayah_from:
            raise HTTPException(status_code=400, detail="Invalid surah or ayah range")
        prog = await _active_programme(db, user.id)
        track = (prog.track if prog and prog.track else "self_study") or "self_study"
        if track in CREDIT_TRACKS:
            if not muhaffiz_id:
                raise HTTPException(status_code=400, detail="Choose a Muhaffiz for this track")
            left = await review_credits_for_user(db, user.id, muhaffiz_id)
            if left < 1:
                raise HTTPException(status_code=409, detail="review_credits_required")
        if muhaffiz_id:
            tp = await db.get(TutorProfile, muhaffiz_id)
            if not tp:
                raise HTTPException(status_code=404, detail="Muhaffiz not found")
        linked = await student_profile_for_user(db, user)
        rec = await _save_audio(db, user_id=user.id, file=file, duration_ms=duration_ms)
        row = QuranRecitationSubmission(
            user_id=user.id,
            student_id=linked.id if linked else None,
            muhaffiz_id=muhaffiz_id,
            surah=surah,
            ayah_from=ayah_from,
            ayah_to=ayah_to,
            student_recording_id=rec.id,
            student_audio_url=_audio_url(rec.id),
            status="pending",
            track=track,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"recitation": submission_out(row)}

    @router.get("/recitations/mine")
    async def my_recitations(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_personal_access(db)
        rows = (
            await db.execute(
                select(QuranRecitationSubmission)
                .where(QuranRecitationSubmission.user_id == user.id)
                .order_by(QuranRecitationSubmission.id.desc())
                .limit(100)
            )
        ).scalars().all()
        credits = await review_credits_for_user(db, user.id)
        prog = await _active_programme(db, user.id)
        return {
            "recitations": [submission_out(r) for r in rows],
            "remaining_recitation_reviews": credits,
            "track": prog.track if prog else "self_study",
        }

    @router.get("/muhaffiz/inbox")
    async def muhaffiz_inbox(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        tp = await _tutor_for_user(db, user)
        rows = (
            await db.execute(
                select(QuranRecitationSubmission)
                .where(QuranRecitationSubmission.muhaffiz_id == tp.id)
                .order_by(QuranRecitationSubmission.id.desc())
                .limit(200)
            )
        ).scalars().all()
        return {"recitations": [submission_out(r) for r in rows]}

    @router.post("/muhaffiz/recitations/{submission_id}/review")
    async def review_recitation(
        submission_id: int,
        status: str = Form(...),
        tajweed_notes: str | None = Form(None),
        file: UploadFile | None = File(None),
        duration_ms: int | None = Form(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        tp = await _tutor_for_user(db, user)
        row = await db.get(QuranRecitationSubmission, submission_id)
        if not row or row.muhaffiz_id != tp.id:
            raise HTTPException(status_code=404, detail="Recitation not found")
        if row.status != "pending":
            raise HTTPException(status_code=409, detail="Recitation already reviewed")
        decision = (status or "").strip().lower()
        if decision not in REVIEW_STATUSES:
            raise HTTPException(status_code=400, detail="status must be approved or needs_redo")
        if file is not None and file.filename:
            rec = await _save_audio(db, user_id=user.id, file=file, duration_ms=duration_ms)
            row.muhaffiz_recording_id = rec.id
            row.muhaffiz_audio_url = _audio_url(rec.id)
        row.status = decision
        row.tajweed_notes = (tajweed_notes or "").strip() or None
        row.reviewed_at = datetime.now(timezone.utc)

        if decision == "approved":
            keys = [f"{row.surah}:{n}" for n in range(row.ayah_from, row.ayah_to + 1)]
            await engine.apply_assessment_result(
                db,
                user_id=row.user_id,
                verse_keys=keys,
                result="mastered",
                kind="teacher",
                source="personal",
            )
            if row.track in CREDIT_TRACKS and not row.credit_spent:
                try:
                    bal = await spend_review_credit(db, row.user_id, tp.id)
                except ValueError as exc:
                    raise HTTPException(status_code=409, detail="review_credits_required") from exc
                row.credit_spent = True
                unit = Decimal(bal.review_unit_price_gbp or 0)
                if unit > 0:
                    from app.models.tutor_credits import TutorWalletCredit

                    exists = (
                        await db.execute(
                            select(TutorWalletCredit).where(
                                TutorWalletCredit.source == "recitation_review",
                                TutorWalletCredit.source_id == row.id,
                            )
                        )
                    ).scalar_one_or_none()
                    if not exists:
                        db.add(
                            TutorWalletCredit(
                                tutor_profile_id=tp.id,
                                source="recitation_review",
                                source_id=row.id,
                                gross_gbp=unit,
                            )
                        )

        child = (
            await db.execute(select(FamilyChild).where(FamilyChild.user_id == row.user_id))
        ).scalar_one_or_none()
        await notify_parent(
            db,
            row.user_id,
            title="Recitation reviewed",
            body=f"Surah {row.surah} · {row.status.replace('_', ' ')}",
            kind="quran_recitation_review",
        )
        if child:
            await notify_parent(
                db,
                child.parent_user_id,
                title="Recitation reviewed",
                body=f"{child.full_name}: Surah {row.surah} · {row.status.replace('_', ' ')}",
                kind="quran_recitation_review",
            )
        await db.commit()
        await db.refresh(row)
        return {"recitation": submission_out(row)}

    @router.get("/admin/recitations")
    async def admin_recitations(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        rows = (
            await db.execute(
                select(QuranRecitationSubmission).order_by(QuranRecitationSubmission.id.desc()).limit(200)
            )
        ).scalars().all()
        pending = sum(1 for r in rows if r.status == "pending")
        approved = sum(1 for r in rows if r.status == "approved")
        redo = sum(1 for r in rows if r.status == "needs_redo")
        credits = (
            await db.execute(select(StudentTutorBalance))
        ).scalars().all()
        return {
            "pending": pending,
            "approved": approved,
            "needs_redo": redo,
            "open_review_credits": sum(int(b.remaining_recitation_reviews or 0) for b in credits),
            "open_live_hours": sum(int(b.remaining_live_hours or 0) for b in credits),
            "recitations": [submission_out(r) for r in rows],
        }
