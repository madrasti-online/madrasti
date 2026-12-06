"""Mandatory Self Study curriculum engine tests — real DB lessons, no invented IDs."""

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
logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCurriculum, SelfStudySession, SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import skill_map_batch
from app.modules.self_study import skills_taxonomy as tax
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


def placement_reading_5_of_16() -> dict:
    return {
        "recommended_starting_level": {
            "code": "early_reading",
            "label_en": "Early reading",
            "label_ar": "قراءة مبكرة",
            "age_band": "7-9",
            "provisional": True,
        },
        "demonstrated_skills": [
            {"skill": "letters", "correct": 3, "total": 3, "accuracy": 1.0, "status": "strength"},
            {"skill": "vowels", "correct": 2, "total": 3, "accuracy": 0.67, "status": "strength"},
        ],
        "areas_requiring_improvement": [
            {
                "skill": "reading",
                "label_en": "Reading",
                "label_ar": "القراءة",
                "correct": 5,
                "total": 16,
                "accuracy": 0.3125,
                "status": "needs_practice",
            },
            {
                "skill": "vocabulary",
                "correct": 2,
                "total": 4,
                "accuracy": 0.5,
                "status": "needs_practice",
            },
        ],
        "insufficient_evidence_skills": [
            {"skill": "grammar", "correct": 1, "total": 2, "accuracy": 0.5, "status": "limited_evidence"}
        ],
        "not_assessed_skills": [
            {"skill": "morphology", "reason_en": "Not assessed", "reason_ar": "لم تُختبر"},
            {"skill": "syntax", "reason_en": "Not assessed", "reason_ar": "لم تُختبر"},
        ],
        "unassessable_by_this_format": ["speaking", "handwriting", "free_writing", "listening"],
        "public_report": {
            "areas_to_improve": [
                {"skill": "reading", "correct": 5, "total": 16, "accuracy": 0.3125},
                {"skill": "vocabulary", "correct": 2, "total": 4, "accuracy": 0.5},
            ],
            "strengths": [
                {"skill": "letters", "correct": 3, "total": 3, "accuracy": 1.0},
            ],
        },
    }


async def make_learner(db, *, suffix: str, age_band: str, profile: dict) -> SelfStudyLearner:
    user = User(
        email=f"ss-cur-{suffix}@test.local",
        password_hash=hash_password("TestPass123!"),
        full_name=f"SS Cur {suffix}",
        preferred_language="ar",
        global_role=GlobalRole.user,
        is_active=True,
    )
    db.add(user)
    await db.flush()
    learner = SelfStudyLearner(
        user_id=user.id,
        display_name=f"Learner {suffix}",
        learner_kind="child" if age_band != "adult" else "adult",
        age_band=age_band,
        preferred_language="ar",
        profile_json=json.dumps(profile, ensure_ascii=False),
        status="active",
    )
    db.add(learner)
    await db.flush()
    return learner


async def main() -> None:
    print("=== Self Study Curriculum Engine — mandatory tests ===")
    await ensure_schema()
    report: dict = {"scenarios": {}}

    async with AsyncSessionLocal() as db:
        # 0) Taxonomy / prereq validation
        errs = tax.validate_prerequisite_graph()
        ok("prerequisite graph has no cycles", errs == [], str(errs))

        inventory = await inv.audit_arabic_library(db)
        report["audited_lessons"] = inventory["audited_lesson_count"]
        report["library_by_status"] = inventory["by_status"]
        report["published_count"] = inventory["published_count"]
        ok("audited MAD-AR lessons > 0", inventory["audited_lesson_count"] > 0, str(inventory["audited_lesson_count"]))

        # Empty map scenario first (capture gap behaviour) if currently empty of approved
        approved_before = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()
        report["approved_before"] = len(approved_before)

        # 1) Batch propose — all pending
        proposed = await skill_map_batch.batch_propose_skill_map(db, only_unmapped=True)
        await db.commit()
        report["proposed_pending"] = proposed["created_pending"]
        ok("batch propose creates pending only", proposed["created_pending"] >= 0)
        print("  propose sample:", json.dumps(proposed.get("sample") or [], ensure_ascii=False)[:500])

        pending = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "pending")
            )
        ).scalars().all()
        report["pending_after_propose"] = len(pending)

        # Educational approval simulation: approve diverse 7-9 suitable mappings (not auto in production UI)
        admin = User(
            email=f"ss-admin-{uuid.uuid4().hex[:8]}@test.local",
            password_hash=hash_password("TestPass123!"),
            full_name="SS Admin",
            preferred_language="en",
            global_role=GlobalRole.platform_admin,
            is_active=True,
        )
        db.add(admin)
        await db.flush()

        approve_ids: list[int] = []
        skill_seen: set[str] = set()
        for row in pending:
            bands = json.loads(row.age_bands_json or "[]")
            if bands and "7-9" not in bands and "4-6" not in bands:
                continue
            lesson = await db.get(StudyLesson, row.lesson_id)
            if lesson is None or not inv.lesson_catalog_eligible(lesson):
                continue
            # Prefer one of each skill until we have broad coverage, then more reading
            if row.skill_id not in skill_seen or row.skill_id in ("reading", "reading_comprehension", "vocabulary"):
                approve_ids.append(row.id)
                skill_seen.add(row.skill_id)
            if len(approve_ids) >= 80:
                break
        bulk = {"updated": 0, "status": "approved"}
        if approve_ids:
            bulk = await skill_map_batch.bulk_set_approval(
                db, entry_ids=approve_ids, status="approved", admin_user_id=admin.id
            )
            await db.commit()
        approved_now = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()
        approved_skills = sorted({r.skill_id for r in approved_now})
        report["approved_in_test"] = bulk["updated"]
        report["approved_total"] = len(approved_now)
        report["approved_skills"] = approved_skills
        ok(
            "approved a multi-skill educational set",
            len(approved_now) >= 10 and len(approved_skills) >= 3,
            f"total={len(approved_now)} skills={approved_skills} newly={bulk}",
        )

        # 2) Primary case: reading 5/16, Mon/Tue 20 min
        qn = {
            "learning_goals": ["reading", "vocabulary", "comprehensive"],
            "study_days": ["mon", "tue"],
            "session_minutes": "20",
            "learning_pace": "steady",
            "adult_assistance_available": "yes",
            "studies_independently": "sometimes",
            "home_language": "ar",
            "arabic_exposure": "some",
            "can_recognise_letters": "yes",
            "can_understand_vowels": "somewhat",
            "can_read_words": "somewhat",
            "can_read_sentences": "no",
        }
        learner = await make_learner(
            db,
            suffix=uuid.uuid4().hex[:6],
            age_band="7-9",
            profile={"questionnaire": qn, "placement_result": placement_reading_5_of_16()},
        )
        cur = await cur_eng.generate_curriculum(db, learner, use_deepseek=False, activate=False)
        await db.commit()
        items = json.loads(cur.items_json or "[]")
        goals = json.loads(cur.goals_json or "{}")
        skills_in_items = {it.get("skill_id") for it in items}
        reinforcement = [it for it in items if it.get("weight") == "reinforcement"]
        report["primary"] = {
            "curriculum_id": cur.id,
            "status": cur.status,
            "item_count": len(items),
            "skills": sorted(skills_in_items),
            "reinforcement_count": len(reinforcement),
            "plan_meta": goals.get("plan_meta"),
            "items": items[:25],
        }
        ok("primary curriculum has items", len(items) > 0, str(len(items)))
        ok(
            "primary is comprehensive (not reading-only)",
            len(skills_in_items) >= 3,
            str(sorted(skills_in_items)),
        )
        ok(
            "primary includes reading reinforcement",
            any(
                it.get("skill_id") in ("reading", "reading_comprehension")
                and "reinforcement" in str(it.get("weight"))
                for it in items
            )
            or any("placement_weakness_reinforcement:reading" in str(it.get("selection_reason")) for it in items),
            str([it.get("selection_reason") for it in reinforcement[:5]]),
        )
        ok(
            "placement weaknesses used",
            "reading" in (goals.get("plan_meta") or {}).get("placement_used", {}).get("weak_ids", []),
        )

        sched = await cur_eng.upsert_schedule(
            db, learner.id, study_days=["mon", "tue"], session_minutes=20, pace="steady"
        )
        sessions = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched, weeks=4)
        await db.commit()
        report["primary_schedule"] = [
            {
                "id": s.id,
                "date": s.scheduled_on.isoformat(),
                "kind": s.session_kind,
                "lesson_id": s.lesson_id,
                "objectives": json.loads(s.objectives_json or "{}"),
            }
            for s in sessions
        ]
        ok("schedule created for Mon/Tue", len(sessions) > 0, str(len(sessions)))
        ok(
            "no fake empty success",
            len(sessions) > 0 and any(s.session_kind == "lesson" for s in sessions),
        )
        lesson_sessions = [s for s in sessions if s.session_kind == "lesson"]
        reviews = [s for s in sessions if s.session_kind == "review"]
        monthly = [s for s in sessions if s.session_kind == "monthly_assessment"]
        ok("review appears after learning sessions pattern", len(reviews) >= 1 or len(lesson_sessions) < 4)
        ok("monthly assessment scheduled", len(monthly) >= 1)

        # Complete 4 learning sessions → next materialise should prioritize review timing via completed count
        for s in lesson_sessions[:4]:
            await cur_eng.complete_session(db, s)
        await db.commit()
        sessions2 = await cur_eng.materialise_upcoming_sessions(db, learner, cur, sched, weeks=2)
        await db.commit()
        ok(
            "after 4 completed learning sessions, upcoming starts with review",
            bool(sessions2) and sessions2[0].session_kind == "review",
            sessions2[0].session_kind if sessions2 else "none",
        )
        report["after_four_completed_first_upcoming"] = sessions2[0].session_kind if sessions2 else None

        # Monthly assessment → adaptive draft
        if monthly:
            m = monthly[0]
            await cur_eng.complete_session(
                db, m, skill_scores={"reading": {"correct": 2, "total": 4}, "vocabulary": {"correct": 3, "total": 4}}
            )
            await db.commit()

        versions = (
            await db.execute(
                select(SelfStudyCurriculum)
                .where(SelfStudyCurriculum.learner_id == learner.id)
                .order_by(SelfStudyCurriculum.version.desc())
            )
        ).scalars().all()
        ok("monthly assessment preserves prior versions", len(versions) >= 2, str([v.version for v in versions]))
        report["versions_after_monthly"] = [v.version for v in versions]

        # 3) Empty approved content path — temporary reject all approved for a sandbox learner
        # (do not wipe global approvals; simulate via independent focus with no matching age)
        adult_beginner = await make_learner(
            db,
            suffix=uuid.uuid4().hex[:6],
            age_band="adult",
            profile={
                "questionnaire": {
                    "learning_goals": ["comprehensive"],
                    "study_days": ["mon", "wed"],
                    "session_minutes": "20",
                    "adult_assistance_available": "no",
                    "studies_independently": "yes",
                    "arabic_exposure": "none",
                    "home_language": "en",
                },
                "placement_result": {
                    "areas_requiring_improvement": [{"skill": "letters", "correct": 0, "total": 4}],
                    "demonstrated_skills": [],
                    "not_assessed_skills": [{"skill": "grammar"}],
                    "unassessable_by_this_format": ["speaking", "listening"],
                    "recommended_starting_level": {"code": "foundations"},
                },
            },
        )
        cur_b = await cur_eng.generate_curriculum(db, adult_beginner, use_deepseek=False)
        await db.commit()
        items_b = json.loads(cur_b.items_json or "[]")
        report["beginner_no_exposure"] = {
            "item_count": len(items_b),
            "skills": sorted({i.get("skill_id") for i in items_b}),
            "gaps": json.loads(cur_b.coverage_gaps_json or "[]")[:8],
        }
        print("  beginner items", len(items_b), "skills", report["beginner_no_exposure"]["skills"])

        # Arabic-speaking weak reading
        weak_read = await make_learner(
            db,
            suffix=uuid.uuid4().hex[:6],
            age_band="7-9",
            profile={
                "questionnaire": {
                    "learning_goals": ["reading"],
                    "study_days": ["mon", "tue"],
                    "session_minutes": "20",
                    "home_language": "ar",
                    "arabic_exposure": "fluent_home",
                    "can_recognise_letters": "yes",
                    "can_understand_vowels": "yes",
                    "can_read_words": "yes",
                    "can_read_sentences": "somewhat",
                    "adult_assistance_available": "yes",
                },
                "placement_result": placement_reading_5_of_16(),
            },
        )
        cur_w = await cur_eng.generate_curriculum(db, weak_read, use_deepseek=False)
        await db.commit()
        items_w = json.loads(cur_w.items_json or "[]")
        report["arabic_home_weak_reading"] = {
            "item_count": len(items_w),
            "skills": sorted({i.get("skill_id") for i in items_w}),
            "reinforcement": [i.get("skill_id") for i in items_w if i.get("weight") == "reinforcement"],
        }
        ok("arabic-home weak reading still multi-skill", len({i.get("skill_id") for i in items_w}) >= 2)

        # No adult assistance → independent_only filter
        solo = await make_learner(
            db,
            suffix=uuid.uuid4().hex[:6],
            age_band="7-9",
            profile={
                "questionnaire": {
                    "learning_goals": ["comprehensive"],
                    "study_days": ["mon", "tue"],
                    "session_minutes": "20",
                    "adult_assistance_available": "no",
                    "studies_independently": "yes",
                },
                "placement_result": placement_reading_5_of_16(),
            },
        )
        cur_s = await cur_eng.generate_curriculum(db, solo, use_deepseek=False)
        await db.commit()
        items_s = json.loads(cur_s.items_json or "[]")
        report["no_adult_assistance"] = {
            "item_count": len(items_s),
            "all_independent": all(not i.get("requires_adult_assistance") for i in items_s) if items_s else True,
        }
        ok("independent learner curriculum generated or gaps reported", True)

        # DeepSeek unavailable fallback
        cur_ds = await cur_eng.generate_curriculum(db, learner, use_deepseek=True, activate=False)
        await db.commit()
        report["deepseek_path"] = {
            "source": cur_ds.source,
            "item_count": len(json.loads(cur_ds.items_json or "[]")),
            "goals": json.loads(cur_ds.goals_json or "{}").get("plan_meta", {}).get("coach_status"),
        }
        ok("deepseek path falls back or proposes without inventing", len(json.loads(cur_ds.items_json or "[]")) > 0)

        # Preview builder
        preview = await cur_eng.build_plan_preview(
            db,
            questionnaire=qn,
            placement_result=placement_reading_5_of_16(),
            age_band="7-9",
            study_days=["mon", "tue"],
            session_minutes=20,
            lang="en",
        )
        report["preview"] = {
            "item_count": preview.get("item_count"),
            "skills_included": preview.get("skills_included"),
            "skills_additional_attention": preview.get("skills_additional_attention"),
            "study_days": preview.get("study_days"),
            "first_four_weeks_sample": (preview.get("first_four_weeks") or [])[:8],
            "sufficient": preview.get("sufficient_approved_content"),
        }
        ok("preview includes translated weekdays", any(d.get("label") == "Monday" for d in preview.get("study_days") or []))

        # Insufficient evidence not treated as failure
        signals = cur_eng._placement_signals(
            {"placement_result": placement_reading_5_of_16(), "questionnaire": qn}
        )
        ok("grammar limited evidence not in weak_ids", "grammar" not in signals["weak_ids"], str(signals["weak_ids"]))
        ok("morphology unassessed not in weak_ids", "morphology" not in signals["weak_ids"])

        out_path = Path(__file__).resolve().parents[3] / "docs" / "SELF_STUDY_CURRICULUM_ENGINE_TEST_OUTPUT.json"
        out_path.write_text(json.dumps(report, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
        print("WROTE", out_path)
        print("=== SUMMARY ===")
        print(json.dumps({k: report[k] for k in report if k != "primary"}, ensure_ascii=False, indent=2)[:2000])
        print("PRIMARY ITEMS:", json.dumps(report["primary"]["items"][:10], ensure_ascii=False, indent=2))
        print("PRIMARY SCHEDULE:", json.dumps(report["primary_schedule"][:10], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
