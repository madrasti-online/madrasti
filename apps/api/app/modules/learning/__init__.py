"""Homework, progress, and notifications for parent/teacher/student mobile app."""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.services.family import parent_owns_student_clause
from app.db.session import get_db
from app.models import (
    ClassGroup,
    Enrollment,
    GlobalRole,
    MembershipRole,
    Organisation,
    StudentProfile,
    User,
)
from app.models.learning import AppNotification, HomeworkAssignment, HomeworkSubmission, ProgressEntry
from app.modules.registry import ModuleSpec, register_module

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "homework"

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.assistant,
}


class HomeworkBody(BaseModel):
    class_group_id: int
    title: str = Field(min_length=1, max_length=200)
    instructions: str | None = None
    due_on: date | None = None
    submission_type: Literal["file", "none"] = "file"
    status: Literal["Published", "Draft"] = "Published"
    # Empty / omitted = entire class; otherwise only these students
    student_ids: list[int] | None = None
    link: str | None = Field(default=None, max_length=500)
    attachments: list[dict[str, Any]] | None = None
    study_lesson_id: int | None = None
    interactive_items: list[dict[str, Any]] | None = None
    attempt_limit: int | None = None


class SubmitBody(BaseModel):
    comment: str | None = None
    file_name: str | None = Field(default=None, max_length=255)
    file_url: str | None = Field(default=None, max_length=500)


class ReviewBody(BaseModel):
    grade: str | None = Field(default=None, max_length=64)
    feedback: str | None = None
    status: Literal["returned", "needs_revision"] = "returned"


class ProgressBody(BaseModel):
    student_id: int
    class_group_id: int | None = None
    title: str = Field(min_length=1, max_length=200)
    summary: str | None = None
    score_label: str | None = Field(default=None, max_length=64)
    percent: int | None = Field(default=None, ge=0, le=100)
    published: bool = True


class AbsenceNoteBody(BaseModel):
    class_group_id: int | None = None
    offering_id: int | None = None
    student_id: int | None = None
    session_title: str = Field(min_length=1, max_length=200)
    reason: str = Field(min_length=1, max_length=500)


class NotificationBody(BaseModel):
    user_id: int
    title: str = Field(min_length=1, max_length=200)
    body: str | None = Field(default=None, max_length=500)
    kind: str = Field(default="general", max_length=64)


async def _org_for_staff(db: AsyncSession, user: User, organisation_id: int | None) -> Organisation:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == organisation_id))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org
    from app.services.assistant_access import require_assistant_scope
    from app.services.staff_org import resolve_staff_organisation_id

    oid = resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    await require_assistant_scope(db, user, org.id, "homework")
    from app.core.management_access import require_school_operations
    from app.services.school_packages import require_school_module

    await require_school_operations(db, org)
    await require_school_module(db, org, "learning")
    return org


async def _parent_student_ids(db: AsyncSession, user: User) -> list[int]:
    from app.services.family import parent_owns_student_clause

    rows = (
        await db.execute(select(StudentProfile.id).where(parent_owns_student_clause(user)))
    ).scalars().all()
    return list(rows)


async def _student_profile_for_user(db: AsyncSession, user: User) -> StudentProfile | None:
    linked = (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id).limit(1))
    ).scalar_one_or_none()
    if linked:
        return linked
    # Fallback: student membership with matching name/email not required — optional later
    return None


def _parse_json_list(raw: str | None) -> list:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except Exception:  # noqa: BLE001
        return []


def _audience_ids(a: HomeworkAssignment) -> list[int] | None:
    """None = whole class; otherwise explicit student ids."""
    ids = [int(x) for x in _parse_json_list(a.audience_json) if str(x).isdigit() or isinstance(x, int)]
    return ids or None


def _hw_out(
    a: HomeworkAssignment,
    class_name: str | None = None,
    submission_count: int = 0,
    my_submission: dict | None = None,
) -> dict:
    items = _parse_json_list(getattr(a, "interactive_items_json", None))
    return {
        "id": a.id,
        "organisation_id": a.organisation_id,
        "class_group_id": a.class_group_id,
        "class_name": class_name,
        "title": a.title,
        "instructions": a.instructions,
        "due_on": a.due_on.isoformat() if a.due_on else None,
        "submission_type": a.submission_type,
        "status": a.status,
        "submission_count": submission_count,
        "student_ids": _audience_ids(a),
        "attachments": _parse_json_list(a.attachments_json),
        "study_lesson_id": getattr(a, "study_lesson_id", None),
        "interactive_items": items,
        "attempt_limit": getattr(a, "attempt_limit", None),
        "release_at": a.release_at.isoformat() if getattr(a, "release_at", None) else None,
        "my_submission": my_submission,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


def _sub_out(s: HomeworkSubmission, student_name: str | None = None) -> dict:
    return {
        "id": s.id,
        "assignment_id": s.assignment_id,
        "student_id": s.student_id,
        "student_name": student_name,
        "comment": s.comment,
        "file_name": s.file_name,
        "file_url": s.file_url,
        "grade": s.grade,
        "feedback": s.feedback,
        "status": s.status,
        "submitted_at": s.submitted_at.isoformat() if s.submitted_at else None,
        "reviewed_at": s.reviewed_at.isoformat() if s.reviewed_at else None,
    }


def _progress_out(p: ProgressEntry, student_name: str | None = None, class_name: str | None = None) -> dict:
    return {
        "id": p.id,
        "organisation_id": p.organisation_id,
        "student_id": p.student_id,
        "student_name": student_name,
        "class_group_id": p.class_group_id,
        "class_name": class_name,
        "title": p.title,
        "summary": p.summary,
        "score_label": p.score_label,
        "percent": p.percent,
        "published": p.published,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def _notif_out(n: AppNotification) -> dict:
    return {
        "id": n.id,
        "title": n.title,
        "body": n.body,
        "kind": n.kind,
        "read": n.read,
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


async def _notify(db: AsyncSession, user_id: int, title: str, body: str | None = None, kind: str = "general") -> None:
    from app.services.parent_alerts import notify_parent

    await notify_parent(db, user_id, title=title, body=body, kind=kind)


def register(router: APIRouter) -> None:
    from .mobile_dashboards import router as mobile_dashboard_router

    router.include_router(mobile_dashboard_router)
    # ---------- Homework (staff) ----------
    @router.get("/homework")
    async def list_homework_staff(
        organisation_id: int | None = None,
        class_group_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.modules.school_tools.common import staff_ctx

        class_ids: set[int] | None = None
        if user.global_role == GlobalRole.platform_admin:
            org = await _org_for_staff(db, user, organisation_id)
        else:
            ctx = await staff_ctx(db, user, organisation_id)
            ctx.require_scope("homework")
            from app.services.school_packages import require_school_module

            await require_school_module(db, ctx.org, "learning")
            org = ctx.org
            class_ids = ctx.class_ids
            if class_group_id is not None:
                ctx.require_class(class_group_id)
        stmt = (
            select(HomeworkAssignment, ClassGroup)
            .join(ClassGroup, ClassGroup.id == HomeworkAssignment.class_group_id)
            .where(HomeworkAssignment.organisation_id == org.id)
            .order_by(HomeworkAssignment.created_at.desc())
            .limit(limit)
        )
        if class_group_id is not None:
            stmt = stmt.where(HomeworkAssignment.class_group_id == class_group_id)
        elif class_ids is not None:
            stmt = stmt.where(HomeworkAssignment.class_group_id.in_(list(class_ids) or [0]))
        rows = (await db.execute(stmt)).all()
        out = []
        for a, cg in rows:
            count = (
                await db.execute(
                    select(func.count())
                    .select_from(HomeworkSubmission)
                    .where(HomeworkSubmission.assignment_id == a.id)
                )
            ).scalar_one()
            out.append(_hw_out(a, cg.name, int(count or 0)))
        return out

    @router.post("/homework", status_code=201)
    async def create_homework(
        payload: HomeworkBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.modules.school_tools.common import staff_ctx

        if user.global_role == GlobalRole.platform_admin:
            org = await _org_for_staff(db, user, organisation_id)
        else:
            ctx = await staff_ctx(db, user, organisation_id)
            ctx.require_scope("homework")
            from app.services.school_packages import require_school_module

            await require_school_module(db, ctx.org, "learning")
            org = ctx.org
            ctx.require_class(payload.class_group_id)
        cg = (
            await db.execute(
                select(ClassGroup).where(
                    ClassGroup.id == payload.class_group_id,
                    ClassGroup.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if cg is None:
            raise HTTPException(status_code=404, detail="Class not found")
        target_ids = [int(x) for x in (payload.student_ids or []) if int(x) > 0]
        attachments: list[dict[str, Any]] = list(payload.attachments or [])
        if payload.link and payload.link.strip():
            attachments.append({"type": "link", "url": payload.link.strip(), "name": "Link"})
        row = HomeworkAssignment(
            organisation_id=org.id,
            class_group_id=cg.id,
            title=payload.title.strip(),
            instructions=payload.instructions,
            due_on=payload.due_on,
            submission_type=payload.submission_type,
            status=payload.status,
            audience_json=json.dumps(target_ids) if target_ids else None,
            attachments_json=json.dumps(attachments) if attachments else None,
            study_lesson_id=payload.study_lesson_id,
            interactive_items_json=json.dumps(payload.interactive_items, ensure_ascii=False)
            if payload.interactive_items is not None
            else None,
            attempt_limit=payload.attempt_limit,
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.flush()

        # Notify guardians / students — whole class or selected only
        enrolls = (
            await db.execute(
                select(StudentProfile).join(Enrollment, Enrollment.student_id == StudentProfile.id).where(
                    Enrollment.class_group_id == cg.id,
                    Enrollment.status == "Active",
                )
            )
        ).scalars().all()
        if target_ids:
            allow = set(target_ids)
            enrolls = [s for s in enrolls if s.id in allow]
        for s in enrolls:
            if s.guardian_email:
                parent = (
                    await db.execute(select(User).where(User.email == s.guardian_email.lower()))
                ).scalar_one_or_none()
                if parent:
                    await _notify(
                        db,
                        parent.id,
                        f"Homework due: {row.title}",
                        f"{s.full_name} · {cg.name}",
                        "homework",
                    )
            if s.user_id:
                await _notify(db, s.user_id, f"New homework: {row.title}", cg.name, "homework")

        await db.commit()
        await db.refresh(row)
        return _hw_out(row, cg.name, 0)

    @router.get("/homework/{assignment_id}/submissions")
    async def list_submissions(
        assignment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        a = (
            await db.execute(select(HomeworkAssignment).where(HomeworkAssignment.id == assignment_id))
        ).scalar_one_or_none()
        if a is None:
            raise HTTPException(status_code=404, detail="Assignment not found")
        await _org_for_staff(db, user, a.organisation_id)
        rows = (
            await db.execute(
                select(HomeworkSubmission, StudentProfile)
                .join(StudentProfile, StudentProfile.id == HomeworkSubmission.student_id)
                .where(HomeworkSubmission.assignment_id == assignment_id)
                .order_by(HomeworkSubmission.submitted_at.desc())
            )
        ).all()
        return [_sub_out(s, st.full_name) for s, st in rows]

    @router.delete("/homework/submissions/{submission_id}", status_code=204)
    async def delete_submission(
        submission_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        row = (
            await db.execute(
                select(HomeworkSubmission, HomeworkAssignment)
                .join(HomeworkAssignment, HomeworkAssignment.id == HomeworkSubmission.assignment_id)
                .where(HomeworkSubmission.id == submission_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=404, detail="Submission not found")
        sub, assignment = row
        await _org_for_staff(db, user, assignment.organisation_id)
        await db.delete(sub)
        await db.commit()
        return Response(status_code=204)

    @router.post("/homework/submissions/{submission_id}/review")
    async def review_submission(
        submission_id: int,
        payload: ReviewBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        row = (
            await db.execute(
                select(HomeworkSubmission, HomeworkAssignment, StudentProfile)
                .join(HomeworkAssignment, HomeworkAssignment.id == HomeworkSubmission.assignment_id)
                .join(StudentProfile, StudentProfile.id == HomeworkSubmission.student_id)
                .where(HomeworkSubmission.id == submission_id)
            )
        ).first()
        if row is None:
            raise HTTPException(status_code=404, detail="Submission not found")
        sub, assignment, student = row
        await _org_for_staff(db, user, assignment.organisation_id)
        sub.grade = payload.grade
        sub.feedback = payload.feedback
        sub.status = payload.status
        sub.reviewed_at = datetime.now(timezone.utc)
        if student.user_id:
            await _notify(
                db,
                student.user_id,
                "Teacher feedback ready",
                assignment.title,
                "homework",
            )
        if student.guardian_email:
            parent = (
                await db.execute(select(User).where(User.email == student.guardian_email.lower()))
            ).scalar_one_or_none()
            if parent:
                await _notify(
                    db,
                    parent.id,
                    "Homework feedback",
                    f"{student.full_name} · {assignment.title}",
                    "homework",
                )
        await db.commit()
        await db.refresh(sub)
        return _sub_out(sub, student.full_name)

    # ---------- Homework (student / parent views) ----------
    @router.get("/homework/mine")
    async def my_homework(
        limit: int = Query(50, ge=1, le=200),
        student_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        student = await _student_profile_for_user(db, user)
        parent_ids = await _parent_student_ids(db, user)
        student_ids: list[int] = []
        if student:
            student_ids.append(student.id)
        student_ids.extend(parent_ids)
        student_ids = list(dict.fromkeys(student_ids))
        if student_id is not None:
            if student_id not in student_ids and user.global_role != GlobalRole.platform_admin:
                raise HTTPException(status_code=403, detail="Not allowed for this student")
            student_ids = [student_id]
        if not student_ids:
            return []

        class_ids = (
            await db.execute(
                select(Enrollment.class_group_id).where(
                    Enrollment.student_id.in_(student_ids),
                    Enrollment.status == "Active",
                )
            )
        ).scalars().all()
        if not class_ids:
            return []

        rows = (
            await db.execute(
                select(HomeworkAssignment, ClassGroup)
                .join(ClassGroup, ClassGroup.id == HomeworkAssignment.class_group_id)
                .where(
                    HomeworkAssignment.class_group_id.in_(list(class_ids)),
                    HomeworkAssignment.status == "Published",
                )
                .order_by(HomeworkAssignment.created_at.desc())
                .limit(limit)
            )
        ).all()

        # Prefer the requested child, then the signed-in student, then the first linked child.
        primary_id = student_id or (student.id if student else (student_ids[0] if student_ids else None))
        visible = set(student_ids)
        out = []
        for a, cg in rows:
            audience = _audience_ids(a)
            if audience is not None and not any(sid in audience for sid in visible):
                continue
            my_sub = None
            if primary_id is not None:
                sub = (
                    await db.execute(
                        select(HomeworkSubmission).where(
                            HomeworkSubmission.assignment_id == a.id,
                            HomeworkSubmission.student_id == primary_id,
                        )
                    )
                ).scalar_one_or_none()
                if sub:
                    my_sub = _sub_out(sub)
            out.append(_hw_out(a, cg.name, 0, my_sub))
        return out

    @router.post("/homework/{assignment_id}/upload")
    async def upload_homework_file(
        assignment_id: int,
        file: UploadFile = File(...),
        as_material: bool = Query(False, description="If true, attach to assignment materials (staff)"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        a = (
            await db.execute(select(HomeworkAssignment).where(HomeworkAssignment.id == assignment_id))
        ).scalar_one_or_none()
        if a is None or a.status != "Published":
            raise HTTPException(status_code=404, detail="Assignment not found")
        raw_name = file.filename or "homework.bin"
        safe = "".join(c if c.isalnum() or c in "._-" else "_" for c in raw_name)[:120]
        dest_dir = _UPLOAD_ROOT / str(assignment_id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{user.id}_{uuid4().hex[:10]}_{safe}"
        path = dest_dir / fname
        data = await file.read()
        if len(data) > 25 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large (max 25MB)")
        path.write_bytes(data)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/homework/{assignment_id}/{fname}"
        if as_material:
            await _org_for_staff(db, user, a.organisation_id)
            materials = _parse_json_list(a.attachments_json)
            materials.append({"type": "file", "url": url, "name": raw_name})
            a.attachments_json = json.dumps(materials)
            await db.commit()
        return {"file_name": raw_name, "file_url": url, "size": len(data)}

    @router.post("/homework/{assignment_id}/submit", status_code=201)
    async def submit_homework(
        assignment_id: int,
        payload: SubmitBody,
        student_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        a = (
            await db.execute(select(HomeworkAssignment).where(HomeworkAssignment.id == assignment_id))
        ).scalar_one_or_none()
        if a is None or a.status != "Published":
            raise HTTPException(status_code=404, detail="Assignment not found")

        linked = await _student_profile_for_user(db, user)
        parent_ids = await _parent_student_ids(db, user)
        target_id = student_id or (linked.id if linked else None)
        if target_id is None:
            raise HTTPException(status_code=400, detail="student_id required")
        if linked and target_id == linked.id:
            pass
        elif target_id in parent_ids:
            pass
        elif user.global_role == GlobalRole.platform_admin:
            pass
        else:
            raise HTTPException(status_code=403, detail="Not allowed for this student")

        enrolled = (
            await db.execute(
                select(Enrollment).where(
                    Enrollment.class_group_id == a.class_group_id,
                    Enrollment.student_id == target_id,
                    Enrollment.status == "Active",
                )
            )
        ).scalar_one_or_none()
        if enrolled is None:
            raise HTTPException(status_code=403, detail="Student not in this class")

        existing = (
            await db.execute(
                select(HomeworkSubmission).where(
                    HomeworkSubmission.assignment_id == assignment_id,
                    HomeworkSubmission.student_id == target_id,
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.comment = payload.comment
            existing.file_name = payload.file_name
            existing.file_url = payload.file_url
            existing.status = "submitted"
            existing.submitted_at = datetime.now(timezone.utc)
            existing.grade = None
            existing.feedback = None
            existing.reviewed_at = None
            await db.commit()
            await db.refresh(existing)
            return _sub_out(existing)

        sub = HomeworkSubmission(
            assignment_id=assignment_id,
            student_id=target_id,
            comment=payload.comment,
            file_name=payload.file_name,
            file_url=payload.file_url,
            status="submitted",
        )
        db.add(sub)
        await db.commit()
        await db.refresh(sub)
        return _sub_out(sub)

    # ---------- Progress ----------
    @router.get("/progress")
    async def list_progress_staff(
        organisation_id: int | None = None,
        student_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_staff(db, user, organisation_id)
        stmt = (
            select(ProgressEntry, StudentProfile, ClassGroup)
            .join(StudentProfile, StudentProfile.id == ProgressEntry.student_id)
            .outerjoin(ClassGroup, ClassGroup.id == ProgressEntry.class_group_id)
            .where(ProgressEntry.organisation_id == org.id)
            .order_by(ProgressEntry.created_at.desc())
            .limit(limit)
        )
        if student_id is not None:
            stmt = stmt.where(ProgressEntry.student_id == student_id)
        rows = (await db.execute(stmt)).all()
        return [_progress_out(p, s.full_name, cg.name if cg else None) for p, s, cg in rows]

    @router.post("/progress", status_code=201)
    async def create_progress(
        payload: ProgressBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        student = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.id == payload.student_id,
                    StudentProfile.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        class_name = None
        if payload.class_group_id is not None:
            cg = (
                await db.execute(
                    select(ClassGroup).where(
                        ClassGroup.id == payload.class_group_id,
                        ClassGroup.organisation_id == org.id,
                    )
                )
            ).scalar_one_or_none()
            if cg is None:
                raise HTTPException(status_code=404, detail="Class not found")
            class_name = cg.name
        row = ProgressEntry(
            organisation_id=org.id,
            student_id=student.id,
            class_group_id=payload.class_group_id,
            title=payload.title.strip(),
            summary=payload.summary,
            score_label=payload.score_label,
            percent=payload.percent,
            published=payload.published,
            created_by_user_id=user.id,
        )
        db.add(row)
        if payload.published:
            if student.user_id:
                await _notify(db, student.user_id, "Progress update", payload.title, "progress")
            if student.guardian_email:
                parent = (
                    await db.execute(select(User).where(User.email == student.guardian_email.lower()))
                ).scalar_one_or_none()
                if parent:
                    await _notify(
                        db,
                        parent.id,
                        "Progress update",
                        f"{student.full_name} · {payload.title}",
                        "progress",
                    )
        await db.commit()
        await db.refresh(row)
        return _progress_out(row, student.full_name, class_name)

    @router.get("/progress/mine")
    async def my_progress(
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        student = await _student_profile_for_user(db, user)
        parent_ids = await _parent_student_ids(db, user)
        ids: list[int] = []
        if student:
            ids.append(student.id)
        ids.extend(parent_ids)
        ids = list(dict.fromkeys(ids))
        if not ids:
            return []
        rows = (
            await db.execute(
                select(ProgressEntry, StudentProfile, ClassGroup)
                .join(StudentProfile, StudentProfile.id == ProgressEntry.student_id)
                .outerjoin(ClassGroup, ClassGroup.id == ProgressEntry.class_group_id)
                .where(ProgressEntry.student_id.in_(ids), ProgressEntry.published.is_(True))
                .order_by(ProgressEntry.created_at.desc())
                .limit(limit)
            )
        ).all()
        return [_progress_out(p, s.full_name, cg.name if cg else None) for p, s, cg in rows]

    # ---------- Notifications ----------
    @router.get("/notifications")
    async def list_notifications(
        limit: int = Query(40, ge=1, le=100),
        unread_only: bool = False,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        stmt = (
            select(AppNotification)
            .where(AppNotification.user_id == user.id)
            .order_by(AppNotification.created_at.desc(), AppNotification.id.desc())
            .limit(limit)
        )
        if unread_only:
            stmt = stmt.where(AppNotification.read.is_(False))
        rows = (await db.execute(stmt)).scalars().all()
        return [_notif_out(n) for n in rows]

    @router.get("/notifications/inbox")
    async def notification_inbox(
        response: Response,
        limit: int = Query(40, ge=1, le=100),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        response.headers["Cache-Control"] = "private, no-store"
        unread = select(func.count()).select_from(AppNotification).where(
            AppNotification.user_id == user.id, AppNotification.read.is_(False)
        ).correlate(None).scalar_subquery()
        # A new arrival cannot land between a separate badge query and the list query.
        rows = (await db.execute(select(AppNotification, unread)
            .where(AppNotification.user_id == user.id)
            .order_by(AppNotification.created_at.desc(), AppNotification.id.desc())
            .limit(limit))).all()
        return {
            "items": [_notif_out(n) for n, _ in rows],
            "unread_count": int(rows[0][1]) if rows else 0,
        }

    @router.post("/notifications/{notification_id}/read")
    async def mark_notification_read(
        notification_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        n = (
            await db.execute(
                select(AppNotification).where(
                    AppNotification.id == notification_id,
                    AppNotification.user_id == user.id,
                )
            )
        ).scalar_one_or_none()
        if n is None:
            raise HTTPException(status_code=404, detail="Notification not found")
        n.read = True
        await db.commit()
        return _notif_out(n)

    @router.delete("/notifications/{notification_id}", status_code=204)
    async def delete_notification(
        notification_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        n = (
            await db.execute(
                select(AppNotification).where(
                    AppNotification.id == notification_id,
                    AppNotification.user_id == user.id,
                )
            )
        ).scalar_one_or_none()
        if n is None:
            raise HTTPException(status_code=404, detail="Notification not found")
        await db.delete(n)
        await db.commit()
        return Response(status_code=204)

    @router.post("/notifications/read-all")
    async def mark_all_read(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        result = await db.execute(update(AppNotification).where(
            AppNotification.user_id == user.id, AppNotification.read.is_(False)
        ).values(read=True))
        await db.commit()
        return {"ok": True, "updated": result.rowcount}

    @router.post("/notifications", status_code=201)
    async def create_notification_admin(
        payload: NotificationBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if user.global_role != GlobalRole.platform_admin and not any(
            m.role in STAFF_ROLES for m in (user.memberships or [])
        ):
            raise HTTPException(status_code=403, detail="Staff only")
        target = (
            await db.execute(select(User).where(User.id == payload.user_id))
        ).scalar_one_or_none()
        if target is None:
            raise HTTPException(status_code=404, detail="User not found")
        n = AppNotification(
            user_id=target.id,
            title=payload.title.strip(),
            body=payload.body,
            kind=payload.kind,
        )
        db.add(n)
        await db.commit()
        await db.refresh(n)
        return _notif_out(n)

    @router.post("/absence-note", status_code=201)
    async def student_absence_note(
        payload: AbsenceNoteBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Student or parent tells the class teacher / tutor they will be absent. Lands in Messages."""
        from app.models.ops import DirectMessage, TutorBooking, TutorOffering
        from app.models.tutor import TutorProfile

        reason = payload.reason.strip()
        title = payload.session_title.strip()
        recipient: User | None = None
        org_id: int | None = None
        child_name = user.full_name or "Student"
        if payload.class_group_id:
            profile = (
                await db.execute(select(StudentProfile).where(StudentProfile.user_id == user.id).limit(1))
            ).scalar_one_or_none()
            if profile is None and payload.student_id:
                # Parent acting for a linked child.
                profile = (
                    await db.execute(
                        select(StudentProfile).where(
                            StudentProfile.id == payload.student_id,
                            parent_owns_student_clause(user),
                        )
                    )
                ).scalar_one_or_none()
            if profile is None:
                raise HTTPException(status_code=403, detail="No student profile")
            child_name = profile.full_name or child_name
            enrolled = (
                await db.execute(
                    select(Enrollment.id).where(
                        Enrollment.student_id == profile.id,
                        Enrollment.class_group_id == payload.class_group_id,
                    )
                )
            ).scalar_one_or_none()
            if enrolled is None:
                raise HTTPException(status_code=403, detail="You are not in this class")
            group = await db.get(ClassGroup, payload.class_group_id)
            if group is None or group.teacher_user_id is None:
                raise HTTPException(status_code=404, detail="This class has no teacher to notify")
            recipient = await db.get(User, group.teacher_user_id)
            org_id = group.organisation_id
        elif payload.offering_id:
            offering = await db.get(TutorOffering, payload.offering_id)
            if offering is None:
                raise HTTPException(status_code=404, detail="Class not found")
            booked = (
                await db.execute(
                    select(TutorBooking.id).where(
                        TutorBooking.offering_id == offering.id,
                        func.lower(TutorBooking.parent_email) == (user.email or "").lower(),
                    )
                )
            ).scalar_one_or_none()
            if booked is None:
                raise HTTPException(status_code=403, detail="You are not booked on this class")
            tutor = await db.get(TutorProfile, offering.tutor_profile_id)
            if tutor is None:
                raise HTTPException(status_code=404, detail="This class has no tutor to notify")
            recipient = await db.get(User, tutor.user_id)
        else:
            raise HTTPException(status_code=400, detail="Choose a class")
        if recipient is None or not recipient.email:
            raise HTTPException(status_code=404, detail="This class has no teacher to notify")
        subject = f"Absence · {title}"[:255]
        body = f"{child_name} will be absent from {title}.\n\n{reason}"
        db.add(
            DirectMessage(
                organisation_id=org_id,
                sender_user_id=user.id,
                recipient_email=recipient.email.lower(),
                subject=subject,
                body=body,
                related_child=(child_name or "")[:200] or None,
            )
        )
        db.add(
            AppNotification(
                user_id=recipient.id,
                title=subject[:200],
                body=reason[:180],
                kind="school_message",
                read=False,
            )
        )
        await db.commit()
        return {"ok": True}


register_module(
    ModuleSpec(
        code="learning",
        name="Learning",
        description="Homework, progress reports, and in-app notifications",
        default_enabled=True,
        register=register,
    )
)
