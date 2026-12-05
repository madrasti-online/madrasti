"""Read-only audit of Self Study curriculum engine behaviour (no schema writes committed)."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("SELF_STUDY_MODULE_ENABLED", "true")

from app.core.config import get_settings

get_settings.cache_clear()

from sqlalchemy import func, select

from app.db.session import AsyncSessionLocal
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import curriculum_engine as cur_eng


async def main() -> None:
    async with AsyncSessionLocal() as db:
        total_map = (
            await db.execute(select(func.count()).select_from(SelfStudySkillMapEntry))
        ).scalar_one()
        by_status = (
            await db.execute(
                select(SelfStudySkillMapEntry.approval_status, func.count())
                .group_by(SelfStudySkillMapEntry.approval_status)
            )
        ).all()
        approved_rows = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status == "approved")
            )
        ).scalars().all()

        print("=== SKILL MAP DB ===")
        print(json.dumps({"total_entries": total_map, "by_status": dict(by_status)}, ensure_ascii=False, indent=2))

        approved_detail = []
        for row in approved_rows:
            lesson = await db.get(StudyLesson, row.lesson_id)
            approved_detail.append(
                {
                    "map_id": row.id,
                    "skill_id": row.skill_id,
                    "lesson_id": row.lesson_id,
                    "lesson_title": getattr(lesson, "title", None) or getattr(lesson, "title_en", None) or getattr(lesson, "name", None),
                    "lesson_status": getattr(lesson, "status", None),
                    "age_bands": json.loads(row.age_bands_json or "[]"),
                    "independent_study_suitable": row.independent_study_suitable,
                    "sequence_hint": row.sequence_hint,
                    "estimated_minutes": row.estimated_minutes,
                }
            )
        print("=== APPROVED MAPPED LESSONS ===")
        print(json.dumps(approved_detail, ensure_ascii=False, indent=2))

        # Test case: reading weakness 5/16 (= correct/total), age 8, goals reading+vocabulary
        placement = {
            "recommended_starting_level": {
                "code": "foundations",
                "label_en": "Provisional starting point: Arabic foundations",
            },
            "areas_requiring_improvement": [
                {"skill": "reading", "correct": 5, "total": 16, "accuracy": 0.312},
                {"skill": "vocabulary", "correct": 2, "total": 4, "accuracy": 0.5},
            ],
            "demonstrated_skills": [],
            "items_administered": 21,
            "public_report": {
                "areas_to_improve": [
                    {"skill": "reading", "label_en": "Reading", "correct": 5, "total": 16}
                ]
            },
        }
        questionnaire = {
            "learning_goals": ["reading", "vocabulary"],
            "studies_independently": "no",
            "adult_assistance_available": "yes",
            "assistant_speaks_arabic": "somewhat",
            "learning_pace": "steady",
            "study_days": ["mon", "wed", "fri"],
            "session_minutes": "20",
            "main_home_language": "english",
        }

        # Ephemeral learner object (not committed)
        learner = SelfStudyLearner(
            user_id=0,
            display_name="Audit Learner",
            learner_kind="child",
            age_years=8,
            age_band="7-9",
            preferred_language="en",
            profile_json=json.dumps(
                {"questionnaire": questionnaire, "placement_result": placement},
                ensure_ascii=False,
            ),
            status="active",
        )

        # What focus does generate_curriculum actually use? (mirror code)
        goals = questionnaire.get("learning_goals") or []
        focus = []
        goal_map = {
            "reading": "reading",
            "writing": "writing",
            "vocabulary": "vocabulary",
            "grammar": "grammar",
            "listening": "listening",
            "speaking": "speaking",
            "comprehensive": None,
        }
        for g in goals:
            sk = goal_map.get(g)
            if sk:
                focus.append(sk)
        print("=== FOCUS USED BY generate_curriculum ===")
        print(json.dumps({"goals": goals, "focus_skills_from_goals_only": focus, "uses_placement_weaknesses": False}, indent=2))

        entries, gaps = await cur_eng.approved_mapped_lessons(
            db,
            skill_ids=focus,
            independent_only=False,
            age_band=learner.age_band,
        )
        items = [
            {
                "lesson_id": e.lesson_id,
                "skill_id": e.skill_id,
                "estimated_minutes": e.estimated_minutes,
                "objectives_ar": e.learning_objective_ar,
            }
            for e in entries
        ]
        # resolve titles
        for it in items:
            lesson = await db.get(StudyLesson, it["lesson_id"])
            it["lesson_title"] = None
            if lesson is not None:
                it["lesson_title"] = (
                    getattr(lesson, "title", None)
                    or getattr(lesson, "title_en", None)
                    or getattr(lesson, "title_ar", None)
                    or getattr(lesson, "name", None)
                )
                it["lesson_status"] = lesson.status
                # try content title
                if not it["lesson_title"] and getattr(lesson, "external_id", None):
                    it["external_id"] = lesson.external_id

        print("=== CURRICULUM ITEMS THAT WOULD BE GENERATED ===")
        print(json.dumps({"item_count": len(items), "items": items, "coverage_gaps": gaps, "status_if_generated": "active" if items else "draft"}, ensure_ascii=False, indent=2))

        # Also show what happens if focus were taken from placement weaknesses only
        weak_focus = [a["skill"] for a in placement["areas_requiring_improvement"]]
        weak_entries, weak_gaps = await cur_eng.approved_mapped_lessons(
            db, skill_ids=weak_focus, independent_only=False, age_band=learner.age_band
        )
        print("=== IF ONLY WEAKNESS SKILLS WERE USED ===")
        print(
            json.dumps(
                {
                    "weak_focus": weak_focus,
                    "item_count": len(weak_entries),
                    "lesson_ids": [e.lesson_id for e in weak_entries],
                    "gaps": weak_gaps,
                },
                ensure_ascii=False,
                indent=2,
            )
        )

        # Comprehensive skills default path
        default_focus = ["letters", "vowels", "word_decoding", "vocabulary", "reading"]
        def_entries, def_gaps = await cur_eng.approved_mapped_lessons(
            db, skill_ids=default_focus, independent_only=False, age_band=learner.age_band
        )
        print("=== DEFAULT FOUNDATIONS FOCUS PATH ===")
        print(
            json.dumps(
                {
                    "focus": default_focus,
                    "item_count": len(def_entries),
                    "by_skill": {
                        s: sum(1 for e in def_entries if e.skill_id == s) for s in default_focus
                    },
                    "gaps": def_gaps,
                },
                ensure_ascii=False,
                indent=2,
            )
        )

        # Simulate 4-week schedule without DB writes
        from datetime import date, timedelta

        study_days = ["mon", "wed", "fri"]
        day_map = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}
        weekday_set = {day_map[d] for d in study_days}
        schedule = []
        if items:
            cursor = date.today()
            end = cursor + timedelta(days=28)
            item_idx = 0
            lessons_since_review = 0
            while cursor <= end:
                if cursor.weekday() in weekday_set:
                    if lessons_since_review >= 4:
                        schedule.append({"date": cursor.isoformat(), "kind": "review", "lesson_id": None, "title": "Cumulative review"})
                        lessons_since_review = 0
                    else:
                        it = items[item_idx % len(items)]
                        schedule.append(
                            {
                                "date": cursor.isoformat(),
                                "kind": "lesson",
                                "lesson_id": it["lesson_id"],
                                "skill_id": it["skill_id"],
                                "title": it.get("lesson_title"),
                            }
                        )
                        item_idx += 1
                        lessons_since_review += 1
                cursor += timedelta(days=1)
            schedule.append(
                {
                    "date": (date.today() + timedelta(days=28)).isoformat(),
                    "kind": "monthly_assessment",
                    "lesson_id": None,
                    "title": "Monthly assessment",
                }
            )
        print("=== FIRST ~4 WEEKS SCHEDULE (SIMULATED FROM ENGINE RULES) ===")
        print(json.dumps(schedule, ensure_ascii=False, indent=2))

        await db.rollback()


if __name__ == "__main__":
    asyncio.run(main())
