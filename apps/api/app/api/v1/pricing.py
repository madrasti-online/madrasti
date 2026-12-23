"""Public school package catalog."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import SubscriptionPackage
from app.services.school_packages import catalog_by_code, public_package_payload

router = APIRouter(prefix="/pricing", tags=["pricing"])


@router.get("/catalog")
async def billing_catalog(db: AsyncSession = Depends(get_db)) -> dict:
    from app.services.billing import bank_details, list_rates, rate_out, trial_settings

    commission = 30.0
    from app.models.hr_finance import PlatformHrSettings

    settings_row = await db.get(PlatformHrSettings, 1)
    if settings_row is not None and settings_row.default_commission_percent is not None:
        commission = float(settings_row.default_commission_percent)
    return {
        "rates": [rate_out(row) for row in await list_rates(db)],
        "bank_ready": (await bank_details(db))["ready"],
        "tutor_commission_percent": commission,
        "trial": await trial_settings(db),
    }


@router.get("/school-packages")
async def school_packages(db: AsyncSession = Depends(get_db)) -> list[dict]:
    rows = (
        await db.execute(
            select(SubscriptionPackage)
            .where(SubscriptionPackage.is_active.is_(True))
            .order_by(SubscriptionPackage.sort_order, SubscriptionPackage.id)
        )
    ).scalars().all()
    wanted = catalog_by_code()
    out = [public_package_payload(pkg) for pkg in rows if (pkg.code or "") in wanted]
    if out:
        return out
    return [
        {
            "code": row["code"],
            "name": row["name"],
            "description": row["description"],
            "price_gbp": float(row["price_gbp"]),
            "billing_period": "year",
            "max_students": row["max_students"],
            "modules": list(row["modules"]),
            "options": row["options"],
        }
        for row in wanted.values()
    ]
