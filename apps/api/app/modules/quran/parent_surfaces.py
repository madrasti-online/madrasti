"""Parent read-only Quran surfaces — guardian_email linked children only."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.models.academic import ClassGroup, Enrollment, StudentProfile
from app.models.quran import (
    QuranAssessment,
    QuranAssignment,
    QuranAyahMastery,
    QuranMemorisationSession,
    QuranRecording,
)
from app.modules.quran.access import parent_student_ids, require_quran_open, require_quran_personal_access
from app.modules.quran.personal import ProgrammeIn, programme_for_user_id, upsert_programme_for_user
from app.services.family import family_child_for_parent


def _assignment_brief(a: QuranAssignment) -> dict[str, Any]:
    return {
        "id": a.id,
        "title": a.title,
        "instructions": a.instructions,
        "chapter_number": a.chapter_number,
        "ayah_from": a.ayah_from,
        "ayah_to": a.ayah_to,
        "mode": a.mode,
        "status": a.status,
        "due_on": a.due_on.isoformat() if a.due_on else None,
        "class_group_id": a.class_group_id,
        "organisation_id": a.organisation_id,
    }


async def _require_linked_child(db: AsyncSession, user: User, student_id: int) -> StudentProfile:
    linked = await parent_student_ids(db, user)
    if student_id not in linked:
        raise HTTPException(status_code=403, detail="Child not linked to this parent account")
    sp = await db.get(StudentProfile, student_id)
    if not sp:
        raise HTTPException(status_code=404, detail="Student not found")
    return sp


async def _child_class_ids(db: AsyncSession, student_id: int) -> list[int]:
    return list(
        (
            await db.execute(
                select(Enrollment.class_group_id).where(
                    Enrollment.student_id == student_id,
                    Enrollment.status == "Active",
                )
            )
        ).scalars().all()
    )


def register_parent_routes(router: APIRouter) -> None:
    @router.get("/parent/children")
    async def parent_children(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        ids = await parent_student_ids(db, user)
        if not ids:
            return {"children": [], "read_only": True}
        profiles = (
            await db.execute(select(StudentProfile).where(StudentProfile.id.in_(ids)))
        ).scalars().all()
        out = []
        today = datetime.now(timezone.utc).date()
        for sp in profiles:
            class_ids = await _child_class_ids(db, sp.id)
            open_hw = 0
            overdue = 0
            if class_ids:
                assignments = (
                    await db.execute(
                        select(QuranAssignment).where(
                            QuranAssignment.class_group_id.in_(class_ids),
                            QuranAssignment.status == "Published",
                        )
                    )
                ).scalars().all()
                for a in assignments:
                    if a.audience_json:
                        try:
                            aud = json.loads(a.audience_json)
                            if isinstance(aud, list) and aud and sp.id not in aud:
                                continue
                        except json.JSONDecodeError:
                            pass
                    open_hw += 1
                    if a.due_on and a.due_on < today:
                        sess = (
                            await db.execute(
                                select(QuranMemorisationSession).where(
                                    QuranMemorisationSession.assignment_id == a.id,
                                    QuranMemorisationSession.student_id == sp.id,
                                )
                            )
                        ).scalar_one_or_none()
                        if not sess or sess.status not in ("submitted", "assessed"):
                            overdue += 1
            last_assess = (
                await db.execute(
                    select(QuranAssessment)
                    .where(QuranAssessment.student_id == sp.id)
                    .order_by(QuranAssessment.id.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            revision_due = 0
            if sp.user_id:
                now = datetime.now(timezone.utc)
                revision_due = int(
                    await db.scalar(
                        select(func.count())
                        .select_from(QuranAyahMastery)
                        .where(
                            QuranAyahMastery.user_id == sp.user_id,
                            QuranAyahMastery.due_at.is_not(None),
                            QuranAyahMastery.due_at <= now,
                        )
                    )
                    or 0
                )
            out.append(
                {
                    "student_id": sp.id,
                    "full_name": sp.full_name,
                    "user_id": sp.user_id,
                    "open_homework": open_hw,
                    "overdue_homework": overdue,
                    "revision_due": revision_due,
                    "last_assessment": (
                        {
                            "status": last_assess.status,
                            "feedback": last_assess.feedback,
                            "assessed_at": last_assess.assessed_at.isoformat()
                            if last_assess.assessed_at
                            else None,
                        }
                        if last_assess
                        else None
                    ),
                }
            )
        return {"children": out, "read_only": True}

    @router.get("/parent/children/{student_id}/homework")
    async def parent_homework(
        student_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        sp = await _require_linked_child(db, user, student_id)
        class_ids = await _child_class_ids(db, sp.id)
        if not class_ids:
            return {"assignments": [], "read_only": True, "student_id": sp.id}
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
        out = []
        for a, cg in rows:
            if a.audience_json:
                try:
                    aud = json.loads(a.audience_json)
                    if isinstance(aud, list) and aud and sp.id not in aud:
                        continue
                except json.JSONDecodeError:
                    pass
            sess = (
                await db.execute(
                    select(QuranMemorisationSession).where(
                        QuranMemorisationSession.assignment_id == a.id,
                        QuranMemorisationSession.student_id == sp.id,
                    )
                )
            ).scalar_one_or_none()
            assess = None
            if sess:
                assess = (
                    await db.execute(
                        select(QuranAssessment).where(QuranAssessment.session_id == sess.id)
                    )
                ).scalar_one_or_none()
            out.append(
                {
                    **_assignment_brief(a),
                    "class_name": cg.name,
                    "session_status": sess.status if sess else "not_started",
                    "assessment_status": assess.status if assess else None,
                    "assessment_feedback": assess.feedback if assess else None,
                }
            )
        return {"assignments": out, "read_only": True, "student_id": sp.id, "student_name": sp.full_name}

    @router.get("/parent/children/{student_id}/homework/{assignment_id}")
    async def parent_homework_detail(
        student_id: int,
        assignment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        sp = await _require_linked_child(db, user, student_id)
        a = await db.get(QuranAssignment, assignment_id)
        if not a or a.status != "Published":
            raise HTTPException(status_code=404, detail="Assignment not found")
        class_ids = await _child_class_ids(db, sp.id)
        if a.class_group_id not in class_ids:
            raise HTTPException(status_code=403, detail="Not enrolled")
        sess = (
            await db.execute(
                select(QuranMemorisationSession).where(
                    QuranMemorisationSession.assignment_id == a.id,
                    QuranMemorisationSession.student_id == sp.id,
                )
            )
        ).scalar_one_or_none()
        assess = None
        recording = None
        if sess:
            assess = (
                await db.execute(select(QuranAssessment).where(QuranAssessment.session_id == sess.id))
            ).scalar_one_or_none()
            recording = (
                await db.execute(
                    select(QuranRecording)
                    .where(
                        QuranRecording.session_id == sess.id,
                        QuranRecording.status == "submitted",
                    )
                    .order_by(QuranRecording.id.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
        return {
            "assignment": _assignment_brief(a),
            "session": (
                {
                    "id": sess.id,
                    "status": sess.status,
                    "current_step": sess.current_step,
                    "submitted_at": sess.submitted_at.isoformat() if sess.submitted_at else None,
                }
                if sess
                else None
            ),
            "assessment": (
                {
                    "status": assess.status,
                    "feedback": assess.feedback,
                    "assessed_at": assess.assessed_at.isoformat() if assess.assessed_at else None,
                }
                if assess
                else None
            ),
            "has_recording": bool(recording),
            "recording_id": recording.id if recording else None,
            "read_only": True,
            "student_id": sp.id,
        }

    @router.get("/parent/children/{student_id}/progress")
    async def parent_progress(
        student_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        sp = await _require_linked_child(db, user, student_id)
        sessions = int(
            await db.scalar(
                select(func.count())
                .select_from(QuranMemorisationSession)
                .where(QuranMemorisationSession.student_id == sp.id)
            )
            or 0
        )
        submitted = int(
            await db.scalar(
                select(func.count())
                .select_from(QuranMemorisationSession)
                .where(
                    QuranMemorisationSession.student_id == sp.id,
                    QuranMemorisationSession.status.in_(("submitted", "assessed")),
                )
            )
            or 0
        )
        by_status: dict[str, int] = {}
        by_chapter: list[dict[str, Any]] = []
        if sp.user_id:
            rows = (
                await db.execute(
                    select(QuranAyahMastery).where(QuranAyahMastery.user_id == sp.user_id)
                )
            ).scalars().all()
            ch_map: dict[int, dict[str, int]] = {}
            for r in rows:
                by_status[r.status] = by_status.get(r.status, 0) + 1
                bucket = ch_map.setdefault(r.chapter_number, {"total": 0, "mastered": 0, "learning": 0})
                bucket["total"] += 1
                if r.status == "mastered":
                    bucket["mastered"] += 1
                else:
                    bucket["learning"] += 1
            by_chapter = [{"chapter_number": k, **v} for k, v in sorted(ch_map.items())]
        return {
            "student_id": sp.id,
            "student_name": sp.full_name,
            "school_sessions": sessions,
            "school_submitted": submitted,
            "by_status": by_status,
            "by_chapter": by_chapter,
            "read_only": True,
        }

    @router.get("/parent/children/{student_id}/revision")
    async def parent_revision(
        student_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        sp = await _require_linked_child(db, user, student_id)
        if not sp.user_id:
            return {
                "student_id": sp.id,
                "due": [],
                "counts": {"overdue": 0, "needs_relearning": 0, "needs_revision": 0},
                "read_only": True,
                "note": "Child has no linked login — personal SRS unavailable",
            }
        now = datetime.now(timezone.utc)
        rows = (
            await db.execute(
                select(QuranAyahMastery)
                .where(QuranAyahMastery.user_id == sp.user_id)
                .order_by(QuranAyahMastery.due_at)
                .limit(200)
            )
        ).scalars().all()
        due = [
            r
            for r in rows
            if r.due_at
            and (r.due_at if r.due_at.tzinfo else r.due_at.replace(tzinfo=timezone.utc)) <= now
        ]
        return {
            "student_id": sp.id,
            "due": [
                {
                    "verse_key": r.verse_key,
                    "status": r.status,
                    "due_at": r.due_at.isoformat() if r.due_at else None,
                    "last_result": r.last_result,
                }
                for r in due
            ],
            "counts": {
                "overdue": len(due),
                "needs_relearning": sum(1 for r in rows if r.status == "needs_relearning"),
                "needs_revision": sum(1 for r in rows if r.status == "needs_revision"),
            },
            "read_only": True,
        }

    @router.get("/parent/children/{student_id}/assessments")
    async def parent_assessments(
        student_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_quran_open(db)
        sp = await _require_linked_child(db, user, student_id)
        rows = (
            await db.execute(
                select(QuranAssessment, QuranAssignment)
                .join(QuranAssignment, QuranAssignment.id == QuranAssessment.assignment_id)
                .where(QuranAssessment.student_id == sp.id)
                .order_by(QuranAssessment.id.desc())
                .limit(100)
            )
        ).all()
        return {
            "student_id": sp.id,
            "student_name": sp.full_name,
            "assessments": [
                {
                    "id": assess.id,
                    "assignment_id": a.id,
                    "title": a.title,
                    "chapter_number": a.chapter_number,
                    "ayah_from": a.ayah_from,
                    "ayah_to": a.ayah_to,
                    "status": assess.status,
                    "feedback": assess.feedback,
                    "assessed_at": assess.assessed_at.isoformat() if assess.assessed_at else None,
                }
                for assess, a in rows
            ],
            "read_only": True,
        }

    async def _child_login_user(db: AsyncSession, user: User, family_child_id: int) -> User:
        await require_quran_personal_access(db)
        child = await family_child_for_parent(db, user, family_child_id)
        if not child.user_id:
            raise HTTPException(status_code=400, detail="Create a child login before starting Quran self study")
        child_user = await db.get(User, child.user_id)
        if child_user is None or not child_user.is_active:
            raise HTTPException(status_code=404, detail="Child login not found")
        return child_user

    @router.get("/parent/family-children/{family_child_id}/programme")
    async def parent_child_programme(
        family_child_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        child_user = await _child_login_user(db, user, family_child_id)
        return await programme_for_user_id(db, child_user.id)

    @router.put("/parent/family-children/{family_child_id}/programme")
    async def parent_put_child_programme(
        family_child_id: int,
        body: ProgrammeIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        child_user = await _child_login_user(db, user, family_child_id)
        return await upsert_programme_for_user(db, child_user, body)
