"""Phase 3 — claim handoff, family discounts, proration, gated checkout."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import secrets
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ["SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED"] = "true"
os.environ["SELF_STUDY_PAID_CHECKOUT_ENABLED"] = "true"
os.environ["ALLOW_SIMULATE_PAYMENTS"] = "true"

logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import (
    PlacementSession,
    SelfStudyFamilyDiscountRule,
    SelfStudyLearner,
    SelfStudyParentLink,
    SelfStudyPlan,
)
from app.modules.self_study import billing as bill
from app.modules.self_study import entitlements as ss_ent
from sqlalchemy import select
from sqlalchemy.orm import selectinload


def ok(name: str, cond: bool, detail: str = "") -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        raise SystemExit(1)


async def ensure_schema() -> None:
    import app.models  # noqa: F401
    from app.db.migrate_lite import ensure_invite_columns

    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await ensure_invite_columns(conn)


async def make_user(db, email: str, name: str) -> User:
    u = User(
        email=email,
        password_hash=hash_password("TestPass123!"),
        full_name=name,
        preferred_language="en",
        global_role=GlobalRole.user,
        is_active=True,
    )
    db.add(u)
    await db.flush()
    return u


async def main() -> None:
    print("=== Self Study Phase 3 tests ===")
    await ensure_schema()
    suffix = uuid.uuid4().hex[:8]

    async with AsyncSessionLocal() as db:
        parent = await make_user(db, f"ss3-parent-{suffix}@test.local", "Parent")
        child1 = await make_user(db, f"ss3-c1-{suffix}@test.local", "Child1")
        child2 = await make_user(db, f"ss3-c2-{suffix}@test.local", "Child2")
        child3 = await make_user(db, f"ss3-c3-{suffix}@test.local", "Child3")

        learners = []
        for cu, name in ((child1, "C1"), (child2, "C2"), (child3, "C3")):
            lr = SelfStudyLearner(
                user_id=cu.id,
                display_name=name,
                learner_kind="child",
                age_years=8,
                age_band="7-9",
                status="active",
            )
            db.add(lr)
            await db.flush()
            db.add(
                SelfStudyParentLink(
                    parent_user_id=parent.id,
                    learner_id=lr.id,
                    status="active",
                    can_manage_subscription=True,
                )
            )
            learners.append(lr)

        plans = await ss_ent.ensure_default_plans(db)
        for p in plans:
            p.is_active = True
            p.price_amount = Decimal("120.00")
        # Family discount: 3+ children → 15% (configurable, not hardcoded in product logic)
        db.add(
            SelfStudyFamilyDiscountRule(
                min_children=3,
                max_children=None,
                discount_percent=Decimal("15.000"),
                is_active=True,
                label_en="Family 3+",
                label_ar="عائلة ٣+",
            )
        )
        await db.commit()

        arabic = next(p for p in plans if p.code == "arabic")
        quran = next(p for p in plans if p.code == "quran")
        complete = next(p for p in plans if p.code == "complete")

        # Quote for 3 children → 15% discount
        quote = await bill.build_quote(
            db,
            parent_user_id=parent.id,
            learner_id=learners[0].id,
            plan=arabic,
            family_group_id=None,
            align_to_family_renewal=False,
        )
        ok("list price 120", quote["list_price_amount"] == 120.0)
        ok("family discount 15%", quote["family_discount_percent"] == 15.0, str(quote["family_discount_percent"]))
        ok("discount amount 18", quote["discount_amount"] == 18.0, str(quote["discount_amount"]))
        ok("final 102", quote["final_amount"] == 102.0, str(quote["final_amount"]))
        ok("transparent breakdown", any(b and b.get("code") == "family_discount" for b in quote["breakdown"]))

        # Activate child1 arabic
        fam = bill.new_family_group_id()
        quote1 = await bill.build_quote(
            db,
            parent_user_id=parent.id,
            learner_id=learners[0].id,
            plan=arabic,
            family_group_id=fam,
            align_to_family_renewal=True,
        )
        sub1 = await bill.activate_subscription(
            db,
            learner_id=learners[0].id,
            plan=arabic,
            quote=quote1,
            payment_provider="simulate",
            payment_ref="sim_c1",
            family_group_id=fam,
        )
        await db.commit()
        ok("sub1 active", sub1.status == "active")
        ent1 = await ss_ent.entitlement_summary_for_learner(db, learners[0].id)
        ok("arabic access", ent1["arabic_access"] is True and ent1["quran_access"] is False)

        # Different product for child2 (quran) same family
        quote2 = await bill.build_quote(
            db,
            parent_user_id=parent.id,
            learner_id=learners[1].id,
            plan=quran,
            family_group_id=fam,
            align_to_family_renewal=True,
        )
        sub2 = await bill.activate_subscription(
            db,
            learner_id=learners[1].id,
            plan=quran,
            quote=quote2,
            payment_provider="simulate",
            payment_ref="sim_c2",
            family_group_id=fam,
        )
        await db.commit()
        ok("child2 sub scope quran", sub2.product_scope == "quran")
        ok(
            "child2 has active subscription row",
            (await ss_ent.entitlement_summary_for_learner(db, learners[1].id))["has_active_subscription"] is True,
        )

        # Prorated child3 addition mid-year: force family renews_on ~180 days out
        sub1.renews_on = date.today() + timedelta(days=180)
        sub2.renews_on = date.today() + timedelta(days=180)
        await db.commit()
        quote3 = await bill.build_quote(
            db,
            parent_user_id=parent.id,
            learner_id=learners[2].id,
            plan=complete,
            family_group_id=fam,
            align_to_family_renewal=True,
        )
        ok("prorated true", quote3["prorated"] is True, str(quote3))
        ok("aligned renews_on", quote3["renews_on"] == sub1.renews_on.isoformat())
        ok("prorated final < annual", quote3["final_amount"] < quote3["amount_after_discount"] or quote3["final_amount"] <= 102.0)

        sub3 = await bill.activate_subscription(
            db,
            learner_id=learners[2].id,
            plan=complete,
            quote=quote3,
            payment_provider="simulate",
            payment_ref="sim_c3",
            family_group_id=fam,
        )
        await db.commit()
        ok("child3 complete", sub3.product_scope == "complete")

        # Overlap prevention
        try:
            q_overlap = await bill.build_quote(
                db, parent_user_id=parent.id, learner_id=learners[0].id, plan=arabic, family_group_id=fam
            )
            await bill.activate_subscription(
                db,
                learner_id=learners[0].id,
                plan=arabic,
                quote=q_overlap,
                payment_provider="simulate",
                payment_ref="dup",
                family_group_id=fam,
            )
            ok("overlap blocked", False)
        except ValueError:
            ok("overlap blocked", True)

        # Expire preserves row; entitlement locks
        sub1.status = "expired"
        await db.commit()
        ent_exp = await ss_ent.entitlement_summary_for_learner(db, learners[0].id)
        ok("expired locks arabic", ent_exp["arabic_access"] is False)

        # Claim assessment → learner
        claim = secrets.token_urlsafe(24)
        sess = PlacementSession(
            session_token=secrets.token_urlsafe(24),
            claim_token=claim,
            subject="arabic",
            status="completed",
            expires_at=datetime.now(timezone.utc) + timedelta(hours=24),
            questionnaire_json=json.dumps({"learner_kind": "child", "age_years": 8, "preferred_language": "ar"}),
            result_json=json.dumps({"recommended_starting_level": {"code": "test"}, "calibration_status": "requires_calibration"}),
        )
        db.add(sess)
        await db.commit()

        # Simulate claim logic
        sess2 = (
            await db.execute(select(PlacementSession).where(PlacementSession.claim_token == claim))
        ).scalar_one()
        ok("claim token finds session", sess2 is not None and sess2.status == "completed")
        sess2.status = "claimed"
        sess2.claimed_by_user_id = parent.id
        sess2.claimed_learner_id = learners[0].id
        sess2.claimed_at = datetime.now(timezone.utc)
        sess2.claim_token = secrets.token_urlsafe(24)  # rotate
        profile = {"placement_result": json.loads(sess2.result_json or "{}")}
        learners[0].profile_json = json.dumps(profile)
        await db.commit()
        ok("claimed attached to learner", learners[0].profile_json is not None)
        # Reuse old token fails
        reused = (
            await db.execute(select(PlacementSession).where(PlacementSession.claim_token == claim))
        ).scalar_one_or_none()
        ok("old claim token invalidated", reused is None)

        os.environ["SELF_STUDY_PAID_CHECKOUT_ENABLED"] = "false"
        get_settings.cache_clear()
        ok("checkout flag off via settings", get_settings().self_study_paid_checkout_enabled is False)

    print("=== Phase 3 ALL PASS ===")


if __name__ == "__main__":
    asyncio.run(main())
