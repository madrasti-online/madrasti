import json
import secrets
import string
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.management_access import (
    LOCKED_DETAIL,
    management_open,
    require_school_operations,
    require_student_capacity,
)
from app.core.security import hash_password, verify_password
from app.db.session import get_db

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads"
_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
from app.models import (
    AcademicSemester,
    AcademicYear,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    Enrollment,
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    ParentInvite,
    SchoolHoliday,
    StudentInvite,
    StudentProfile,
    TeacherInvite,
    TutorProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.email_catalog import send_template
from app.services.school_session_access import active_roster

_CODE_ALPHABET = string.ascii_uppercase + string.digits

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.accountant,
    MembershipRole.assistant,
}


class ClassBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    year_label: str | None = Field(default=None, max_length=64)
    academic_year_id: int | None = None
    description: str | None = Field(default=None, max_length=2000)
    teacher_name: str | None = Field(default=None, max_length=200)
    teacher_user_id: int | None = None
    assistant_name: str | None = Field(default=None, max_length=200)
    assistant_user_id: int | None = None
    room: str | None = Field(default=None, max_length=64)
    capacity: int | None = Field(default=None, ge=1, le=500)
    start_date: date | None = None
    end_date: date | None = None
    semester_fees: list[float] | None = None
    status: str = Field(default="Active", max_length=32)


class ClassPatchBody(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    year_label: str | None = Field(default=None, max_length=64)
    academic_year_id: int | None = None
    description: str | None = Field(default=None, max_length=2000)
    teacher_name: str | None = Field(default=None, max_length=200)
    teacher_user_id: int | None = None
    assistant_name: str | None = Field(default=None, max_length=200)
    assistant_user_id: int | None = None
    room: str | None = Field(default=None, max_length=64)
    capacity: int | None = Field(default=None, ge=1, le=500)
    start_date: date | None = None
    end_date: date | None = None
    semester_fees: list[float] | None = None
    status: str | None = Field(default=None, max_length=32)


class AcademicYearBody(BaseModel):
    code: str = Field(min_length=2, max_length=16)
    label: str | None = Field(default=None, max_length=64)
    start_date: date | None = None
    end_date: date | None = None
    is_current: bool = False
    status: str = Field(default="Active", max_length=32)
    with_default_semesters: bool = True


class AcademicYearPatchBody(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=16)
    label: str | None = Field(default=None, max_length=64)
    start_date: date | None = None
    end_date: date | None = None
    is_current: bool | None = None
    status: str | None = Field(default=None, max_length=32)


class SemesterBody(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    start_date: date | None = None
    end_date: date | None = None
    sort_order: int = Field(default=1, ge=1, le=20)


class SemesterPatchBody(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=64)
    start_date: date | None = None
    end_date: date | None = None
    sort_order: int | None = Field(default=None, ge=1, le=20)


class HolidayBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    start_date: date
    end_date: date
    notes: str | None = Field(default=None, max_length=255)


class HolidayPatchBody(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    start_date: date | None = None
    end_date: date | None = None
    notes: str | None = Field(default=None, max_length=255)


class TeacherInviteBody(BaseModel):
    email: EmailStr
    teacher_name: str | None = Field(default=None, max_length=200)
    role: str = Field(default="teacher", max_length=32)  # teacher | assistant | ...
    message: str | None = None
    send_email: bool = True
    expires_days: int = Field(default=30, ge=1, le=90)


class AcceptTeacherInviteBody(BaseModel):
    token: str | None = None
    code: str | None = None
    full_name: str = Field(min_length=1, max_length=200)
    # Required for new accounts; ignored when linking an existing login.
    password: str | None = Field(default=None, max_length=128)


class StudentBody(BaseModel):
    full_name: str | None = Field(default=None, max_length=200)
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    address: str | None = Field(default=None, max_length=500)
    country: str | None = Field(default=None, max_length=64)
    year_label: str | None = Field(default=None, max_length=64)
    guardian_name: str | None = Field(default=None, max_length=200)
    guardian_email: str | None = Field(default=None, max_length=255)
    guardian_phone: str | None = Field(default=None, max_length=64)
    status: str = Field(default="Active", max_length=32)
    notes: str | None = None
    class_group_id: int | None = None
    date_of_birth: str | None = None  # YYYY-MM-DD
    photo_url: str | None = None
    send_join_qr: bool = False


class StudentSendJoinBody(BaseModel):
    message: str | None = None
    send_email: bool = True


class EnrollBody(BaseModel):
    student_id: int
    status: str = Field(default="Active", max_length=32)


class MarkItem(BaseModel):
    student_id: int
    status: Literal["present", "absent", "late"] = "present"
    note: str | None = Field(default=None, max_length=255)


class TakeAttendanceBody(BaseModel):
    class_group_id: int
    session_date: date | None = None
    marks: list[MarkItem] = Field(default_factory=list)
    taken_by: str | None = None


class ParentInviteBody(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    parent_name: str | None = Field(default=None, max_length=200)
    message: str | None = None
    send_email: bool = True
    expires_days: int = Field(default=30, ge=1, le=90)


class AcceptParentInviteBody(BaseModel):
    token: str | None = None
    code: str | None = None
    full_name: str = Field(min_length=1, max_length=200)
    # Required for new accounts; ignored when linking an existing login.
    password: str | None = Field(default=None, max_length=128)


class StudentInviteBody(BaseModel):
    student_id: int
    email: EmailStr
    student_name: str | None = Field(default=None, max_length=200)
    message: str | None = None
    send_email: bool = True
    expires_days: int = Field(default=30, ge=1, le=90)


class AcceptStudentInviteBody(BaseModel):
    token: str | None = None
    code: str | None = None
    full_name: str = Field(min_length=1, max_length=200)
    # Required when creating a new user; ignored when linking an existing account.
    password: str | None = Field(default=None, max_length=128)


class ParentMintStudentLoginBody(BaseModel):
    email: EmailStr
    message: str | None = None
    send_email: bool = True
    expires_days: int = Field(default=30, ge=1, le=90)


class JoinByCodeBody(BaseModel):
    code: str = Field(min_length=4, max_length=16)
    link_password: str | None = Field(default=None, max_length=128)
    student_ids: list[int] | None = None


class SetLinkPasswordBody(BaseModel):
    password: str = Field(min_length=4, max_length=128)
    organisation_id: int | None = None


async def _org_for_user(
    db: AsyncSession,
    user: User,
    organisation_id: int | None,
    *,
    scope: str | None = "students",
    class_id: int | None = None,
    feature: str = "classes",
) -> Organisation:
    from app.services.assistant_access import require_assistant_scope
    from app.services.staff_org import resolve_staff_organisation_id

    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required for admin")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == organisation_id))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org

    oid = resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    await require_school_operations(db, org)
    from app.services.school_modules import require_school_feature

    await require_school_feature(db, org, feature)
    if scope:
        await require_assistant_scope(db, user, org.id, scope, class_id=class_id)
    return org


def _parse_semester_fees(raw: str | None) -> list[float]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except Exception:
        return []
    if not isinstance(data, list):
        return []
    out: list[float] = []
    for item in data:
        try:
            out.append(round(float(item), 2))
        except (TypeError, ValueError):
            out.append(0.0)
    return out


def _dump_semester_fees(fees: list[float] | None) -> str | None:
    if fees is None:
        return None
    cleaned: list[float] = []
    for item in fees[:20]:
        try:
            val = float(item)
        except (TypeError, ValueError):
            val = 0.0
        if val < 0:
            raise HTTPException(status_code=400, detail="Semester fees cannot be negative")
        cleaned.append(round(val, 2))
    return json.dumps(cleaned)


def _class_out(c: ClassGroup, student_count: int = 0) -> dict:
    fees = _parse_semester_fees(getattr(c, "semester_fees_json", None))
    return {
        "id": c.id,
        "organisation_id": c.organisation_id,
        "academic_year_id": getattr(c, "academic_year_id", None),
        "name": c.name,
        "year_label": c.year_label,
        "description": getattr(c, "description", None),
        "teacher_name": c.teacher_name,
        "teacher_user_id": c.teacher_user_id,
        "assistant_name": getattr(c, "assistant_name", None),
        "assistant_user_id": getattr(c, "assistant_user_id", None),
        "room": c.room,
        "capacity": c.capacity,
        "start_date": c.start_date.isoformat() if getattr(c, "start_date", None) else None,
        "end_date": c.end_date.isoformat() if getattr(c, "end_date", None) else None,
        "semester_fees": fees,
        "semester_count": len(fees),
        "status": c.status,
        "student_count": student_count,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def _parse_date(value: date | str | None) -> date | None:
    if value is None or value == "":
        return None
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def _semester_out(s: AcademicSemester) -> dict:
    return {
        "id": s.id,
        "academic_year_id": s.academic_year_id,
        "name": s.name,
        "start_date": s.start_date.isoformat() if s.start_date else None,
        "end_date": s.end_date.isoformat() if s.end_date else None,
        "sort_order": s.sort_order,
    }


def _holiday_out(h: SchoolHoliday) -> dict:
    return {
        "id": h.id,
        "organisation_id": h.organisation_id,
        "academic_year_id": h.academic_year_id,
        "name": h.name,
        "start_date": h.start_date.isoformat() if h.start_date else None,
        "end_date": h.end_date.isoformat() if h.end_date else None,
        "notes": h.notes,
    }


def _year_out(
    y: AcademicYear,
    semesters: list[AcademicSemester] | None = None,
    holidays: list[SchoolHoliday] | None = None,
) -> dict:
    return {
        "id": y.id,
        "organisation_id": y.organisation_id,
        "code": y.code,
        "label": y.label,
        "start_date": y.start_date.isoformat() if y.start_date else None,
        "end_date": y.end_date.isoformat() if y.end_date else None,
        "is_current": bool(y.is_current),
        "status": y.status,
        "semesters": [_semester_out(s) for s in (semesters or [])],
        "holidays": [_holiday_out(h) for h in (holidays or [])],
        "created_at": y.created_at.isoformat() if y.created_at else None,
    }


def _default_year_dates(code: str) -> tuple[date, date, list[tuple[str, date, date]]]:
    """UK-style Sep–Jul year with 3 semesters from a start year code like 2025 or 2025/26."""
    digits = "".join(ch for ch in code if ch.isdigit())
    start_year = int(digits[:4]) if len(digits) >= 4 else date.today().year
    if date.today().month < 8 and len(digits) < 4:
        start_year = date.today().year - 1
    y_start = date(start_year, 9, 1)
    y_end = date(start_year + 1, 7, 31)
    semesters = [
        ("Semester 1", date(start_year, 9, 1), date(start_year, 12, 19)),
        ("Semester 2", date(start_year + 1, 1, 5), date(start_year + 1, 3, 27)),
        ("Semester 3", date(start_year + 1, 4, 14), date(start_year + 1, 7, 17)),
    ]
    return y_start, y_end, semesters


def _default_holidays(start_year: int) -> list[tuple[str, date, date]]:
    return [
        ("Autumn half-term", date(start_year, 10, 27), date(start_year, 10, 31)),
        ("Christmas holiday", date(start_year, 12, 20), date(start_year + 1, 1, 4)),
        ("February half-term", date(start_year + 1, 2, 16), date(start_year + 1, 2, 20)),
        ("Easter holiday", date(start_year + 1, 3, 28), date(start_year + 1, 4, 13)),
        ("May half-term", date(start_year + 1, 5, 25), date(start_year + 1, 5, 29)),
        ("Summer holiday", date(start_year + 1, 7, 18), date(start_year + 1, 8, 31)),
    ]


async def _load_year_bundle(db: AsyncSession, year: AcademicYear) -> dict:
    semesters = (
        await db.execute(
            select(AcademicSemester)
            .where(AcademicSemester.academic_year_id == year.id)
            .order_by(AcademicSemester.sort_order, AcademicSemester.id)
        )
    ).scalars().all()
    holidays = (
        await db.execute(
            select(SchoolHoliday)
            .where(SchoolHoliday.academic_year_id == year.id)
            .order_by(SchoolHoliday.start_date, SchoolHoliday.id)
        )
    ).scalars().all()
    return _year_out(year, list(semesters), list(holidays))


async def _ensure_default_years(db: AsyncSession, org_id: int) -> list[AcademicYear]:
    existing = (
        await db.execute(
            select(AcademicYear)
            .where(AcademicYear.organisation_id == org_id)
            .order_by(AcademicYear.code.desc())
        )
    ).scalars().all()
    if existing:
        return list(existing)

    today = date.today()
    current_start = today.year if today.month >= 8 else today.year - 1
    created: list[AcademicYear] = []
    for offset, is_current in ((-1, False), (0, True)):
        start_year = current_start + offset
        code = str(start_year)
        label = f"{start_year}/{str(start_year + 1)[2:]}"
        y_start, y_end, semesters = _default_year_dates(code)
        year = AcademicYear(
            organisation_id=org_id,
            code=code,
            label=label,
            start_date=y_start,
            end_date=y_end,
            is_current=is_current,
            status="Active",
        )
        db.add(year)
        await db.flush()
        for i, (name, s, e) in enumerate(semesters, start=1):
            db.add(
                AcademicSemester(
                    academic_year_id=year.id,
                    name=name,
                    start_date=s,
                    end_date=e,
                    sort_order=i,
                )
            )
        for name, s, e in _default_holidays(start_year):
            db.add(
                SchoolHoliday(
                    organisation_id=org_id,
                    academic_year_id=year.id,
                    name=name,
                    start_date=s,
                    end_date=e,
                )
            )
        created.append(year)
    current = next((y for y in created if y.is_current), created[-1] if created else None)
    if current is not None:
        orphans = (
            await db.execute(
                select(ClassGroup).where(
                    ClassGroup.organisation_id == org_id,
                    ClassGroup.academic_year_id.is_(None),
                )
            )
        ).scalars().all()
        for cg in orphans:
            cg.academic_year_id = current.id
            if not cg.year_label:
                cg.year_label = current.label
            if not cg.start_date:
                cg.start_date = current.start_date
            if not cg.end_date:
                cg.end_date = current.end_date
    await db.commit()
    for y in created:
        await db.refresh(y)
    return list(
        (
            await db.execute(
                select(AcademicYear)
                .where(AcademicYear.organisation_id == org_id)
                .order_by(AcademicYear.code.desc())
            )
        ).scalars().all()
    )


async def _get_year_for_org(db: AsyncSession, org_id: int, year_id: int) -> AcademicYear:
    year = (
        await db.execute(
            select(AcademicYear).where(AcademicYear.id == year_id, AcademicYear.organisation_id == org_id)
        )
    ).scalar_one_or_none()
    if year is None:
        raise HTTPException(status_code=404, detail="Academic year not found")
    return year


def _is_school_admin(user: User, org_id: int) -> bool:
    return any(
        m.organisation_id == org_id
        and m.role in (MembershipRole.school_admin, MembershipRole.school_manager)
        for m in (user.memberships or [])
    ) or user.global_role == GlobalRole.platform_admin


def _require_roster_staff(user: User, group: ClassGroup) -> None:
    if not _is_school_admin(user, group.organisation_id):
        roles = {m.role for m in user.memberships if m.organisation_id == group.organisation_id}
        if not ((MembershipRole.teacher in roles and group.teacher_user_id == user.id)
                or (MembershipRole.assistant in roles and group.assistant_user_id == user.id)):
            raise HTTPException(status_code=403, detail="Not assigned to this class")


async def _class_roster_rows(db: AsyncSession, user: User, group: ClassGroup):
    _require_roster_staff(user, group)
    return (await db.execute(active_roster(group.organisation_id, group.id)
                             .add_columns(Enrollment).order_by(StudentProfile.full_name))).all()


async def _resolve_staff_assignment(
    db: AsyncSession,
    org_id: int,
    user_id: int | None,
    display_name: str | None,
    *,
    role: MembershipRole,
    label: str,
) -> tuple[int | None, str | None]:
    """Assign only staff who already belong to this school (teacher/assistant membership).

    Do not check TutorProfile here — that guard belongs on invite/create staff.
    Class assignment must accept the school's own staff list as-is.
    """
    if user_id is None:
        return None, display_name
    membership = (
        await db.execute(
            select(Membership).where(
                Membership.organisation_id == org_id,
                Membership.user_id == user_id,
                Membership.role == role,
            )
        )
    ).scalar_one_or_none()
    if membership is None:
        raise HTTPException(
            status_code=400,
            detail=f"Assigned user is not a {label} at this school",
        )
    user = await db.get(User, user_id)
    name = (user.full_name if user else None) or display_name
    return user_id, name


async def _resolve_teacher_assignment(
    db: AsyncSession, org_id: int, teacher_user_id: int | None, teacher_name: str | None
) -> tuple[int | None, str | None]:
    return await _resolve_staff_assignment(
        db, org_id, teacher_user_id, teacher_name, role=MembershipRole.teacher, label="teacher"
    )


async def _resolve_assistant_assignment(
    db: AsyncSession, org_id: int, assistant_user_id: int | None, assistant_name: str | None
) -> tuple[int | None, str | None]:
    return await _resolve_staff_assignment(
        db,
        org_id,
        assistant_user_id,
        assistant_name,
        role=MembershipRole.assistant,
        label="assistant",
    )


def _contact_email(value: str | None) -> str:
    email = (value or "").strip().lower()
    if email.count("@") != 1 or " " in email:
        raise HTTPException(status_code=400, detail="Parent email looks wrong")
    local, domain = email.split("@", 1)
    if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
        raise HTTPException(status_code=400, detail="Parent email looks wrong")
    return email


def _compose_full_name(first: str | None, last: str | None, fallback: str | None = None) -> str:
    composed = " ".join(p for p in [((first or "").strip()), ((last or "").strip())] if p).strip()
    if composed:
        return composed
    return (fallback or "").strip() or "Student"


def _student_out(s: StudentProfile, class_name: str | None = None, attendance_rate: str | None = None) -> dict:
    return {
        "id": s.id,
        "organisation_id": s.organisation_id,
        "full_name": s.full_name,
        "first_name": getattr(s, "first_name", None),
        "last_name": getattr(s, "last_name", None),
        "address": getattr(s, "address", None),
        "country": getattr(s, "country", None),
        "year_label": s.year_label,
        "guardian_name": s.guardian_name,
        "guardian_email": s.guardian_email,
        "guardian_phone": s.guardian_phone,
        "status": s.status,
        "notes": s.notes,
        "photo_url": getattr(s, "photo_url", None),
        "date_of_birth": s.date_of_birth.isoformat() if getattr(s, "date_of_birth", None) else None,
        "user_id": getattr(s, "user_id", None),
        "has_login": bool(getattr(s, "user_id", None)),
        "class_name": class_name,
        "attendance_rate": attendance_rate,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


def _parse_dob(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid date_of_birth") from e


async def _ensure_org_join_code(db: AsyncSession, org: Organisation) -> str:
    if org.join_code:
        return org.join_code
    for _ in range(20):
        code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        exists = (
            await db.execute(select(Organisation).where(Organisation.join_code == code))
        ).scalar_one_or_none()
        if exists is None:
            org.join_code = code
            await db.flush()
            return code
    raise HTTPException(status_code=500, detail="Could not allocate join code")


def _school_join_url(code: str) -> str:
    return f"{settings.hub_public_url.rstrip('/')}/join/{code}"


async def _send_student_join_qr(
    db: AsyncSession,
    *,
    org: Organisation,
    student: StudentProfile,
    invited_by: str | None,
    message: str | None,
    send_email: bool,
) -> dict:
    email = (student.guardian_email or "").strip().lower()
    if not email:
        raise HTTPException(status_code=400, detail="Parent email required")
    parent_user = (
        await db.execute(select(User).where(func.lower(User.email) == email))
    ).scalar_one_or_none()
    membership = None
    if parent_user is not None:
        membership = (
            await db.execute(
                select(Membership).where(
                    Membership.organisation_id == org.id,
                    Membership.user_id == parent_user.id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
    if membership is not None:
        return {
            "ok": True,
            "joined": True,
            "skipped": True,
            "email": email,
            "student_id": student.id,
            "student_name": student.full_name,
            "message": "Parent already joined",
        }
    invite = (
        await db.execute(
            select(ParentInvite)
            .where(
                ParentInvite.organisation_id == org.id,
                func.lower(ParentInvite.email) == email,
                ParentInvite.status == "pending",
            )
            .order_by(ParentInvite.id.desc())
        )
    ).scalars().first()
    if invite is None:
        short = None
        for _ in range(30):
            candidate = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
            clash = (
                await db.execute(select(ParentInvite).where(ParentInvite.short_code == candidate))
            ).scalar_one_or_none()
            if clash is None:
                short = candidate
                break
        if not short:
            raise HTTPException(status_code=500, detail="Could not allocate invite code")
        invite = ParentInvite(
            organisation_id=org.id,
            email=email,
            parent_name=student.guardian_name,
            token=secrets.token_urlsafe(24),
            short_code=short,
            message=message
            or f"Your child {student.full_name} was added to {org.name}. Open the invite link to join.",
            status="pending",
            invited_by=invited_by,
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(invite)
        await db.flush()
    else:
        invite.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        if student.guardian_name:
            invite.parent_name = student.guardian_name
    base = settings.hub_public_url.rstrip("/")
    invite_url = (
        f"{base}/invite/parent?code={invite.short_code}"
        if invite.short_code
        else f"{base}/invite/parent?token={invite.token}"
    )
    from urllib.parse import quote

    qr_img = f"https://api.qrserver.com/v1/create-qr-code/?size=280x280&data={quote(invite_url, safe='')}"
    if send_email:
        send_template(
            "parent_invite",
            email,
            name=student.guardian_name or invite.parent_name or "",
            email=email,
            school_name=org.name,
            children=student.full_name,
            invite_url=invite_url,
            invite_code=invite.short_code or "",
            qr_url=qr_img,
            message=message or invite.message or "",
        )
    return {
        "ok": True,
        "joined": False,
        "email": email,
        "invite_url": invite_url,
        "invite_code": invite.short_code,
        "join_url": invite_url,
        "join_code": invite.short_code or "",
        "qr_image_url": qr_img,
        "student_id": student.id,
        "student_name": student.full_name,
    }


async def _unique_student_invite_code(db: AsyncSession) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        exists = (
            await db.execute(select(StudentInvite).where(StudentInvite.short_code == code))
        ).scalar_one_or_none()
        if exists is None:
            return code
    raise HTTPException(status_code=500, detail="Could not allocate invite code")


def _student_invite_url(invite: StudentInvite) -> str:
    base = settings.hub_public_url.rstrip("/")
    if invite.short_code:
        return f"{base}/invite/student?code={invite.short_code}"
    return f"{base}/invite/student?token={invite.token}"


def _invite_expired(expires_at: datetime | None) -> bool:
    if expires_at is None:
        return False
    now = datetime.now(timezone.utc)
    if expires_at.tzinfo is None:
        return expires_at < now.replace(tzinfo=None)
    return expires_at < now


async def _staff_may_invite_student(db: AsyncSession, user: User, student: StudentProfile) -> bool:
    if _is_school_admin(user, student.organisation_id):
        return True
    if user.global_role == GlobalRole.platform_admin:
        return True
    roles = {
        m.role
        for m in (user.memberships or [])
        if m.organisation_id == student.organisation_id
    }
    if MembershipRole.teacher not in roles and MembershipRole.assistant not in roles:
        return False
    enrollments = (
        await db.execute(
            select(Enrollment, ClassGroup)
            .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
            .where(
                Enrollment.student_id == student.id,
                Enrollment.status == "Active",
                ClassGroup.organisation_id == student.organisation_id,
            )
        )
    ).all()
    for _en, group in enrollments:
        if MembershipRole.teacher in roles and group.teacher_user_id == user.id:
            return True
        if MembershipRole.assistant in roles and group.assistant_user_id == user.id:
            return True
    return False


async def _create_student_invite(
    db: AsyncSession,
    *,
    org: Organisation,
    student: StudentProfile,
    email: str,
    invited_by: str | None,
    student_name: str | None = None,
    message: str | None = None,
    send_email: bool = True,
    expires_days: int = 30,
) -> dict:
    email_norm = email.lower().strip()
    if student.user_id:
        raise HTTPException(status_code=400, detail="Student already has a login")
    other = (
        await db.execute(
            select(StudentProfile).where(
                StudentProfile.user_id.is_not(None),
                StudentProfile.id != student.id,
            )
        )
    ).scalars().all()
    # Block if this email already owns another pupil login
    if other:
        user_ids = [s.user_id for s in other if s.user_id]
        if user_ids:
            taken = (
                await db.execute(select(User).where(User.id.in_(user_ids), User.email == email_norm))
            ).scalar_one_or_none()
            if taken is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is already linked to another student login",
                )
    has_tutor = (
        await db.execute(
            select(TutorProfile.id)
            .join(User, User.id == TutorProfile.user_id)
            .where(User.email == email_norm)
        )
    ).scalar_one_or_none()
    if has_tutor is not None:
        raise HTTPException(
            status_code=400,
            detail="This email is a private tutor — use a different email for the student login",
        )
    # Cancel previous pending invites for this student
    pending = (
        await db.execute(
            select(StudentInvite).where(
                StudentInvite.student_id == student.id,
                StudentInvite.status == "pending",
            )
        )
    ).scalars().all()
    for row in pending:
        row.status = "revoked"
    invite = StudentInvite(
        organisation_id=org.id,
        student_id=student.id,
        email=email_norm,
        student_name=(student_name or student.full_name or "").strip() or student.full_name,
        token=secrets.token_urlsafe(24),
        short_code=await _unique_student_invite_code(db),
        message=message,
        status="pending",
        invited_by=invited_by,
        expires_at=datetime.now(timezone.utc) + timedelta(days=expires_days),
    )
    db.add(invite)
    await db.flush()
    url = _student_invite_url(invite)
    if send_email:
        send_template(
            "student_invite",
            invite.email,
            name=invite.student_name or "",
            email=invite.email,
            school_name=org.name,
            invite_url=url,
            invite_code=invite.short_code or "",
            message=invite.message or "",
        )
    return {
        "id": invite.id,
        "email": invite.email,
        "student_id": student.id,
        "student_name": invite.student_name,
        "short_code": invite.short_code,
        "status": invite.status,
        "invite_url": url,
        "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
        "message": "Student login invite created",
    }


class KidsPinBody(BaseModel):
    pin: str = Field(min_length=4, max_length=4)


class FamilyChildCreateBody(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=8, max_length=128)


class FamilyChildSchoolBody(BaseModel):
    code: str = Field(min_length=4, max_length=16)
    link_password: str | None = Field(default=None, max_length=128)


class ChildLoginBody(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=8, max_length=128)
    family_child_id: int | None = None
    create_new: bool = False


class ChildLinkBody(BaseModel):
    family_child_id: int | None = None
    create_new: bool = False


class ChildPasswordBody(BaseModel):
    password: str = Field(min_length=8, max_length=128)
    family_child_id: int | None = None
    student_id: int | None = None


class ChildLoginRefBody(BaseModel):
    family_child_id: int | None = None
    student_id: int | None = None


class ChildUsernameBody(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    family_child_id: int | None = None
    student_id: int | None = None


def register(router: APIRouter) -> None:
    @router.get("/me/organisation")
    async def my_organisation(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        return {"id": org.id, "name": org.name, "slug": org.slug}

    @router.get("/academic-years")
    async def list_academic_years(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id)
        years = await _ensure_default_years(db, org.id)
        out = []
        for y in years:
            out.append(await _load_year_bundle(db, y))
        return out

    @router.post("/academic-years", status_code=201)
    async def create_academic_year(
        payload: AcademicYearBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage years")
        code = payload.code.strip()
        exists = (
            await db.execute(
                select(AcademicYear).where(
                    AcademicYear.organisation_id == org.id, AcademicYear.code == code
                )
            )
        ).scalar_one_or_none()
        if exists:
            raise HTTPException(status_code=400, detail="Academic year already exists")
        y_start, y_end, default_semesters = _default_year_dates(code)
        digits = "".join(ch for ch in code if ch.isdigit())
        if (payload.label or "").strip():
            label = payload.label.strip()
        elif len(digits) >= 4:
            start_y = int(digits[:4])
            label = f"{start_y}/{str(start_y + 1)[2:]}"
        else:
            label = code
        if payload.is_current:
            current_rows = (
                await db.execute(
                    select(AcademicYear).where(
                        AcademicYear.organisation_id == org.id, AcademicYear.is_current.is_(True)
                    )
                )
            ).scalars().all()
            for row in current_rows:
                row.is_current = False
        year = AcademicYear(
            organisation_id=org.id,
            code=code,
            label=label,
            start_date=payload.start_date or y_start,
            end_date=payload.end_date or y_end,
            is_current=payload.is_current,
            status=payload.status or "Active",
        )
        db.add(year)
        await db.flush()
        if payload.with_default_semesters:
            for i, (name, s, e) in enumerate(default_semesters, start=1):
                db.add(
                    AcademicSemester(
                        academic_year_id=year.id,
                        name=name,
                        start_date=s,
                        end_date=e,
                        sort_order=i,
                    )
                )
            digits = "".join(ch for ch in code if ch.isdigit())
            start_year = int(digits[:4]) if len(digits) >= 4 else date.today().year
            for name, s, e in _default_holidays(start_year):
                db.add(
                    SchoolHoliday(
                        organisation_id=org.id,
                        academic_year_id=year.id,
                        name=name,
                        start_date=s,
                        end_date=e,
                    )
                )
        await db.commit()
        await db.refresh(year)
        return await _load_year_bundle(db, year)

    @router.patch("/academic-years/{year_id}")
    async def update_academic_year(
        year_id: int,
        payload: AcademicYearPatchBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage years")
        year = await _get_year_for_org(db, org.id, year_id)
        data = payload.model_dump(exclude_unset=True)
        if "code" in data and data["code"]:
            year.code = str(data["code"]).strip()
        if "label" in data and data["label"] is not None:
            year.label = str(data["label"]).strip() or year.code
        if "start_date" in data:
            year.start_date = data["start_date"]
        if "end_date" in data:
            year.end_date = data["end_date"]
        if "status" in data and data["status"]:
            year.status = data["status"]
        if data.get("is_current") is True:
            others = (
                await db.execute(
                    select(AcademicYear).where(
                        AcademicYear.organisation_id == org.id,
                        AcademicYear.id != year.id,
                        AcademicYear.is_current.is_(True),
                    )
                )
            ).scalars().all()
            for row in others:
                row.is_current = False
            year.is_current = True
        elif data.get("is_current") is False:
            year.is_current = False
        await db.commit()
        await db.refresh(year)
        return await _load_year_bundle(db, year)

    @router.post("/academic-years/{year_id}/semesters", status_code=201)
    async def create_semester(
        year_id: int,
        payload: SemesterBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage semesters")
        await _get_year_for_org(db, org.id, year_id)
        row = AcademicSemester(
            academic_year_id=year_id,
            name=payload.name.strip(),
            start_date=payload.start_date,
            end_date=payload.end_date,
            sort_order=payload.sort_order,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _semester_out(row)

    @router.patch("/semesters/{semester_id}")
    async def update_semester(
        semester_id: int,
        payload: SemesterPatchBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage semesters")
        row = (
            await db.execute(select(AcademicSemester).where(AcademicSemester.id == semester_id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Semester not found")
        await _get_year_for_org(db, org.id, row.academic_year_id)
        data = payload.model_dump(exclude_unset=True)
        if "name" in data and data["name"]:
            row.name = str(data["name"]).strip()
        if "start_date" in data:
            row.start_date = data["start_date"]
        if "end_date" in data:
            row.end_date = data["end_date"]
        if "sort_order" in data and data["sort_order"] is not None:
            row.sort_order = data["sort_order"]
        await db.commit()
        await db.refresh(row)
        return _semester_out(row)

    @router.delete("/semesters/{semester_id}", status_code=204)
    async def delete_semester(
        semester_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> None:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage semesters")
        row = (
            await db.execute(select(AcademicSemester).where(AcademicSemester.id == semester_id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Semester not found")
        await _get_year_for_org(db, org.id, row.academic_year_id)
        await db.delete(row)
        await db.commit()

    @router.post("/academic-years/{year_id}/holidays", status_code=201)
    async def create_holiday(
        year_id: int,
        payload: HolidayBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage holidays")
        await _get_year_for_org(db, org.id, year_id)
        if payload.end_date < payload.start_date:
            raise HTTPException(status_code=400, detail="Holiday end must be on/after start")
        row = SchoolHoliday(
            organisation_id=org.id,
            academic_year_id=year_id,
            name=payload.name.strip(),
            start_date=payload.start_date,
            end_date=payload.end_date,
            notes=(payload.notes or "").strip() or None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _holiday_out(row)

    @router.patch("/holidays/{holiday_id}")
    async def update_holiday(
        holiday_id: int,
        payload: HolidayPatchBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage holidays")
        row = (
            await db.execute(
                select(SchoolHoliday).where(
                    SchoolHoliday.id == holiday_id, SchoolHoliday.organisation_id == org.id
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Holiday not found")
        data = payload.model_dump(exclude_unset=True)
        if "name" in data and data["name"]:
            row.name = str(data["name"]).strip()
        if "start_date" in data and data["start_date"] is not None:
            row.start_date = data["start_date"]
        if "end_date" in data and data["end_date"] is not None:
            row.end_date = data["end_date"]
        if "notes" in data:
            row.notes = (str(data["notes"]).strip() or None) if data["notes"] is not None else None
        if row.end_date < row.start_date:
            raise HTTPException(status_code=400, detail="Holiday end must be on/after start")
        await db.commit()
        await db.refresh(row)
        return _holiday_out(row)

    @router.delete("/holidays/{holiday_id}", status_code=204)
    async def delete_holiday(
        holiday_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> None:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can manage holidays")
        row = (
            await db.execute(
                select(SchoolHoliday).where(
                    SchoolHoliday.id == holiday_id, SchoolHoliday.organisation_id == org.id
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Holiday not found")
        await db.delete(row)
        await db.commit()

    @router.get("/classes")
    async def list_classes(
        organisation_id: int | None = None,
        academic_year_id: int | None = None,
        include_unassigned: bool = Query(True),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id)
        q = select(ClassGroup).where(ClassGroup.organisation_id == org.id)
        if academic_year_id is not None:
            if include_unassigned:
                q = q.where(
                    or_(
                        ClassGroup.academic_year_id == academic_year_id,
                        ClassGroup.academic_year_id.is_(None),
                    )
                )
            else:
                q = q.where(ClassGroup.academic_year_id == academic_year_id)
        # School teachers/assistants only see classes assigned to them.
        if not _is_school_admin(user, org.id):
            roles = {
                m.role
                for m in (user.memberships or [])
                if m.organisation_id == org.id
            }
            if MembershipRole.teacher in roles and MembershipRole.assistant not in roles:
                q = q.where(ClassGroup.teacher_user_id == user.id)
            elif MembershipRole.assistant in roles and MembershipRole.teacher not in roles:
                q = q.where(ClassGroup.assistant_user_id == user.id)
            elif MembershipRole.teacher in roles and MembershipRole.assistant in roles:
                q = q.where(
                    or_(
                        ClassGroup.teacher_user_id == user.id,
                        ClassGroup.assistant_user_id == user.id,
                    )
                )
        rows = (await db.execute(q.order_by(ClassGroup.name))).scalars().all()
        out = []
        for c in rows:
            count = (
                await db.execute(
                    select(func.count()).select_from(Enrollment).where(
                        Enrollment.class_group_id == c.id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalar_one()
            out.append(_class_out(c, int(count or 0)))
        return out

    @router.get("/classes/{class_id}")
    async def get_class(
        class_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        cg = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.id == class_id, ClassGroup.organisation_id == org.id)
            )
        ).scalar_one_or_none()
        if cg is None:
            raise HTTPException(status_code=404, detail="Class not found")
        rows = await _class_roster_rows(db, user, cg)
        students = [
            {
                "student_id": s.id,
                "id": s.id,
                "full_name": s.full_name,
                "first_name": getattr(s, "first_name", None),
                "last_name": getattr(s, "last_name", None),
                "year_label": s.year_label,
                "guardian_name": s.guardian_name,
                "guardian_email": s.guardian_email,
                "guardian_phone": s.guardian_phone,
                "photo_url": getattr(s, "photo_url", None),
                "status": s.status,
                "enrollment_id": e.id,
            }
            for s, e in rows
        ]
        out = _class_out(cg, len(students))
        out["students"] = students
        return out

    @router.post("/classes", status_code=201)
    async def create_class(
        payload: ClassBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can create classes")
        tid, tname = await _resolve_teacher_assignment(
            db, org.id, payload.teacher_user_id, payload.teacher_name
        )
        if tid is None:
            raise HTTPException(status_code=400, detail="Assign a teacher from the school staff list")
        aid, aname = await _resolve_assistant_assignment(
            db, org.id, payload.assistant_user_id, payload.assistant_name
        )
        year = None
        if payload.academic_year_id is not None:
            year = await _get_year_for_org(db, org.id, payload.academic_year_id)
        start = payload.start_date or (year.start_date if year else None)
        end = payload.end_date or (year.end_date if year else None)
        if start and end and end < start:
            raise HTTPException(status_code=400, detail="Class end must be on/after start")
        year_label = payload.year_label or (year.label if year else None)
        fees_json = _dump_semester_fees(payload.semester_fees)
        row = ClassGroup(
            organisation_id=org.id,
            academic_year_id=year.id if year else None,
            name=payload.name.strip(),
            year_label=year_label,
            description=(payload.description or "").strip() or None,
            teacher_name=tname,
            teacher_user_id=tid,
            assistant_name=aname,
            assistant_user_id=aid,
            room=payload.room,
            capacity=payload.capacity,
            start_date=start,
            end_date=end,
            semester_fees_json=fees_json,
            status=payload.status or "Active",
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _class_out(row, 0)

    @router.patch("/classes/{class_id}")
    async def update_class(
        class_id: int,
        payload: ClassPatchBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admin can update classes")
        row = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.id == class_id, ClassGroup.organisation_id == org.id)
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Class not found")
        data = payload.model_dump(exclude_unset=True)
        if "name" in data and data["name"] is not None:
            row.name = str(data["name"]).strip()
        if "year_label" in data:
            row.year_label = data["year_label"]
        if "academic_year_id" in data:
            if data["academic_year_id"] is None:
                row.academic_year_id = None
            else:
                year = await _get_year_for_org(db, org.id, int(data["academic_year_id"]))
                row.academic_year_id = year.id
                if not data.get("year_label") and not row.year_label:
                    row.year_label = year.label
        if "start_date" in data:
            row.start_date = data["start_date"]
        if "end_date" in data:
            row.end_date = data["end_date"]
        if row.start_date and row.end_date and row.end_date < row.start_date:
            raise HTTPException(status_code=400, detail="Class end must be on/after start")
        if "semester_fees" in data:
            row.semester_fees_json = _dump_semester_fees(data["semester_fees"])
        if "description" in data:
            desc = data["description"]
            row.description = (str(desc).strip() or None) if desc is not None else None
        if "room" in data:
            row.room = data["room"]
        if "capacity" in data:
            row.capacity = data["capacity"]
        if "status" in data and data["status"]:
            row.status = data["status"]
        if "teacher_user_id" in data or "teacher_name" in data:
            tid, tname = await _resolve_teacher_assignment(
                db,
                org.id,
                data.get("teacher_user_id", row.teacher_user_id) if "teacher_user_id" in data else row.teacher_user_id,
                data.get("teacher_name", row.teacher_name) if "teacher_name" in data else row.teacher_name,
            )
            # Explicit null clears assignment
            if "teacher_user_id" in data and data["teacher_user_id"] is None:
                raise HTTPException(status_code=400, detail="Assign a teacher from the school staff list")
            if tid is None:
                raise HTTPException(status_code=400, detail="Assign a teacher from the school staff list")
            row.teacher_user_id = tid
            row.teacher_name = tname
        if "assistant_user_id" in data or "assistant_name" in data:
            if "assistant_user_id" in data and data["assistant_user_id"] is None:
                row.assistant_user_id = None
                row.assistant_name = data.get("assistant_name") or None
            else:
                aid, aname = await _resolve_assistant_assignment(
                    db,
                    org.id,
                    data.get("assistant_user_id", row.assistant_user_id),
                    data.get("assistant_name", row.assistant_name),
                )
                row.assistant_user_id = aid
                row.assistant_name = aname
        await db.commit()
        await db.refresh(row)
        count = (
            await db.execute(
                select(func.count())
                .select_from(Enrollment)
                .where(Enrollment.class_group_id == row.id, Enrollment.status == "Active")
            )
        ).scalar_one()
        return _class_out(row, int(count or 0))

    @router.delete("/classes/{class_id}", status_code=204)
    async def delete_class(
        class_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> None:
        org = await _org_for_user(db, user, organisation_id)
        row = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.id == class_id, ClassGroup.organisation_id == org.id)
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Class not found")
        sessions = (
            await db.execute(select(AttendanceSession).where(AttendanceSession.class_group_id == class_id))
        ).scalars().all()
        for sess in sessions:
            marks = (
                await db.execute(select(AttendanceMark).where(AttendanceMark.session_id == sess.id))
            ).scalars().all()
            for m in marks:
                await db.delete(m)
            await db.delete(sess)
        enrollments = (
            await db.execute(select(Enrollment).where(Enrollment.class_group_id == class_id))
        ).scalars().all()
        for e in enrollments:
            await db.delete(e)
        await db.delete(row)
        await db.commit()

    @router.get("/students")
    async def list_students(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        rows = (
            await db.execute(
                select(StudentProfile)
                .where(StudentProfile.organisation_id == org.id)
                .order_by(StudentProfile.full_name)
            )
        ).scalars().all()
        out = []
        for s in rows:
            enrolls = (
                await db.execute(
                    select(Enrollment, ClassGroup)
                    .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
                    .where(Enrollment.student_id == s.id, Enrollment.status == "Active")
                    .order_by(ClassGroup.name)
                )
            ).all()
            class_name = " · ".join(row[1].name for row in enrolls) or None
            total = (
                await db.execute(
                    select(func.count()).select_from(AttendanceMark).where(AttendanceMark.student_id == s.id)
                )
            ).scalar_one()
            present = (
                await db.execute(
                    select(func.count())
                    .select_from(AttendanceMark)
                    .where(AttendanceMark.student_id == s.id, AttendanceMark.status.in_(["present", "late"]))
                )
            ).scalar_one()
            rate = f"{int(round(100 * present / total))}%" if total else "—"
            out.append(_student_out(s, class_name, rate))
        return out

    @router.post("/students", status_code=201)
    async def create_student(
        payload: StudentBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        first = (payload.first_name or "").strip() or None
        last = (payload.last_name or "").strip() or None
        if not first and not last and not (payload.full_name or "").strip():
            raise HTTPException(status_code=400, detail="First name or last name is required")
        full = _compose_full_name(first, last, payload.full_name)
        if not payload.guardian_email:
            raise HTTPException(status_code=400, detail="Parent email is required")
        guardian_email = _contact_email(payload.guardian_email)
        if (payload.status or "Active").strip().lower() == "active":
            await require_student_capacity(db, org)
        row = StudentProfile(
            organisation_id=org.id,
            full_name=full,
            first_name=first,
            last_name=last,
            address=(payload.address or "").strip() or None,
            country=(payload.country or "").strip() or None,
            year_label=payload.year_label,
            guardian_name=payload.guardian_name,
            guardian_email=guardian_email,
            guardian_phone=payload.guardian_phone,
            status=payload.status or "Active",
            notes=payload.notes,
            photo_url=payload.photo_url,
            date_of_birth=_parse_dob(payload.date_of_birth),
        )
        db.add(row)
        await db.flush()
        from app.services.family import attach_parent_by_guardian_email

        await attach_parent_by_guardian_email(db, row)
        class_name = None
        if payload.class_group_id:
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
            db.add(Enrollment(class_group_id=cg.id, student_id=row.id, status="Active"))
            class_name = cg.name
        await db.commit()
        await db.refresh(row)
        out = _student_out(row, class_name)
        if payload.send_join_qr and row.guardian_email:
            join_info = await _send_student_join_qr(
                db,
                org=org,
                student=row,
                invited_by=user.email,
                message=None,
                send_email=True,
            )
            await db.commit()
            out["join"] = join_info
        return out

    @router.get("/students/{student_id}")
    async def get_student(
        student_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        row = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.id == student_id,
                    StudentProfile.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Student not found")
        enrolls = (
            await db.execute(
                select(Enrollment, ClassGroup)
                .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
                .where(Enrollment.student_id == row.id)
                .order_by(Enrollment.created_at.desc())
            )
        ).all()
        classes = [
            {
                "enrollment_id": e.id,
                "class_id": cg.id,
                "class_name": cg.name,
                "year_label": cg.year_label,
                "teacher_name": cg.teacher_name,
                "teacher_user_id": cg.teacher_user_id,
                "room": cg.room,
                "status": e.status,
            }
            for e, cg in enrolls
        ]
        primary = next((c for c in classes if c["status"] == "Active"), classes[0] if classes else None)
        total = (
            await db.execute(
                select(func.count()).select_from(AttendanceMark).where(AttendanceMark.student_id == row.id)
            )
        ).scalar_one()
        present = (
            await db.execute(
                select(func.count())
                .select_from(AttendanceMark)
                .where(AttendanceMark.student_id == row.id, AttendanceMark.status == "present")
            )
        ).scalar_one()
        absent = (
            await db.execute(
                select(func.count())
                .select_from(AttendanceMark)
                .where(AttendanceMark.student_id == row.id, AttendanceMark.status == "absent")
            )
        ).scalar_one()
        late = (
            await db.execute(
                select(func.count())
                .select_from(AttendanceMark)
                .where(AttendanceMark.student_id == row.id, AttendanceMark.status == "late")
            )
        ).scalar_one()
        rate = f"{int(round(100 * (present + late) / total))}%" if total else "—"
        absences = (
            await db.execute(
                select(AttendanceMark, AttendanceSession)
                .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                .where(
                    AttendanceMark.student_id == row.id,
                    AttendanceMark.status.in_(["absent", "late"]),
                )
                .order_by(AttendanceSession.session_date.desc())
            )
        ).all()
        from app.models import FeeInvoice
        from sqlalchemy import or_

        fee_q = select(FeeInvoice).where(FeeInvoice.organisation_id == org.id)
        name_match = row.full_name.strip() if row.full_name else None
        email_match = (row.guardian_email or "").strip().lower() or None
        fee_filters = [FeeInvoice.student_id == row.id]
        if name_match:
            fee_filters.append(FeeInvoice.student_name == name_match)
        if email_match:
            fee_filters.append(FeeInvoice.payer_email == email_match)
        last_fee_row = (
            await db.execute(
                fee_q.where(or_(*fee_filters)).order_by(FeeInvoice.created_at.desc()).limit(1)
            )
        ).scalar_one_or_none()
        last_fee = None
        if last_fee_row is not None:
            last_fee = {
                "id": last_fee_row.id,
                "invoice_no": last_fee_row.invoice_no,
                "amount": float(last_fee_row.amount_gbp),
                "currency": last_fee_row.currency,
                "status": last_fee_row.status,
                "due_on": last_fee_row.due_on.isoformat() if last_fee_row.due_on else None,
                "paid_at": last_fee_row.paid_at.isoformat() if last_fee_row.paid_at else None,
                "description": last_fee_row.description,
                "paid": str(last_fee_row.status).lower() == "paid",
            }
        class_names = " · ".join(c["class_name"] for c in classes if c.get("class_name"))
        out = _student_out(row, class_names or (primary["class_name"] if primary else None), rate)
        out.update(
            {
                "classes": classes,
                "teacher_name": primary["teacher_name"] if primary else None,
                "present": int(present or 0),
                "absent": int(absent or 0),
                "late": int(late or 0),
                "attendance_total": int(total or 0),
                "absences": [
                    {
                        "id": m.id,
                        "date": sess.session_date.isoformat() if sess.session_date else None,
                        "status": m.status,
                        "reason": m.note,
                        "note": m.note,
                    }
                    for m, sess in absences
                ],
                "last_fee": last_fee,
                "parent": {
                    "name": row.guardian_name,
                    "email": row.guardian_email,
                    "phone": row.guardian_phone,
                },
            }
        )
        parent_email = (row.guardian_email or "").strip().lower()
        parent_joined = False
        parent_frozen = False
        parent_invite_pending = False
        if parent_email:
            parent_user = (
                await db.execute(select(User).where(func.lower(User.email) == parent_email))
            ).scalar_one_or_none()
            if parent_user is not None:
                parent_frozen = not bool(parent_user.is_active)
                membership = (
                    await db.execute(
                        select(Membership.id).where(
                            Membership.organisation_id == org.id,
                            Membership.user_id == parent_user.id,
                            Membership.role == MembershipRole.parent,
                        )
                    )
                ).scalar_one_or_none()
                parent_joined = membership is not None
            if not parent_joined:
                pending = (
                    await db.execute(
                        select(ParentInvite.id).where(
                            ParentInvite.organisation_id == org.id,
                            func.lower(ParentInvite.email) == parent_email,
                            ParentInvite.status == "pending",
                        )
                    )
                ).scalar_one_or_none()
                parent_invite_pending = pending is not None
        out["parent_joined"] = parent_joined
        out["parent_frozen"] = parent_frozen
        out["parent_invite_pending"] = parent_invite_pending
        out["can_invite_parent"] = bool(parent_email) and not parent_joined and not parent_frozen
        return out

    @router.post("/students/{student_id}/photo")
    async def upload_student_photo(
        student_id: int,
        file: UploadFile = File(...),
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        row = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.id == student_id,
                    StudentProfile.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Student not found")
        raw_name = file.filename or "photo.jpg"
        ext = Path(raw_name).suffix.lower() or ".jpg"
        if ext not in _IMAGE_EXTS:
            raise HTTPException(status_code=400, detail="Only image uploads allowed")
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Empty file")
        if len(content) > 8 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large (max 8MB)")
        dest_dir = _UPLOAD_ROOT / "students" / str(org.id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{student_id}-{uuid.uuid4().hex[:10]}{ext}"
        (dest_dir / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/students/{org.id}/{fname}"
        row.photo_url = url
        await db.commit()
        return {"ok": True, "photo_url": url}

    @router.post("/students/{student_id}/send-join")
    async def send_student_join(
        student_id: int,
        payload: StudentSendJoinBody = StudentSendJoinBody(),
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        row = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.id == student_id,
                    StudentProfile.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Student not found")
        if not row.guardian_email:
            raise HTTPException(status_code=400, detail="Add parent email before sending QR")
        info = await _send_student_join_qr(
            db,
            org=org,
            student=row,
            invited_by=user.email,
            message=payload.message,
            send_email=payload.send_email,
        )
        await db.commit()
        return info

    @router.patch("/students/{student_id}")
    async def update_student(
        student_id: int,
        payload: StudentBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        row = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.id == student_id,
                    StudentProfile.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Student not found")
        first = (payload.first_name if payload.first_name is not None else row.first_name)
        last = (payload.last_name if payload.last_name is not None else row.last_name)
        first = (first or "").strip() or None
        last = (last or "").strip() or None
        row.first_name = first
        row.last_name = last
        row.full_name = _compose_full_name(first, last, payload.full_name or row.full_name)
        if payload.address is not None:
            row.address = payload.address.strip() or None
        if payload.country is not None:
            row.country = payload.country.strip() or None
        row.year_label = payload.year_label
        row.guardian_name = payload.guardian_name
        next_guardian = _contact_email(payload.guardian_email) if payload.guardian_email else (row.guardian_email or None)
        if not next_guardian:
            raise HTTPException(status_code=400, detail="Parent email is required")
        previous_guardian = (row.guardian_email or "").strip().lower()
        if next_guardian != previous_guardian:
            row.parent_user_id = None
            row.family_child_id = None
        row.guardian_email = next_guardian
        row.guardian_phone = payload.guardian_phone
        from app.services.family import attach_parent_by_guardian_email

        await attach_parent_by_guardian_email(db, row)
        row.status = payload.status or row.status
        row.notes = payload.notes
        if payload.photo_url is not None:
            row.photo_url = payload.photo_url
        if payload.date_of_birth is not None:
            row.date_of_birth = _parse_dob(payload.date_of_birth)
        class_name = None
        if payload.class_group_id:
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
            existing = (
                await db.execute(
                    select(Enrollment).where(
                        Enrollment.student_id == row.id,
                        Enrollment.class_group_id == cg.id,
                    )
                )
            ).scalar_one_or_none()
            if existing is None:
                db.add(Enrollment(class_group_id=cg.id, student_id=row.id, status="Active"))
            else:
                existing.status = "Active"
            class_name = cg.name
        await db.commit()
        await db.refresh(row)
        out = _student_out(row, class_name)
        if payload.send_join_qr and row.guardian_email:
            out["join"] = await _send_student_join_qr(
                db,
                org=org,
                student=row,
                invited_by=user.email,
                message=None,
                send_email=True,
            )
            await db.commit()
        return out

    @router.post("/classes/{class_id}/enrollments", status_code=201)
    async def enroll_student(
        class_id: int,
        payload: EnrollBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id)
        cg = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.id == class_id, ClassGroup.organisation_id == org.id)
            )
        ).scalar_one_or_none()
        if cg is None:
            raise HTTPException(status_code=404, detail="Class not found")
        _require_roster_staff(user, cg)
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
        existing = (
            await db.execute(
                select(Enrollment).where(
                    Enrollment.class_group_id == class_id,
                    Enrollment.student_id == payload.student_id,
                )
            )
        ).scalar_one_or_none()
        if existing:
            existing.status = payload.status
            await db.commit()
            return {"id": existing.id, "status": existing.status, "message": "Enrollment updated"}
        row = Enrollment(class_group_id=class_id, student_id=payload.student_id, status=payload.status)
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "status": row.status, "message": "Enrolled"}

    @router.get("/attendance/summary")
    async def attendance_summary(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, scope="attendance")
        classes = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.organisation_id == org.id).order_by(ClassGroup.name)
            )
        ).scalars().all()
        out = []
        for c in classes:
            enroll_ids = (
                await db.execute(
                    select(Enrollment.student_id).where(
                        Enrollment.class_group_id == c.id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
            if not enroll_ids:
                out.append(
                    {
                        "class_id": c.id,
                        "class_name": c.name,
                        "present": 0,
                        "absent": 0,
                        "late": 0,
                        "rate": "—",
                    }
                )
                continue
            # Latest session for class
            sess = (
                await db.execute(
                    select(AttendanceSession)
                    .where(AttendanceSession.class_group_id == c.id)
                    .order_by(AttendanceSession.session_date.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            if sess is None:
                out.append(
                    {
                        "class_id": c.id,
                        "class_name": c.name,
                        "present": 0,
                        "absent": 0,
                        "late": 0,
                        "rate": "—",
                        "session_date": None,
                        "status": "Upcoming",
                    }
                )
                continue
            marks = (
                await db.execute(select(AttendanceMark).where(AttendanceMark.session_id == sess.id))
            ).scalars().all()
            present = sum(1 for m in marks if m.status == "present")
            absent = sum(1 for m in marks if m.status == "absent")
            late = sum(1 for m in marks if m.status == "late")
            total = present + absent + late
            rate = f"{int(round(100 * (present + late) / total))}%" if total else "—"
            out.append(
                {
                    "class_id": c.id,
                    "class_name": c.name,
                    "present": present,
                    "absent": absent,
                    "late": late,
                    "rate": rate,
                    "session_date": sess.session_date.isoformat(),
                    "status": sess.status,
                }
            )
        return out

    @router.get("/attendance/sessions")
    async def list_sessions(
        class_group_id: int | None = None,
        organisation_id: int | None = None,
        limit: int = Query(30, ge=1, le=100),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, scope="attendance")
        stmt = (
            select(AttendanceSession, ClassGroup)
            .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
            .where(ClassGroup.organisation_id == org.id)
            .order_by(AttendanceSession.session_date.desc())
            .limit(limit)
        )
        if class_group_id:
            stmt = stmt.where(AttendanceSession.class_group_id == class_group_id)
        rows = (await db.execute(stmt)).all()
        out = []
        for sess, cg in rows:
            marks = (
                await db.execute(select(AttendanceMark).where(AttendanceMark.session_id == sess.id))
            ).scalars().all()
            out.append(
                {
                    "id": sess.id,
                    "class_group_id": cg.id,
                    "class_name": cg.name,
                    "session_date": sess.session_date.isoformat(),
                    "status": sess.status,
                    "taken_by": sess.taken_by,
                    "present": sum(1 for m in marks if m.status == "present"),
                    "absent": sum(1 for m in marks if m.status == "absent"),
                    "late": sum(1 for m in marks if m.status == "late"),
                }
            )
        return out

    @router.post("/attendance/take", status_code=201)
    async def take_attendance(
        payload: TakeAttendanceBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(
            db, user, organisation_id, scope="attendance", class_id=payload.class_group_id
        )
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
        session_date = payload.session_date or date.today()
        sess = (
            await db.execute(
                select(AttendanceSession).where(
                    AttendanceSession.class_group_id == cg.id,
                    AttendanceSession.session_date == session_date,
                )
            )
        ).scalar_one_or_none()
        if sess is None:
            sess = AttendanceSession(
                class_group_id=cg.id,
                session_date=session_date,
                status="Taken",
                taken_by=payload.taken_by or user.full_name,
            )
            db.add(sess)
            await db.flush()
        else:
            sess.status = "Taken"
            sess.taken_by = payload.taken_by or user.full_name

        marks_in = payload.marks
        if not marks_in:
            # Default: all enrolled students present
            enroll_ids = (
                await db.execute(
                    select(Enrollment.student_id).where(
                        Enrollment.class_group_id == cg.id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
            marks_in = [MarkItem(student_id=sid, status="present") for sid in enroll_ids]

        saved = 0
        for item in marks_in:
            existing = (
                await db.execute(
                    select(AttendanceMark).where(
                        AttendanceMark.session_id == sess.id,
                        AttendanceMark.student_id == item.student_id,
                    )
                )
            ).scalar_one_or_none()
            if existing:
                existing.status = item.status
                existing.note = item.note
            else:
                db.add(
                    AttendanceMark(
                        session_id=sess.id,
                        student_id=item.student_id,
                        status=item.status,
                        note=item.note,
                    )
                )
            saved += 1
        from app.services.parent_alerts import notify_parent

        absent_ids = [item.student_id for item in marks_in if item.status == "absent"]
        if absent_ids:
            absent_students = (
                await db.execute(select(StudentProfile).where(StudentProfile.id.in_(absent_ids)))
            ).scalars().all()
            for student in absent_students:
                parent = None
                if student.parent_user_id:
                    parent = await db.get(User, student.parent_user_id)
                elif student.guardian_email:
                    parent = (
                        await db.execute(select(User).where(User.email == student.guardian_email.lower()))
                    ).scalar_one_or_none()
                if parent:
                    await notify_parent(
                        db,
                        parent.id,
                        title=f"Absence recorded — {student.full_name}",
                        body=f"{cg.name} · {session_date.isoformat()}",
                        kind="attendance",
                    )
        await db.commit()
        await db.refresh(sess)
        return {
            "id": sess.id,
            "class_group_id": cg.id,
            "class_name": cg.name,
            "session_date": sess.session_date.isoformat(),
            "status": sess.status,
            "marks_saved": saved,
            "message": "Attendance saved",
        }

    @router.get("/classes/{class_id}/roster")
    async def class_roster(
        class_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id)
        cg = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.id == class_id, ClassGroup.organisation_id == org.id)
            )
        ).scalar_one_or_none()
        if cg is None:
            raise HTTPException(status_code=404, detail="Class not found")
        rows = await _class_roster_rows(db, user, cg)
        return [
            {
                "student_id": s.id,
                "id": s.id,
                "full_name": s.full_name,
                "year_label": s.year_label,
                "guardian_name": s.guardian_name,
                "guardian_email": s.guardian_email,
                "photo_url": getattr(s, "photo_url", None),
                "status": s.status,
                "enrollment_id": e.id,
            }
            for s, e in rows
        ]

    async def _unique_parent_code(db: AsyncSession) -> str:
        for _ in range(20):
            code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
            exists = (
                await db.execute(select(ParentInvite).where(ParentInvite.short_code == code))
            ).scalar_one_or_none()
            if exists is None:
                return code
        raise HTTPException(status_code=500, detail="Could not allocate invite code")

    def _parent_invite_url(invite: ParentInvite) -> str:
        base = settings.hub_public_url.rstrip("/")
        if invite.short_code:
            return f"{base}/invite/parent?code={invite.short_code}"
        return f"{base}/invite/parent?token={invite.token}"

    @router.get("/parent-invites")
    async def list_parent_invites(
        organisation_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        rows = (
            await db.execute(
                select(ParentInvite)
                .where(ParentInvite.organisation_id == org.id)
                .order_by(ParentInvite.created_at.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "email": r.email,
                "parent_name": r.parent_name,
                "short_code": r.short_code,
                "status": r.status,
                "invite_url": _parent_invite_url(r),
                "message": r.message,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in rows
        ]

    @router.post("/parent-invites", status_code=201)
    async def create_parent_invite(
        payload: ParentInviteBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        invite_email = _contact_email(payload.email)
        invite = ParentInvite(
            organisation_id=org.id,
            email=invite_email,
            parent_name=payload.parent_name,
            token=secrets.token_urlsafe(24),
            short_code=await _unique_parent_code(db),
            message=payload.message,
            status="pending",
            invited_by=user.email,
            expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_days),
        )
        db.add(invite)
        await db.flush()
        url = _parent_invite_url(invite)
        if payload.send_email:
            send_template(
                "parent_invite",
                invite.email,
                name=invite.parent_name or "",
                email=invite.email,
                school_name=org.name,
                invite_url=url,
                invite_code=invite.short_code or "",
                message=invite.message or "",
            )
        await db.commit()
        await db.refresh(invite)
        return {
            "id": invite.id,
            "email": invite.email,
            "short_code": invite.short_code,
            "status": invite.status,
            "invite_url": url,
            "message": "Parent invite created",
        }

    @router.get("/parent-invites/lookup")
    async def lookup_parent_invite(
        token: str | None = None,
        code: str | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if not token and not code:
            raise HTTPException(status_code=400, detail="token or code required")
        if code:
            invite = (
                await db.execute(select(ParentInvite).where(ParentInvite.short_code == code.upper()))
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(ParentInvite).where(ParentInvite.token == token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == invite.organisation_id))
        ).scalar_one_or_none()
        return {
            "email": invite.email,
            "parent_name": invite.parent_name,
            "short_code": invite.short_code,
            "school": {"id": org.id, "name": org.name, "slug": org.slug} if org else None,
            "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
            "account_exists": (
                await db.execute(select(User.id).where(func.lower(User.email) == invite.email.strip().lower()))
            ).scalar_one_or_none()
            is not None,
        }

    @router.post("/parent-invites/accept", status_code=201)
    async def accept_parent_invite(
        payload: AcceptParentInviteBody,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        from app.core.security import create_token, hash_password

        if not payload.token and not payload.code:
            raise HTTPException(status_code=400, detail="token or code required")
        if payload.code:
            invite = (
                await db.execute(
                    select(ParentInvite).where(ParentInvite.short_code == payload.code.upper())
                )
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(ParentInvite).where(ParentInvite.token == payload.token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        if _invite_expired(invite.expires_at):
            raise HTTPException(status_code=410, detail="Invite expired")
        invite_org = await db.get(Organisation, invite.organisation_id)
        if invite_org is None or not await management_open(db, invite_org):
            raise HTTPException(status_code=403, detail=LOCKED_DETAIL)

        existing = (
            await db.execute(select(User).where(func.lower(User.email) == invite.email.strip().lower()))
        ).scalar_one_or_none()
        if existing is not None:
            if payload.full_name.strip():
                existing.full_name = payload.full_name.strip()
            user = existing
        else:
            pwd = (payload.password or "").strip()
            if len(pwd) < 8:
                raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
            user = User(
                email=invite.email,
                password_hash=hash_password(pwd),
                full_name=payload.full_name.strip(),
                preferred_language="en",
                global_role=GlobalRole.user,
            )
            db.add(user)
            await db.flush()
        already = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == user.id,
                    Membership.organisation_id == invite.organisation_id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        if already is None:
            db.add(
                Membership(
                    user_id=user.id,
                    organisation_id=invite.organisation_id,
                    role=MembershipRole.parent,
                )
            )
        invite.status = "accepted"
        invite.accepted_at = datetime.now(timezone.utc)
        from app.services.family import link_parent_students

        await link_parent_students(db, user, invite.organisation_id)
        linked_rows = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.organisation_id == invite.organisation_id,
                    StudentProfile.parent_user_id == user.id,
                )
            )
        ).scalars().all()
        for student in linked_rows:
            student.guardian_email = (user.email or invite.email).strip().lower()
            student.guardian_name = student.guardian_name or user.full_name
        await db.commit()
        extra = {"role": user.global_role.value, "lang": user.preferred_language}
        return {
            "access_token": create_token(subject=str(user.id), token_type="access", extra=extra),
            "refresh_token": create_token(subject=str(user.id), token_type="refresh", extra=extra),
            "token_type": "bearer",
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
            "organisation_id": invite.organisation_id,
        }

    @router.post("/parent-invites/{invite_id}/resend")
    async def resend_parent_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        invite = (
            await db.execute(
                select(ParentInvite).where(
                    ParentInvite.id == invite_id,
                    ParentInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot resend — invite is {invite.status}")
        invite.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        url = _parent_invite_url(invite)
        send_template(
            "parent_invite",
            invite.email,
            name=invite.parent_name or "",
            email=invite.email,
            school_name=org.name,
            invite_url=url,
            invite_code=invite.short_code or "",
            message=invite.message or "",
        )
        await db.commit()
        return {"ok": True, "invite_url": url, "short_code": invite.short_code, "status": invite.status}

    @router.post("/parent-invites/{invite_id}/revoke")
    async def revoke_parent_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        invite = (
            await db.execute(
                select(ParentInvite).where(
                    ParentInvite.id == invite_id,
                    ParentInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot revoke — invite is {invite.status}")
        invite.status = "revoked"
        await db.commit()
        return {"ok": True, "id": invite.id, "status": invite.status}

    @router.get("/student-invites")
    async def list_student_invites(
        organisation_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        if not _is_school_admin(user, org.id) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="School admin only")
        rows = (
            await db.execute(
                select(StudentInvite)
                .where(StudentInvite.organisation_id == org.id)
                .order_by(StudentInvite.created_at.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "email": r.email,
                "student_id": r.student_id,
                "student_name": r.student_name,
                "short_code": r.short_code,
                "status": r.status,
                "invite_url": _student_invite_url(r),
                "message": r.message,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in rows
        ]

    @router.post("/student-invites", status_code=201)
    async def create_student_invite(
        payload: StudentInviteBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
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
        if not await _staff_may_invite_student(db, user, student):
            raise HTTPException(status_code=403, detail="Not allowed to invite this student")
        info = await _create_student_invite(
            db,
            org=org,
            student=student,
            email=str(payload.email),
            invited_by=user.email,
            student_name=payload.student_name,
            message=payload.message,
            send_email=payload.send_email,
            expires_days=payload.expires_days,
        )
        await db.commit()
        return info

    @router.get("/student-invites/lookup")
    async def lookup_student_invite(
        token: str | None = None,
        code: str | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if not token and not code:
            raise HTTPException(status_code=400, detail="token or code required")
        if code:
            invite = (
                await db.execute(
                    select(StudentInvite).where(StudentInvite.short_code == code.upper())
                )
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(StudentInvite).where(StudentInvite.token == token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        if _invite_expired(invite.expires_at):
            raise HTTPException(status_code=410, detail="Invite expired")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == invite.organisation_id))
        ).scalar_one_or_none()
        student = await db.get(StudentProfile, invite.student_id)
        return {
            "email": invite.email,
            "student_name": invite.student_name or (student.full_name if student else None),
            "student_id": invite.student_id,
            "short_code": invite.short_code,
            "school": {"id": org.id, "name": org.name, "slug": org.slug} if org else None,
            "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
            "account_exists": (
                await db.execute(select(User.id).where(User.email == invite.email))
            ).scalar_one_or_none()
            is not None,
        }

    @router.post("/student-invites/accept", status_code=201)
    async def accept_student_invite(
        payload: AcceptStudentInviteBody,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        from app.core.security import create_token, hash_password

        if not payload.token and not payload.code:
            raise HTTPException(status_code=400, detail="token or code required")
        if payload.code:
            invite = (
                await db.execute(
                    select(StudentInvite).where(StudentInvite.short_code == payload.code.upper())
                )
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(StudentInvite).where(StudentInvite.token == payload.token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        if _invite_expired(invite.expires_at):
            raise HTTPException(status_code=410, detail="Invite expired")

        student = await db.get(StudentProfile, invite.student_id)
        if student is None or student.organisation_id != invite.organisation_id:
            raise HTTPException(status_code=404, detail="Student not found")
        if student.user_id:
            raise HTTPException(status_code=400, detail="Student already has a login")

        existing = (
            await db.execute(select(User).where(User.email == invite.email))
        ).scalar_one_or_none()
        if existing is not None:
            has_tutor = (
                await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == existing.id))
            ).scalar_one_or_none()
            if has_tutor is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is a private tutor — use a different email for the student login",
                )
            linked_elsewhere = (
                await db.execute(
                    select(StudentProfile.id).where(
                        StudentProfile.user_id == existing.id,
                        StudentProfile.id != student.id,
                    )
                )
            ).scalar_one_or_none()
            if linked_elsewhere is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is already linked to another student",
                )
            if payload.full_name.strip():
                existing.full_name = payload.full_name.strip()
            user = existing
        else:
            pwd = (payload.password or "").strip()
            if len(pwd) < 8:
                raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
            user = User(
                email=invite.email,
                password_hash=hash_password(pwd),
                full_name=payload.full_name.strip(),
                preferred_language="en",
                global_role=GlobalRole.user,
            )
            db.add(user)
            await db.flush()

        already = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == user.id,
                    Membership.organisation_id == invite.organisation_id,
                    Membership.role == MembershipRole.student,
                )
            )
        ).scalar_one_or_none()
        if already is None:
            db.add(
                Membership(
                    user_id=user.id,
                    organisation_id=invite.organisation_id,
                    role=MembershipRole.student,
                )
            )
        student.user_id = user.id
        invite.status = "accepted"
        invite.accepted_at = datetime.now(timezone.utc)
        await db.commit()
        extra = {"role": user.global_role.value, "lang": user.preferred_language}
        return {
            "access_token": create_token(subject=str(user.id), token_type="access", extra=extra),
            "refresh_token": create_token(subject=str(user.id), token_type="refresh", extra=extra),
            "token_type": "bearer",
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
            "organisation_id": invite.organisation_id,
            "student_id": student.id,
            "student_user_id": user.id,
        }

    @router.post("/parent/children/{student_id}/student-invite", status_code=201)
    async def parent_mint_student_login(
        student_id: int,
        payload: ParentMintStudentLoginBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        student = (
            await db.execute(select(StudentProfile).where(StudentProfile.id == student_id))
        ).scalar_one_or_none()
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        from app.services.family import parent_owns_student

        if not await parent_owns_student(db, user, student):
            raise HTTPException(status_code=403, detail="Only the linked parent can create this login")
        org = await db.get(Organisation, student.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="School not found")
        if not await management_open(db, org):
            raise HTTPException(status_code=403, detail=LOCKED_DETAIL)
        info = await _create_student_invite(
            db,
            org=org,
            student=student,
            email=str(payload.email),
            invited_by=user.email,
            student_name=student.full_name,
            message=payload.message,
            send_email=payload.send_email,
            expires_days=payload.expires_days,
        )
        await db.commit()
        return info

    async def _unique_teacher_code(db: AsyncSession) -> str:
        for _ in range(20):
            code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
            exists = (
                await db.execute(select(TeacherInvite).where(TeacherInvite.short_code == code))
            ).scalar_one_or_none()
            if exists is None:
                return code
        raise HTTPException(status_code=500, detail="Could not allocate invite code")

    def _teacher_invite_url(invite: TeacherInvite) -> str:
        base = settings.hub_public_url.rstrip("/")
        if invite.short_code:
            return f"{base}/invite/teacher?code={invite.short_code}"
        return f"{base}/invite/teacher?token={invite.token}"

    @router.get("/teacher-invites")
    async def list_teacher_invites(
        organisation_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        rows = (
            await db.execute(
                select(TeacherInvite)
                .where(TeacherInvite.organisation_id == org.id)
                .order_by(TeacherInvite.created_at.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "email": r.email,
                "teacher_name": r.teacher_name,
                "status": r.status,
                "short_code": r.short_code,
                "role": getattr(r, "role", None) or "teacher",
                "invite_url": _teacher_invite_url(r),
                "message": r.message,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "expires_at": r.expires_at.isoformat() if r.expires_at else None,
            }
            for r in rows
        ]

    @router.post("/teacher-invites", status_code=201)
    async def create_teacher_invite(
        payload: TeacherInviteBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        email = payload.email.lower().strip()
        existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if existing is not None:
            has_tutor = (
                await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == existing.id))
            ).scalar_one_or_none()
            if has_tutor is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is a private tutor account — invite a different email for school teaching",
                )
        role_raw = (payload.role or "teacher").strip().lower()
        try:
            invite_role = MembershipRole(role_raw)
        except ValueError as e:
            raise HTTPException(status_code=400, detail="Invalid staff role") from e
        if invite_role not in (
            MembershipRole.teacher,
            MembershipRole.assistant,
            MembershipRole.school_manager,
            MembershipRole.accountant,
            MembershipRole.school_admin,
        ):
            raise HTTPException(status_code=400, detail="Invalid staff role for invite")
        invite = TeacherInvite(
            organisation_id=org.id,
            email=email,
            teacher_name=payload.teacher_name,
            role=invite_role.value,
            token=secrets.token_urlsafe(24),
            short_code=await _unique_teacher_code(db),
            message=payload.message,
            status="pending",
            invited_by=user.email,
            expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_days),
        )
        db.add(invite)
        await db.flush()
        url = _teacher_invite_url(invite)
        role_label = invite_role.value.replace("_", " ")
        if payload.send_email:
            send_template(
                "staff_invite",
                invite.email,
                name=invite.teacher_name or "",
                email=invite.email,
                school_name=org.name,
                role=invite_role.value,
                invite_url=url,
                invite_code=invite.short_code or "",
                message=invite.message or "",
            )
        await db.commit()
        await db.refresh(invite)
        return {
            "id": invite.id,
            "email": invite.email,
            "short_code": invite.short_code,
            "status": invite.status,
            "invite_url": url,
            "message": "Teacher invite created",
        }

    @router.get("/teacher-invites/lookup")
    async def lookup_teacher_invite(
        token: str | None = None,
        code: str | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if not token and not code:
            raise HTTPException(status_code=400, detail="token or code required")
        if code:
            invite = (
                await db.execute(select(TeacherInvite).where(TeacherInvite.short_code == code.upper()))
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(TeacherInvite).where(TeacherInvite.token == token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == invite.organisation_id))
        ).scalar_one_or_none()
        return {
            "email": invite.email,
            "teacher_name": invite.teacher_name,
            "short_code": invite.short_code,
            "role": getattr(invite, "role", None) or "teacher",
            "school": {"id": org.id, "name": org.name, "slug": org.slug} if org else None,
            "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
            "account_exists": (
                await db.execute(select(User.id).where(User.email == invite.email))
            ).scalar_one_or_none()
            is not None,
        }

    @router.post("/teacher-invites/accept", status_code=201)
    async def accept_teacher_invite(
        payload: AcceptTeacherInviteBody,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        from app.core.security import create_token, hash_password

        if not payload.token and not payload.code:
            raise HTTPException(status_code=400, detail="token or code required")
        if payload.code:
            invite = (
                await db.execute(
                    select(TeacherInvite).where(TeacherInvite.short_code == payload.code.upper())
                )
            ).scalar_one_or_none()
        else:
            invite = (
                await db.execute(select(TeacherInvite).where(TeacherInvite.token == payload.token))
            ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")

        existing = (await db.execute(select(User).where(User.email == invite.email))).scalar_one_or_none()
        if existing is not None:
            has_tutor = (
                await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == existing.id))
            ).scalar_one_or_none()
            if has_tutor is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is a private tutor — use a different email for school teaching",
                )
            # Existing non-tutor user: attach school membership only.
            try:
                invite_role = MembershipRole(getattr(invite, "role", None) or "teacher")
            except ValueError:
                invite_role = MembershipRole.teacher
            already = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == existing.id,
                        Membership.organisation_id == invite.organisation_id,
                        Membership.role == invite_role,
                    )
                )
            ).scalar_one_or_none()
            if already is None:
                db.add(
                    Membership(
                        user_id=existing.id,
                        organisation_id=invite.organisation_id,
                        role=invite_role,
                    )
                )
            if payload.full_name.strip():
                existing.full_name = payload.full_name.strip()
            user = existing
        else:
            try:
                invite_role = MembershipRole(getattr(invite, "role", None) or "teacher")
            except ValueError:
                invite_role = MembershipRole.teacher
            pwd = (payload.password or "").strip()
            if len(pwd) < 8:
                raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
            user = User(
                email=invite.email,
                password_hash=hash_password(pwd),
                full_name=payload.full_name.strip(),
                preferred_language="en",
                global_role=GlobalRole.user,
            )
            db.add(user)
            await db.flush()
            db.add(
                Membership(
                    user_id=user.id,
                    organisation_id=invite.organisation_id,
                    role=invite_role,
                )
            )
        invite.status = "accepted"
        invite.accepted_at = datetime.now(timezone.utc)
        await db.commit()
        extra = {"role": user.global_role.value, "lang": user.preferred_language}
        return {
            "access_token": create_token(subject=str(user.id), token_type="access", extra=extra),
            "refresh_token": create_token(subject=str(user.id), token_type="refresh", extra=extra),
            "token_type": "bearer",
            "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
            "organisation_id": invite.organisation_id,
        }

    @router.post("/teacher-invites/{invite_id}/resend")
    async def resend_teacher_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        invite = (
            await db.execute(
                select(TeacherInvite).where(
                    TeacherInvite.id == invite_id,
                    TeacherInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot resend — invite is {invite.status}")
        invite.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        url = _teacher_invite_url(invite)
        send_template(
            "staff_invite",
            invite.email,
            name=invite.teacher_name or "",
            email=invite.email,
            school_name=org.name,
            role=getattr(invite, "role", None) or "teacher",
            invite_url=url,
            invite_code=invite.short_code or "",
            message=invite.message or "",
        )
        await db.commit()
        return {"ok": True, "invite_url": url, "short_code": invite.short_code, "status": invite.status}

    @router.post("/teacher-invites/{invite_id}/revoke")
    async def revoke_teacher_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        if not _is_school_admin(user, org.id):
            raise HTTPException(status_code=403, detail="School admin only")
        invite = (
            await db.execute(
                select(TeacherInvite).where(
                    TeacherInvite.id == invite_id,
                    TeacherInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot revoke — invite is {invite.status}")
        invite.status = "revoked"
        await db.commit()
        return {"ok": True, "id": invite.id, "status": invite.status}

    @router.post("/student-invites/{invite_id}/resend")
    async def resend_student_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        invite = (
            await db.execute(
                select(StudentInvite).where(
                    StudentInvite.id == invite_id,
                    StudentInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        student = await db.get(StudentProfile, invite.student_id)
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        if not await _staff_may_invite_student(db, user, student):
            raise HTTPException(status_code=403, detail="Not allowed to resend this invite")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot resend — invite is {invite.status}")
        invite.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
        url = _student_invite_url(invite)
        send_template(
            "student_invite",
            invite.email,
            name=invite.student_name or "",
            email=invite.email,
            school_name=org.name,
            invite_url=url,
            invite_code=invite.short_code or "",
            message=invite.message or "",
        )
        await db.commit()
        return {"ok": True, "invite_url": url, "short_code": invite.short_code, "status": invite.status}

    @router.post("/student-invites/{invite_id}/revoke")
    async def revoke_student_invite(
        invite_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="staff")
        invite = (
            await db.execute(
                select(StudentInvite).where(
                    StudentInvite.id == invite_id,
                    StudentInvite.organisation_id == org.id,
                )
            )
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        student = await db.get(StudentProfile, invite.student_id)
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        if not await _staff_may_invite_student(db, user, student):
            raise HTTPException(status_code=403, detail="Not allowed to revoke this invite")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot revoke — invite is {invite.status}")
        invite.status = "revoked"
        await db.commit()
        return {"ok": True, "id": invite.id, "status": invite.status}

    async def _ensure_join_code(db: AsyncSession, org: Organisation) -> str:
        if org.join_code:
            return org.join_code
        for _ in range(20):
            code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
            exists = (
                await db.execute(select(Organisation).where(Organisation.join_code == code))
            ).scalar_one_or_none()
            if exists is None:
                org.join_code = code
                await db.flush()
                return code
        raise HTTPException(status_code=500, detail="Could not allocate join code")

    def _join_url(code: str) -> str:
        base = settings.hub_public_url.rstrip("/")
        return f"{base}/join/{code}"

    @router.get("/join-code")
    async def get_join_code(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        code = await _ensure_join_code(db, org)
        await db.commit()
        return {
            "organisation_id": org.id,
            "school_name": org.name,
            "join_code": code,
            "join_url": _join_url(code),
        }

    @router.post("/join-code/rotate")
    async def rotate_join_code(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_user(db, user, organisation_id, feature="students")
        org.join_code = None
        code = await _ensure_join_code(db, org)
        await db.commit()
        return {
            "organisation_id": org.id,
            "school_name": org.name,
            "join_code": code,
            "join_url": _join_url(code),
            "message": "Join code rotated",
        }

    @router.get("/join/{code}")
    async def lookup_join_code(code: str, db: AsyncSession = Depends(get_db)) -> dict:
        org = (
            await db.execute(select(Organisation).where(Organisation.join_code == code.upper()))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Join code not found")
        return {
            "join_code": org.join_code,
            "school": {"id": org.id, "name": org.name, "slug": org.slug, "city": org.city},
            "join_url": _join_url(org.join_code or code),
        }

    @router.post("/join-code/link-password")
    async def set_parent_link_password(
        payload: SetLinkPasswordBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """School staff set the PIN parents use after scanning the QR to link children."""
        org = await _org_for_user(db, user, payload.organisation_id, feature="students")
        org.parent_link_password_hash = hash_password(payload.password)
        await db.commit()
        return {"organisation_id": org.id, "school_name": org.name, "link_password_set": True}

    @router.post("/join")
    async def join_school_by_code(
        payload: JoinByCodeBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = (
            await db.execute(
                select(Organisation).where(Organisation.join_code == payload.code.upper().strip())
            )
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Join code not found")
        if not await management_open(db, org):
            raise HTTPException(status_code=403, detail=LOCKED_DETAIL)
        existing = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == user.id,
                    Membership.organisation_id == org.id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        joined = False
        if existing is None:
            db.add(
                Membership(
                    user_id=user.id,
                    organisation_id=org.id,
                    role=MembershipRole.parent,
                )
            )
            joined = True

        linked_children = 0
        user_email = (user.email or "").strip().lower()
        school_students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id))
        ).scalars().all()
        from app.services.family import ensure_family_child_for_student

        for student in school_students:
            guardian = (student.guardian_email or "").strip().lower()
            if student.parent_user_id != user.id and not (user_email and guardian == user_email):
                continue
            student.guardian_email = user_email or student.guardian_email
            student.guardian_name = student.guardian_name or user.full_name
            student.parent_user_id = user.id
            linked_children += 1
            try:
                await ensure_family_child_for_student(db, user, student)
            except HTTPException as exc:
                if exc.status_code != 409:
                    raise
        if payload.link_password:
            if not org.parent_link_password_hash or not verify_password(
                payload.link_password, org.parent_link_password_hash
            ):
                raise HTTPException(status_code=400, detail="Invalid school link password")
            from app.services.family import ensure_family_child_for_student

            students = (
                await db.execute(
                    select(StudentProfile).where(StudentProfile.organisation_id == org.id)
                )
            ).scalars().all()
            confirm_ids = set(payload.student_ids or [])
            open_emails = {"", "unassigned", "pending@link.madrasti", "open@link.local"}
            for s in students:
                email = (s.guardian_email or "").strip().lower()
                already_tied = s.parent_user_id == user.id or email == user.email.lower()
                explicit = s.id in confirm_ids and (already_tied or email in open_emails)
                if not already_tied and not explicit:
                    continue
                already_counted = s.parent_user_id == user.id
                s.guardian_email = user.email.lower()
                s.guardian_name = s.guardian_name or user.full_name
                s.parent_user_id = user.id
                if not already_counted:
                    linked_children += 1
                try:
                    await ensure_family_child_for_student(db, user, s)
                except HTTPException as exc:
                    if exc.status_code != 409:
                        raise

        await db.commit()
        return {
            "organisation_id": org.id,
            "school_name": org.name,
            "joined": joined,
            "linked_children": linked_children,
            "message": (
                f"Joined {org.name}"
                + (f" · linked {linked_children} child(ren)" if linked_children else "")
            ),
        }

    @router.get("/parent/children")
    async def parent_children(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.services.family import load_parent_students, parent_owns_student_clause

        await load_parent_students(db, user)
        await db.commit()
        stmt = (
            select(StudentProfile, Organisation)
            .join(Organisation, Organisation.id == StudentProfile.organisation_id)
            .where(parent_owns_student_clause(user))
        )

        rows = (await db.execute(stmt.order_by(StudentProfile.full_name))).all()
        out = []
        for s, org in rows:
            if not await management_open(db, org):
                continue
            enrolls = (
                await db.execute(
                    select(Enrollment, ClassGroup)
                    .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
                    .where(Enrollment.student_id == s.id, Enrollment.status == "Active")
                )
            ).all()
            enroll = enrolls[0] if enrolls else None
            total = (
                await db.execute(
                    select(func.count()).select_from(AttendanceMark).where(AttendanceMark.student_id == s.id)
                )
            ).scalar_one()
            present = (
                await db.execute(
                    select(func.count())
                    .select_from(AttendanceMark)
                    .where(
                        AttendanceMark.student_id == s.id,
                        AttendanceMark.status.in_(["present", "late"]),
                    )
                )
            ).scalar_one()
            rate = f"{int(round(100 * present / total))}%" if total else "—"
            login = await db.get(User, s.user_id) if s.user_id else None
            out.append(
                {
                    "id": s.id,
                    "full_name": s.full_name,
                    "year_label": s.year_label,
                    "status": s.status,
                    "school_name": org.name,
                    "school_id": org.id,
                    "class_group_id": enroll[1].id if enroll else None,
                    "class_name": enroll[1].name if enroll else None,
                    "class_names": [row[1].name for row in enrolls],
                    "teacher_name": enroll[1].teacher_name if enroll else None,
                    "attendance_rate": rate,
                    "user_id": s.user_id,
                    "has_login": bool(s.user_id),
                    "username": login.username if login else None,
                    "family_child_id": s.family_child_id,
                }
            )
        return out

    @router.get("/parent/attendance")
    async def parent_attendance(
        limit: int = Query(40, ge=1, le=100),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        children = await parent_children(db=db, user=user)
        ids = [c["id"] for c in children]
        if not ids:
            return []
        rows = (
            await db.execute(
                select(AttendanceMark, AttendanceSession, ClassGroup, StudentProfile)
                .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                .join(StudentProfile, StudentProfile.id == AttendanceMark.student_id)
                .where(AttendanceMark.student_id.in_(ids))
                .order_by(AttendanceSession.session_date.desc())
                .limit(limit)
            )
        ).all()
        return [
            {
                "date": sess.session_date.isoformat(),
                "child": student.full_name,
                "student_id": student.id,
                "session": cg.name,
                "status": mark.status.capitalize(),
            }
            for mark, sess, cg, student in rows
        ]

    @router.get("/parent/family-children")
    async def parent_family_children(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.models import FamilyChild
        from app.services.family import load_parent_students

        await load_parent_students(db, user)
        await db.commit()
        rows = (
            await db.execute(
                select(FamilyChild)
                .where(FamilyChild.parent_user_id == user.id)
                .order_by(FamilyChild.full_name)
            )
        ).scalars().all()
        out = []
        for child in rows:
            login = await db.get(User, child.user_id) if child.user_id else None
            schools = (
                await db.execute(
                    select(StudentProfile, Organisation)
                    .join(Organisation, Organisation.id == StudentProfile.organisation_id)
                    .where(
                        StudentProfile.family_child_id == child.id,
                        StudentProfile.parent_user_id == user.id,
                    )
                )
            ).all()
            out.append(
                {
                    "id": child.id,
                    "full_name": child.full_name,
                    "user_id": child.user_id,
                    "username": login.username if login else None,
                    "has_login": bool(child.user_id),
                    "has_pin": bool(getattr(child, "pin_hash", None)),
                    "is_active": bool(login.is_active) if login else False,
                    "schools": [
                        {"id": org.id, "name": org.name, "student_id": student.id}
                        for student, org in schools
                    ],
                }
            )
        return out

    @router.post("/parent/family-children/{child_id}/pin")
    async def parent_set_child_pin(
        child_id: int,
        payload: KidsPinBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import family_child_for_parent
        from app.services.kids_mode import set_child_pin

        child = await family_child_for_parent(db, user, child_id)
        await set_child_pin(db, user, child, payload.pin)
        return {"ok": True, "has_pin": True}

    @router.post("/parent/family-children/{child_id}/pin/verify")
    async def parent_verify_child_pin(
        child_id: int,
        payload: KidsPinBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import family_child_for_parent
        from app.services.kids_mode import verify_child_pin

        child = await family_child_for_parent(db, user, child_id)
        await verify_child_pin(db, user, child, payload.pin)
        return {"ok": True}

    @router.post("/parent/family-children", status_code=201)
    async def parent_create_family_child(
        payload: FamilyChildCreateBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.models import FamilyChild
        from app.services.family import create_child_login, is_child_login

        if is_child_login(user):
            raise HTTPException(status_code=403, detail="A child login cannot add children")
        if not (user.email or "").strip() or "@" not in user.email:
            raise HTTPException(status_code=400, detail="Parent email is required")
        name = payload.full_name.strip()
        if len(name) < 2:
            raise HTTPException(status_code=400, detail="Enter the child name")
        child = FamilyChild(parent_user_id=user.id, full_name=name)
        db.add(child)
        await db.flush()
        login = await create_child_login(
            db,
            parent=user,
            child=child,
            username=payload.username,
            password=payload.password,
        )
        await db.commit()
        return {
            "id": child.id,
            "full_name": child.full_name,
            "username": login.username,
            "has_login": True,
        }

    @router.post("/parent/family-children/{child_id}/login", status_code=201)
    async def parent_create_family_child_login(
        child_id: int,
        payload: ChildLoginBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import create_child_login, family_child_for_parent, is_child_login

        if is_child_login(user):
            raise HTTPException(status_code=403, detail="A child login cannot add children")
        child = await family_child_for_parent(db, user, child_id)
        if child.user_id:
            raise HTTPException(status_code=400, detail="This child already has a login")
        login = await create_child_login(
            db,
            parent=user,
            child=child,
            username=payload.username,
            password=payload.password,
        )
        await db.commit()
        return {
            "id": child.id,
            "full_name": child.full_name,
            "username": login.username,
            "has_login": True,
        }

    @router.post("/parent/family-children/{child_id}/school", status_code=201)
    async def parent_add_child_school(
        child_id: int,
        payload: FamilyChildSchoolBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import family_child_for_parent, is_child_login

        if is_child_login(user):
            raise HTTPException(status_code=403, detail="A child login cannot add a school")
        child = await family_child_for_parent(db, user, child_id)
        code = payload.code.upper().strip()
        invite = (
            await db.execute(select(ParentInvite).where(ParentInvite.short_code == code))
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite code not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        if _invite_expired(invite.expires_at):
            raise HTTPException(status_code=410, detail="Invite expired")
        if (invite.email or "").strip().lower() != (user.email or "").strip().lower():
            raise HTTPException(status_code=403, detail="This invite is for a different email")
        org = await db.get(Organisation, invite.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Invite code not found")
        if not await management_open(db, org):
            raise HTTPException(status_code=403, detail=LOCKED_DETAIL)
        existing_membership = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == user.id,
                    Membership.organisation_id == org.id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        if existing_membership is None:
            db.add(Membership(user_id=user.id, organisation_id=org.id, role=MembershipRole.parent))
        student = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.organisation_id == org.id,
                    StudentProfile.family_child_id == child.id,
                )
            )
        ).scalar_one_or_none()
        if student is None and payload.link_password:
            open_emails = {"", "unassigned", "pending@link.madrasti", "open@link.local"}
            candidates = (
                await db.execute(
                    select(StudentProfile).where(
                        StudentProfile.organisation_id == org.id,
                        func.lower(StudentProfile.full_name) == child.full_name.lower(),
                    )
                )
            ).scalars().all()
            for row in candidates:
                email = (row.guardian_email or "").strip().lower()
                if row.parent_user_id in (None, user.id) and (
                    row.parent_user_id == user.id or email == (user.email or "").lower() or email in open_emails
                ):
                    student = row
                    break
        if student is None:
            await require_student_capacity(db, org)
            student = StudentProfile(
                organisation_id=org.id,
                full_name=child.full_name,
                guardian_name=user.full_name,
                guardian_email=(user.email or "").lower() or None,
                parent_user_id=user.id,
                family_child_id=child.id,
                user_id=child.user_id,
                status="Active",
            )
            db.add(student)
            await db.flush()
        else:
            if student.family_child_id and student.family_child_id != child.id:
                raise HTTPException(status_code=400, detail="This school record belongs to another child")
            student.family_child_id = child.id
            student.parent_user_id = user.id
            student.guardian_email = student.guardian_email or (user.email or "").lower() or None
            if child.user_id and student.user_id is None:
                student.user_id = child.user_id
        invite.status = "accepted"
        invite.accepted_at = datetime.now(timezone.utc)
        from app.services.family import link_parent_students

        await link_parent_students(db, user, org.id)
        await db.commit()
        return {
            "family_child_id": child.id,
            "student_id": student.id,
            "school_id": org.id,
            "school_name": org.name,
        }

    @router.delete("/parent/family-children/{child_id}/school/{school_id}")
    async def parent_remove_child_school(
        child_id: int,
        school_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import family_child_for_parent, is_child_login

        if is_child_login(user):
            raise HTTPException(status_code=403, detail="A child login cannot remove a school")
        child = await family_child_for_parent(db, user, child_id)
        rows = (
            await db.execute(
                select(StudentProfile).where(
                    StudentProfile.family_child_id == child.id,
                    StudentProfile.organisation_id == school_id,
                    StudentProfile.parent_user_id == user.id,
                )
            )
        ).scalars().all()
        if not rows:
            raise HTTPException(status_code=404, detail="This child is not linked to that school")
        parent_email = (user.email or "").strip().lower()
        for student in rows:
            student.parent_user_id = None
            student.family_child_id = None
            # Parent ownership also matches guardian_email. Clear it so the unlink stays in place.
            if (student.guardian_email or "").strip().lower() == parent_email:
                student.guardian_email = None
        remaining = (
            await db.execute(
                select(StudentProfile.id).where(
                    StudentProfile.parent_user_id == user.id,
                    StudentProfile.organisation_id == school_id,
                ).limit(1)
            )
        ).scalar_one_or_none()
        if remaining is None:
            membership = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == user.id,
                        Membership.organisation_id == school_id,
                        Membership.role == MembershipRole.parent,
                    )
                )
            ).scalar_one_or_none()
            if membership is not None:
                await db.delete(membership)
        await db.commit()
        return {"ok": True, "family_child_id": child.id, "school_id": school_id}

    @router.post("/parent/children/{student_id}/login", status_code=201)
    async def parent_create_student_login(
        student_id: int,
        payload: ChildLoginBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import (
            create_child_login,
            ensure_family_child_for_student,
            parent_owns_student,
        )

        student = await db.get(StudentProfile, student_id)
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        if not await parent_owns_student(db, user, student):
            raise HTTPException(status_code=403, detail="Only the linked parent can create this login")
        if student.user_id:
            raise HTTPException(status_code=400, detail="This child already has a login")
        org = await db.get(Organisation, student.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="School not found")
        if not await management_open(db, org):
            raise HTTPException(status_code=403, detail=LOCKED_DETAIL)
        child = await ensure_family_child_for_student(
            db,
            user,
            student,
            family_child_id=payload.family_child_id,
            force_create=payload.create_new,
        )
        login = await create_child_login(
            db,
            parent=user,
            child=child,
            username=payload.username,
            password=payload.password,
            organisation_id=student.organisation_id,
        )
        await db.commit()
        return {
            "student_id": student.id,
            "family_child_id": child.id,
            "username": login.username,
            "has_login": True,
        }

    async def _resolve_parent_child(
        db: AsyncSession,
        user: User,
        *,
        family_child_id: int | None = None,
        student_id: int | None = None,
    ):
        from app.models import FamilyChild
        from app.services.family import (
            ensure_family_child_for_student,
            family_child_for_parent,
            parent_owns_student,
        )

        child = None
        student = None
        if family_child_id is not None:
            child = await family_child_for_parent(db, user, family_child_id)
        if student_id is not None:
            student = await db.get(StudentProfile, student_id)
            if student is None:
                raise HTTPException(status_code=404, detail="Student not found")
            if not await parent_owns_student(db, user, student):
                raise HTTPException(status_code=403, detail="Only the linked parent can manage this child")
            if child is None:
                child = await ensure_family_child_for_student(db, user, student)
            elif student.family_child_id and student.family_child_id != child.id:
                raise HTTPException(status_code=400, detail="This student is linked to a different child")
        if child is None:
            raise HTTPException(status_code=400, detail="family_child_id or student_id is required")
        return child, student

    @router.post("/parent/children/{student_id}/link")
    async def parent_link_student_child(
        student_id: int,
        payload: ChildLinkBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import ensure_family_child_for_student, parent_owns_student

        student = await db.get(StudentProfile, student_id)
        if student is None:
            raise HTTPException(status_code=404, detail="Student not found")
        if not await parent_owns_student(db, user, student):
            raise HTTPException(status_code=403, detail="Only the linked parent can link this child")
        if not payload.family_child_id and not payload.create_new:
            raise HTTPException(status_code=400, detail="Choose a family child or create a new one")
        child = await ensure_family_child_for_student(
            db,
            user,
            student,
            family_child_id=payload.family_child_id,
            force_create=payload.create_new,
        )
        await db.commit()
        return {"student_id": student.id, "family_child_id": child.id, "full_name": child.full_name}

    @router.get("/parent/child-login/status")
    async def parent_child_login_status(
        family_child_id: int | None = None,
        student_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        child, student = await _resolve_parent_child(
            db, user, family_child_id=family_child_id, student_id=student_id
        )
        login = await db.get(User, child.user_id) if child.user_id else None
        return {
            "family_child_id": child.id,
            "student_id": student.id if student is not None else None,
            "full_name": child.full_name,
            "has_login": bool(child.user_id),
            "username": login.username if login else None,
            "is_active": bool(login.is_active) if login else False,
        }

    @router.post("/parent/child-login/reset-password")
    async def parent_reset_child_password(
        payload: ChildPasswordBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import parent_can_manage_child_login

        child, student = await _resolve_parent_child(
            db, user, family_child_id=payload.family_child_id, student_id=payload.student_id
        )
        if not child.user_id:
            raise HTTPException(status_code=400, detail="This child does not have a login yet")
        login = await db.get(User, child.user_id)
        if login is None or not await parent_can_manage_child_login(db, user, login):
            raise HTTPException(status_code=400, detail="This child login cannot be reset here")
        login.password_hash = hash_password(payload.password)
        login.is_active = True
        await db.commit()
        return {
            "ok": True,
            "family_child_id": child.id,
            "student_id": student.id if student is not None else None,
            "username": login.username,
        }

    @router.post("/parent/child-login/enable")
    async def parent_enable_child_login(
        payload: ChildLoginRefBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import parent_can_manage_child_login

        child, student = await _resolve_parent_child(
            db, user, family_child_id=payload.family_child_id, student_id=payload.student_id
        )
        if not child.user_id:
            raise HTTPException(status_code=400, detail="This child does not have a login yet")
        login = await db.get(User, child.user_id)
        if login is None or not await parent_can_manage_child_login(db, user, login):
            raise HTTPException(status_code=400, detail="This child login cannot be enabled here")
        login.is_active = True
        await db.commit()
        return {
            "ok": True,
            "family_child_id": child.id,
            "student_id": student.id if student is not None else None,
            "username": login.username,
            "is_active": True,
        }

    @router.post("/parent/child-login/disable")
    async def parent_disable_child_login(
        payload: ChildLoginRefBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import parent_can_manage_child_login

        child, student = await _resolve_parent_child(
            db, user, family_child_id=payload.family_child_id, student_id=payload.student_id
        )
        if not child.user_id:
            raise HTTPException(status_code=400, detail="This child does not have a login yet")
        login = await db.get(User, child.user_id)
        if login is None or not await parent_can_manage_child_login(db, user, login):
            raise HTTPException(status_code=400, detail="This child login cannot be disabled here")
        login.is_active = False
        await db.commit()
        return {
            "ok": True,
            "family_child_id": child.id,
            "student_id": student.id if student is not None else None,
            "username": login.username,
            "is_active": False,
        }

    @router.post("/parent/child-login/username")
    async def parent_set_child_username(
        payload: ChildUsernameBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.family import parent_can_manage_child_login, set_child_username

        child, student = await _resolve_parent_child(
            db, user, family_child_id=payload.family_child_id, student_id=payload.student_id
        )
        if not child.user_id:
            raise HTTPException(status_code=400, detail="This child does not have a login yet")
        login = await db.get(User, child.user_id)
        if login is None or not await parent_can_manage_child_login(db, user, login):
            raise HTTPException(status_code=400, detail="This child login cannot be changed here")
        username = await set_child_username(db, login, payload.username)
        await db.commit()
        return {
            "ok": True,
            "family_child_id": child.id,
            "student_id": student.id if student is not None else None,
            "username": username,
        }


register_module(
    ModuleSpec(
        code="academic",
        name="School Academic",
        description="Classes, students, enrollments, and attendance",
        default_enabled=True,
        register=register,
    )
)
