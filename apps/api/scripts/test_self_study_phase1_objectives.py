"""Phase 1 — objective graph, hard prerequisites, evidence-driven curriculum."""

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
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCurriculum
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import objective_graph as ograph
from app.modules.self_study import proficiency_mapping as pmap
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
    print("=== Phase 1 objective curriculum tests ===")
    await ensure_schema()
    errs = ograph.validate_objective_graph()
    ok("objective graph acyclic", errs == [], str(errs))
    ok("objective count >= 15", len(ograph.OBJECTIVES) >= 15, str(len(ograph.OBJECTIVES)))
    ok("mapping version set", bool(pmap.MAPPING_VERSION))

    # Hard lock: reading sentence requires decoding
    mastered: set[str] = set()
    ok(
        "OBJ-READ-SENT-B1 locked without prereqs",
        not ograph.prerequisites_met("OBJ-READ-SENT-B1", mastered),
    )
    mastered |= {"OBJ-DEC-WORD-F2", "OBJ-VOC-BASIC-F2"}
    ok("OBJ-READ-SENT-B1 unlocks when prereqs mastered", ograph.prerequisites_met("OBJ-READ-SENT-B1", mastered))

    async with AsyncSessionLocal() as db:
        user = User(
            email=f"ss-p1-{uuid.uuid4().hex[:8]}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="P1",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="P1 Learner",
            learner_kind="child",
            age_band="7-9",
            preferred_language="ar",
            profile_json=json.dumps(
                {
                    "questionnaire": {
                        "learning_goals": ["reading", "vocabulary", "comprehensive"],
                        "study_days": ["mon", "tue"],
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

        cur = await cur_eng.generate_curriculum(db, learner, use_deepseek=False, activate=False)
        await db.commit()
        items = json.loads(cur.items_json or "[]")
        goals = json.loads(cur.goals_json or "{}")
        meta = goals.get("plan_meta") or {}
        sequenced = [i for i in items if i.get("lesson_id") and i.get("status") != "locked"]
        locked = [i for i in items if i.get("status") == "locked"]
        with_obj = [i for i in sequenced if i.get("objective_id")]
        ok("curriculum has sequenced lessons", len(sequenced) > 0, str(len(sequenced)))
        ok("items carry objective_id", len(with_obj) > 0, str(len(with_obj)))
        ok(
            "multi-skill not reading-only",
            len({i.get("skill_id") for i in sequenced}) >= 2,
            str(sorted({i.get("skill_id") for i in sequenced})),
        )
        ok(
            "reinforcement present early or marked",
            any(i.get("weight") == "reinforcement" for i in sequenced)
            or "reading" in (meta.get("placement_used") or {}).get("weak_ids", []),
        )
        # Evidence seeded from placement
        ev = await oev.load_evidence_map(db, learner.id)
        ok("placement seeded objective evidence", len(ev) > 0, str(len(ev)))
        # No placement seed should mark high objectives mastered automatically
        mastered_ids = [oid for oid, r in ev.items() if r.status == "mastered"]
        ok(
            "placement does not blanket-master advanced objectives",
            "OBJ-SYN-SIMPLE-I1" not in mastered_ids,
            str(mastered_ids),
        )

        sched = await cur_eng.upsert_schedule(
            db, learner.id, study_days=["mon", "tue"], session_minutes=20
        )
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched, weeks=4)
        await db.commit()
        ok("schedule materialised", len(sessions) > 0)
        reviews = [s for s in sessions if s.session_kind == "review"]
        if reviews:
            payload = json.loads(reviews[0].objectives_json or "{}")
            ok("review marked executable", payload.get("executable") is True, str(payload)[:200])

        report = {
            "sequenced_count": len(sequenced),
            "locked_count": len(locked),
            "skills": sorted({i.get("skill_id") for i in sequenced}),
            "sample_objectives": [
                {"objective_id": i.get("objective_id"), "lesson_id": i.get("lesson_id"), "title": i.get("title")}
                for i in with_obj[:8]
            ],
            "plan_meta_keys": sorted(meta.keys()),
            "starting_band": meta.get("starting_band"),
        }
        out = Path(__file__).resolve().parents[3] / "docs" / "SELF_STUDY_PHASE1_TEST_OUTPUT.json"
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("WROTE", out)
        print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
