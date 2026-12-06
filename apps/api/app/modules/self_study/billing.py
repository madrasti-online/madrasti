"""Self Study billing — family discounts, renewal alignment, proration, transparent quotes.

No hardcoded discount percentages. Prices come from admin-configured plans/rules.
Paid activation requires self_study_paid_checkout_enabled + verified payment.
"""

from __future__ import annotations

import json
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import (
    SelfStudyFamilyDiscountRule,
    SelfStudyLearner,
    SelfStudyParentLink,
    SelfStudyPlan,
    SelfStudySubscription,
)
from app.modules.self_study import entitlements as ss_ent

TWOPLACES = Decimal("0.01")


def _money(value: Decimal | float | int | str) -> Decimal:
    return Decimal(str(value)).quantize(TWOPLACES, rounding=ROUND_HALF_UP)


async def resolve_family_discount_percent(
    db: AsyncSession,
    *,
    eligible_child_count: int,
) -> tuple[Decimal, SelfStudyFamilyDiscountRule | None]:
    if eligible_child_count < 1:
        return Decimal("0.000"), None
    rules = (
        await db.execute(
            select(SelfStudyFamilyDiscountRule)
            .where(SelfStudyFamilyDiscountRule.is_active.is_(True))
            .order_by(SelfStudyFamilyDiscountRule.min_children.desc())
        )
    ).scalars().all()
    for rule in rules:
        if eligible_child_count < rule.min_children:
            continue
        if rule.max_children is not None and eligible_child_count > rule.max_children:
            continue
        return Decimal(str(rule.discount_percent)), rule
    return Decimal("0.000"), None


async def count_eligible_family_children(db: AsyncSession, parent_user_id: int) -> int:
    """Children with an active Self Study parent link (eligible for family pricing)."""
    links = (
        await db.execute(
            select(SelfStudyParentLink).where(
                SelfStudyParentLink.parent_user_id == parent_user_id,
                SelfStudyParentLink.status == "active",
            )
        )
    ).scalars().all()
    count = 0
    for link in links:
        learner = await db.get(SelfStudyLearner, link.learner_id)
        if learner and learner.status == "active" and learner.learner_kind == "child":
            count += 1
    return count


async def family_renewal_date(db: AsyncSession, family_group_id: str) -> date | None:
    rows = (
        await db.execute(
            select(SelfStudySubscription).where(
                SelfStudySubscription.family_group_id == family_group_id,
                SelfStudySubscription.status.in_(("active", "past_due")),
            )
        )
    ).scalars().all()
    dates = [s.renews_on for s in rows if s.renews_on]
    if not dates:
        return None
    return max(dates)


def prorate_annual_amount(
    annual_amount: Decimal,
    *,
    starts_on: date,
    renews_on: date,
) -> Decimal:
    """Prorate remaining days until family renewal (inclusive remaining period / 365)."""
    if renews_on <= starts_on:
        return _money(0)
    days = (renews_on - starts_on).days
    fraction = Decimal(days) / Decimal(365)
    if fraction > 1:
        fraction = Decimal(1)
    return _money(annual_amount * fraction)


async def build_quote(
    db: AsyncSession,
    *,
    parent_user_id: int | None,
    learner_id: int,
    plan: SelfStudyPlan,
    family_group_id: str | None = None,
    align_to_family_renewal: bool = True,
    today: date | None = None,
) -> dict[str, Any]:
    today = today or date.today()
    list_price = _money(plan.price_amount)
    currency = plan.currency or "gbp"

    eligible = 1
    if parent_user_id is not None:
        eligible = await count_eligible_family_children(db, parent_user_id)
        # Include this learner if not yet linked-count (edge: creating first sub)
        eligible = max(eligible, 1)

    discount_pct, rule = await resolve_family_discount_percent(db, eligible_child_count=eligible)
    discount_amount = _money(list_price * (discount_pct / Decimal(100)))
    after_discount = _money(list_price - discount_amount)

    starts_on = today
    renews_on = today + timedelta(days=365)
    prorated = False
    proration_note = None
    charge_amount = after_discount

    if family_group_id and align_to_family_renewal:
        aligned = await family_renewal_date(db, family_group_id)
        if aligned and aligned > today:
            renews_on = aligned
            charge_amount = prorate_annual_amount(after_discount, starts_on=today, renews_on=aligned)
            prorated = True
            proration_note = {
                "en": f"Prorated for {(aligned - today).days} days until family renewal on {aligned.isoformat()}.",
                "ar": f"مبلغ نسبي لـ {(aligned - today).days} يومًا حتى تجديد العائلة في {aligned.isoformat()}.",
            }

    return {
        "learner_id": learner_id,
        "plan_id": plan.id,
        "plan_code": plan.code,
        "product_scope": plan.product_scope,
        "currency": currency,
        "billing_period": plan.billing_period,
        "list_price_amount": float(list_price),
        "eligible_children_for_discount": eligible,
        "family_discount_percent": float(discount_pct),
        "family_discount_rule_id": rule.id if rule else None,
        "family_discount_label_en": rule.label_en if rule else None,
        "family_discount_label_ar": rule.label_ar if rule else None,
        "discount_amount": float(discount_amount),
        "amount_after_discount": float(after_discount),
        "prorated": prorated,
        "proration_note": proration_note,
        "final_amount": float(charge_amount),
        "starts_on": starts_on.isoformat(),
        "renews_on": renews_on.isoformat(),
        "family_group_id": family_group_id,
        "breakdown": [
            {"code": "list_price", "amount": float(list_price)},
            {"code": "family_discount", "amount": float(-discount_amount), "percent": float(discount_pct)},
            {"code": "proration_adjustment", "amount": float(charge_amount - after_discount)} if prorated else None,
            {"code": "final", "amount": float(charge_amount)},
        ],
    }


async def overlapping_active_subscription(
    db: AsyncSession,
    learner_id: int,
    product_scope: str,
) -> SelfStudySubscription | None:
    subs = await ss_ent.active_subscriptions_for_learner(db, learner_id)
    for s in subs:
        # complete overlaps arabic and quran
        if product_scope == "complete" or s.product_scope == "complete":
            return s
        if s.product_scope == product_scope:
            return s
        if product_scope in ("arabic", "quran") and s.product_scope == product_scope:
            return s
    return None


async def activate_subscription(
    db: AsyncSession,
    *,
    learner_id: int,
    plan: SelfStudyPlan,
    quote: dict[str, Any],
    payment_provider: str,
    payment_ref: str,
    family_group_id: str | None,
) -> SelfStudySubscription:
    overlap = await overlapping_active_subscription(db, learner_id, plan.product_scope)
    if overlap is not None:
        raise ValueError("Overlapping active entitlement exists for this learner/product")

    fg = family_group_id or quote.get("family_group_id") or f"fam_{uuid.uuid4().hex[:16]}"
    sub = SelfStudySubscription(
        learner_id=learner_id,
        plan_id=plan.id,
        product_scope=plan.product_scope,
        status="active",
        starts_on=date.fromisoformat(quote["starts_on"]),
        renews_on=date.fromisoformat(quote["renews_on"]),
        family_group_id=fg,
        list_price_amount=_money(quote["list_price_amount"]),
        discount_percent=_money(quote["family_discount_percent"]),
        discount_amount=_money(quote["discount_amount"]),
        final_amount=_money(quote["final_amount"]),
        currency=quote["currency"],
        payment_provider=payment_provider,
        payment_ref=payment_ref,
        paid_at=datetime.now(timezone.utc),
        meta_json=json.dumps({"quote": quote}, ensure_ascii=False),
    )
    db.add(sub)
    await db.flush()
    return sub


def new_family_group_id() -> str:
    return f"fam_{uuid.uuid4().hex[:16]}"
