"""Phase 3 — parent guidance adapts to ability; weekly report uses real evidence only."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ.setdefault("SELF_STUDY_ALLOW_MAP_FIXTURES", "true")
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import parent_guide as pguide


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


async def make_learner(db, *, assist: str, mother: str) -> SelfStudyLearner:
    user = User(
        email=f"ss-p3-{uuid.uuid4().hex[:8]}@test.local",
        password_hash=hash_password("TestPass123!"),
        full_name="P3",
        preferred_language="ar",
        global_role=GlobalRole.user,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    learner = SelfStudyLearner(
        user_id=user.id,
        display_name="P3 Child",
        learner_kind="child",
        age_band="7-9",
        preferred_language="ar",
        profile_json=json.dumps(
            {
                "questionnaire": {
                    "adult_assistance_available": assist,
                    "mother_arabic": mother,
                    "study_days": ["mon", "tue"],
                    "session_minutes": "20",
                    "learning_goals": ["comprehensive"],
                },
                "placement_result": {
                    "recommended_starting_level": {"code": "early_reading", "provisional": True},
                    "areas_requiring_improvement": [
                        {"skill": "reading", "correct": 5, "total": 16, "accuracy": 0.3125}
                    ],
                },
            },
            ensure_ascii=False,
        ),
        status="active",
    )
    db.add(learner)
    await db.flush()
    return learner


async def main() -> None:
    print("=== Phase 3 parent guide tests ===")
    await ensure_schema()
    async with AsyncSessionLocal() as db:
        non_ar = await make_learner(db, assist="yes", mother="no")
        indep = await make_learner(db, assist="no", mother="yes")
        await db.commit()

        cards_non = pguide.build_guidance_cards(
            learner=non_ar, today_payload=None, ability=pguide._parent_ability(json.loads(non_ar.profile_json)["questionnaire"]), lang="en"
        )
        cards_ind = pguide.build_guidance_cards(
            learner=indep, today_payload=None, ability=pguide._parent_ability(json.loads(indep.profile_json)["questionnaire"]), lang="en"
        )
        ok("non-arabic parent gets support card", any(c["id"] == "non_arabic_support" for c in cards_non), str([c["id"] for c in cards_non]))
        ok("limited assistance gets independent card", any(c["id"] == "independent_study" for c in cards_ind), str([c["id"] for c in cards_ind]))

        cur = await cur_eng.generate_curriculum(db, non_ar, use_deepseek=False, activate=True)
        sched = await cur_eng.upsert_schedule(db, non_ar.id, study_days=["mon", "tue"], session_minutes=20)
        await cur_eng.materialise_upcoming_sessions(db, non_ar, cur, sched, weeks=2)
        await db.commit()

        report = await pguide.build_weekly_report(db, non_ar, lang="en")
        ok("weekly report not fabricated", report.get("fabricated") is False)
        ok("actions present", len(report.get("actions") or []) >= 1, str(report.get("actions")))
        ok("active minutes omitted when unknown", report.get("active_minutes_measured") is None)
        print(json.dumps({"actions": report["actions"], "attendance": report["attendance"]}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
