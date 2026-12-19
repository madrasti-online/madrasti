"""Grant prepaid tutor credits and fold pack/review earnings into the existing wallet."""

from __future__ import annotations

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MarketplaceOrder, MarketplaceProduct, User
from app.models.family import FamilyChild
from app.models.tutor_credits import (
    StudentTutorBalance,
    TutorCreditPack,
    TutorHourUse,
    TutorWalletCredit,
)


async def balance_for(db: AsyncSession, user_id: int, tutor_profile_id: int) -> StudentTutorBalance:
    row = (
        await db.execute(
            select(StudentTutorBalance).where(
                StudentTutorBalance.user_id == user_id,
                StudentTutorBalance.tutor_profile_id == tutor_profile_id,
            )
        )
    ).scalar_one_or_none()
    if row:
        return row
    row = StudentTutorBalance(user_id=user_id, tutor_profile_id=tutor_profile_id)
    db.add(row)
    await db.flush()
    return row


async def credit_user_ids(db: AsyncSession, user_id: int) -> list[int]:
    """A child login spends the parent balance; a parent purchase covers linked child logins."""
    ids = {int(user_id)}
    child = (
        await db.execute(select(FamilyChild).where(FamilyChild.user_id == user_id))
    ).scalar_one_or_none()
    if child:
        ids.add(int(child.parent_user_id))
    kids = (
        await db.execute(select(FamilyChild.user_id).where(FamilyChild.parent_user_id == user_id))
    ).scalars().all()
    ids.update(int(uid) for uid in kids if uid)
    return list(ids)


async def review_credits_for_user(db: AsyncSession, user_id: int, tutor_profile_id: int | None = None) -> int:
    owners = await credit_user_ids(db, user_id)
    stmt = select(func.coalesce(func.sum(StudentTutorBalance.remaining_recitation_reviews), 0)).where(
        StudentTutorBalance.user_id.in_(owners)
    )
    if tutor_profile_id:
        stmt = stmt.where(StudentTutorBalance.tutor_profile_id == tutor_profile_id)
    return int((await db.execute(stmt)).scalar_one() or 0)


async def spend_review_credit(db: AsyncSession, user_id: int, tutor_profile_id: int) -> StudentTutorBalance:
    owners = await credit_user_ids(db, user_id)
    rows = (
        await db.execute(
            select(StudentTutorBalance).where(
                StudentTutorBalance.user_id.in_(owners),
                StudentTutorBalance.tutor_profile_id == tutor_profile_id,
                StudentTutorBalance.remaining_recitation_reviews > 0,
            )
        )
    ).scalars().all()
    if not rows:
        raise ValueError("review_credits_required")
    # Prefer the learner's own balance, then the parent purchase.
    rows.sort(key=lambda r: 0 if int(r.user_id) == int(user_id) else 1)
    bal = rows[0]
    bal.remaining_recitation_reviews = int(bal.remaining_recitation_reviews) - 1
    return bal


async def _credit_wallet(
    db: AsyncSession,
    *,
    tutor_profile_id: int,
    source: str,
    source_id: int,
    gross: Decimal,
) -> None:
    existing = (
        await db.execute(
            select(TutorWalletCredit).where(
                TutorWalletCredit.source == source,
                TutorWalletCredit.source_id == source_id,
            )
        )
    ).scalar_one_or_none()
    if existing or gross <= 0:
        return
    db.add(
        TutorWalletCredit(
            tutor_profile_id=tutor_profile_id,
            source=source,
            source_id=source_id,
            gross_gbp=gross,
        )
    )


async def fulfill_paid_pack(db: AsyncSession, order: MarketplaceOrder, product: MarketplaceProduct) -> bool:
    """Grant hours or reviews when a paid marketplace order is a tutor credit pack."""
    pack = (
        await db.execute(
            select(TutorCreditPack).where(TutorCreditPack.marketplace_product_id == product.id)
        )
    ).scalar_one_or_none()
    if not pack or pack.status != "Live":
        return False
    buyer = (
        await db.execute(select(User).where(func.lower(User.email) == (order.buyer_email or "").lower()))
    ).scalar_one_or_none()
    if not buyer:
        return False
    bal = await balance_for(db, buyer.id, pack.tutor_profile_id)
    qty = int(pack.quantity or 0) * int(order.quantity or 1)
    if pack.kind == "hours":
        bal.remaining_live_hours = int(bal.remaining_live_hours or 0) + qty
    elif pack.kind == "reviews":
        bal.remaining_recitation_reviews = int(bal.remaining_recitation_reviews or 0) + qty
        if pack.quantity:
            bal.review_unit_price_gbp = (Decimal(pack.price_gbp) / Decimal(pack.quantity)).quantize(Decimal("0.01"))
    # Review packs pay the Muhaffiz when a recitation is approved, not at checkout.
    if pack.kind == "hours":
        await _credit_wallet(
            db,
            tutor_profile_id=pack.tutor_profile_id,
            source="pack_sale",
            source_id=order.id,
            gross=Decimal(order.total_gbp or 0),
        )
    return True


async def consume_hour_for_booking(
    db: AsyncSession,
    *,
    booking_id: int,
    tutor_profile_id: int,
    parent_user_id: int | None,
) -> bool:
    if not parent_user_id:
        return False
    existing = (
        await db.execute(select(TutorHourUse).where(TutorHourUse.booking_id == booking_id))
    ).scalar_one_or_none()
    if existing:
        return True
    bal = (
        await db.execute(
            select(StudentTutorBalance).where(
                StudentTutorBalance.user_id == parent_user_id,
                StudentTutorBalance.tutor_profile_id == tutor_profile_id,
            )
        )
    ).scalar_one_or_none()
    if not bal or int(bal.remaining_live_hours or 0) < 1:
        return False
    bal.remaining_live_hours = int(bal.remaining_live_hours) - 1
    db.add(TutorHourUse(booking_id=booking_id, tutor_profile_id=tutor_profile_id, user_id=parent_user_id))
    return True


async def wallet_extra_gross(db: AsyncSession, tutor_profile_id: int) -> float:
    total = (
        await db.execute(
            select(func.coalesce(func.sum(TutorWalletCredit.gross_gbp), 0)).where(
                TutorWalletCredit.tutor_profile_id == tutor_profile_id
            )
        )
    ).scalar_one()
    return float(total or 0)


async def hour_paid_booking_ids(db: AsyncSession) -> set[int]:
    rows = (await db.execute(select(TutorHourUse.booking_id))).scalars().all()
    return {int(x) for x in rows}


def pack_out(pack: TutorCreditPack) -> dict:
    return {
        "id": pack.id,
        "tutor_profile_id": pack.tutor_profile_id,
        "kind": pack.kind,
        "title": pack.title,
        "quantity": pack.quantity,
        "price_gbp": float(pack.price_gbp),
        "price_label": f"£{pack.price_gbp:.2f}",
        "marketplace_product_id": pack.marketplace_product_id,
        "status": pack.status,
    }


def balance_out(row: StudentTutorBalance) -> dict:
    return {
        "tutor_profile_id": row.tutor_profile_id,
        "remaining_live_hours": int(row.remaining_live_hours or 0),
        "remaining_recitation_reviews": int(row.remaining_recitation_reviews or 0),
        "review_unit_price_gbp": float(row.review_unit_price_gbp) if row.review_unit_price_gbp is not None else None,
    }
