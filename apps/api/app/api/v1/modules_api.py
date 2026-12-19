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
    from app.services.staff_org import resolve_staff_organisation_id

    return resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)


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
    organisation_id: int | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.staff_org import staff_organisation_ids

    tutor_id = user.tutor_profile.id if user.tutor_profile else None
    org_id = None
    staff_ids = staff_organisation_ids(user, STAFF_ROLES)
    if organisation_id is not None:
        if not any(m.organisation_id == organisation_id for m in (user.memberships or [])):
            raise HTTPException(status_code=403, detail="Not a member of this organisation")
        org_id = organisation_id
    elif len(staff_ids) > 1:
        raise HTTPException(status_code=400, detail="organisation_id required")
    elif len(staff_ids) == 1:
        org_id = staff_ids[0]
    elif user.memberships:
        org_id = user.memberships[0].organisation_id
    codes = await list_active_module_codes(db, organisation_id=org_id, tutor_profile_id=tutor_id)
    if org_id is not None:
        org = await db.get(Organisation, org_id)
        if org is not None:
            from app.services.school_packages import school_module_codes

            codes = sorted(set(codes) | await school_module_codes(db, org))
    return {"user_id": user.id, "modules": codes, "organisation_id": org_id}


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


@router.post("/org/{code}/checkout")
async def checkout_org_module(
    code: str,
    payload: ToggleBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.platform_settings import payment_config_dict

    oid = _staff_org_id(user, payload.organisation_id)
    if not await _addon_rights(db, user, oid):
        raise HTTPException(status_code=403, detail="Only the school admin can buy add-on modules.")
    if not await _school_can_enable(db, oid):
        raise HTTPException(status_code=403, detail="Add-on modules need an active school subscription.")
    mod = (
        await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == code))
    ).scalar_one_or_none()
    if mod is None:
        raise HTTPException(status_code=404, detail="Module not found")
    if mod.kind == ModuleKind.core or mod.default_enabled:
        raise HTTPException(status_code=400, detail="Core modules are already included")
    cfg = await payment_config_dict(db)
    key = (cfg.get("stripe_secret_key") or "").strip()
    if not key:
        raise HTTPException(status_code=503, detail="Stripe is not configured")
    import stripe
    from app.core.config import settings

    stripe.api_key = key
    amount = int(float(mod.default_price or 0) * 100) or 900
    session = stripe.checkout.Session.create(
        mode="payment",
        customer_email=user.email,
        line_items=[
            {
                "quantity": 1,
                "price_data": {
                    "currency": "gbp",
                    "unit_amount": amount,
                    "product_data": {"name": f"{mod.name} add-on"},
                },
            }
        ],
        success_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/modules?status=success",
        cancel_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/modules?status=cancel",
        metadata={"madrasti_kind": "addon", "organisation_id": str(oid), "module_code": code},
        client_reference_id=f"addon:{oid}:{code}",
    )
    return {"provider": "stripe", "pay_url": session.url, "session_id": session.id}
