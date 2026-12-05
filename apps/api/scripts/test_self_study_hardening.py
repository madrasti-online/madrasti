"""Hardening suite: evidence integrity, runner, adaptation, quran isolation."""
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
os.environ.setdefault("SELF_STUDY_ALLOW_MAP_FIXTURES", "true")
os.environ.setdefault("SELF_STUDY_QURAN_ENABLED", "true")
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner, SelfStudyPlan, SelfStudySubscription
from app.models.self_study_curriculum import SelfStudyObjectiveEvidence
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import quran_self_study as qss
from app.modules.self_study import session_runner as runner
from app.modules.self_study import framework_policy as fpolicy
from app.modules.self_study import objective_mapping_audit as oma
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


def placement() -> dict:
    return {
        "recommended_starting_level": {"code": "early_reading", "provisional": True},
        "demonstrated_skills": [{"skill": "letters", "correct": 3, "total": 3, "accuracy": 1.0}],
        "areas_requiring_improvement": [
            {"skill": "reading", "correct": 5, "total": 16, "accuracy": 0.3125}
        ],
        "insufficient_evidence_skills": [],
        "not_assessed_skills": [{"skill": "morphology"}],
        "unassessable_by_this_format": ["speaking", "listening"],
    }


async def main() -> None:
    print("=== Self Study hardening tests ===")
    await ensure_schema()
    async with AsyncSessionLocal() as db:
        user = User(
            email=f"ss-hard-{uuid.uuid4().hex[:8]}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="Hard",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="Hard Learner",
            learner_kind="child",
            age_band="7-9",
            preferred_language="ar",
            profile_json=json.dumps(
                {
                    "questionnaire": {
                        "learning_goals": ["comprehensive"],
                        "study_days": ["mon", "tue"],
                        "session_minutes": "20",
                        "adult_assistance_available": "yes",
                        "mother_arabic": "no",
                    },
                    "placement_result": placement(),
                },
                ensure_ascii=False,
            ),
            status="active",
        )
        db.add(learner)
        await db.flush()

        signals = cur_eng._placement_signals(json.loads(learner.profile_json))
        t1 = await oev.seed_placement_into_objectives(db, learner, signals)
        t2 = await oev.seed_placement_into_objectives(db, learner, signals)
        await db.commit()
        rows = (
            await db.execute(
                select(SelfStudyObjectiveEvidence).where(
                    SelfStudyObjectiveEvidence.learner_id == learner.id
                )
            )
        ).scalars().all()
        ok("placement seed non-empty", len(t1) > 0, str(t1))
        ok("placement seed idempotent (no new touches)", t2 == [], str(t2))
        ok(
            "no synthetic attempt counts",
            all(int(r.correct or 0) == 0 and int(r.total or 0) == 0 and int(r.occasions or 0) == 0 for r in rows),
            str([(r.objective_id, r.correct, r.total, r.occasions, r.status) for r in rows]),
        )
        ok(
            "placement status not mastered",
            all(r.status == "placement_signal" for r in rows),
        )

        # Regenerating curriculum must not inflate occasions
        before = {r.objective_id: (r.correct, r.total, r.occasions) for r in rows}
        await cur_eng.generate_curriculum(db, learner, use_deepseek=False, activate=True)
        await cur_eng.generate_curriculum(db, learner, use_deepseek=False, status_override="draft", activate=False)
        await db.commit()
        rows2 = (
            await db.execute(
                select(SelfStudyObjectiveEvidence).where(
                    SelfStudyObjectiveEvidence.learner_id == learner.id
                )
            )
        ).scalars().all()
        after = {r.objective_id: (r.correct, r.total, r.occasions) for r in rows2}
        ok("regen does not inflate placement occasions", before == {k: after.get(k) for k in before})

        # Active preserved when draft generated
        from app.models.self_study_curriculum import SelfStudyCurriculum

        actives = (
            await db.execute(
                select(SelfStudyCurriculum).where(
                    SelfStudyCurriculum.learner_id == learner.id,
                    SelfStudyCurriculum.status == "active",
                )
            )
        ).scalars().all()
        ok("still has active curriculum after draft gen", len(actives) == 1, str(len(actives)))

        # Client scores unverified
        await oev.record_objective_attempt(
            db, learner.id, "OBJ-LET-RECOG-F1", correct=10, total=10, provenance="client_reported"
        )
        await db.commit()
        ev = await oev.load_evidence_map(db, learner.id)
        mastered = await oev.mastered_objective_ids(db, learner.id)
        ok("client scores do not grant mastery", "OBJ-LET-RECOG-F1" not in mastered, str(mastered))
        ok(
            "client provenance unverified",
            ev["OBJ-LET-RECOG-F1"].status == "unverified"
            or ev["OBJ-LET-RECOG-F1"].provenance == oev.PROVENANCE_CLIENT_UNVERIFIED,
            ev["OBJ-LET-RECOG-F1"].status,
        )

        # Session runner builds steps
        cur = actives[0]
        sched = await cur_eng.upsert_schedule(db, learner.id, study_days=["mon", "tue", "wed", "thu", "fri", "sat", "sun"], session_minutes=20)
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched, weeks=2)
        await db.commit()
        today_sess = next((s for s in sessions if s.scheduled_on == date.today() and s.session_kind == "lesson"), sessions[0])
        plan = await runner.start_or_resume(db, today_sess, learner)
        await db.commit()
        ok("runner has ordered steps", int(plan.get("total_steps") or 0) > 0, str(plan.get("total_steps")))
        ok("runner current step present", plan.get("current_step") is not None)

        # Framework policy loads
        pol = await fpolicy.arabic_policy(db)
        ok("framework policy has review_every_n", fpolicy.review_every_n(pol) >= 2)

        # Mapping audit runs
        audit = await oma.audit_objectives(db)
        ok("mapping audit covers objectives", audit["objective_count"] >= 15, str(audit["objective_count"]))

        # Quran isolation evidence
        plan_row = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.product_scope.in_(["quran", "complete"])))
        ).scalars().first()
        if plan_row is None:
            plan_row = SelfStudyPlan(
                code=f"q-hard-{uuid.uuid4().hex[:6]}",
                name_en="Q",
                name_ar="ق",
                product_scope="quran",
                includes_quran=True,
                includes_arabic=False,
                is_active=False,
            )
            db.add(plan_row)
            await db.flush()
        db.add(
            SelfStudySubscription(
                learner_id=learner.id,
                plan_id=plan_row.id,
                product_scope="quran",
                status="active",
                starts_on=date.today() - timedelta(days=1),
                renews_on=date.today() + timedelta(days=30),
            )
        )
        await db.flush()
        link, prog = await qss.ensure_programme_binding(
            db,
            learner,
            priors=[{"chapter_number": 1, "ayah_from": 1, "ayah_to": 2}],
            readiness_answers={"can_read_quran_independently": "somewhat"},
        )
        await db.commit()
        today_q = await qss.build_ss_quran_today(db, learner)
        await db.commit()
        ok("quran today has baseline_revision", "baseline_revision" in (today_q.get("today") or {}), str((today_q.get("today") or {}).keys()))
        ok("quran steps guided", len((today_q.get("today") or {}).get("steps") or []) > 0)
        att = await qss.record_ss_quran_attempt(
            db, learner, verse_key="1:1", phase="listening", result="practised", self_reported=True
        )
        await db.commit()
        ok("self-reported not verified", att.get("verified") is False and att.get("tajweed_certified") is False)

        print(json.dumps({"placement_touched": t1, "runner_steps": plan.get("total_steps"), "audit_missing": audit["missing_coverage"]}, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
