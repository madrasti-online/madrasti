"""Phase 1 Self Study foundations — run against local API + DB.

Usage (from apps/api, with SELF_STUDY_MODULE_ENABLED=true):
  python scripts/test_self_study_phase1.py

Requires MariaDB reachable via settings.database_url.
"""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from pathlib import Path

# Ensure apps/api is on path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

# Enable module for this process before settings cache
os.environ.setdefault("SELF_STUDY_MODULE_ENABLED", "true")
os.environ.setdefault("SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED", "false")
os.environ.setdefault("SELF_STUDY_PAID_CHECKOUT_ENABLED", "false")
os.environ.setdefault("SELF_STUDY_QURAN_ENABLED", "false")

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import GlobalRole, Membership, MembershipRole, Organisation, OrgType, User
from app.models.self_study import SelfStudyLearner, SelfStudyParentLink
from app.modules.self_study import entitlements as ss_ent
from app.modules.self_study.access import (
    flag_snapshot,
    get_active_parent_link,
    learner_for_user,
    module_enabled,
    require_learner_access,
)
from fastapi import HTTPException
from sqlalchemy import select


def ok(name: str, cond: bool, detail: str = "") -> None:
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail else ""))
    if not cond:
        raise SystemExit(1)


async def ensure_schema() -> None:
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        from app.db.migrate_lite import ensure_invite_columns

        await ensure_invite_columns(conn)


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
    print("=== Self Study Phase 1 tests ===")
    ok("module_enabled flag", module_enabled() is True, str(flag_snapshot()))

    await ensure_schema()

    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        adult = await make_user(db, email=f"ss-adult-{suffix}@test.local", name="SS Adult")
        parent = await make_user(db, email=f"ss-parent-{suffix}@test.local", name="SS Parent")
        child = await make_user(db, email=f"ss-child-{suffix}@test.local", name="SS Child")
        stranger = await make_user(db, email=f"ss-stranger-{suffix}@test.local", name="SS Stranger")

        # Optional school org + student membership for dual-context
        org = Organisation(
            name=f"SS Test School {suffix}",
            slug=f"ss-test-{suffix}",
            org_type=OrgType.school,
            currency="gbp",
        )
        db.add(org)
        await db.flush()
        db.add(
            Membership(
                user_id=child.id,
                organisation_id=org.id,
                role=MembershipRole.student,
            )
        )

        # Adult learner without organisation
        adult_learner = SelfStudyLearner(
            user_id=adult.id,
            display_name="Adult Learner",
            learner_kind="adult",
            age_years=28,
            age_band="adult",
            preferred_language="ar",
            status="active",
        )
        db.add(adult_learner)
        await db.flush()

        # Child learner + sole parent link
        child_learner = SelfStudyLearner(
            user_id=child.id,
            display_name="Child Learner",
            learner_kind="child",
            age_years=8,
            age_band="7-9",
            preferred_language="ar",
            status="active",
        )
        db.add(child_learner)
        await db.flush()
        link = SelfStudyParentLink(
            parent_user_id=parent.id,
            learner_id=child_learner.id,
            relationship_label="parent",
            status="active",
        )
        db.add(link)
        await db.commit()

        # Reload with memberships
        await db.refresh(child)
        child = (
            await db.execute(select(User).where(User.id == child.id))
        ).scalar_one()
        # memberships relationship may need explicit load
        from sqlalchemy.orm import selectinload

        child = (
            await db.execute(
                select(User).options(selectinload(User.memberships)).where(User.id == child.id)
            )
        ).scalar_one()
        parent = (
            await db.execute(
                select(User).options(selectinload(User.memberships)).where(User.id == parent.id)
            )
        ).scalar_one()
        adult = (
            await db.execute(
                select(User).options(selectinload(User.memberships)).where(User.id == adult.id)
            )
        ).scalar_one()
        stranger = (
            await db.execute(
                select(User).options(selectinload(User.memberships)).where(User.id == stranger.id)
            )
        ).scalar_one()

        # 1) Learner without org
        found = await learner_for_user(db, adult.id)
        ok("adult learner without org", found is not None and found.id == adult_learner.id)
        ok(
            "learner model has no organisation_id",
            "organisation_id" not in SelfStudyLearner.__table__.c,
        )

        # 2) Default plans seeded inactive
        plans = await ss_ent.ensure_default_plans(db)
        await db.commit()
        ok("three default plans", len(plans) == 3, ",".join(p.code for p in plans))
        ok("plans inactive by default", all(not p.is_active for p in plans))

        # 3) Entitlements empty without subscription
        ent = await ss_ent.entitlement_summary_for_learner(db, child_learner.id)
        ok("no active subscription", ent["has_active_subscription"] is False)
        ok("no arabic without sub", ent["arabic_access"] is False)

        # 4) Context switching — child has school + self_study
        child_contexts = await ss_ent.list_learning_contexts(db, child)
        kinds = {c["kind"] for c in child_contexts}
        ok("child has school context", "school" in kinds, str(kinds))
        ok("child has self_study context", "self_study" in kinds, str(kinds))

        # 5) Parent sees child via parent context
        parent_contexts = await ss_ent.list_learning_contexts(db, parent)
        parent_ss = [c for c in parent_contexts if c["kind"] == "self_study" and c.get("role") == "parent"]
        ok("parent sees linked child", len(parent_ss) == 1, str(parent_ss))

        # 6) Isolation — stranger cannot access
        try:
            await require_learner_access(db, stranger, child_learner.id)
            ok("stranger blocked", False)
        except HTTPException as e:
            ok("stranger blocked", e.status_code == 403, str(e.detail))

        # 7) Parent can access via link
        accessed = await require_learner_access(
            db, parent, child_learner.id, need_view_progress=True
        )
        ok("parent can view child", accessed.id == child_learner.id)

        # 8) Parent link is sole authority (active)
        active_link = await get_active_parent_link(
            db, parent_user_id=parent.id, learner_id=child_learner.id
        )
        ok("active parent link exists", active_link is not None)
        ok(
            "SelfStudyLearner has no parent_user_id",
            not hasattr(child_learner, "parent_user_id"),
        )

        # 9) Age band helper
        ok("age band 8 -> 7-9", ss_ent.age_band_for_years(8, learner_kind="child") == "7-9")
        ok("adult kind -> adult", ss_ent.age_band_for_years(30, learner_kind="adult") == "adult")

        # 10) School StudentProfile untouched — we never created one
        from app.models import StudentProfile

        profiles = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.user_id.in_([adult.id, child.id, parent.id]))
            )
        ).scalars().all()
        ok("no StudentProfile created for SS users", len(profiles) == 0)

    print("=== Phase 1 ALL PASS ===")


if __name__ == "__main__":
    asyncio.run(main())
