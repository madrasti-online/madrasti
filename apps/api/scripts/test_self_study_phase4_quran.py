"""Phase 4 — Quran Self Study binding, entitlement gate, unverified priors."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ.setdefault("SELF_STUDY_QURAN_ENABLED", "true")
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner, SelfStudyPlan, SelfStudySubscription
from app.models.quran import QuranAyahMastery
from app.modules.self_study import quran_self_study as qss
from fastapi import HTTPException
from sqlalchemy import select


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


async def main() -> None:
    print("=== Phase 4 Quran Self Study tests ===")
    await ensure_schema()
    async with AsyncSessionLocal() as db:
        user = User(
            email=f"ss-p4-{uuid.uuid4().hex[:8]}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="P4",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="P4 Quran Learner",
            learner_kind="child",
            age_band="7-9",
            preferred_language="ar",
            status="active",
        )
        db.add(learner)
        await db.flush()

        # No entitlement → blocked
        blocked = False
        try:
            await qss.require_ss_quran_entitlement(db, learner.id)
        except HTTPException as e:
            blocked = e.status_code == 403
        ok("D4 blocks without quran entitlement", blocked)

        plan = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.product_scope == "quran"))
        ).scalar_one_or_none()
        if plan is None:
            plan = SelfStudyPlan(
                code=f"quran-test-{uuid.uuid4().hex[:6]}",
                name_en="Quran Test",
                name_ar="اختبار قرآن",
                product_scope="quran",
                billing_period="yearly",
                price_amount=0,
                currency="gbp",
                is_active=False,
                includes_arabic=False,
                includes_quran=True,
            )
            db.add(plan)
            await db.flush()
        sub = SelfStudySubscription(
            learner_id=learner.id,
            plan_id=plan.id,
            product_scope="quran",
            status="active",
            starts_on=date.today() - timedelta(days=1),
            renews_on=date.today() + timedelta(days=365),
        )
        db.add(sub)
        await db.flush()

        ent = await qss.require_ss_quran_entitlement(db, learner.id)
        ok("D4 allows with quran entitlement", bool(ent.get("quran_access")))

        priors = [{"chapter_number": 1, "ayah_from": 1, "ayah_to": 3}]
        link, prog = await qss.ensure_programme_binding(
            db,
            learner,
            priors=priors,
            readiness_answers={"can_read_quran_independently": "somewhat"},
        )
        await db.commit()
        ok("D5 binding created", link.quran_programme_id == prog.id, str(link.quran_programme_id))
        ok("readiness pathway set", link.readiness_pathway == "guided_memorisation", str(link.readiness_pathway))
        ok(
            "D6 priors stored unverified",
            json.loads(link.unverified_priors_json or "[]") == priors,
        )

        mastered = (
            await db.execute(
                select(QuranAyahMastery).where(
                    QuranAyahMastery.user_id == learner.user_id,
                    QuranAyahMastery.verse_key.in_(["1:1", "1:2", "1:3"]),
                    QuranAyahMastery.status == "mastered",
                )
            )
        ).scalars().all()
        ok("D6 did not auto-master priors", len(mastered) == 0, str(len(mastered)))

        today = await qss.build_ss_quran_today(db, learner)
        ok("today bound", today.get("bound") is True)
        ok("sabaq/sabqi/manzil labels present", "sabaq" in (today.get("today") or {}), str(today.get("today") and list(today["today"].keys())[:8]))
        ok("no deepseek content flag", (today.get("today") or {}).get("deepseek_content") is False)

        print(json.dumps({"programme_id": prog.id, "pathway": link.readiness_pathway, "today_keys": list((today.get("today") or {}).keys())}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
