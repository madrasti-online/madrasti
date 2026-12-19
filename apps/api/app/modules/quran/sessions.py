"""Memorisation sessions, private recordings, teacher assessment."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, MembershipRole, User
from app.models.academic import ClassGroup, Enrollment, StudentProfile
from app.models.family import FamilyChild
from app.models.learning import AppNotification
from app.models.quran import (
    QuranAssessment,
    QuranAssignment,
    QuranMemorisationSession,
    QuranRecording,
)
from app.modules.quran import library as library_mod
from app.modules.quran import player as player_mod
from app.modules.quran.access import (
    assert_student_enrolled,
    parent_student_ids,
    require_quran_open,
    require_school_quran_access,
    school_role_for,
    student_profile_for_user,
)
from app.modules.quran.private_storage import absolute_path, save_recording_upload

SESSION_STEPS = (
    "revision",
    "listen",
    "repeat",
    "memorise",
    "record",
    "compare",
    "submit",
    "done",
)
ASSESS_STATUSES = ("pending", "mastered", "needs_revision", "needs_relearning")


class StepIn(BaseModel):
    step: str
    hide_text: bool | None = None


class AssessIn(BaseModel):
    status: str = Field(description="mastered|needs_revision|needs_relearning")
    feedback: str | None = None
    categories: list[str] | None = None
    ayah_notes: dict[str, str] | None = None
    allow_resubmit: bool = False


def _session_out(row: QuranMemorisationSession) -> dict[str, Any]:
    return {
        "id": row.id,
        "organisation_id": row.organisation_id,
        "assignment_id": row.assignment_id,
        "student_id": row.student_id,
        "current_step": row.current_step,
        "status": row.status,
        "hide_text": row.hide_text,
        "started_at": row.started_at.isoformat() if row.started_at else None,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
        "next_revision_at": row.next_revision_at.isoformat() if row.next_revision_at else None,
        "steps": list(SESSION_STEPS),
    }


def _recording_out(row: QuranRecording) -> dict[str, Any]:
    return {
        "id": row.id,
        "session_id": row.session_id,
        "assignment_id": row.assignment_id,
        "student_id": row.student_id,
        "mime_type": row.mime_type,
        "byte_size": row.byte_size,
        "duration_ms": row.duration_ms,
        "status": row.status,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "submitted_at": row.submitted_at.isoformat() if row.submitted_at else None,
        "audio_path": f"/modules/quran/recordings/{row.id}/audio",
    }


def _assessment_out(row: QuranAssessment) -> dict[str, Any]:
    return {
        "id": row.id,
        "session_id": row.session_id,
        "assignment_id": row.assignment_id,
        "student_id": row.student_id,
        "status": row.status,
        "feedback": row.feedback,
        "categories": json.loads(row.categories_json) if row.categories_json else [],
        "ayah_notes": json.loads(row.ayah_notes_json) if row.ayah_notes_json else {},
        "assessed_by_user_id": row.assessed_by_user_id,
        "assessed_at": row.assessed_at.isoformat() if row.assessed_at else None,
    }


def _assignment_brief(a: QuranAssignment) -> dict[str, Any]:
    return {
        "id": a.id,
        "organisation_id": a.organisation_id,
        "class_group_id": a.class_group_id,
        "title": a.title,
        "instructions": a.instructions,
        "chapter_number": a.chapter_number,
        "ayah_from": a.ayah_from,
        "ayah_to": a.ayah_to,
        "reciter_id": a.reciter_id,
        "mode": a.mode,
        "status": a.status,
        "due_on": a.due_on.isoformat() if a.due_on else None,
    }


async def _visible_student_ids(db: AsyncSession, user: User) -> list[int]:
    ids: list[int] = []
    linked = await student_profile_for_user(db, user)
    if linked:
        ids.append(linked.id)
    ids.extend(await parent_student_ids(db, user))
    return list(dict.fromkeys(ids))


async def _audience_ok(a: QuranAssignment, student_ids: list[int]) -> bool:
    if not a.audience_json:
        return True
    try:
        audience = json.loads(a.audience_json)
    except json.JSONDecodeError:
        return True
    if not isinstance(audience, list):
        return True
    return any(sid in audience for sid in student_ids)


async def _can_access_recording(
    db: AsyncSession,
    user: User,
    rec: QuranRecording,
) -> bool:
    if user.global_role == GlobalRole.platform_admin:
        return True
    if rec.user_id and int(rec.user_id) == int(user.id):
        return True
    from app.models.quran import QuranRecitationSubmission
    from app.models.tutor import TutorProfile

    linked = (
        await db.execute(
            select(QuranRecitationSubmission).where(
                (QuranRecitationSubmission.student_recording_id == rec.id)
                | (QuranRecitationSubmission.muhaffiz_recording_id == rec.id)
            )
        )
    ).scalars().all()
    if linked:
        if any(int(row.user_id) == int(user.id) for row in linked):
            return True
        tp = (await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
        if tp and any(row.muhaffiz_id == tp.id for row in linked):
            return True
        child_ids = (
            await db.execute(select(FamilyChild.user_id).where(FamilyChild.parent_user_id == user.id))
        ).scalars().all()
        if any(row.user_id in child_ids for row in linked):
            return True
    if rec.organisation_id:
        role = school_role_for(user, rec.organisation_id)
        if role in (MembershipRole.school_admin, MembershipRole.school_manager, MembershipRole.teacher):
            return True
    visible = await _visible_student_ids(db, user)
    return bool(rec.student_id and rec.student_id in visible)


def register_session_routes(router: APIRouter) -> None:
    @router.get("/student/homework")
    async def student_homework_mine(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        student_ids = await _visible_student_ids(db, user)
        if not student_ids:
            return {"assignments": [], "read_only": True}
        linked = await student_profile_for_user(db, user)
        read_only = linked is None  # parent view
        class_ids = list(
            (
                await db.execute(
                    select(Enrollment.class_group_id).where(
                        Enrollment.student_id.in_(student_ids),
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
        )
        if not class_ids:
            return {"assignments": [], "read_only": read_only}
        rows = (
            await db.execute(
                select(QuranAssignment, ClassGroup)
                .join(ClassGroup, ClassGroup.id == QuranAssignment.class_group_id)
                .where(
                    QuranAssignment.class_group_id.in_(class_ids),
                    QuranAssignment.status == "Published",
                )
                .order_by(QuranAssignment.id.desc())
                .limit(100)
            )
        ).all()
        primary = linked.id if linked else student_ids[0]
        out = []
        for a, cg in rows:
            if not await _audience_ok(a, student_ids):
                continue
            session = (
                await db.execute(
                    select(QuranMemorisationSession).where(
                        QuranMemorisationSession.assignment_id == a.id,
                        QuranMemorisationSession.student_id == primary,
                    )
                )
            ).scalar_one_or_none()
            assess = None
            if session:
                assess = (
                    await db.execute(
                        select(QuranAssessment).where(QuranAssessment.session_id == session.id)
                    )
                ).scalar_one_or_none()
            out.append(
                {
                    **_assignment_brief(a),
                    "class_name": cg.name,
                    "session": _session_out(session) if session else None,
                    "assessment": _assessment_out(assess) if assess else None,
                    "read_only": read_only,
                }
            )
        return {"assignments": out, "read_only": read_only}

    @router.get("/student/homework/{assignment_id}")
    async def student_homework_get(
        assignment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        student_ids = await _visible_student_ids(db, user)
        if not student_ids:
            raise HTTPException(status_code=403, detail="Student or parent account required")
        linked = await student_profile_for_user(db, user)
        read_only = linked is None
        a = await db.get(QuranAssignment, assignment_id)
        if not a or a.status != "Published":
            raise HTTPException(status_code=404, detail="Assignment not found")
        if not await _audience_ok(a, student_ids):
            raise HTTPException(status_code=403, detail="Not in assignment audience")
        # Must be enrolled in class (any visible student)
        enrolled = (
            await db.execute(
                select(Enrollment).where(
                    Enrollment.class_group_id == a.class_group_id,
                    Enrollment.student_id.in_(student_ids),
                    Enrollment.status == "Active",
                )
            )
        ).scalar_one_or_none()
        if not enrolled:
            raise HTTPException(status_code=403, detail="Not enrolled")
        primary = linked.id if linked else enrolled.student_id
        chapter = await library_mod.get_chapter(db, a.chapter_number)
        verses = []
        if chapter:
            for v in chapter.get("verses") or []:
                n = int(v.get("verse_number") or 0)
                if a.ayah_from <= n <= a.ayah_to:
                    verses.append(v)
        try:
            player = await player_mod.play_chapter(db, chapter_number=a.chapter_number, reciter_db_id=a.reciter_id)
            player["verses"] = [
                v
                for v in (player.get("verses") or [])
                if a.ayah_from <= int(v.get("verse_number") or 0) <= a.ayah_to
            ]
            player["timestamps"] = [
                t
                for t in (player.get("timestamps") or [])
                if a.ayah_from
                <= int(t.get("verse_number") or (str(t.get("verse_key") or "0:0").split(":")[-1] or 0))
                <= a.ayah_to
            ]
        except Exception as exc:  # noqa: BLE001
            player = {"error": str(exc), "verses": verses, "timestamps": [], "word_sync_ready": False}
        session = (
            await db.execute(
                select(QuranMemorisationSession).where(
                    QuranMemorisationSession.assignment_id == a.id,
                    QuranMemorisationSession.student_id == primary,
                )
            )
        ).scalar_one_or_none()
        recording = None
        assessment = None
        if session:
            recording = (
                await db.execute(
                    select(QuranRecording)
                    .where(QuranRecording.session_id == session.id)
                    .order_by(QuranRecording.id.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            assessment = (
                await db.execute(
                    select(QuranAssessment).where(QuranAssessment.session_id == session.id)
                )
            ).scalar_one_or_none()
        return {
            "assignment": _assignment_brief(a),
            "verses": verses,
            "player": player,
            "session": _session_out(session) if session else None,
            "recording": _recording_out(recording) if recording else None,
            "assessment": _assessment_out(assessment) if assessment else None,
            "read_only": read_only,
            "student_id": primary,
        }

    @router.post("/student/homework/{assignment_id}/session")
    async def start_or_get_session(
        assignment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        linked = await student_profile_for_user(db, user)
        if not linked:
            raise HTTPException(status_code=403, detail="Only the student can start a memorisation session")
        a = await db.get(QuranAssignment, assignment_id)
        if not a or a.status != "Published":
            raise HTTPException(status_code=404, detail="Assignment not found")
        if not await _audience_ok(a, [linked.id]):
            raise HTTPException(status_code=403, detail="Not in assignment audience")
        await assert_student_enrolled(db, student_id=linked.id, class_group_id=a.class_group_id)
        row = (
            await db.execute(
                select(QuranMemorisationSession).where(
                    QuranMemorisationSession.assignment_id == a.id,
                    QuranMemorisationSession.student_id == linked.id,
                )
            )
        ).scalar_one_or_none()
        if not row:
            row = QuranMemorisationSession(
                organisation_id=a.organisation_id,
                assignment_id=a.id,
                student_id=linked.id,
                current_step="revision",
                status="in_progress",
            )
            db.add(row)
            await db.commit()
            await db.refresh(row)
        return {"session": _session_out(row)}

    @router.patch("/student/sessions/{session_id}/step")
    async def advance_step(
        session_id: int,
        body: StepIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        linked = await student_profile_for_user(db, user)
        if not linked:
            raise HTTPException(status_code=403, detail="Student only")
        row = await db.get(QuranMemorisationSession, session_id)
        if not row or row.student_id != linked.id:
            raise HTTPException(status_code=404, detail="Session not found")
        if row.status in ("submitted", "assessed") and body.step != row.current_step:
            raise HTTPException(status_code=400, detail="Session already submitted")
        step = (body.step or "").strip().lower()
        if step not in SESSION_STEPS:
            raise HTTPException(status_code=400, detail=f"step must be one of {SESSION_STEPS}")
        row.current_step = step
        if body.hide_text is not None:
            row.hide_text = bool(body.hide_text)
        elif step == "memorise":
            row.hide_text = True
        elif step in ("revision", "listen", "repeat", "compare"):
            row.hide_text = False
        await db.commit()
        await db.refresh(row)
        return {"session": _session_out(row)}

    @router.post("/student/sessions/{session_id}/recording")
    async def upload_recording(
        session_id: int,
        file: UploadFile = File(...),
        duration_ms: int | None = Form(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        linked = await student_profile_for_user(db, user)
        if not linked:
            raise HTTPException(status_code=403, detail="Student only")
        session = await db.get(QuranMemorisationSession, session_id)
        if not session or session.student_id != linked.id:
            raise HTTPException(status_code=404, detail="Session not found")
        if session.status == "assessed":
            raise HTTPException(status_code=400, detail="Session already assessed")
        a = await db.get(QuranAssignment, session.assignment_id)
        if not a:
            raise HTTPException(status_code=404, detail="Assignment not found")
        rel, mime, size, original = await save_recording_upload(
            organisation_id=session.organisation_id,
            assignment_id=session.assignment_id,
            student_id=session.student_id,
            file=file,
            duration_ms=duration_ms,
        )
        # Keep only latest draft/submitted replaced by new draft until explicit submit
        old = (
            await db.execute(
                select(QuranRecording).where(
                    QuranRecording.session_id == session.id,
                    QuranRecording.status == "draft",
                )
            )
        ).scalars().all()
        for o in old:
            try:
                absolute_path(o.storage_relpath).unlink(missing_ok=True)
            except OSError:
                pass
            await db.delete(o)
        rec = QuranRecording(
            organisation_id=session.organisation_id,
            assignment_id=session.assignment_id,
            session_id=session.id,
            student_id=session.student_id,
            storage_relpath=rel,
            original_filename=original,
            mime_type=mime,
            byte_size=size,
            duration_ms=duration_ms,
            status="draft",
        )
        db.add(rec)
        session.current_step = "record"
        await db.commit()
        await db.refresh(rec)
        return {"recording": _recording_out(rec), "session": _session_out(session)}

    @router.post("/student/sessions/{session_id}/submit")
    async def submit_session(
        session_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        linked = await student_profile_for_user(db, user)
        if not linked:
            raise HTTPException(status_code=403, detail="Student only — explicit submit required")
        session = await db.get(QuranMemorisationSession, session_id)
        if not session or session.student_id != linked.id:
            raise HTTPException(status_code=404, detail="Session not found")
        rec = (
            await db.execute(
                select(QuranRecording)
                .where(QuranRecording.session_id == session.id)
                .order_by(QuranRecording.id.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if not rec:
            raise HTTPException(status_code=400, detail="Record your recitation before submitting")
        now = datetime.now(timezone.utc)
        rec.status = "submitted"
        rec.submitted_at = now
        session.status = "submitted"
        session.current_step = "done"
        session.submitted_at = now
        session.next_revision_at = now + timedelta(days=1)
        assess = (
            await db.execute(select(QuranAssessment).where(QuranAssessment.session_id == session.id))
        ).scalar_one_or_none()
        if not assess:
            assess = QuranAssessment(
                organisation_id=session.organisation_id,
                assignment_id=session.assignment_id,
                session_id=session.id,
                student_id=session.student_id,
                status="pending",
            )
            db.add(assess)
        else:
            assess.status = "pending"
            assess.feedback = None
            assess.assessed_at = None
            assess.assessed_by_user_id = None
        a = await db.get(QuranAssignment, session.assignment_id)
        # Notify school staff (teachers of org) lightly via assignment creator if present
        if a and a.created_by_user_id:
            db.add(
                AppNotification(
                    user_id=a.created_by_user_id,
                    title="تسجيل قرآن جديد للمراجعة",
                    body=(a.title or "Quran homework")[:500],
                    kind="quran_assessment",
                )
            )
        await db.commit()
        await db.refresh(session)
        await db.refresh(rec)
        await db.refresh(assess)
        return {
            "session": _session_out(session),
            "recording": _recording_out(rec),
            "assessment": _assessment_out(assess),
        }

    @router.get("/recordings/{recording_id}/audio")
    async def download_recording_audio(
        recording_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ):
        # Personal or school — allow if either track is open for this user context
        from app.modules.quran.access import quran_personal_status, quran_school_status

        personal = await quran_personal_status(db)
        school = await quran_school_status(db)
        if personal.get("mode") != "open" and school.get("mode") != "open":
            raise HTTPException(status_code=403, detail="Quran access locked")
        rec = await db.get(QuranRecording, recording_id)
        if not rec:
            raise HTTPException(status_code=404, detail="Recording not found")
        if not await _can_access_recording(db, user, rec):
            raise HTTPException(status_code=403, detail="Not allowed to play this recording")
        path = absolute_path(rec.storage_relpath)
        if not path.is_file():
            raise HTTPException(status_code=404, detail="Recording file missing")
        return FileResponse(path, media_type=rec.mime_type, filename=rec.original_filename or path.name)

    @router.get("/school/homework/{assignment_id}/monitor")
    async def monitor_homework(
        assignment_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, _ = await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        a = await db.get(QuranAssignment, assignment_id)
        if not a or a.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Assignment not found")
        student_ids = list(
            (
                await db.execute(
                    select(Enrollment.student_id).where(
                        Enrollment.class_group_id == a.class_group_id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
        )
        if a.audience_json:
            try:
                aud = json.loads(a.audience_json)
                if isinstance(aud, list) and aud:
                    student_ids = [s for s in student_ids if s in aud]
            except json.JSONDecodeError:
                pass
        profiles = (
            await db.execute(select(StudentProfile).where(StudentProfile.id.in_(student_ids or [-1])))
        ).scalars().all()
        sessions = (
            await db.execute(
                select(QuranMemorisationSession).where(
                    QuranMemorisationSession.assignment_id == a.id
                )
            )
        ).scalars().all()
        by_student = {s.student_id: s for s in sessions}
        assessments = (
            await db.execute(
                select(QuranAssessment).where(QuranAssessment.assignment_id == a.id)
            )
        ).scalars().all()
        assess_by = {x.session_id: x for x in assessments}
        recordings = (
            await db.execute(
                select(QuranRecording)
                .where(QuranRecording.assignment_id == a.id, QuranRecording.status == "submitted")
                .order_by(QuranRecording.id.desc())
            )
        ).scalars().all()
        rec_by_session: dict[int, QuranRecording] = {}
        for r in recordings:
            rec_by_session.setdefault(r.session_id, r)
        rows = []
        for sp in profiles:
            sess = by_student.get(sp.id)
            assess = assess_by.get(sess.id) if sess else None
            rec = rec_by_session.get(sess.id) if sess else None
            state = "not_started"
            if sess:
                if sess.status == "assessed" or (assess and assess.status != "pending"):
                    state = "assessed"
                elif sess.status == "submitted":
                    state = "submitted"
                elif sess.status == "needs_resubmit":
                    state = "needs_resubmit"
                else:
                    state = "in_progress"
            rows.append(
                {
                    "student_id": sp.id,
                    "student_name": sp.full_name,
                    "state": state,
                    "session": _session_out(sess) if sess else None,
                    "recording": _recording_out(rec) if rec else None,
                    "assessment": _assessment_out(assess) if assess else None,
                }
            )
        return {"assignment": _assignment_brief(a), "students": rows}

    @router.post("/school/sessions/{session_id}/assess")
    async def assess_session(
        session_id: int,
        body: AssessIn,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, _ = await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        role = school_role_for(user, org.id)
        if user.global_role != GlobalRole.platform_admin and role not in (
            MembershipRole.school_admin,
            MembershipRole.school_manager,
            MembershipRole.teacher,
        ):
            raise HTTPException(status_code=403, detail="Not allowed to assess")
        session = await db.get(QuranMemorisationSession, session_id)
        if not session or session.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Session not found")
        status = (body.status or "").strip().lower()
        if status not in ("mastered", "needs_revision", "needs_relearning"):
            raise HTTPException(status_code=400, detail="Invalid assessment status")
        assess = (
            await db.execute(select(QuranAssessment).where(QuranAssessment.session_id == session.id))
        ).scalar_one_or_none()
        if not assess:
            assess = QuranAssessment(
                organisation_id=session.organisation_id,
                assignment_id=session.assignment_id,
                session_id=session.id,
                student_id=session.student_id,
            )
            db.add(assess)
        now = datetime.now(timezone.utc)
        assess.status = status
        assess.feedback = (body.feedback or "").strip() or None
        assess.categories_json = json.dumps(body.categories or [], ensure_ascii=False)
        assess.ayah_notes_json = json.dumps(body.ayah_notes or {}, ensure_ascii=False)
        assess.assessed_by_user_id = user.id
        assess.assessed_at = now
        if body.allow_resubmit or status in ("needs_revision", "needs_relearning"):
            session.status = "needs_resubmit"
            session.current_step = "record"
        else:
            session.status = "assessed"
            session.current_step = "done"
        if status == "mastered":
            session.next_revision_at = now + timedelta(days=7)
        elif status == "needs_revision":
            session.next_revision_at = now + timedelta(days=1)
        else:
            session.next_revision_at = now + timedelta(hours=12)
        sp = await db.get(StudentProfile, session.student_id)
        a = await db.get(QuranAssignment, session.assignment_id)
        title = a.title if a else "Quran homework"
        body_txt = f"{title} — {status.replace('_', ' ')}"[:500]
        notify_kind = (
            "quran_resubmission"
            if status in ("needs_revision", "needs_relearning")
            else "quran_assessment"
        )
        notify_title = (
            "مطلوب إعادة تسميع القرآن"
            if notify_kind == "quran_resubmission"
            else "نتيجة تقييم القرآن"
        )
        targets: list[int] = []
        if sp and sp.user_id:
            targets.append(int(sp.user_id))
        if sp and sp.guardian_email:
            gu = (
                await db.execute(select(User).where(func.lower(User.email) == sp.guardian_email.lower()))
            ).scalar_one_or_none()
            if gu:
                targets.append(int(gu.id))
        from app.services.parent_alerts import notify_parent

        for uid in set(targets):
            await notify_parent(db, uid, title=notify_title, body=body_txt, kind=notify_kind)
        # Feed ayah-level SRS when the student has a linked user account
        if sp and sp.user_id and a:
            keys = [f"{a.chapter_number}:{n}" for n in range(a.ayah_from, a.ayah_to + 1)]
            from app.modules.quran import revision_engine as engine

            await engine.apply_assessment_result(
                db,
                user_id=int(sp.user_id),
                verse_keys=keys,
                result=status,
                kind="teacher",
                session_id=session.id,
                assessment_id=assess.id,
                source="school",
            )
        await db.commit()
        await db.refresh(assess)
        await db.refresh(session)
        return {"assessment": _assessment_out(assess), "session": _session_out(session)}
