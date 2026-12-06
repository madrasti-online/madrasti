"""Final acceptance tests: server scoring, Quran SS schedule, foundation remaps."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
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
from app.models.self_study_curriculum import SelfStudyObjectiveEvidence, SelfStudySession
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.self_study import activity_scoring as scoring
from app.modules.self_study import foundation_mapping_repair as fmr
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import objective_mapping_audit as oma
from app.modules.self_study import quran_self_study as qss
from app.modules.self_study import session_runner as runner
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


async def _seed_mini_lesson(db) -> tuple[StudyLesson, StudyActivity]:
    """Minimal lesson with a scorable MCQ for runner tests."""
    uid = uuid.uuid4().hex[:8]
    lesson = StudyLesson(
        slug=f"ss-acc-{uid}",
        title="قبول — اختبار نشاط",
        external_id=f"MAD-AR-TEST-{uid}",
        status="published",
        linguistic_approved=True,
        educational_approved=True,
        category="letters",
        age_band="7-9",
    )
    db.add(lesson)
    await db.flush()
    content = {"pages": [{"id": "p1", "title": "شرح", "text": "نص قصير."}]}
    db.add(
        StudyLessonVersion(
            lesson_id=lesson.id,
            version=1,
            content_json=json.dumps(content, ensure_ascii=False),
            status="published",
        )
    )
    act = StudyActivity(
        lesson_id=lesson.id,
        activity_type="multiple_choice",
        title="MCQ",
        payload_json=json.dumps(
            {
                "questions": [
                    {
                        "id": "q1",
                        "prompt": "اختر",
                        "options": [{"id": "a", "text": "أ"}, {"id": "b", "text": "ب"}],
                        "correct_option_ids": ["a"],
                    },
                    {
                        "id": "q2",
                        "prompt": "اختر",
                        "options": [{"id": "a", "text": "أ"}, {"id": "b", "text": "ب"}],
                        "correct_option_ids": ["b"],
                    },
                ]
            },
            ensure_ascii=False,
        ),
    )
    db.add(act)
    await db.flush()
    return lesson, act


async def main() -> None:
    print("=== Self Study final acceptance ===")
    await ensure_schema()
    async with AsyncSessionLocal() as db:
        # --- scoring unit ---
        scored = scoring.score_multiple_choice(
            {
                "questions": [
                    {"id": "q1", "correct_option_ids": ["a"]},
                    {"id": "q2", "correct_option_ids": ["b"]},
                ]
            },
            {"answers": {"q1": ["a"], "q2": ["a"]}},
        )
        ok("server scores MCQ from answers", scored[0] == 1 and scored[1] == 2, str(scored[:2]))

        user = User(
            email=f"ss-acc-{uuid.uuid4().hex[:8]}@accept.madrasti.online",
            password_hash=hash_password("TestPass123!"),
            full_name="Acc",
            preferred_language="ar",
            global_role=GlobalRole.user,
            is_active=True,
        )
        db.add(user)
        await db.flush()
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="Acc Learner",
            learner_kind="child",
            age_band="7-9",
            preferred_language="ar",
            profile_json="{}",
            status="active",
        )
        db.add(learner)
        await db.flush()

        lesson, act = await _seed_mini_lesson(db)
        sess = SelfStudySession(
            learner_id=learner.id,
            scheduled_on=date.today(),
            session_kind="lesson",
            status="upcoming",
            lesson_id=lesson.id,
            objectives_json=json.dumps(
                {
                    "lesson_ids": [lesson.id],
                    "activities": [{"lesson_id": lesson.id, "objective_id": "OBJ-LET-RECOG-F1"}],
                },
                ensure_ascii=False,
            ),
            continue_position_json="{}",
        )
        db.add(sess)
        await db.flush()

        plan = await runner.start_or_resume(db, sess, learner)
        await db.commit()
        steps = plan["steps"]
        keys = [s["key"] for s in steps]
        ok("step keys globally unique", len(keys) == len(set(keys)), str(keys))
        ok("keys include lesson prefix", all(k.startswith(f"L{lesson.id}:") for k in keys), str(keys[:3]))

        # Skip ahead should fail
        from fastapi import HTTPException

        last_key = keys[-1]
        try:
            await runner.complete_step(db, sess, learner, step_key=last_key)
            skipped_ok = False
        except HTTPException as e:
            detail = e.detail if isinstance(e.detail, dict) else {"message": str(e.detail)}
            skipped_ok = e.status_code == 409 and detail.get("code") == "out_of_order_step"
        ok("reject out-of-order completion", skipped_ok)

        # Complete cover/pages until activity
        for st in steps:
            if st["kind"] == "activity":
                break
            await runner.complete_step(db, sess, learner, step_key=st["key"])
        await db.commit()

        act_step = next(s for s in steps if s["kind"] == "activity")
        # Wrong activity id
        try:
            await runner.complete_step(
                db,
                sess,
                learner,
                step_key=act_step["key"],
                activity_score={"activity_id": 999999, "correct": 2, "total": 2},
                answers={"answers": {"q1": ["a"], "q2": ["b"]}},
            )
            bad_aid = False
        except HTTPException as e:
            detail = e.detail if isinstance(e.detail, dict) else {}
            bad_aid = e.status_code == 409 and detail.get("code") == "activity_id_mismatch"
        ok("reject incorrect activity id", bad_aid)

        # Manipulated client score without answers → unverified
        # First need fresh session state — use answers path for verified
        r1 = await runner.complete_step(
            db,
            sess,
            learner,
            step_key=act_step["key"],
            answers={"answers": {"q1": ["a"], "q2": ["b"]}},
        )
        await db.commit()
        ok("verified server score", (r1.get("score") or {}).get("verified") is True, str(r1.get("score")))
        ok("correct/total from answers", r1["score"]["correct"] == 2 and r1["score"]["total"] == 2, str(r1["score"]))

        ev = await oev.load_evidence_map(db, learner.id)
        row = ev.get("OBJ-LET-RECOG-F1")
        before = (row.correct, row.total, row.occasions) if row else None
        # Repeat submission — idempotent
        r2 = await runner.complete_step(
            db,
            sess,
            learner,
            step_key=act_step["key"],
            answers={"answers": {"q1": ["a"], "q2": ["b"]}},
        )
        await db.commit()
        ok("repeat completion idempotent flag", r2.get("idempotent") is True)
        ev2 = await oev.load_evidence_map(db, learner.id)
        row2 = ev2.get("OBJ-LET-RECOG-F1")
        after = (row2.correct, row2.total, row2.occasions) if row2 else None
        ok("repeat does not inflate evidence", before == after, f"{before} -> {after}")

        # Client score only on a new learner objective path — unverified helper
        await oev.record_validated_attempt(
            db,
            learner.id,
            "OBJ-LET-SOUND-F1",
            correct=99,
            total=99,
            provenance=oev.PROVENANCE_CLIENT_UNVERIFIED,
            evidence_type="activity_score",
            allow_client_unverified=True,
        )
        await db.commit()
        mastered = await oev.mastered_objective_ids(db, learner.id)
        ok("client scores stay unverified / no mastery", "OBJ-LET-SOUND-F1" not in mastered)

        # --- foundation remap ---
        repair = await fmr.apply_foundation_mapping_repairs(db, admin_user_id=user.id, dry_run=False)
        await db.commit()
        ok("foundation remap applied", any(r.get("action") in ("create", "update") for r in repair["repairs"]), str(repair["repairs"]))
        audit = await oma.audit_objectives(db)
        missing_ids = [o["objective_id"] for o in audit["objectives"] if o["coverage"] == "missing"]
        for oid in ("OBJ-VOW-SHORT-F1", "OBJ-VOW-BLEND-F2", "OBJ-DEC-WORD-F2"):
            ok(f"{oid} no longer missing", oid not in missing_ids, f"missing={missing_ids}")

        # --- Quran SS schedule isolation ---
        plan_row = SelfStudyPlan(
            code=f"q-acc-{uuid.uuid4().hex[:6]}",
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
            readiness_answers={"can_read_quran_independently": "yes"},
        )
        await db.commit()
        today1 = await qss.build_ss_quran_today(db, learner)
        await db.commit()
        isol = (today1.get("today") or {}).get("isolation") or {}
        ok(
            "quran schedule uses SS evidence",
            isol.get("scheduling_source") == "self_study_quran_evidence",
            str(isol),
        )
        baseline = (today1.get("today") or {}).get("baseline_revision") or []
        ok("baseline from SS priors", len(baseline) >= 1, str(baseline[:5]))

        # Complete a verse self-check → due schedule changes
        new_list = (today1.get("today") or {}).get("sabaq") or (today1.get("today") or {}).get("new") or []
        target = (new_list[0] if new_list else None) or "1:3"
        # Ensure learning card exists
        await qss.ensure_ss_learning_cards(
            db, learner_id=learner.id, programme_id=prog.id, verse_keys=[target]
        )
        att = await qss.record_ss_quran_attempt(
            db, learner, verse_key=target, phase="self_check", result="mastered", self_reported=False
        )
        await db.commit()
        ok("self-check sets due_at", bool(att.get("due_at")), str(att))
        ok("interval advanced", int(att.get("interval_days") or 0) > 0, str(att.get("interval_days")))
        today2 = await qss.build_ss_quran_today(db, learner)
        await db.commit()
        sabaq2 = (today2.get("today") or {}).get("sabaq") or []
        ok(
            "completed verse not re-selected as new",
            target not in sabaq2,
            f"target={target} sabaq={sabaq2[:8]}",
        )

        print(
            json.dumps(
                {
                    "runner_keys_sample": keys[:4],
                    "score": r1.get("score"),
                    "audit_missing": audit["missing_coverage"],
                    "quran_isolation": isol,
                    "quran_attempt": att,
                    "remap": repair["repairs"],
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        print("=== ALL ACCEPTANCE CHECKS PASSED ===")


if __name__ == "__main__":
    asyncio.run(main())
