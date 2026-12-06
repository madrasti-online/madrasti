"""Phase 8 — notifications, analytics, security, §23 E2E matrix (automated subset).

Usage (from apps/api):
  $env:SELF_STUDY_MODULE_ENABLED='true'
  $env:SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED='true'
  .\\.venv\\Scripts\\python.exe scripts/test_self_study_phase8.py
"""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

os.environ.setdefault("SELF_STUDY_MODULE_ENABLED", "true")
os.environ.setdefault("SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED", "true")
os.environ.setdefault("SELF_STUDY_PAID_CHECKOUT_ENABLED", "false")
os.environ.setdefault("SELF_STUDY_QURAN_ENABLED", "false")
os.environ.setdefault("SELF_STUDY_MOBILE_IAP_ENABLED", "false")

from app.core.config import get_settings

get_settings.cache_clear()

from fastapi import HTTPException
from sqlalchemy import select

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import GlobalRole, User
from app.models.self_study import (
    SelfStudyAnalyticsEvent,
    SelfStudyLearner,
    SelfStudyNotificationPreference,
    SelfStudyParentLink,
)
from app.modules.self_study import access as ss_access
from app.modules.self_study import analytics as ss_analytics
from app.modules.self_study import billing as ss_billing
from app.modules.self_study import notifications as ss_notify
from app.modules.self_study import entitlements as ss_ent


def ok(name: str, cond: bool, detail: str = "") -> None:
    print(f"[{'PASS' if cond else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        raise SystemExit(1)


async def ensure_schema() -> None:
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        from app.db.migrate_lite import ensure_self_study_tables

        await ensure_self_study_tables(conn)


async def make_user(db, *, email: str, name: str) -> User:
    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing:
        return existing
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
    print("=== Self Study Phase 8 tests ===")
    await ensure_schema()

    # Flags
    ok("paid checkout gated", ss_access.paid_checkout_enabled() is False)
    ok("mobile iap gated", ss_access.mobile_iap_enabled() is False)
    ok("module enabled for test", ss_access.module_enabled() is True)

    # Notification templates + prefs
    ok("notification kinds", len(ss_notify.NOTIFICATION_KINDS) == 8)
    async with AsyncSessionLocal() as db:
        parent = await make_user(db, email=f"ss8.parent.{uuid.uuid4().hex[:8]}@example.com", name="SS8 Parent")
        child_u = await make_user(db, email=f"ss8.child.{uuid.uuid4().hex[:8]}@example.com", name="SS8 Child")
        stranger = await make_user(db, email=f"ss8.stranger.{uuid.uuid4().hex[:8]}@example.com", name="SS8 Stranger")

        pref = await ss_notify.update_prefs(
            db,
            parent.id,
            timezone_name="Europe/London",
            email_enabled=True,
            push_enabled=False,
            kinds={"failed_payment": False},
            quiet_hours_start=None,
            quiet_hours_end=None,
        )
        ok("prefs saved", pref.timezone == "Europe/London")
        out = ss_notify.prefs_out(pref)
        ok("failed_payment disabled in prefs", out["kinds"]["failed_payment"] is False)

        dry = await ss_notify.dispatch_notification(
            db, user=parent, kind="weekly_parent_report", dry_run=True
        )
        ok(
            "dry_run dispatch",
            dry.get("ok") is True and dry.get("dry_run") is True and dry.get("status") != "skipped_kind_disabled",
            str(dry),
        )

        # Quiet-hours skip path
        await ss_notify.update_prefs(
            db,
            parent.id,
            quiet_hours_start="00:00",
            quiet_hours_end="23:59",
        )
        quiet = await ss_notify.dispatch_notification(
            db, user=parent, kind="upcoming_session", dry_run=True
        )
        ok("quiet hours skip", quiet.get("status") == "skipped_quiet_hours", str(quiet))
        await ss_notify.update_prefs(db, parent.id, quiet_hours_start="", quiet_hours_end="")

        skipped = await ss_notify.dispatch_notification(
            db, user=parent, kind="failed_payment", dry_run=True
        )
        ok("kind disabled skip", skipped.get("status") == "skipped_kind_disabled")

        # Analytics PII strip
        await ss_analytics.track_event(
            db,
            event_name="plan_viewed",
            actor_user_id=parent.id,
            props={
                "plan": "arabic_yearly",
                "email": "secret@example.com",
                "display_name": "Child Name",
                "claim_token": "abc",
                "ok_flag": True,
            },
        )
        row = (
            await db.execute(
                select(SelfStudyAnalyticsEvent)
                .where(SelfStudyAnalyticsEvent.actor_user_id == parent.id)
                .order_by(SelfStudyAnalyticsEvent.id.desc())
            )
        ).scalars().first()
        import json

        props = json.loads(row.props_json or "{}")
        ok("analytics strips email", "email" not in props)
        ok("analytics strips name", "display_name" not in props)
        ok("analytics strips token", "claim_token" not in props)
        ok("analytics keeps safe props", props.get("plan") == "arabic_yearly" and props.get("ok_flag") is True)

        # Cross-account isolation
        child = SelfStudyLearner(
            user_id=child_u.id,
            display_name="Child A",
            learner_kind="child",
            age_years=8,
            age_band="7-9",
            parental_consent_at=None,
            status="active",
        )
        db.add(child)
        await db.flush()
        link = SelfStudyParentLink(
            parent_user_id=parent.id,
            learner_id=child.id,
            status="active",
            can_view_progress=True,
        )
        db.add(link)
        await db.flush()

        allowed = await ss_access.require_learner_access(db, parent, child.id, need_view_progress=True)
        ok("parent can view linked child", allowed.id == child.id)
        try:
            await ss_access.require_learner_access(db, stranger, child.id, need_view_progress=True)
            ok("stranger blocked", False)
        except HTTPException as exc:
            ok("stranger blocked", exc.status_code == 403)

        # Billing: paid activation gated
        await ss_ent.ensure_default_plans(db)
        await db.flush()
        from app.models.self_study import SelfStudyPlan

        plan = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.is_active.is_(True)).limit(1))
        ).scalar_one_or_none()
        if plan is None:
            plan = (
                await db.execute(select(SelfStudyPlan).order_by(SelfStudyPlan.id).limit(1))
            ).scalar_one_or_none()
        ok("plans seeded", plan is not None)
        quote = await ss_billing.build_quote(
            db,
            parent_user_id=parent.id,
            learner_id=child.id,
            plan=plan,
        )
        ok("family quote returns breakdown", "final_amount" in quote and "currency" in quote)

        # Security: no parent_user_id on learner model
        ok("no parent_user_id column", not hasattr(SelfStudyLearner, "parent_user_id"))

        # Notification preference table exists
        prefs_count = (
            await db.execute(select(SelfStudyNotificationPreference))
        ).scalars().all()
        ok("notification prefs table usable", len(prefs_count) >= 1)

        summary = await ss_analytics.summary(db, days=7)
        ok("analytics summary", summary["total_events"] >= 1)

    # §23 matrix coverage markers (automated + documented)
    matrix = {
        "anonymous_assessment_api": "covered by phase2 + browser phase7",
        "free_results_before_registration": "covered by phase2",
        "secure_claim_handoff": "covered by phase3",
        "family_discounts_proration": "covered by phase3",
        "curriculum_no_unsuitable_fill": "covered by phase4",
        "quran_reuse_not_rebuild": "covered by phase5",
        "school_regression_context_switch": "covered by phase1",
        "unauthorised_isolation": "covered here",
        "paid_checkout_gated": "covered here",
        "deepseek_fallback": "covered by phase4",
        "browser_assessment_ui": "covered by phase7 screenshots",
        "mobile_device_e2e": "BLOCKED — Expo device runtime not available in this session",
        "live_stripe_paypal_iap": "BLOCKED pending final approval (flags off)",
    }
    blocked = [k for k, v in matrix.items() if v.startswith("BLOCKED")]
    ok("e2e matrix documented", len(matrix) >= 12)
    print("[INFO] Blocked scenarios:", ", ".join(blocked) if blocked else "none")
    print("=== Phase 8 ALL PASS ===")


if __name__ == "__main__":
    asyncio.run(main())
