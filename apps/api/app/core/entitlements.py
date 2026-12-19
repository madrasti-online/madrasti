from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Entitlement, EntitlementStatus, ModuleDefinition


async def list_active_module_codes(
    db: AsyncSession,
    *,
    organisation_id: int | None = None,
    tutor_profile_id: int | None = None,
) -> list[str]:
    core = await db.execute(
        select(ModuleDefinition.code).where(
            ModuleDefinition.is_active.is_(True),
            ModuleDefinition.default_enabled.is_(True),
        )
    )
    codes = set(core.scalars().all())

    filters = []
    if organisation_id is not None:
        filters.append(Entitlement.organisation_id == organisation_id)
    if tutor_profile_id is not None:
        filters.append(Entitlement.tutor_profile_id == tutor_profile_id)
    if filters:
        result = await db.execute(
            select(Entitlement.module_code).where(
                Entitlement.status.in_((EntitlementStatus.active, EntitlementStatus.trial)),
                or_(*filters),
            )
        )
        codes.update(result.scalars().all())
    return sorted(codes)


async def require_module(
    db: AsyncSession,
    module_code: str,
    *,
    organisation_id: int | None = None,
    tutor_profile_id: int | None = None,
) -> None:
    codes = await list_active_module_codes(
        db, organisation_id=organisation_id, tutor_profile_id=tutor_profile_id
    )
    if module_code not in codes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Module '{module_code}' is not enabled for this account",
        )
