"""School home (setup checklist + needs attention) and student ↔ parent ↔ class linking."""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.core.management_access import require_student_capacity, student_capacity
from app.db.session import get_db
from app.models import (
    AcademicSemester,
    AttendanceSession,
    ClassGroup,
    DirectMessage,
    Enrollment,
    FeeInvoice,
    Membership,
    MembershipRole,
    ParentInvite,
    SchoolEnrolRequest,
    StudentProfile,
    User,
)
from app.modules.school_tools.common import (
    STAFF_ROLES,
    Ctx,
    active_enrollments,
    current_year,
    invite_parent,
    money,
    move_to_class,
    semesters_for_org,
    staff_ctx,
    users_by_email,
)
from app.modules.school_tools.models import GradeAssessment, TimetableSlot


def _clean_email(v: str | None) -> str | None:
    v = (v or "").strip().lower()
    return v or None


def _split_name(full: str) -> tuple[str, str]:
    parts = full.strip().split()
    if not parts:
        return "", ""
    return parts[0], " ".join(parts[1:])


async def office_emails(db: AsyncSession, ctx: Ctx) -> tuple[set[int], set[str]]:
    rows = (
        await db.execute(
            select(User.id, User.email)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.organisation_id == ctx.org.id, Membership.role.in_(list(STAFF_ROLES)))
        )
    ).all()
    ids = {r[0] for r in rows}
    emails = {(r[1] or "").lower() for r in rows}
    if ctx.org.email:
        emails.add(ctx.org.email.strip().lower())
    return ids, emails


async def _parent_status_map(db: AsyncSession, org_id: int, emails: set[str]) -> dict[str, dict[str, Any]]:
    users = await users_by_email(db, emails)
    member_ids = set(
        (
            await db.execute(
                select(Membership.user_id).where(
                    Membership.organisation_id == org_id, Membership.role == MembershipRole.parent
                )
            )
        ).scalars().all()
    )
    invites = {
        (i.email or "").lower(): i
        for i in (
            await db.execute(
                select(ParentInvite).where(ParentInvite.organisation_id == org_id, ParentInvite.status == "pending")
            )
        ).scalars().all()
    }
    out: dict[str, dict[str, Any]] = {}
    for e in emails:
        u = users.get(e)
        if u is not None:
            status = "member" if u.id in member_ids else "account"
            out[e] = {"status": status, "user_id": u.id, "name": u.full_name}
        elif e in invites:
            out[e] = {"status": "invited", "invite_code": invites[e].short_code, "invited_at": invites[e].created_at.isoformat() if invites[e].created_at else None}
        else:
            out[e] = {"status": "none"}
    return out


class LinkBody(BaseModel):
    guardian_name: str | None = Field(default=None, max_length=200)
    guardian_email: str | None = Field(default=None, max_length=255)
    guardian_phone: str | None = Field(default=None, max_length=64)
    class_id: int | None = None
    year_label: str | None = Field(default=None, max_length=64)


class BulkAssignBody(BaseModel):
    student_ids: list[int] = Field(min_length=1, max_length=500)
    class_id: int | None = None


class BulkInviteBody(BaseModel):
    student_ids: list[int] = Field(min_length=1, max_length=500)


class ImportRow(BaseModel):
    full_name: str | None = Field(default=None, max_length=200)
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    year_label: str | None = Field(default=None, max_length=64)
    class_name: str | None = Field(default=None, max_length=120)
    guardian_name: str | None = Field(default=None, max_length=200)
    guardian_email: str | None = Field(default=None, max_length=255)
    guardian_phone: str | None = Field(default=None, max_length=64)
    date_of_birth: str | None = Field(default=None, max_length=20)


class ImportBody(BaseModel):
    rows: list[ImportRow] = Field(min_length=1, max_length=1000)
    create_missing_classes: bool = True
    send_invites: bool = False
    allow_partial: bool = False


class EnquiryToStudentBody(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(default="", max_length=100)
    year_label: str | None = Field(default=None, max_length=64)
    class_id: int | None = None
    guardian_name: str | None = Field(default=None, max_length=200)
    guardian_email: str | None = Field(default=None, max_length=255)
    guardian_phone: str | None = Field(default=None, max_length=64)
    send_invite: bool = True


def register_people(router: APIRouter) -> None:
    @router.get("/home")
    async def school_home(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user)
        org = ctx.org
        today = date.today()

        year = await current_year(db, org.id)
        sem_count = 0
        current_sem = None
        if year is not None:
            sems = (
                await db.execute(select(AcademicSemester).where(AcademicSemester.academic_year_id == year.id).order_by(AcademicSemester.sort_order))
            ).scalars().all()
            sem_count = len(sems)
            current_sem = next((s for s in sems if s.start_date and s.end_date and s.start_date <= today <= s.end_date), None)

        classes = (
            await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == org.id, ClassGroup.status == "Active"))
        ).scalars().all()
        class_ids = [c.id for c in classes]
        no_teacher = [c for c in classes if not c.teacher_user_id and not (c.teacher_name or "").strip()]

        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id, StudentProfile.status == "Active"))
        ).scalars().all()
        enrolled = await active_enrollments(db, org.id)
        no_class = [s for s in students if s.id not in enrolled]
        no_parent = [s for s in students if not _clean_email(s.guardian_email)]
        emails = {e for e in (_clean_email(s.guardian_email) for s in students) if e}
        pmap = await _parent_status_map(db, org.id, emails)
        parents_on_app = sum(1 for e in emails if pmap[e]["status"] in ("member", "account"))
        parents_invited = sum(1 for e in emails if pmap[e]["status"] == "invited")
        parents_not_invited = sum(1 for e in emails if pmap[e]["status"] == "none")

        staff_count = (
            await db.execute(
                select(func.count(Membership.id)).where(Membership.organisation_id == org.id, Membership.role.in_(list(STAFF_ROLES)))
            )
        ).scalar_one()
        teacher_count = (
            await db.execute(
                select(func.count(Membership.id)).where(
                    Membership.organisation_id == org.id, Membership.role.in_([MembershipRole.teacher, MembershipRole.assistant])
                )
            )
        ).scalar_one()

        invoices = (await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org.id))).scalars().all()
        overdue = [i for i in invoices if i.status in ("Due", "Overdue") and i.due_on and i.due_on < today]
        due = [i for i in invoices if i.status in ("Due", "Overdue", "Awaiting wire")]

        def _net(i: FeeInvoice) -> float:
            return max(0.0, float(i.amount_gbp or 0) - float(i.discount_amount or 0))

        sessions_total = 0
        missing_today: list[ClassGroup] = []
        if class_ids:
            sessions_total = (
                await db.execute(select(func.count(AttendanceSession.id)).where(AttendanceSession.class_group_id.in_(class_ids)))
            ).scalar_one()
            taken_today = set(
                (
                    await db.execute(
                        select(AttendanceSession.class_group_id).where(
                            AttendanceSession.class_group_id.in_(class_ids), AttendanceSession.session_date == today
                        )
                    )
                ).scalars().all()
            )
            slots = (
                await db.execute(select(TimetableSlot.class_group_id, TimetableSlot.weekday).where(TimetableSlot.organisation_id == org.id))
            ).all()
            by_class: dict[int, set[int]] = {}
            for cid, wd in slots:
                by_class.setdefault(cid, set()).add(wd)
            wd_today = today.weekday()
            for c in classes:
                days = by_class.get(c.id)
                meets_today = (wd_today in days) if days else wd_today < 5
                if meets_today and c.id not in taken_today:
                    missing_today.append(c)

        slots_total = (
            await db.execute(select(func.count(TimetableSlot.id)).where(TimetableSlot.organisation_id == org.id))
        ).scalar_one()
        assessments_total = (
            await db.execute(select(func.count(GradeAssessment.id)).where(GradeAssessment.organisation_id == org.id))
        ).scalar_one()

        staff_ids, office = await office_emails(db, ctx)
        unread = 0
        if office:
            unread = (
                await db.execute(
                    select(func.count(DirectMessage.id)).where(
                        func.lower(DirectMessage.recipient_email).in_(list(office)),
                        DirectMessage.is_read.is_(False),
                        DirectMessage.sender_user_id.notin_(list(staff_ids) or [0]),
                    )
                )
            ).scalar_one()

        awaiting_conf = 0
        try:
            from app.modules.tutor_tools import MessageConfirmation

            if staff_ids:
                awaiting_conf = (
                    await db.execute(
                        select(func.count(MessageConfirmation.id))
                        .join(DirectMessage, DirectMessage.id == MessageConfirmation.message_id)
                        .where(DirectMessage.sender_user_id.in_(list(staff_ids)), MessageConfirmation.confirmed_at.is_(None))
                    )
                ).scalar_one()
        except Exception:  # noqa: BLE001
            awaiting_conf = 0

        pending_regs = 0
        try:
            from app.modules.family_tools import ActivityRegistration, SchoolActivity

            pending_regs = (
                await db.execute(
                    select(func.count(ActivityRegistration.id))
                    .join(SchoolActivity, SchoolActivity.id == ActivityRegistration.activity_id)
                    .where(SchoolActivity.organisation_id == org.id, ActivityRegistration.status == "Pending")
                )
            ).scalar_one()
        except Exception:  # noqa: BLE001
            pending_regs = 0

        new_enquiries = (
            await db.execute(
                select(func.count(SchoolEnrolRequest.id)).where(
                    SchoolEnrolRequest.organisation_id == org.id, SchoolEnrolRequest.status == "new"
                )
            )
        ).scalar_one()

        profile_fields = {
            "email": bool(org.email),
            "phone": bool(org.phone),
            "address": bool(org.address),
            "logo": bool(org.logo_url),
            "description": bool((org.description or "").strip()),
        }

        setup = [
            {"key": "profile", "done": all(profile_fields.values()), "page": "settings", "missing": [k for k, v in profile_fields.items() if not v]},
            {"key": "year", "done": year is not None and sem_count > 0, "page": "classes", "count": sem_count},
            {"key": "staff", "done": teacher_count > 0, "page": "staff", "count": teacher_count},
            {"key": "classes", "done": len(classes) > 0 and not no_teacher, "page": "classes", "count": len(classes), "pending": len(no_teacher)},
            {"key": "students", "done": len(students) > 0, "page": "linking", "count": len(students)},
            {"key": "class_assign", "done": len(students) > 0 and not no_class, "page": "linking", "pending": len(no_class)},
            {"key": "parents", "done": len(students) > 0 and not no_parent, "page": "linking", "pending": len(no_parent)},
            {"key": "parent_app", "done": len(emails) > 0 and parents_not_invited == 0, "page": "linking", "count": parents_on_app, "pending": parents_not_invited},
            {"key": "timetable", "done": slots_total > 0, "page": "timetable", "count": slots_total},
            {"key": "fees", "done": len(invoices) > 0, "page": "finance", "count": len(invoices)},
            {"key": "attendance", "done": sessions_total > 0, "page": "attendance", "count": sessions_total},
            {"key": "grades", "done": assessments_total > 0, "page": "grades", "count": assessments_total},
        ]

        attention: list[dict[str, Any]] = []

        def _add(key: str, count: int, page: str, tone: str, **extra: Any) -> None:
            if count:
                attention.append({"key": key, "count": count, "page": page, "tone": tone, **extra})

        _add("overdue", len(overdue), "finance", "rose", amount_label=money(org, sum(_net(i) for i in overdue)))
        _add("attendance_today", len(missing_today), "attendance", "amber", names=[c.name for c in missing_today[:6]])
        _add("unread", unread, "messages", "blue")
        _add("enquiries", new_enquiries, "linking", "violet")
        _add("registrations", pending_regs, "activities", "teal")
        _add("no_class", len(no_class), "linking", "amber", names=[s.full_name for s in no_class[:6]])
        _add("no_parent", len(no_parent), "linking", "rose", names=[s.full_name for s in no_parent[:6]])
        _add("not_invited", parents_not_invited, "linking", "slate")
        _add("confirmations", awaiting_conf, "messages", "slate")
        _add("no_teacher", len(no_teacher), "classes", "amber", names=[c.name for c in no_teacher[:6]])

        role = next((r.value for r in (MembershipRole.school_admin, MembershipRole.school_manager, MembershipRole.accountant, MembershipRole.teacher, MembershipRole.assistant) if r in ctx.roles), None)
        return {
            "org": {"id": org.id, "name": org.name, "name_ar": getattr(org, "name_ar", None), "logo_url": org.logo_url, "slug": org.slug},
            "role": role,
            "year": {"id": year.id, "label": year.label} if year else None,
            "semester": {"id": current_sem.id, "name": current_sem.name} if current_sem else None,
            "counts": {
                "students": len(students),
                "classes": len(classes),
                "staff": staff_count,
                "teachers": teacher_count,
                "parents_on_app": parents_on_app,
                "parents_invited": parents_invited,
                "parent_emails": len(emails),
                "invoices": len(invoices),
                "open_invoices": len(due),
            },
            "money": {
                "due_label": money(org, sum(_net(i) for i in due)),
                "overdue_label": money(org, sum(_net(i) for i in overdue)),
                "paid_label": money(org, sum(_net(i) - float(i.refund_amount or 0) for i in invoices if i.status == "Paid")),
            },
            "setup": setup,
            "setup_done": sum(1 for s in setup if s["done"]),
            "attention": attention,
        }

    @router.get("/roster")
    async def roster(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_scope("students")
        org = ctx.org
        classes = (
            await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == org.id).order_by(ClassGroup.name))
        ).scalars().all()
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id).order_by(StudentProfile.full_name))
        ).scalars().all()
        enrolled = await active_enrollments(db, org.id)
        if ctx.class_ids is not None:
            students = [s for s in students if s.id in enrolled and enrolled[s.id].id in ctx.class_ids]
            classes = [c for c in classes if c.id in ctx.class_ids]
        counts: dict[int, int] = {}
        for c in enrolled.values():
            counts[c.id] = counts.get(c.id, 0) + 1
        emails = {e for e in (_clean_email(s.guardian_email) for s in students) if e}
        pmap = await _parent_status_map(db, org.id, emails)
        siblings: dict[str, list[str]] = {}
        for s in students:
            e = _clean_email(s.guardian_email)
            if e:
                siblings.setdefault(e, []).append(s.full_name)
        out = []
        for s in students:
            c = enrolled.get(s.id)
            e = _clean_email(s.guardian_email)
            ps = pmap.get(e, {"status": "no_email"}) if e else {"status": "no_email"}
            out.append(
                {
                    "id": s.id,
                    "full_name": s.full_name,
                    "first_name": s.first_name,
                    "last_name": s.last_name,
                    "year_label": s.year_label,
                    "status": s.status,
                    "photo_url": s.photo_url,
                    "class_id": c.id if c else None,
                    "class_name": c.name if c else None,
                    "guardian_name": s.guardian_name,
                    "guardian_email": e,
                    "guardian_phone": s.guardian_phone,
                    "parent_status": ps["status"],
                    "parent_user_name": ps.get("name"),
                    "invite_code": ps.get("invite_code"),
                    "siblings": [n for n in siblings.get(e, []) if n != s.full_name] if e else [],
                }
            )
        return {
            "can_manage": ctx.manager,
            "classes": [
                {
                    "id": c.id,
                    "name": c.name,
                    "year_label": c.year_label,
                    "teacher_name": c.teacher_name,
                    "capacity": c.capacity,
                    "status": c.status,
                    "student_count": counts.get(c.id, 0),
                }
                for c in classes
            ],
            "students": out,
            "summary": {
                "students": len(out),
                "no_class": sum(1 for r in out if not r["class_id"]),
                "no_email": sum(1 for r in out if r["parent_status"] == "no_email"),
                "on_app": sum(1 for r in out if r["parent_status"] in ("member", "account")),
                "invited": sum(1 for r in out if r["parent_status"] == "invited"),
                "not_invited": sum(1 for r in out if r["parent_status"] == "none"),
            },
        }

    async def _student(db: AsyncSession, ctx: Ctx, student_id: int) -> StudentProfile:
        s = await db.get(StudentProfile, student_id)
        if s is None or s.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Student not found")
        return s

    @router.patch("/students/{student_id}/link")
    async def link_student(
        student_id: int, body: LinkBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        s = await _student(db, ctx, student_id)
        data = body.model_dump(exclude_unset=True)
        if "guardian_email" in data:
            e = _clean_email(data["guardian_email"])
            if e and ("@" not in e or "." not in e.split("@")[-1]):
                raise HTTPException(status_code=400, detail="Parent email looks wrong")
            s.guardian_email = e
            from app.services.family import attach_parent_by_guardian_email

            await attach_parent_by_guardian_email(db, s)
        if "guardian_name" in data:
            s.guardian_name = (data["guardian_name"] or "").strip() or None
        if "guardian_phone" in data:
            s.guardian_phone = (data["guardian_phone"] or "").strip() or None
        if "year_label" in data:
            s.year_label = (data["year_label"] or "").strip() or None
        cls = None
        if "class_id" in data:
            cls = await move_to_class(db, s, data["class_id"] or None, ctx.org.id)
        await db.commit()
        return {"ok": True, "id": s.id, "class_id": cls.id if cls else None}

    @router.post("/students/bulk-assign")
    async def bulk_assign(body: BulkAssignBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        rows = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.organisation_id == ctx.org.id, StudentProfile.id.in_(body.student_ids))
            )
        ).scalars().all()
        for s in rows:
            await move_to_class(db, s, body.class_id, ctx.org.id)
        await db.commit()
        return {"ok": True, "updated": len(rows)}

    @router.post("/students/bulk-invite")
    async def bulk_invite(body: BulkInviteBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        rows = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.organisation_id == ctx.org.id, StudentProfile.id.in_(body.student_ids))
            )
        ).scalars().all()
        by_email: dict[str, list[StudentProfile]] = {}
        skipped = []
        for s in rows:
            e = _clean_email(s.guardian_email)
            if not e:
                skipped.append({"id": s.id, "name": s.full_name, "reason": "no_email"})
                continue
            by_email.setdefault(e, []).append(s)
        results = []
        for e, kids in by_email.items():
            r = await invite_parent(
                db,
                org=ctx.org,
                email=e,
                parent_name=next((k.guardian_name for k in kids if k.guardian_name), None),
                child_names=[k.first_name or k.full_name for k in kids],
                invited_by=user.email,
            )
            results.append(r)
        await db.commit()
        return {
            "ok": True,
            "linked": sum(1 for r in results if r["status"] == "linked"),
            "invited": sum(1 for r in results if r["status"] == "invited"),
            "results": results,
            "skipped": skipped,
        }

    @router.post("/students/import-preview")
    async def import_students_preview(
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from io import BytesIO

        from openpyxl import load_workbook

        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        raw = await file.read()
        name = (file.filename or "").lower()
        rows: list[dict[str, str]] = []
        if name.endswith(".xlsx") or name.endswith(".xlsm"):
            wb = load_workbook(BytesIO(raw), read_only=True, data_only=True)
            sheet = wb.active
            grid = [[("" if cell is None else str(cell)).strip() for cell in row] for row in sheet.iter_rows(values_only=True)]
        else:
            import csv
            from io import StringIO

            text = raw.decode("utf-8-sig", errors="replace")
            dialect = csv.excel_tab if name.endswith(".tsv") else csv.excel
            grid = [[(cell or "").strip() for cell in row] for row in csv.reader(StringIO(text), dialect) if any((cell or "").strip() for cell in row)]
        if len(grid) < 2:
            raise HTTPException(status_code=400, detail="The file needs a header row and at least one student")
        header = [h.strip().lower() for h in grid[0]]
        aliases = {
            "first_name": {"first_name", "first name", "firstname", "الاسم"},
            "last_name": {"last_name", "last name", "lastname", "اللقب"},
            "full_name": {"full_name", "full name", "name", "student", "الاسم الكامل"},
            "year_label": {"year_label", "year", "السنة"},
            "class_name": {"class_name", "class", "الصف"},
            "guardian_name": {"guardian_name", "parent", "parent name", "ولي الأمر"},
            "guardian_email": {"guardian_email", "email", "parent email", "البريد"},
            "guardian_phone": {"guardian_phone", "phone", "الهاتف"},
            "date_of_birth": {"date_of_birth", "dob", "birth", "تاريخ الميلاد"},
        }
        mapping = []
        for col in header:
            mapping.append(next((key for key, names in aliases.items() if col in names or col == key), None))
        for raw_row in grid[1:]:
            item: dict[str, str] = {}
            for idx, key in enumerate(mapping):
                if key and idx < len(raw_row) and raw_row[idx]:
                    item[key] = raw_row[idx]
            if item.get("full_name") or item.get("first_name") or item.get("last_name"):
                rows.append(item)
        cap = await student_capacity(db, ctx.org)
        return {
            "rows": rows,
            "count": len(rows),
            "capacity": cap,
            "would_exceed": cap["limit"] is not None and cap["used"] + len(rows) > cap["limit"],
        }

    @router.post("/students/import")
    async def import_students(body: ImportBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        org = ctx.org
        existing = (await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id))).scalars().all()
        seen = {((s.full_name or "").strip().lower(), _clean_email(s.guardian_email) or "") for s in existing}
        classes = {
            c.name.strip().lower(): c
            for c in (await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == org.id))).scalars().all()
        }
        year = await current_year(db, org.id)
        cap = await student_capacity(db, org)
        incoming = len(body.rows)
        if (
            not body.allow_partial
            and cap["limit"] is not None
            and cap["used"] + incoming > cap["limit"]
        ):
            raise HTTPException(
                status_code=403,
                detail={"code": "student_cap_reached", "used": cap["used"], "limit": cap["limit"]},
            )
        created: list[StudentProfile] = []
        skipped: list[dict[str, Any]] = []
        errors: list[dict[str, Any]] = []
        classes_created: list[str] = []
        for idx, row in enumerate(body.rows, start=1):
            first = (row.first_name or "").strip()
            last = (row.last_name or "").strip()
            full = (row.full_name or "").strip() or f"{first} {last}".strip()
            if not full:
                errors.append({"row": idx, "reason": "missing_name"})
                continue
            if not first:
                first, last2 = _split_name(full)
                last = last or last2
            email = _clean_email(row.guardian_email)
            if email and ("@" not in email or "." not in email.split("@")[-1]):
                errors.append({"row": idx, "name": full, "reason": "bad_email"})
                continue
            key = (full.lower(), email or "")
            if key in seen:
                skipped.append({"row": idx, "name": full, "reason": "duplicate"})
                continue
            seen.add(key)
            dob = None
            if row.date_of_birth:
                raw = row.date_of_birth.strip()
                for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
                    try:
                        dob = datetime.strptime(raw, fmt).date()
                        break
                    except ValueError:
                        continue
            if cap["limit"] is not None and cap["used"] + len(created) >= cap["limit"]:
                skipped.append({"row": idx, "name": full, "reason": "student_limit"})
                continue
            s = StudentProfile(
                organisation_id=org.id,
                full_name=full,
                first_name=first or None,
                last_name=last or None,
                year_label=(row.year_label or "").strip() or None,
                guardian_name=(row.guardian_name or "").strip() or None,
                guardian_email=email,
                guardian_phone=(row.guardian_phone or "").strip() or None,
                date_of_birth=dob,
                status="Active",
            )
            db.add(s)
            await db.flush()
            cname = (row.class_name or "").strip()
            if cname:
                cls = classes.get(cname.lower())
                if cls is None and body.create_missing_classes:
                    cls = ClassGroup(
                        organisation_id=org.id,
                        name=cname,
                        year_label=s.year_label,
                        academic_year_id=year.id if year else None,
                        status="Active",
                    )
                    db.add(cls)
                    await db.flush()
                    classes[cname.lower()] = cls
                    classes_created.append(cname)
                if cls is not None:
                    db.add(Enrollment(class_group_id=cls.id, student_id=s.id, status="Active"))
            created.append(s)
        invites = 0
        if body.send_invites:
            by_email: dict[str, list[StudentProfile]] = {}
            for s in created:
                if s.guardian_email:
                    by_email.setdefault(s.guardian_email, []).append(s)
            for e, kids in by_email.items():
                await invite_parent(
                    db,
                    org=org,
                    email=e,
                    parent_name=kids[0].guardian_name,
                    child_names=[k.first_name or k.full_name for k in kids],
                    invited_by=user.email,
                )
                invites += 1
        await db.commit()
        return {
            "ok": True,
            "created": len(created),
            "skipped": skipped,
            "errors": errors,
            "classes_created": classes_created,
            "invites_sent": invites,
        }

    @router.get("/enquiries")
    async def enquiries(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
        ctx = await staff_ctx(db, user, module=None)
        ctx.require_manager()
        rows = (
            await db.execute(
                select(SchoolEnrolRequest)
                .where(SchoolEnrolRequest.organisation_id == ctx.org.id)
                .order_by(SchoolEnrolRequest.created_at.desc())
                .limit(200)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "name": r.requester_name,
                "email": r.requester_email,
                "mobile": r.requester_mobile,
                "preferred_contact": r.preferred_contact,
                "status": r.status,
                "note": r.note,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    @router.post("/enquiries/{enquiry_id}/to-student")
    async def enquiry_to_student(
        enquiry_id: int, body: EnquiryToStudentBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user)
        ctx.require_manager()
        enq = await db.get(SchoolEnrolRequest, enquiry_id)
        if enq is None or enq.organisation_id != ctx.org.id:
            raise HTTPException(status_code=404, detail="Enquiry not found")
        email = _clean_email(body.guardian_email) or _clean_email(enq.requester_email)
        await require_student_capacity(db, ctx.org)
        s = StudentProfile(
            organisation_id=ctx.org.id,
            full_name=f"{body.first_name.strip()} {body.last_name.strip()}".strip(),
            first_name=body.first_name.strip(),
            last_name=body.last_name.strip() or None,
            year_label=(body.year_label or "").strip() or None,
            guardian_name=(body.guardian_name or enq.requester_name or "").strip() or None,
            guardian_email=email,
            guardian_phone=(body.guardian_phone or enq.requester_mobile or "").strip() or None,
            status="Active",
        )
        db.add(s)
        await db.flush()
        if body.class_id:
            await move_to_class(db, s, body.class_id, ctx.org.id)
        invite = None
        if body.send_invite and email:
            invite = await invite_parent(
                db, org=ctx.org, email=email, parent_name=s.guardian_name, child_names=[s.first_name or s.full_name], invited_by=user.email
            )
        enq.status = "done"
        enq.resolved_at = datetime.now(timezone.utc)
        enq.note = ((enq.note or "") + f"\nEnrolled as student #{s.id} ({s.full_name}).").strip()
        await db.commit()
        return {"ok": True, "student_id": s.id, "invite": invite}
