"""Assessment claim + Self Study subscription quoting/checkout (gated)."""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.self_study import (
    PlacementSession,
    SelfStudyFamilyDiscountRule,
    SelfStudyLearner,
    SelfStudyPlan,
    SelfStudySubscription,
)
from app.modules.self_study import access as ss_access
from app.modules.self_study import billing as bill
from app.modules.self_study import entitlements as ss_ent


class ClaimBody(BaseModel):
    claim_token: str | None = Field(default=None, min_length=16, max_length=128)
    reference_code: str | None = Field(default=None, min_length=4, max_length=16)
    learner_id: int | None = None
    create_adult_learner: bool = False
    display_name: str | None = Field(default=None, max_length=200)


class QuoteBody(BaseModel):
    learner_id: int
    plan_code: str
    family_group_id: str | None = None
    align_to_family_renewal: bool = True


class CheckoutBody(BaseModel):
    learner_id: int
    plan_code: str
    family_group_id: str | None = None
    align_to_family_renewal: bool = True
    provider: str = Field(default="simulate", pattern="^(simulate|stripe|paypal)$")


class FamilyDiscountRuleBody(BaseModel):
    min_children: int = Field(ge=1)
    max_children: int | None = Field(default=None, ge=1)
    discount_percent: float = Field(ge=0, le=100)
    is_active: bool = False
    label_en: str | None = None
    label_ar: str | None = None


class PlanPatchBody(BaseModel):
    price_amount: float | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, max_length=8)
    is_active: bool | None = None
    description_en: str | None = None
    description_ar: str | None = None


def register_claim_billing_routes(router: APIRouter) -> None:
    @router.post("/assessment/claim")
    async def claim_assessment(
        body: ClaimBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Securely attach a completed anonymous assessment to a learner. One-time claim."""
        sess: PlacementSession | None = None
        if body.claim_token:
            sess = (
                await db.execute(
                    select(PlacementSession).where(PlacementSession.claim_token == body.claim_token)
                )
            ).scalar_one_or_none()
        elif body.reference_code:
            code = body.reference_code.strip().upper().replace(" ", "")
            sess = (
                await db.execute(
                    select(PlacementSession).where(PlacementSession.reference_code == code)
                )
            ).scalar_one_or_none()
        else:
            raise HTTPException(status_code=422, detail="Provide claim_token or reference_code")
        if sess is None:
            raise HTTPException(status_code=404, detail="Claim token or reference not found")
        if sess.status == "claimed":
            raise HTTPException(status_code=409, detail="Assessment already claimed")
        if sess.status != "completed":
            raise HTTPException(status_code=409, detail="Assessment not completed")
        now = datetime.now(timezone.utc)
        exp = sess.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < now:
            sess.status = "expired"
            await db.commit()
            raise HTTPException(status_code=410, detail="Assessment session expired")

        learner: SelfStudyLearner | None = None
        if body.learner_id is not None:
            learner = await ss_access.require_learner_access(
                db, user, body.learner_id, need_manage_subscription=True
            )
        elif body.create_adult_learner:
            existing = await ss_access.learner_for_user(db, user.id)
            if existing:
                learner = existing
            else:
                answers = json.loads(sess.questionnaire_json or "{}")
                learner = SelfStudyLearner(
                    user_id=user.id,
                    display_name=(body.display_name or user.full_name or "Learner").strip(),
                    learner_kind="adult" if answers.get("learner_kind") == "adult" else "adult",
                    age_band="adult",
                    preferred_language=answers.get("preferred_language") or user.preferred_language or "ar",
                    profile_json=json.dumps(
                        {"from_assessment_session": sess.id, "questionnaire": answers},
                        ensure_ascii=False,
                    ),
                    status="active",
                )
                db.add(learner)
                await db.flush()
        else:
            # Default: claim to caller's own learner if present
            learner = await ss_access.learner_for_user(db, user.id)
            if learner is None:
                raise HTTPException(
                    status_code=400,
                    detail="Provide learner_id or create_adult_learner=true",
                )

        # Anti-hijack: claim_token is secret; also bind IP hash loosely is optional.
        # Parent claiming for child must have manage permission (checked above when learner_id set).

        sess.status = "claimed"
        sess.claimed_by_user_id = user.id
        sess.claimed_learner_id = learner.id
        sess.claimed_at = now

        # Merge questionnaire into learner profile (no PII invented)
        answers = json.loads(sess.questionnaire_json or "{}")
        profile = {}
        if learner.profile_json:
            try:
                profile = json.loads(learner.profile_json)
            except json.JSONDecodeError:
                profile = {}
        profile["questionnaire"] = answers
        profile["placement_result"] = json.loads(sess.result_json or "{}")
        profile["placement_session_id"] = sess.id
        learner.profile_json = json.dumps(profile, ensure_ascii=False)
        if answers.get("age_years") and learner.learner_kind == "child":
            learner.age_years = int(answers["age_years"])
            learner.age_band = ss_ent.age_band_for_years(learner.age_years, learner_kind="child")
        if answers.get("preferred_language"):
            learner.preferred_language = str(answers["preferred_language"])

        # Preserve curriculum preview from assessment if present
        if sess.result_json:
            try:
                raw_result = json.loads(sess.result_json)
                if isinstance(raw_result, dict) and raw_result.get("plan_preview"):
                    profile["plan_preview"] = raw_result.get("plan_preview")
                    learner.profile_json = json.dumps(profile, ensure_ascii=False)
            except json.JSONDecodeError:
                pass

        # Prepare personal draft curriculum (do not require re-assessment)
        from app.modules.self_study import curriculum_engine as cur_eng

        study_days = answers.get("study_days") or ["mon", "tue"]
        try:
            session_minutes = int(answers.get("session_minutes") or 20)
        except (TypeError, ValueError):
            session_minutes = 20
        pace = str(answers.get("learning_pace") or "steady")
        await cur_eng.upsert_schedule(
            db,
            learner.id,
            study_days=study_days if isinstance(study_days, list) else ["mon", "tue"],
            session_minutes=session_minutes,
            pace=pace,
        )
        cur = await cur_eng.generate_curriculum(
            db, learner, use_deepseek=True, activate=False, status_override="draft"
        )

        # Rotate claim token so it cannot be reused
        sess.claim_token = secrets.token_urlsafe(32)
        await db.commit()
        await db.refresh(learner)
        return {
            "ok": True,
            "learner_id": learner.id,
            "session_id": sess.id,
            "status": "claimed",
            "result": profile.get("placement_result"),
            "curriculum": {
                "id": cur.id,
                "version": cur.version,
                "status": cur.status,
                "item_count": len(json.loads(cur.items_json or "[]")),
                "coverage_gaps": json.loads(cur.coverage_gaps_json or "[]"),
            },
        }

    @router.post("/billing/quote")
    async def billing_quote(
        body: QuoteBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(
            db, user, body.learner_id, need_manage_subscription=True
        )
        plan = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.code == body.plan_code))
        ).scalar_one_or_none()
        if plan is None or not plan.is_active:
            # Allowlisted testers may quote inactive plans for QA
            if plan is None:
                raise HTTPException(status_code=404, detail="Plan not found")
            if user.global_role != GlobalRole.platform_admin and not ss_access.user_on_allowlist(user):
                raise HTTPException(status_code=404, detail="Plan not available")

        parent_id = user.id
        quote = await bill.build_quote(
            db,
            parent_user_id=parent_id,
            learner_id=body.learner_id,
            plan=plan,
            family_group_id=body.family_group_id,
            align_to_family_renewal=body.align_to_family_renewal,
        )
        # Clean None from breakdown
        quote["breakdown"] = [b for b in quote["breakdown"] if b is not None]
        return quote

    @router.post("/billing/checkout")
    async def billing_checkout(
        body: CheckoutBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.paid_checkout_enabled():
            raise HTTPException(
                status_code=403,
                detail="Self Study paid checkout is disabled until final approval",
            )
        await ss_access.require_learner_access(
            db, user, body.learner_id, need_manage_subscription=True
        )
        plan = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.code == body.plan_code))
        ).scalar_one_or_none()
        if plan is None or (not plan.is_active and user.global_role != GlobalRole.platform_admin):
            raise HTTPException(status_code=404, detail="Plan not available")

        try:
            overlap = await bill.overlapping_active_subscription(db, body.learner_id, plan.product_scope)
            if overlap:
                raise HTTPException(status_code=409, detail="Overlapping active subscription")
        except HTTPException:
            raise

        family_group_id = body.family_group_id
        if family_group_id is None:
            # Reuse existing family group from parent's other children if any
            children = (
                await db.execute(
                    select(SelfStudySubscription)
                    .join(SelfStudyLearner, SelfStudyLearner.id == SelfStudySubscription.learner_id)
                    .where(SelfStudySubscription.status == "active")
                )
            ).scalars().all()
            # Simpler: create new unless provided
            family_group_id = bill.new_family_group_id()

        quote = await bill.build_quote(
            db,
            parent_user_id=user.id,
            learner_id=body.learner_id,
            plan=plan,
            family_group_id=family_group_id,
            align_to_family_renewal=body.align_to_family_renewal,
        )
        quote["breakdown"] = [b for b in quote["breakdown"] if b is not None]

        amount = Decimal(str(quote["final_amount"]))
        currency = quote["currency"]

        if body.provider == "simulate":
            if not settings.allow_simulate_payments or settings.environment == "production":
                raise HTTPException(status_code=403, detail="Simulate payments not allowed")
            payment_ref = f"sim_{secrets.token_hex(8)}"
            provider = "simulate"
        else:
            # Create checkout session via existing payments service — activation only after webhook/confirm (Phase 3 partial)
            # For safety: do not auto-activate stripe/paypal here without verified webhook.
            raise HTTPException(
                status_code=501,
                detail="Live Stripe/PayPal Self Study checkout confirmation lands after webhook verification — use simulate in non-production while paid_checkout is in test",
            )

        try:
            sub = await bill.activate_subscription(
                db,
                learner_id=body.learner_id,
                plan=plan,
                quote=quote,
                payment_provider=provider,
                payment_ref=payment_ref,
                family_group_id=family_group_id,
            )
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from exc

        # Activate learning plan + materialise schedule after verified subscription
        from app.modules.self_study import curriculum_engine as cur_eng
        from app.models.self_study_curriculum import SelfStudySchedule

        cur = await cur_eng.activate_curriculum(db, body.learner_id)
        sessions_created = 0
        if cur is not None and json.loads(cur.items_json or "[]"):
            learner = await db.get(SelfStudyLearner, body.learner_id)
            sched = (
                await db.execute(
                    select(SelfStudySchedule).where(SelfStudySchedule.learner_id == body.learner_id)
                )
            ).scalar_one_or_none()
            if learner and sched:
                sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched)
                sessions_created = len(sessions)

        await db.commit()
        await db.refresh(sub)
        ent = await ss_ent.entitlement_summary_for_learner(db, body.learner_id)
        return {
            "subscription_id": sub.id,
            "status": sub.status,
            "payment_provider": provider,
            "payment_ref": payment_ref,
            "quote": quote,
            "entitlements": ent,
            "amount_charged": float(amount),
            "currency": currency,
            "curriculum_id": cur.id if cur else None,
            "curriculum_status": cur.status if cur else None,
            "sessions_created": sessions_created,
        }

    @router.get("/billing/subscriptions/{learner_id}")
    async def list_subscriptions(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        rows = (
            await db.execute(
                select(SelfStudySubscription)
                .where(SelfStudySubscription.learner_id == learner_id)
                .order_by(SelfStudySubscription.id.desc())
            )
        ).scalars().all()
        return {
            "subscriptions": [
                {
                    "id": s.id,
                    "plan_id": s.plan_id,
                    "product_scope": s.product_scope,
                    "status": s.status,
                    "starts_on": s.starts_on.isoformat() if s.starts_on else None,
                    "renews_on": s.renews_on.isoformat() if s.renews_on else None,
                    "family_group_id": s.family_group_id,
                    "list_price_amount": float(s.list_price_amount) if s.list_price_amount is not None else None,
                    "discount_percent": float(s.discount_percent) if s.discount_percent is not None else None,
                    "discount_amount": float(s.discount_amount) if s.discount_amount is not None else None,
                    "final_amount": float(s.final_amount) if s.final_amount is not None else None,
                    "currency": s.currency,
                    "payment_provider": s.payment_provider,
                    "payment_ref": s.payment_ref,
                }
                for s in rows
            ]
        }

    @router.post("/admin/family-discounts")
    async def admin_upsert_discount(
        body: FamilyDiscountRuleBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        rule = SelfStudyFamilyDiscountRule(
            min_children=body.min_children,
            max_children=body.max_children,
            discount_percent=Decimal(str(body.discount_percent)),
            is_active=body.is_active,
            label_en=body.label_en,
            label_ar=body.label_ar,
        )
        db.add(rule)
        await db.commit()
        await db.refresh(rule)
        return {
            "id": rule.id,
            "min_children": rule.min_children,
            "max_children": rule.max_children,
            "discount_percent": float(rule.discount_percent),
            "is_active": rule.is_active,
        }

    @router.patch("/admin/plans/{code}")
    async def admin_patch_plan(
        code: str,
        body: PlanPatchBody,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_ent.ensure_default_plans(db)
        plan = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.code == code))
        ).scalar_one_or_none()
        if plan is None:
            raise HTTPException(status_code=404, detail="Plan not found")
        if body.price_amount is not None:
            plan.price_amount = Decimal(str(body.price_amount))
        if body.currency is not None:
            plan.currency = body.currency.lower()
        if body.is_active is not None:
            plan.is_active = body.is_active
        if body.description_en is not None:
            plan.description_en = body.description_en
        if body.description_ar is not None:
            plan.description_ar = body.description_ar
        await db.commit()
        await db.refresh(plan)
        return {
            "id": plan.id,
            "code": plan.code,
            "price_amount": float(plan.price_amount),
            "currency": plan.currency,
            "is_active": plan.is_active,
        }
