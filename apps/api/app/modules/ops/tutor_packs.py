"""Tutor hour/review packs sold through the existing marketplace checkout."""

from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import MarketplaceProduct, User
from app.models.tutor import TutorProfile
from app.models.tutor_credits import StudentTutorBalance, TutorCreditPack
from app.services.tutor_credits import balance_out, pack_out


class PackIn(BaseModel):
    kind: str = Field(description="hours|reviews")
    title: str = Field(min_length=1, max_length=200)
    quantity: int = Field(ge=1, le=100)
    price_gbp: Decimal = Field(gt=0)


def register_tutor_pack_routes(router: APIRouter) -> None:
    @router.get("/tutor-packs")
    async def list_packs(
        tutor_id: int | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        stmt = select(TutorCreditPack).where(TutorCreditPack.status == "Live")
        if tutor_id:
            stmt = stmt.where(TutorCreditPack.tutor_profile_id == tutor_id)
        rows = (await db.execute(stmt.order_by(TutorCreditPack.id.desc()).limit(100))).scalars().all()
        return {"packs": [pack_out(p) for p in rows]}

    @router.get("/tutor/credit-packs")
    async def my_packs(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.modules.ops import _tutor_profile

        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorCreditPack)
                .where(TutorCreditPack.tutor_profile_id == tp.id)
                .order_by(TutorCreditPack.id.desc())
            )
        ).scalars().all()
        return {"packs": [pack_out(p) for p in rows]}

    @router.post("/tutor/credit-packs", status_code=201)
    async def create_pack(
        body: PackIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.modules.ops import _tutor_profile

        kind = body.kind.strip().lower()
        if kind not in ("hours", "reviews"):
            raise HTTPException(status_code=400, detail="kind must be hours or reviews")
        tp = await _tutor_profile(db, user)
        product = MarketplaceProduct(
            slug=f"tutor-{tp.id}-{kind}-{body.quantity}-{int(body.price_gbp * 100)}",
            name=body.title.strip(),
            vendor=tp.display_name,
            category="hour_pack" if kind == "hours" else "review_pack",
            description=f"{body.quantity} {'live hours' if kind == 'hours' else 'recitation reviews'} with {tp.display_name}",
            price_gbp=body.price_gbp,
            stock=999,
            status="Active",
        )
        db.add(product)
        await db.flush()
        # Slug must stay unique if the tutor republishes the same pack.
        product.slug = f"{product.slug}-{product.id}"
        pack = TutorCreditPack(
            tutor_profile_id=tp.id,
            kind=kind,
            title=body.title.strip(),
            quantity=body.quantity,
            price_gbp=body.price_gbp,
            marketplace_product_id=product.id,
            status="Live",
        )
        db.add(pack)
        await db.commit()
        await db.refresh(pack)
        return {"pack": pack_out(pack)}

    @router.get("/me/tutor-balances")
    async def my_balances(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.tutor_credits import credit_user_ids

        owners = await credit_user_ids(db, user.id)
        rows = (
            await db.execute(select(StudentTutorBalance).where(StudentTutorBalance.user_id.in_(owners)))
        ).scalars().all()
        names = {
            t.id: t.display_name
            for t in (
                await db.execute(
                    select(TutorProfile).where(TutorProfile.id.in_({r.tutor_profile_id for r in rows} or {0}))
                )
            ).scalars().all()
        }
        return {
            "balances": [
                {**balance_out(r), "tutor_name": names.get(r.tutor_profile_id)}
                for r in rows
            ]
        }
