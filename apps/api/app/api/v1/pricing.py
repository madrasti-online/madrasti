"""Public school package catalog."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import SubscriptionPackage
from app.services.school_packages import catalog_by_code, public_package_payload

router = APIRouter(prefix="/pricing", tags=["pricing"])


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
            "billing_period": "monthly",
            "max_students": row["max_students"],
            "modules": list(row["modules"]),
            "options": row["options"],
        }
        for row in wanted.values()
    ]
