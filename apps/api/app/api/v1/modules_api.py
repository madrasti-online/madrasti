from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.core.entitlements import list_active_module_codes
from app.core.management_access import management_open
from app.db.session import get_db
from app.models import (
    Entitlement,
    EntitlementStatus,
    GlobalRole,
    MembershipRole,
    ModuleDefinition,
    ModuleKind,
    Organisation,
    User,
)
from app.modules.registry import get_registered_modules

router = APIRouter(prefix="/modules", tags=["modules"])

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.accountant,
}

PRODUCT_MODULES = [
    ("fees", "Fees & invoices", "Online payments and invoices", ModuleKind.paid, False),
    # Transport routes deferred — will be offered later as a paid add-on
    ("payroll", "Payroll", "Staff payments", ModuleKind.paid, False),
    ("shop", "Shop", "School shop", ModuleKind.paid, False),
]


async def _ensure_product_modules(db: AsyncSession) -> None:
    for code, name, desc, kind, enabled in PRODUCT_MODULES:
        exists = (
            await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == code))
        ).scalar_one_or_none()
        if exists is None:
            db.add(
                ModuleDefinition(
                    code=code,
                    name=name,
                    description=desc,
                    kind=kind,
                    default_enabled=enabled,
                )
            )
    await db.commit()


def _staff_org_id(user: User, organisation_id: int | None) -> int:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        return organisation_id
    staff = [m for m in (user.memberships or []) if m.role in STAFF_ROLES]
    if not staff:
        raise HTTPException(status_code=403, detail="School staff only")
    if organisation_id is not None:
        if not any(m.organisation_id == organisation_id for m in staff):
            raise HTTPException(status_code=403, detail="Not a member of this organisation")
        return organisation_id
    return staff[0].organisation_id


@router.get("/catalog")
async def module_catalog(db: AsyncSession = Depends(get_db)) -> list[dict]:
    await _ensure_product_modules(db)
    result = await db.execute(
        select(ModuleDefinition).where(ModuleDefinition.is_active.is_(True)).order_by(ModuleDefinition.code)
    )
    rows = result.scalars().all()
    if rows:
        return [
            {
                "code": m.code,
                "name": m.name,
                "description": m.description,
                "kind": m.kind.value,
                "default_enabled": m.default_enabled,
                "default_price": float(m.default_price) if m.default_price is not None else None,
            }
            for m in rows
        ]

    return [
        {
            "code": s.code,
            "name": s.name,
            "description": s.description,
            "kind": "core" if s.default_enabled else "paid",
            "default_enabled": s.default_enabled,
            "default_price": None,
        }
        for s in get_registered_modules()
    ]


@router.get("/me")
async def my_modules(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    org_id = user.memberships[0].organisation_id if user.memberships else None
    tutor_id = user.tutor_profile.id if user.tutor_profile else None
    codes = await list_active_module_codes(db, organisation_id=org_id, tutor_profile_id=tutor_id)
    return {"user_id": user.id, "modules": codes}


@router.get("/org")
async def org_modules(
    organisation_id: int | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    await _ensure_product_modules(db)
    oid = _staff_org_id(user, organisation_id)
    active = set(await list_active_module_codes(db, organisation_id=oid))
    rows = (
        await db.execute(
            select(ModuleDefinition).where(ModuleDefinition.is_active.is_(True)).order_by(ModuleDefinition.name)
        )
    ).scalars().all()
    can_change = await _addon_rights(db, user, oid)
    can_enable = can_change and (
        user.global_role == GlobalRole.platform_admin or await _school_can_enable(db, oid)
    )
    out = []
    for m in rows:
        locked = m.kind == ModuleKind.core or m.default_enabled
        out.append(
            {
                "code": m.code,
                "name": m.name,
                "description": m.description,
                "kind": m.kind.value,
                "enabled": m.code in active,
                "locked": locked,
                "default_enabled": m.default_enabled,
                "can_change": can_change,
                "can_enable": can_enable,
            }
        )
    return out


async def _addon_rights(db: AsyncSession, user: User, oid: int) -> bool:
    """Platform admins and the school's own admin may change add-ons."""
    if user.global_role == GlobalRole.platform_admin:
        return True
    return any(m.organisation_id == oid and m.role == MembershipRole.school_admin for m in (user.memberships or []))


async def _school_can_enable(db: AsyncSession, oid: int) -> bool:
    """Turning an add-on on needs an active school subscription."""
    org = await db.get(Organisation, oid)
    return org is not None and await management_open(db, org)


class ToggleBody(BaseModel):
    organisation_id: int | None = None
    enabled: bool


@router.post("/org/{code}/toggle")
async def toggle_org_module(
    code: str,
    payload: ToggleBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    oid = _staff_org_id(user, payload.organisation_id)
    is_platform_admin = user.global_role == GlobalRole.platform_admin
    if not await _addon_rights(db, user, oid):
        # Teachers and staff never change add-ons: the school admin requests them.
        raise HTTPException(status_code=403, detail="Only the school admin can change add-on modules.")
    mod = (
        await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == code))
    ).scalar_one_or_none()
    if mod is None:
        raise HTTPException(status_code=404, detail="Module not found")
    if mod.kind == ModuleKind.core or mod.default_enabled:
        raise HTTPException(status_code=400, detail="Core modules cannot be toggled")

    ent = (
        await db.execute(
            select(Entitlement).where(
                Entitlement.organisation_id == oid,
                Entitlement.module_code == code,
            )
        )
    ).scalar_one_or_none()

    if payload.enabled:
        if not is_platform_admin and not await _school_can_enable(db, oid):
            raise HTTPException(
                status_code=403,
                detail="Add-on modules need an active school subscription. Contact Madrasti support to set this up.",
            )
        if ent is None:
            db.add(
                Entitlement(
                    module_id=mod.id,
                    module_code=code,
                    organisation_id=oid,
                    status=EntitlementStatus.active,
                )
            )
        else:
            ent.status = EntitlementStatus.active
    else:
        if ent is None:
            db.add(
                Entitlement(
                    module_id=mod.id,
                    module_code=code,
                    organisation_id=oid,
                    status=EntitlementStatus.cancelled,
                )
            )
        else:
            ent.status = EntitlementStatus.cancelled

    await db.commit()
    active = set(await list_active_module_codes(db, organisation_id=oid))
    return {"code": code, "enabled": code in active, "message": "Updated"}
