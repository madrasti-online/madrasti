"""Phase 4 — skills map, curriculum gaps, schedule, coach fallback."""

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
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudySession, SelfStudySkillMapEntry
from app.modules.self_study import ai_coach
from app.modules.self_study import curriculum_engine as cur_eng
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
    print("=== Self Study Phase 4 tests ===")
    await ensure_schema()
    suffix = uuid.uuid4().hex[:8]

    async with AsyncSessionLocal() as db:
        user = User(
            email=f"ss4-{suffix}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="SS4 Learner",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="SS4",
            learner_kind="child",
            age_years=8,
            age_band="7-9",
            profile_json=json.dumps(
                {
                    "questionnaire": {
                        "learning_goals": ["reading"],
                        "studies_independently": "yes",
                        "adult_assistance_available": "no",
                        "study_days": ["mon", "wed"],
                        "session_minutes": "20",
                        "learning_pace": "gentle",
                    },
                    "placement_result": {
                        "areas_requiring_improvement": [{"skill": "reading"}],
                        "recommended_starting_level": {"code": "band:7-9|diff:1", "uncalibrated": True},
                    },
                },
                ensure_ascii=False,
            ),
            status="active",
        )
        db.add(learner)
        await db.commit()
        await db.refresh(learner)

        # No approved maps → curriculum draft + gaps (never invent)
        cur = await cur_eng.generate_curriculum(db, learner)
        await db.commit()
        gaps = json.loads(cur.coverage_gaps_json or "[]")
        ok("empty curriculum when no maps", cur.status == "draft" and json.loads(cur.items_json or "[]") == [])
        ok("coverage gap reported", any(g.get("code") == "no_suitable_approved_content" for g in gaps), str(gaps))

        # Pending map must not be used (only if a real lesson exists)
        from app.models.study import StudyLesson

        any_lesson = (await db.execute(select(StudyLesson).limit(1))).scalar_one_or_none()
        if any_lesson is not None:
            pending = SelfStudySkillMapEntry(
                skill_id="reading",
                lesson_id=any_lesson.id,
                age_bands_json=json.dumps(["7-9"]),
                independent_study_suitable=True,
                approval_status="pending",
                sequence_hint=1,
            )
            db.add(pending)
            await db.commit()
        cur2 = await cur_eng.generate_curriculum(db, learner)
        await db.commit()
        ok("pending map excluded", json.loads(cur2.items_json or "[]") == [])

        # Coach fallback when DeepSeek unavailable / no approved content
        rec = await ai_coach.recommend(db, learner, trigger="initial", use_deepseek=False)
        await db.commit()
        ok("coach fallback status", rec.status == "fallback" and rec.provider == "deterministic")
        payload = json.loads(rec.recommendation_json)
        ok("coach does not invent lessons", payload.get("lesson_ids") == [])

        # Schedule + materialise with empty items → no sessions
        sched = await cur_eng.upsert_schedule(
            db, learner.id, study_days=["mon", "wed"], session_minutes=20, pace="gentle"
        )
        await db.commit()
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur2, sched)
        await db.commit()
        ok("no sessions without lessons", len(sessions) == 0)

        # Simulate 4 completed + review insertion by crafting curriculum items without real lesson FK usage
        # Use synthetic items in curriculum JSON only (engine schedules by item, lesson_id may be null-ish)
        cur2.items_json = json.dumps(
            [
                {"lesson_id": None, "skill_id": "reading", "objectives_ar": "مراجعة ١"},
                {"lesson_id": None, "skill_id": "reading", "objectives_ar": "مراجعة ٢"},
                {"lesson_id": None, "skill_id": "reading", "objectives_ar": "مراجعة ٣"},
                {"lesson_id": None, "skill_id": "reading", "objectives_ar": "مراجعة ٤"},
                {"lesson_id": None, "skill_id": "reading", "objectives_ar": "مراجعة ٥"},
            ],
            ensure_ascii=False,
        )
        cur2.status = "active"
        await db.commit()

        # Seed 4 completed lessons so next materialise inserts review
        for i in range(4):
            db.add(
                SelfStudySession(
                    learner_id=learner.id,
                    curriculum_id=cur2.id,
                    scheduled_on=date.today() - timedelta(days=10 - i),
                    session_kind="lesson",
                    status="completed",
                    sequence_index=i,
                )
            )
        await db.commit()
        sessions2 = await cur_eng.materialise_upcoming_sessions(db, learner, cur2, sched, weeks=2)
        await db.commit()
        kinds = [s.session_kind for s in sessions2[:3]]
        ok("review inserted after 4 completed", "review" in [s.session_kind for s in sessions2], str(kinds))
        ok("monthly assessment scheduled", any(s.session_kind == "monthly_assessment" for s in (
            await db.execute(select(SelfStudySession).where(SelfStudySession.learner_id == learner.id))
        ).scalars().all()))

        # Missed reschedule
        past = SelfStudySession(
            learner_id=learner.id,
            curriculum_id=cur2.id,
            scheduled_on=date.today() - timedelta(days=3),
            session_kind="lesson",
            status="upcoming",
            sequence_index=99,
        )
        db.add(past)
        await db.commit()
        n = await cur_eng.reschedule_missed(db, learner.id)
        await db.commit()
        ok("missed rescheduled", n >= 1, str(n))

        # History immutable — completed stays completed
        completed = (
            await db.execute(
                select(SelfStudySession).where(
                    SelfStudySession.learner_id == learner.id,
                    SelfStudySession.status == "completed",
                )
            )
        ).scalars().all()
        ok("completed history preserved", len(completed) >= 4)

    print("=== Phase 4 ALL PASS ===")


if __name__ == "__main__":
    asyncio.run(main())
