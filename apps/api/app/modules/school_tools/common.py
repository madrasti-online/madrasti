"""Shared helpers for school_tools: staff context, scoping, notifications, money."""

from __future__ import annotations

import re
import secrets
import string
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.management_access import require_school_operations
from app.models import (
    AcademicSemester,
    AcademicYear,
    AppNotification,
    ClassGroup,
    Enrollment,
    Membership,
    MembershipRole,
    Organisation,
    ParentInvite,
    StudentProfile,
    User,
)
from app.services.currency import format_money, normalize_currency
from app.services.email import send_email as dispatch_email
from app.services.email_catalog import send_template

MANAGE_ROLES = (MembershipRole.school_admin, MembershipRole.school_manager)
FEES_ROLES = (MembershipRole.school_admin, MembershipRole.school_manager, MembershipRole.accountant)
TEACH_ROLES = (MembershipRole.teacher, MembershipRole.assistant)
STAFF_ROLES = MANAGE_ROLES + (MembershipRole.accountant,) + TEACH_ROLES
CODE_ALPHABET = string.ascii_uppercase + string.digits
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class Ctx:
    """Who is asking, for which school, and which classes they may touch (None = all)."""

    def __init__(
        self,
        org: Organisation,
        user: User,
        roles: set[MembershipRole],
        class_ids: set[int] | None,
        assistant_permissions: dict | None = None,
    ):
        self.org = org
        self.user = user
        self.roles = roles
        self.class_ids = class_ids
        self.assistant_permissions = assistant_permissions

    @property
    def manager(self) -> bool:
        return bool(self.roles & set(MANAGE_ROLES))

    @property
    def fees(self) -> bool:
        return bool(self.roles & set(FEES_ROLES))

    def can_class(self, class_id: int | None) -> bool:
        return self.class_ids is None or (class_id is not None and class_id in self.class_ids)

    def require_manager(self) -> None:
        if not self.manager:
            raise HTTPException(status_code=403, detail="School administrators only")

    def require_fees(self) -> None:
        if self.fees:
            return
        if self.assistant_scope("fees_finance"):
            return
        raise HTTPException(status_code=403, detail="School administrators or accountants only")

    def assistant_scope(self, scope: str) -> bool:
        if MembershipRole.assistant not in self.roles:
            return False
        if self.roles & set(MANAGE_ROLES) or MembershipRole.teacher in self.roles or MembershipRole.accountant in self.roles:
            return True
        perms = (self.assistant_permissions or {}).get("permissions") or {}
        return bool(perms.get(scope))

    def require_scope(self, scope: str) -> None:
        if self.manager or MembershipRole.teacher in self.roles or MembershipRole.accountant in self.roles:
            return
        if not self.assistant_scope(scope):
            raise HTTPException(status_code=403, detail=f"Assistant is not allowed to manage {scope}")

    def require_class(self, class_id: int | None) -> None:
        if not self.can_class(class_id):
            raise HTTPException(status_code=403, detail="This class is not assigned to you")


async def staff_ctx(
    db: AsyncSession,
    user: User,
    organisation_id: int | None = None,
    *,
    module: str | None = "students",
) -> Ctx:
    from app.services.assistant_access import assistant_permissions_for, is_assistant_only
    from app.services.staff_org import resolve_staff_organisation_id

    rows = (
        await db.execute(
            select(Membership).where(Membership.user_id == user.id, Membership.role.in_(list(STAFF_ROLES)))
        )
    ).scalars().all()
    if not rows:
        raise HTTPException(status_code=403, detail="School staff only")
    if not user.memberships:
        user.memberships = rows
    org_id = resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)
    roles = {m.role for m in rows if m.organisation_id == org_id}
    org = await db.get(Organisation, org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="School not found")
    await require_school_operations(db, org)
    if module:
        from app.services.school_modules import require_school_feature

        await require_school_feature(db, org, module)
    class_ids: set[int] | None = None
    assistant_permissions = None
    if not (roles & set(MANAGE_ROLES)) and roles & set(TEACH_ROLES):
        mine = (
            await db.execute(
                select(ClassGroup.id).where(
                    ClassGroup.organisation_id == org.id,
                    (ClassGroup.teacher_user_id == user.id) | (ClassGroup.assistant_user_id == user.id),
                )
            )
        ).scalars().all()
        class_ids = set(mine)
        if is_assistant_only(user, org.id):
            assistant_permissions = await assistant_permissions_for(db, user, org.id)
            allowed = (assistant_permissions or {}).get("allowed_class_ids")
            if allowed is not None:
                class_ids = set(allowed) if class_ids is None else class_ids & set(allowed)
    elif not (roles & set(MANAGE_ROLES)):
        class_ids = set()
    return Ctx(org, user, roles, class_ids, assistant_permissions)


def money(org: Organisation, amount: float | Decimal | int) -> str:
    return format_money(amount, normalize_currency(getattr(org, "currency", None) or "gbp"))


def currency(org: Organisation) -> str:
    return normalize_currency(getattr(org, "currency", None) or "gbp")


def hub(path: str) -> str:
    return f"{settings.hub_public_url.rstrip('/')}{path}"


def try_email(to: str | None, subject: str, body: str) -> bool:
    if not to:
        return False
    try:
        dispatch_email(to=to, subject=subject, body=body)
        return True
    except Exception:  # noqa: BLE001
        return False


def notify(db: AsyncSession, user_id: int | None, *, title: str, body: str, kind: str) -> None:
    if user_id:
        db.add(AppNotification(user_id=user_id, title=title[:200], body=body[:500], kind=kind, read=False))


async def notify_and_push(db: AsyncSession, user_id: int | None, *, title: str, body: str, kind: str) -> None:
    from app.services.parent_alerts import notify_parent

    await notify_parent(db, user_id, title=title, body=body, kind=kind)


async def users_by_email(db: AsyncSession, emails: set[str]) -> dict[str, User]:
    emails = {e for e in emails if e}
    if not emails:
        return {}
    rows = (await db.execute(select(User).where(func.lower(User.email).in_(list(emails))))).scalars().all()
    return {(u.email or "").lower(): u for u in rows}


async def current_year(db: AsyncSession, org_id: int) -> AcademicYear | None:
    years = (
        await db.execute(select(AcademicYear).where(AcademicYear.organisation_id == org_id).order_by(AcademicYear.code.desc()))
    ).scalars().all()
    if not years:
        return None
    today = date.today()
    return (
        next((y for y in years if y.is_current), None)
        or next((y for y in years if y.start_date and y.end_date and y.start_date <= today <= y.end_date), None)
        or years[0]
    )


async def semesters_for_org(db: AsyncSession, org_id: int) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(AcademicSemester, AcademicYear)
            .join(AcademicYear, AcademicYear.id == AcademicSemester.academic_year_id)
            .where(AcademicYear.organisation_id == org_id)
            .order_by(AcademicYear.code.desc(), AcademicSemester.sort_order)
        )
    ).all()
    today = date.today()
    return [
        {
            "id": s.id,
            "name": s.name,
            "sort_order": s.sort_order,
            "year_id": y.id,
            "year_label": y.label,
            "year_current": bool(y.is_current),
            "start_date": s.start_date.isoformat() if s.start_date else None,
            "end_date": s.end_date.isoformat() if s.end_date else None,
            "current": bool(s.start_date and s.end_date and s.start_date <= today <= s.end_date),
        }
        for s, y in rows
    ]


async def active_enrollments(db: AsyncSession, org_id: int) -> dict[int, ClassGroup]:
    """student_id -> the class they are actively enrolled in (first one if several)."""
    rows = (
        await db.execute(
            select(Enrollment, ClassGroup)
            .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
            .where(ClassGroup.organisation_id == org_id, Enrollment.status == "Active")
            .order_by(Enrollment.created_at)
        )
    ).all()
    out: dict[int, ClassGroup] = {}
    for e, c in rows:
        out.setdefault(e.student_id, c)
    return out


async def move_to_class(db: AsyncSession, student: StudentProfile, class_id: int | None, org_id: int) -> ClassGroup | None:
    """Make `class_id` the student's only active class (None removes them from every class)."""
    target = None
    if class_id:
        target = await db.get(ClassGroup, class_id)
        if target is None or target.organisation_id != org_id:
            raise HTTPException(status_code=404, detail="Class not found")
    rows = (await db.execute(select(Enrollment).where(Enrollment.student_id == student.id))).scalars().all()
    found = False
    for e in rows:
        if target is not None and e.class_group_id == target.id:
            e.status = "Active"
            found = True
        elif e.status == "Active":
            e.status = "Inactive"
    if target is not None and not found:
        db.add(Enrollment(class_group_id=target.id, student_id=student.id, status="Active"))
    return target


async def unique_invite_code(db: AsyncSession) -> str:
    for _ in range(30):
        code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(6))
        clash = (await db.execute(select(ParentInvite.id).where(ParentInvite.short_code == code))).first()
        if clash is None:
            return code
    raise HTTPException(status_code=500, detail="Could not allocate invite code")


async def invite_parent(
    db: AsyncSession,
    *,
    org: Organisation,
    email: str,
    parent_name: str | None,
    child_names: list[str],
    invited_by: str | None,
) -> dict[str, Any]:
    """Link an existing parent account straight away, or email a sign-up invite to a new parent."""
    email = email.strip().lower()
    kids = ", ".join(child_names) or "your child"
    existing = (await db.execute(select(User).where(func.lower(User.email) == email))).scalar_one_or_none()
    if existing is not None:
        member = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == existing.id,
                    Membership.organisation_id == org.id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        if member is None:
            db.add(Membership(user_id=existing.id, organisation_id=org.id, role=MembershipRole.parent))
        notify(
            db,
            existing.id,
            title=f"{org.name} linked {kids} to your account",
            body="Open My children to see classes, attendance, invoices and messages.",
            kind="school_link",
        )
        send_template(
            "parent_linked",
            email,
            name=parent_name or existing.full_name or "",
            school_name=org.name,
            children=kids,
            url=hub("/dashboard/children"),
        )
        return {"email": email, "status": "linked"}
    pending = (
        await db.execute(
            select(ParentInvite).where(
                ParentInvite.organisation_id == org.id,
                func.lower(ParentInvite.email) == email,
                ParentInvite.status == "pending",
            )
        )
    ).scalars().first()
    if pending is None:
        pending = ParentInvite(
            organisation_id=org.id,
            email=email,
            parent_name=parent_name,
            token=secrets.token_urlsafe(24),
            short_code=await unique_invite_code(db),
            message=f"{org.name} added {kids}. Create your parent account to follow their school life.",
            status="pending",
            invited_by=invited_by,
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(pending)
        await db.flush()
    url = hub(f"/invite/parent?code={pending.short_code}")
    sent = bool(
        send_template(
            "parent_invite",
            email,
            name=parent_name or "",
            email=email,
            school_name=org.name,
            children=", ".join(child_names),
            invite_url=url,
            invite_code=pending.short_code,
            join_code=org.join_code or "",
        ).get("ok")
    )
    return {"email": email, "status": "invited", "invite_code": pending.short_code, "invite_url": url, "emailed": sent}


def parse_time(value: str) -> str:
    value = (value or "").strip()
    if len(value) == 4 and value[1] == ":":
        value = "0" + value
    if not TIME_RE.match(value):
        raise HTTPException(status_code=400, detail="Time must be HH:MM")
    return value
