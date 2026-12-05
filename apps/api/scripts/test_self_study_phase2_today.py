"""Phase 2: Daily Learning today payload uses real scheduled sessions."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid
from datetime import date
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
from app.models.self_study_curriculum import SelfStudySession
from app.modules.self_study import curriculum_engine as cur_eng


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


def placement_5_16() -> dict:
    return {
        "recommended_starting_level": {"code": "early_reading", "provisional": True},
        "demonstrated_skills": [{"skill": "letters", "correct": 3, "total": 3, "accuracy": 1.0}],
        "areas_requiring_improvement": [
            {"skill": "reading", "correct": 5, "total": 16, "accuracy": 0.3125},
            {"skill": "vocabulary", "correct": 2, "total": 4, "accuracy": 0.5},
        ],
        "insufficient_evidence_skills": [{"skill": "grammar", "correct": 1, "total": 2}],
        "not_assessed_skills": [{"skill": "morphology"}],
        "unassessable_by_this_format": ["speaking", "listening"],
    }


async def main() -> None:
    print("=== Phase 2 today / daily learning tests ===")
    await ensure_schema()
    async with AsyncSessionLocal() as db:
        user = User(
            email=f"ss-p2-{uuid.uuid4().hex[:8]}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="P2",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="P2 Learner",
            learner_kind="child",
            age_band="7-9",
            preferred_language="ar",
            profile_json=json.dumps(
                {
                    "questionnaire": {
                        "learning_goals": ["reading", "vocabulary", "comprehensive"],
                        "study_days": ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
                        "session_minutes": "20",
                        "adult_assistance_available": "yes",
                    },
                    "placement_result": placement_5_16(),
                },
                ensure_ascii=False,
            ),
            status="active",
        )
        db.add(learner)
        await db.flush()

        cur = await cur_eng.generate_curriculum(db, learner, use_deepseek=False, activate=True)
        sched = await cur_eng.upsert_schedule(
            db,
            learner.id,
            study_days=["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
            session_minutes=20,
        )
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched, weeks=2)
        await db.commit()
        ok("sessions materialised", len(sessions) > 0, str(len(sessions)))

        today = date.today()
        todays = [s for s in sessions if s.scheduled_on == today]
        ok("today has a session on 7-day schedule", len(todays) >= 1, str(len(todays)))
        primary = todays[0]
        obj = json.loads(primary.objectives_json or "{}")
        ok("today session has lesson_id", primary.lesson_id is not None, str(primary.lesson_id))
        ok(
            "today session carries why/minutes",
            bool(obj.get("why") or obj.get("selection_reasons") or obj.get("type")),
            str({k: obj.get(k) for k in ("why", "selection_reasons", "estimated_minutes", "type")}),
        )
        reviews = [s for s in sessions if s.session_kind == "review"]
        if reviews:
            payload = json.loads(reviews[0].objectives_json or "{}")
            ok(
                "review activities non-empty when scheduled",
                bool(payload.get("activities")),
                str(len(payload.get("activities") or [])),
            )

        primary.continue_position_json = json.dumps({"page_index": 2, "activity_id": 99})
        primary.status = "in_progress"
        await db.commit()
        row = await db.get(SelfStudySession, primary.id)
        cont = json.loads(row.continue_position_json or "{}")
        ok("continue_position persisted", cont.get("page_index") == 2, str(cont))

        print(
            json.dumps(
                {
                    "learner_id": learner.id,
                    "today_session_id": primary.id,
                    "lesson_id": primary.lesson_id,
                    "session_kind": primary.session_kind,
                    "objectives": obj,
                },
                ensure_ascii=False,
                indent=2,
            )
        )


if __name__ == "__main__":
    asyncio.run(main())
