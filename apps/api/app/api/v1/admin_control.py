"""Platform admin control: users, school suspension & modules, marketplace orders, activity log."""

from __future__ import annotations

import csv
import io
import json
import secrets
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import Select, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.deps import get_current_user
from app.core.security import hash_password
from app.db.session import get_db
from app.models import (
    AdminAuditLog,
    Entitlement,
    EntitlementStatus,
    GlobalRole,
    MarketplaceOrder,
    MarketplaceProduct,
    Membership,
    MembershipRole,
    ModuleDefinition,
    ModuleKind,
    Organisation,
    OrganisationSuspension,
    SchoolSubscription,
    StudentProfile,
    TutorProfile,
    User,
)
from app.services import audit

router = APIRouter(prefix="/admin", tags=["admin-control"])

USER_FILTER_ROLES = {"admin", "tutor", *(r.value for r in MembershipRole)}
ORDER_STATUSES = {"pending", "paid", "cancelled", "refunded"}


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


async def _paged(db: AsyncSession, stmt: Select, page: int, page_size: int) -> tuple[list[Any], int]:
    total = (await db.execute(select(func.count()).select_from(stmt.order_by(None).subquery()))).scalar() or 0
    rows = (await db.execute(stmt.offset((page - 1) * page_size).limit(page_size))).scalars().all()
    return list(rows), int(total)


def _csv(filename: str, header: list[str], rows: list[list[Any]]) -> Response:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        w.writerow(["" if v is None else v for v in r])
    return Response(
        content="\ufeff" + buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


async def _active_admin_count(db: AsyncSession) -> int:
    return int(
        (
            await db.execute(
                select(func.count())
                .select_from(User)
                .where(User.global_role == GlobalRole.platform_admin, User.is_active.is_(True))
            )
        ).scalar()
        or 0
    )


# ---------------------------------------------------------------- users


def _user_query(q: str | None, role: str | None, status: str | None) -> Select:
    stmt = select(User).options(
        selectinload(User.memberships).selectinload(Membership.organisation),
        selectinload(User.tutor_profile),
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(like), User.full_name.ilike(like), User.phone.ilike(like)))
    if role == "admin":
        stmt = stmt.where(User.global_role == GlobalRole.platform_admin)
    elif role == "tutor":
        stmt = stmt.where(User.id.in_(select(TutorProfile.user_id).where(TutorProfile.user_id.is_not(None))))
    elif role:
        stmt = stmt.where(User.id.in_(select(Membership.user_id).where(Membership.role == MembershipRole(role))))
    if status == "active":
        stmt = stmt.where(User.is_active.is_(True))
    elif status == "disabled":
        stmt = stmt.where(User.is_active.is_(False))
    return stmt.order_by(User.created_at.desc(), User.id.desc())


def _membership_out(m: Membership) -> dict:
    org = m.organisation
    return {
        "id": m.id,
        "organisation_id": m.organisation_id,
        "organisation_name": org.name if org else f"#{m.organisation_id}",
        "role": m.role.value,
        "created_at": _iso(m.created_at),
    }


def _user_row(u: User) -> dict:
    tp = u.tutor_profile
    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "phone": u.phone,
        "global_role": u.global_role.value,
        "is_active": u.is_active,
        "is_tutor": bool(tp),
        "memberships": [_membership_out(m) for m in u.memberships or []],
        "created_at": _iso(u.created_at),
    }


@router.get("/users")
async def list_users(
    q: str | None = None,
    role: str | None = None,
    status: Literal["active", "disabled"] | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    if role and role not in USER_FILTER_ROLES:
        raise HTTPException(status_code=400, detail="Unknown role filter")
    rows, total = await _paged(db, _user_query(q, role, status), page, page_size)
    return {"items": [_user_row(u) for u in rows], "total": total, "page": page, "page_size": page_size}


@router.get("/users/export.csv")
async def export_users(
    q: str | None = None,
    role: str | None = None,
    status: Literal["active", "disabled"] | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    _require_admin(user)
    if role and role not in USER_FILTER_ROLES:
        raise HTTPException(status_code=400, detail="Unknown role filter")
    rows = (await db.execute(_user_query(q, role, status).limit(20000))).scalars().all()
    return _csv(
        "madrasti-users.csv",
        ["id", "name", "email", "phone", "platform_role", "active", "tutor", "school_roles", "joined"],
        [
            [
                u.id,
                u.full_name,
                u.email,
                u.phone,
                u.global_role.value,
                "yes" if u.is_active else "no",
                "yes" if u.tutor_profile else "no",
                "; ".join(
                    f"{m.role.value} @ {m.organisation.name if m.organisation else m.organisation_id}"
                    for m in u.memberships or []
                ),
                (u.created_at.date().isoformat() if u.created_at else ""),
            ]
            for u in rows
        ],
    )


async def _load_user(db: AsyncSession, user_id: int) -> User:
    target = (
        await db.execute(
            select(User)
            .where(User.id == user_id)
            .options(
                selectinload(User.memberships).selectinload(Membership.organisation),
                selectinload(User.tutor_profile),
            )
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    return target


async def _user_detail(db: AsyncSession, target: User) -> dict:
    out = _user_row(target)
    tp = target.tutor_profile
    out["tutor"] = (
        {
            "id": tp.id,
            "display_name": tp.display_name,
            "is_listed": bool(tp.is_listed),
            "is_verified": bool(tp.is_verified),
        }
        if tp
        else None
    )
    out["children"] = [
        {"id": s.id, "name": s.full_name, "organisation_id": s.organisation_id}
        for s in (
            await db.execute(
                select(StudentProfile).where(func.lower(StudentProfile.guardian_email) == target.email.lower()).limit(50)
            )
        ).scalars().all()
    ]
    student = (
        await db.execute(select(StudentProfile).where(StudentProfile.user_id == target.id).limit(1))
    ).scalar_one_or_none()
    out["student_profile"] = (
        {"id": student.id, "name": student.full_name, "organisation_id": student.organisation_id} if student else None
    )
    out["preferred_language"] = target.preferred_language
    out["country_code"] = target.country_code
    out["updated_at"] = _iso(target.updated_at)
    out["activity"] = [
        _audit_out(a)
        for a in (
            await db.execute(
                select(AdminAuditLog)
                .where(
                    or_(
                        (AdminAuditLog.target_type == "user") & (AdminAuditLog.target_id == str(target.id)),
                        AdminAuditLog.actor_id == target.id,
                    )
                )
                .order_by(AdminAuditLog.id.desc())
                .limit(30)
            )
        ).scalars().all()
    ]
    return out


@router.get("/users/{user_id}")
async def get_user(
    user_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    return await _user_detail(db, await _load_user(db, user_id))


class UserPatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=200)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=64)
    global_role: Literal["platform_admin", "user"] | None = None
    is_active: bool | None = None


@router.patch("/users/{user_id}")
async def patch_user(
    user_id: int,
    payload: UserPatch,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    target = await _load_user(db, user_id)
    data = payload.model_dump(exclude_unset=True)
    changes: list[str] = []

    if "global_role" in data and data["global_role"] != target.global_role.value:
        if target.id == user.id:
            raise HTTPException(status_code=400, detail="You cannot change your own admin role")
        if data["global_role"] == "user" and target.global_role == GlobalRole.platform_admin and target.is_active:
            if await _active_admin_count(db) <= 1:
                raise HTTPException(status_code=400, detail="Madrasti needs at least one active admin")
        target.global_role = GlobalRole(data["global_role"])
        changes.append(f"role → {data['global_role']}")

    if "is_active" in data and data["is_active"] is not None and data["is_active"] != target.is_active:
        if target.id == user.id and not data["is_active"]:
            raise HTTPException(status_code=400, detail="You cannot disable your own account")
        if not data["is_active"] and target.global_role == GlobalRole.platform_admin and await _active_admin_count(db) <= 1:
            raise HTTPException(status_code=400, detail="Madrasti needs at least one active admin")
        target.is_active = bool(data["is_active"])
        changes.append("enabled" if target.is_active else "disabled")

    relinked = 0
    if data.get("email") and str(data["email"]).lower() != target.email.lower():
        new_email = str(data["email"]).strip().lower()
        clash = (await db.execute(select(User.id).where(func.lower(User.email) == new_email))).first()
        if clash:
            raise HTTPException(status_code=409, detail="Another account already uses this email")
        old = target.email.lower()
        for s in (
            await db.execute(select(StudentProfile).where(func.lower(StudentProfile.guardian_email) == old))
        ).scalars().all():
            s.guardian_email = new_email
            relinked += 1
        target.email = new_email
        changes.append(f"email {old} → {new_email}")

    if data.get("full_name") and data["full_name"].strip() != target.full_name:
        target.full_name = data["full_name"].strip()
        changes.append("name")
    if "phone" in data:
        phone = (data["phone"] or "").strip() or None
        if phone != target.phone:
            target.phone = phone
            changes.append("phone")

    await db.commit()
    audit.forget_actor(target.id)
    audit.note(
        request,
        action="user.update",
        summary=f"Changed user {target.email}: {', '.join(changes) or 'no changes'}",
        target_type="user",
        target_id=target.id,
        details={"children_relinked": relinked} if relinked else None,
    )
    return await _user_detail(db, await _load_user(db, user_id))


@router.post("/users/{user_id}/reset-link")
async def user_reset_link(
    user_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    from app.services.email_catalog import send_template
    from app.services.password_reset import RESET_MINUTES, reset_url

    target = await _load_user(db, user_id)
    if not target.is_active:
        raise HTTPException(status_code=400, detail="Enable the account first")
    url = reset_url(target, RESET_MINUTES)
    sent = send_template(
        "password_reset",
        target.email,
        name=target.full_name or "",
        email=target.email,
        reset_url=url,
        minutes=str(RESET_MINUTES),
    )
    audit.note(
        request,
        action="user.reset_link",
        summary=f"Sent a password reset link to {target.email}",
        target_type="user",
        target_id=target.id,
    )
    return {"ok": True, "url": url, "minutes": RESET_MINUTES, "channel": sent.get("channel")}


class SetPasswordBody(BaseModel):
    password: str = Field(min_length=8, max_length=128)
    notify: bool = True


@router.post("/users/{user_id}/set-password")
async def user_set_password(
    user_id: int,
    payload: SetPasswordBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    target = await _load_user(db, user_id)
    target.password_hash = hash_password(payload.password)
    await db.commit()
    if payload.notify:
        from app.services.email_catalog import send_template

        send_template("password_changed", target.email, name=target.full_name or "", email=target.email)
    audit.note(
        request,
        action="user.set_password",
        summary=f"Set a new password for {target.email}",
        target_type="user",
        target_id=target.id,
    )
    return {"ok": True}


class MembershipBody(BaseModel):
    organisation_id: int
    role: MembershipRole


class MembershipRoleBody(BaseModel):
    role: MembershipRole


@router.post("/users/{user_id}/memberships", status_code=201)
async def add_membership(
    user_id: int,
    payload: MembershipBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    target = await _load_user(db, user_id)
    org = await db.get(Organisation, payload.organisation_id)
    if org is None:
        raise HTTPException(status_code=404, detail="School not found")
    if any(m.organisation_id == org.id and m.role == payload.role for m in target.memberships or []):
        raise HTTPException(status_code=409, detail="The user already has this role at this school")
    db.add(Membership(user_id=target.id, organisation_id=org.id, role=payload.role))
    await db.commit()
    audit.note(
        request,
        action="membership.add",
        summary=f"Added {target.email} to {org.name} as {payload.role.value}",
        target_type="user",
        target_id=target.id,
    )
    return await _user_detail(db, await _load_user(db, user_id))


@router.patch("/users/{user_id}/memberships/{membership_id}")
async def change_membership(
    user_id: int,
    membership_id: int,
    payload: MembershipRoleBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    target = await _load_user(db, user_id)
    m = next((x for x in target.memberships or [] if x.id == membership_id), None)
    if m is None:
        raise HTTPException(status_code=404, detail="Membership not found")
    if m.role == payload.role:
        return await _user_detail(db, target)
    if any(x.organisation_id == m.organisation_id and x.role == payload.role for x in target.memberships or []):
        raise HTTPException(status_code=409, detail="The user already has this role at this school")
    old = m.role.value
    org_name = m.organisation.name if m.organisation else f"#{m.organisation_id}"
    m.role = payload.role
    await db.commit()
    audit.note(
        request,
        action="membership.role",
        summary=f"Changed {target.email} at {org_name}: {old} → {payload.role.value}",
        target_type="user",
        target_id=target.id,
    )
    return await _user_detail(db, await _load_user(db, user_id))


@router.delete("/users/{user_id}/memberships/{membership_id}")
async def remove_membership(
    user_id: int,
    membership_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    target = await _load_user(db, user_id)
    m = next((x for x in target.memberships or [] if x.id == membership_id), None)
    if m is None:
        raise HTTPException(status_code=404, detail="Membership not found")
    org_name = m.organisation.name if m.organisation else f"#{m.organisation_id}"
    role = m.role.value
    await db.delete(m)
    await db.commit()
    audit.note(
        request,
        action="membership.remove",
        summary=f"Removed {target.email} from {org_name} ({role})",
        target_type="user",
        target_id=target.id,
    )
    return await _user_detail(db, await _load_user(db, user_id))


class AnonymiseBody(BaseModel):
    confirm_email: str = Field(min_length=3, max_length=255)


@router.post("/users/{user_id}/anonymise")
async def anonymise_user(
    user_id: int,
    payload: AnonymiseBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Delete an account without breaking history: sign-in blocked, personal data removed, school roles removed."""
    _require_admin(user)
    target = await _load_user(db, user_id)
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account")
    if payload.confirm_email.strip().lower() != target.email.lower():
        raise HTTPException(status_code=400, detail="Type the user's email exactly to confirm")
    if target.global_role == GlobalRole.platform_admin and target.is_active and await _active_admin_count(db) <= 1:
        raise HTTPException(status_code=400, detail="Madrasti needs at least one active admin")
    old_email = target.email
    await db.execute(delete(Membership).where(Membership.user_id == target.id))
    if target.tutor_profile is not None:
        target.tutor_profile.is_listed = False
    target.email = f"deleted-{target.id}@deleted.madrasti.invalid"
    target.full_name = "Deleted user"
    target.phone = None
    target.avatar_url = None
    target.global_role = GlobalRole.user
    target.is_active = False
    target.password_hash = hash_password(secrets.token_urlsafe(32))
    await db.commit()
    audit.forget_actor(target.id)
    audit.note(
        request,
        action="user.delete",
        summary=f"Deleted account {old_email} (#{target.id})",
        target_type="user",
        target_id=target.id,
    )
    return {"ok": True, "id": target.id}


# ---------------------------------------------------------------- schools


class SuspendBody(BaseModel):
    reason: str = Field(min_length=3, max_length=500)


async def _school_or_404(db: AsyncSession, org_id: int) -> Organisation:
    org = await db.get(Organisation, org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="School not found")
    return org


async def _school_control(db: AsyncSession, org: Organisation) -> dict:
    from app.core.entitlements import list_active_module_codes
    from app.core.management_access import (
        hr_finance_status,
        interactive_learning_status,
        management_open,
        online_classes_open,
        school_suspension,
    )

    from app.api.v1.modules_api import _ensure_product_modules

    await _ensure_product_modules(db)
    sus = await school_suspension(db, org.id)
    sub = (
        await db.execute(
            select(SchoolSubscription)
            .where(SchoolSubscription.organisation_id == org.id)
            .order_by(SchoolSubscription.updated_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    hr = await hr_finance_status(db, org)
    il = await interactive_learning_status(db, org)
    active = set(await list_active_module_codes(db, organisation_id=org.id))
    modules = []
    for m in (
        await db.execute(select(ModuleDefinition).where(ModuleDefinition.is_active.is_(True)).order_by(ModuleDefinition.name))
    ).scalars().all():
        modules.append(
            {
                "code": m.code,
                "name": m.name,
                "description": m.description,
                "kind": m.kind.value,
                "enabled": m.code in active,
                "locked": m.kind == ModuleKind.core or bool(m.default_enabled),
            }
        )
    staff = (
        await db.execute(
            select(func.count()).select_from(Membership).where(Membership.organisation_id == org.id)
        )
    ).scalar() or 0
    students = (
        await db.execute(
            select(func.count()).select_from(StudentProfile).where(StudentProfile.organisation_id == org.id)
        )
    ).scalar() or 0
    return {
        "id": org.id,
        "name": org.name,
        "is_listed": bool(org.is_listed),
        "suspension": (
            {
                "reason": sus.reason,
                "suspended_by": sus.suspended_by,
                "suspended_at": _iso(sus.suspended_at),
                "was_listed": bool(sus.was_listed),
            }
            if sus
            else None
        ),
        "gates": {
            "management": await management_open(db, org),
            "hr_finance": hr.get("mode"),
            "online_classes": await online_classes_open(db, org),
            "interactive_learning": il.get("mode"),
            "demo": bool(getattr(org, "management_demo", False)),
        },
        "subscription": (
            {"plan": sub.plan, "status": sub.status, "renews_on": sub.renews_on, "amount": float(sub.amount_gbp or 0)}
            if sub
            else None
        ),
        "counts": {"members": int(staff), "students": int(students)},
        "modules": modules,
    }


@router.get("/schools/suspended")
async def suspended_schools(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[dict]:
    _require_admin(user)
    rows = (await db.execute(select(OrganisationSuspension))).scalars().all()
    return [
        {"organisation_id": r.organisation_id, "reason": r.reason, "suspended_at": _iso(r.suspended_at)} for r in rows
    ]


@router.get("/schools/export.csv")
async def export_schools(
    q: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    _require_admin(user)
    stmt = select(Organisation).order_by(Organisation.name)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Organisation.name.ilike(like), Organisation.city.ilike(like), Organisation.slug.ilike(like)))
    orgs = (await db.execute(stmt.limit(20000))).scalars().all()
    suspended = {r.organisation_id for r in (await db.execute(select(OrganisationSuspension))).scalars().all()}
    students = dict(
        (
            await db.execute(
                select(StudentProfile.organisation_id, func.count()).group_by(StudentProfile.organisation_id)
            )
        ).all()
    )
    subs: dict[int, SchoolSubscription] = {}
    for s in (await db.execute(select(SchoolSubscription).order_by(SchoolSubscription.updated_at))).scalars().all():
        subs[s.organisation_id] = s
    rows = []
    for o in orgs:
        s = subs.get(o.id)
        rows.append(
            [
                o.id,
                o.name,
                o.name_ar,
                o.slug,
                o.city,
                o.country_code,
                o.email,
                o.phone,
                "yes" if o.is_listed else "no",
                "yes" if o.is_verified else "no",
                "yes" if o.is_claimed else "no",
                "yes" if o.id in suspended else "no",
                students.get(o.id, 0),
                s.plan if s else "",
                s.status if s else "",
                s.renews_on if s else "",
                (o.created_at.date().isoformat() if getattr(o, "created_at", None) else ""),
            ]
        )
    return _csv(
        "madrasti-schools.csv",
        ["id", "name", "name_ar", "slug", "city", "country", "email", "phone", "listed", "verified", "claimed",
         "suspended", "students", "plan", "plan_status", "renews_on", "created"],
        rows,
    )


@router.get("/schools/{org_id}/control")
async def school_control(
    org_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    return await _school_control(db, await _school_or_404(db, org_id))


@router.post("/schools/{org_id}/suspend")
async def suspend_school(
    org_id: int,
    payload: SuspendBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    org = await _school_or_404(db, org_id)
    existing = (
        await db.execute(select(OrganisationSuspension).where(OrganisationSuspension.organisation_id == org.id))
    ).scalar_one_or_none()
    if existing is None:
        db.add(
            OrganisationSuspension(
                organisation_id=org.id,
                reason=payload.reason.strip(),
                was_listed=bool(org.is_listed),
                suspended_by=user.email,
            )
        )
    else:
        existing.reason = payload.reason.strip()
    org.is_listed = False
    await db.commit()
    audit.note(
        request,
        action="school.suspend",
        summary=f"Suspended school “{org.name}”: {payload.reason.strip()}",
        target_type="school",
        target_id=org.id,
    )
    return await _school_control(db, org)


@router.post("/schools/{org_id}/unsuspend")
async def unsuspend_school(
    org_id: int,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    org = await _school_or_404(db, org_id)
    sus = (
        await db.execute(select(OrganisationSuspension).where(OrganisationSuspension.organisation_id == org.id))
    ).scalar_one_or_none()
    if sus is None:
        raise HTTPException(status_code=400, detail="This school is not suspended")
    org.is_listed = bool(sus.was_listed)
    await db.delete(sus)
    await db.commit()
    audit.note(
        request,
        action="school.unsuspend",
        summary=f"Lifted suspension of school “{org.name}”",
        target_type="school",
        target_id=org.id,
    )
    return await _school_control(db, org)


class ModuleToggle(BaseModel):
    enabled: bool


@router.post("/schools/{org_id}/modules/{code}")
async def toggle_school_module(
    org_id: int,
    code: str,
    payload: ModuleToggle,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    org = await _school_or_404(db, org_id)
    mod = (await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == code))).scalar_one_or_none()
    if mod is None:
        raise HTTPException(status_code=404, detail="Module not found")
    if mod.kind == ModuleKind.core or mod.default_enabled:
        raise HTTPException(status_code=400, detail="Core modules are always on")
    ent = (
        await db.execute(
            select(Entitlement).where(Entitlement.organisation_id == org.id, Entitlement.module_code == code)
        )
    ).scalar_one_or_none()
    status = EntitlementStatus.active if payload.enabled else EntitlementStatus.cancelled
    if ent is None:
        db.add(Entitlement(module_id=mod.id, module_code=code, organisation_id=org.id, status=status))
    else:
        ent.status = status
    await db.commit()
    audit.note(
        request,
        action="school.module",
        summary=f"Turned module “{mod.name}” {'on' if payload.enabled else 'off'} for “{org.name}”",
        target_type="school",
        target_id=org.id,
    )
    return await _school_control(db, org)


# ---------------------------------------------------------------- orders


def _order_query(q: str | None, status: str | None) -> Select:
    stmt = select(MarketplaceOrder)
    if q:
        term = q.strip().lstrip("#")
        like = f"%{term}%"
        conds = [MarketplaceOrder.buyer_email.ilike(like), MarketplaceOrder.buyer_name.ilike(like),
                 MarketplaceOrder.payment_ref.ilike(like)]
        if term.isdigit():
            conds.append(MarketplaceOrder.id == int(term))
        stmt = stmt.where(or_(*conds))
    if status:
        stmt = stmt.where(MarketplaceOrder.status == status)
    return stmt.order_by(MarketplaceOrder.created_at.desc(), MarketplaceOrder.id.desc())


async def _order_rows(db: AsyncSession, orders: list[MarketplaceOrder]) -> list[dict]:
    ids = {o.product_id for o in orders}
    products = {
        p.id: p for p in (await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.id.in_(ids)))).scalars().all()
    } if ids else {}
    out = []
    for o in orders:
        p = products.get(o.product_id)
        out.append(
            {
                "id": o.id,
                "buyer_name": o.buyer_name,
                "buyer_email": o.buyer_email,
                "product_id": o.product_id,
                "product": p.name if p else f"#{o.product_id}",
                "stock": p.stock if p else None,
                "quantity": o.quantity,
                "total": float(o.total_gbp),
                "status": o.status,
                "payment_provider": o.payment_provider,
                "payment_ref": o.payment_ref,
                "paid_at": _iso(o.paid_at),
                "created_at": _iso(o.created_at),
                "can_refund_online": o.status == "paid" and o.payment_provider in ("stripe", "paypal") and bool(o.payment_ref),
            }
        )
    return out


@router.get("/orders")
async def list_orders(
    q: str | None = None,
    status: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    if status and status not in ORDER_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status")
    rows, total = await _paged(db, _order_query(q, status), page, page_size)
    counts = dict(
        (await db.execute(select(MarketplaceOrder.status, func.count()).group_by(MarketplaceOrder.status))).all()
    )
    return {
        "items": await _order_rows(db, rows),
        "total": total,
        "page": page,
        "page_size": page_size,
        "counts": {k: int(v) for k, v in counts.items()},
    }


@router.get("/orders/export.csv")
async def export_orders(
    q: str | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    _require_admin(user)
    orders = (await db.execute(_order_query(q, status).limit(20000))).scalars().all()
    rows = await _order_rows(db, list(orders))
    return _csv(
        "madrasti-orders.csv",
        ["id", "created", "buyer", "email", "product", "qty", "total", "status", "method", "reference", "paid_at"],
        [
            [r["id"], (r["created_at"] or "")[:19], r["buyer_name"], r["buyer_email"], r["product"], r["quantity"],
             f"{r['total']:.2f}", r["status"], r["payment_provider"], r["payment_ref"], (r["paid_at"] or "")[:19]]
            for r in rows
        ],
    )


async def _order_or_404(db: AsyncSession, order_id: int) -> MarketplaceOrder:
    order = await db.get(MarketplaceOrder, order_id)
    if order is None:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


class MarkPaidBody(BaseModel):
    reference: str | None = Field(default=None, max_length=255)
    note: str | None = Field(default=None, max_length=500)


@router.post("/orders/{order_id}/mark-paid")
async def order_mark_paid(
    order_id: int,
    payload: MarkPaidBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Record money received outside the checkout (e.g. bank transfer). Takes stock and emails the receipt."""
    _require_admin(user)
    from app.modules.marketplace import _mark_paid

    order = await _order_or_404(db, order_id)
    if order.status == "paid":
        return (await _order_rows(db, [order]))[0]
    if order.status not in ("pending", "awaiting_wire"):
        raise HTTPException(status_code=400, detail=f"Only pending or awaiting transfers can be marked paid (this one is {order.status})")
    product = await db.get(MarketplaceProduct, order.product_id)
    if product is None:
        raise HTTPException(status_code=404, detail="Product not found")
    if not order.payment_provider or order.payment_provider == "simulate":
        order.payment_provider = "bank_wire"
    if payload.reference:
        order.payment_ref = payload.reference.strip()
    await _mark_paid(db, order, product)
    audit.note(
        request,
        action="order.mark_paid",
        summary=f"Marked order #{order.id} paid ({order.payment_provider}){' — ' + payload.note if payload.note else ''}",
        target_type="order",
        target_id=order.id,
    )
    return (await _order_rows(db, [order]))[0]


class CancelBody(BaseModel):
    note: str | None = Field(default=None, max_length=500)


@router.post("/orders/{order_id}/cancel")
async def order_cancel(
    order_id: int,
    payload: CancelBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    order = await _order_or_404(db, order_id)
    if order.status != "pending":
        raise HTTPException(status_code=400, detail="Only unpaid orders can be cancelled — use Refund for paid orders")
    order.status = "cancelled"
    await db.commit()
    audit.note(
        request,
        action="order.cancel",
        summary=f"Cancelled order #{order.id}{' — ' + payload.note if payload.note else ''}",
        target_type="order",
        target_id=order.id,
    )
    return (await _order_rows(db, [order]))[0]


class RefundBody(BaseModel):
    mode: Literal["online", "manual"] = "online"
    restock: bool = True
    note: str | None = Field(default=None, max_length=500)


@router.post("/orders/{order_id}/refund")
async def order_refund(
    order_id: int,
    payload: RefundBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Full refund. `online` sends the money back through Stripe/PayPal; `manual` records a refund paid another way."""
    _require_admin(user)
    from app.services.payments import refund_payment, use_payment_config
    from app.services.platform_settings import payment_config_dict

    order = await _order_or_404(db, order_id)
    if order.status != "paid":
        raise HTTPException(status_code=400, detail="Only paid orders can be refunded")
    provider_result: dict | None = None
    if payload.mode == "online":
        use_payment_config(await payment_config_dict(db))
        try:
            provider_result = refund_payment(order.payment_provider or "", order.payment_ref or "")
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=502, detail=f"Refund failed at the payment provider: {exc}") from exc
    order.status = "refunded"
    if payload.restock:
        product = await db.get(MarketplaceProduct, order.product_id)
        if product is not None:
            product.stock += order.quantity
    await db.commit()
    audit.note(
        request,
        action="order.refund",
        summary=(
            f"Refunded order #{order.id} £{order.total_gbp:.2f} "
            f"({'via ' + (order.payment_provider or '') if payload.mode == 'online' else 'manual'})"
            f"{' — ' + payload.note if payload.note else ''}"
        ),
        target_type="order",
        target_id=order.id,
        details={"provider_result": provider_result} if provider_result else None,
    )
    out = (await _order_rows(db, [order]))[0]
    out["provider_result"] = provider_result
    return out


# ---------------------------------------------------------------- activity log


def _audit_out(a: AdminAuditLog) -> dict:
    details = None
    if a.details_json:
        try:
            details = json.loads(a.details_json)
        except json.JSONDecodeError:
            details = {"raw": a.details_json[:500]}
    return {
        "id": a.id,
        "at": _iso(a.created_at),
        "actor_id": a.actor_id,
        "actor_email": a.actor_email,
        "method": a.method,
        "path": a.path,
        "action": a.action,
        "summary": a.summary,
        "target_type": a.target_type,
        "target_id": a.target_id,
        "status_code": a.status_code,
        "ip": a.ip,
        "details": details,
    }


def _audit_query(
    q: str | None, action: str | None, target_type: str | None, target_id: str | None, actor: str | None,
    since: str | None, until: str | None,
) -> Select:
    stmt = select(AdminAuditLog)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(AdminAuditLog.summary.ilike(like), AdminAuditLog.path.ilike(like),
                              AdminAuditLog.actor_email.ilike(like)))
    if action:
        stmt = stmt.where(AdminAuditLog.action.like(f"{action}%"))
    if target_type:
        stmt = stmt.where(AdminAuditLog.target_type == target_type)
    if target_id:
        stmt = stmt.where(AdminAuditLog.target_id == target_id)
    if actor:
        stmt = stmt.where(AdminAuditLog.actor_email.ilike(f"%{actor.strip()}%"))
    for raw, op in ((since, "ge"), (until, "le")):
        if not raw:
            continue
        try:
            dt = datetime.fromisoformat(raw if "T" in raw else f"{raw}T{'00:00:00' if op == 'ge' else '23:59:59'}")
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Dates must be YYYY-MM-DD") from exc
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        stmt = stmt.where(AdminAuditLog.created_at >= dt if op == "ge" else AdminAuditLog.created_at <= dt)
    return stmt.order_by(AdminAuditLog.id.desc())


@router.get("/audit")
async def list_audit(
    q: str | None = None,
    action: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    actor: str | None = None,
    since: str | None = None,
    until: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _require_admin(user)
    rows, total = await _paged(db, _audit_query(q, action, target_type, target_id, actor, since, until), page, page_size)
    types = [
        t for (t,) in (
            await db.execute(select(AdminAuditLog.target_type).where(AdminAuditLog.target_type.is_not(None)).distinct())
        ).all()
    ]
    return {
        "items": [_audit_out(a) for a in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "target_types": sorted(types),
    }


@router.get("/audit/export.csv")
async def export_audit(
    q: str | None = None,
    action: str | None = None,
    target_type: str | None = None,
    target_id: str | None = None,
    actor: str | None = None,
    since: str | None = None,
    until: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Response:
    _require_admin(user)
    rows = (
        await db.execute(_audit_query(q, action, target_type, target_id, actor, since, until).limit(20000))
    ).scalars().all()
    return _csv(
        "madrasti-activity-log.csv",
        ["id", "time_utc", "admin", "action", "summary", "target", "target_id", "method", "path", "ip"],
        [
            [a.id, (_iso(a.created_at) or "")[:19], a.actor_email, a.action, a.summary, a.target_type, a.target_id,
             a.method, a.path, a.ip]
            for a in rows
        ],
    )
