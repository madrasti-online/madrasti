"""Audit placement bank + simulate adaptive runs for result-quality diagnosis."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ.setdefault("SELF_STUDY_MODULE_ENABLED", "true")
os.environ.setdefault("SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED", "true")

from app.core.config import get_settings

get_settings.cache_clear()

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.self_study import PlacementBank, PlacementQuestion
from app.modules.self_study import adaptive_engine as engine
from app.modules.self_study import questionnaire as qn


PROFILES = {
    "young_beginner_non_ar_home": {
        "learner_kind": "child",
        "age_years": 5,
        "home_language": "english",
        "parents_speak_arabic": "no",
        "arabic_exposure": "none",
        "previous_arabic_experience": "none",
        "can_recognise_letters": "no",
        "can_recognise_letter_positions": "no",
        "can_understand_vowels": "no",
        "can_read_words": "no",
        "can_read_sentences": "no",
        "can_understand_stories": "no",
        "can_write_letters_words": "no",
        "can_understand_spoken": "no",
        "can_speak_independently": "no",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "no",
        "studies_independently": "no",
        "learning_goals": ["reading", "vocabulary"],
        "learning_pace": "gentle",
        "session_minutes": "15",
        "study_days": ["mon", "wed", "fri"],
    },
    "older_beginner": {
        "learner_kind": "child",
        "age_years": 12,
        "home_language": "english",
        "parents_speak_arabic": "somewhat",
        "arabic_exposure": "weekend_school",
        "previous_arabic_experience": "some_classes",
        "can_recognise_letters": "somewhat",
        "can_recognise_letter_positions": "no",
        "can_understand_vowels": "no",
        "can_read_words": "no",
        "can_read_sentences": "no",
        "can_understand_stories": "no",
        "can_write_letters_words": "somewhat",
        "can_understand_spoken": "somewhat",
        "can_speak_independently": "no",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "somewhat",
        "studies_independently": "no",
        "learning_goals": ["reading", "grammar"],
        "learning_pace": "steady",
        "session_minutes": "20",
        "study_days": ["tue", "thu"],
    },
    "home_arabic_weak_reading": {
        "learner_kind": "child",
        "age_years": 8,
        "home_language": "arabic",
        "parents_speak_arabic": "yes",
        "arabic_exposure": "daily_home",
        "previous_arabic_experience": "informal",
        "can_recognise_letters": "yes",
        "can_recognise_letter_positions": "yes",
        "can_understand_vowels": "somewhat",
        "can_read_words": "somewhat",
        "can_read_sentences": "no",
        "can_understand_stories": "yes",
        "can_write_letters_words": "somewhat",
        "can_understand_spoken": "yes",
        "can_speak_independently": "yes",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "yes",
        "studies_independently": "no",
        "learning_goals": ["reading", "writing"],
        "learning_pace": "steady",
        "session_minutes": "20",
        "study_days": ["mon", "tue", "wed", "thu"],
    },
    "intermediate": {
        "learner_kind": "child",
        "age_years": 10,
        "home_language": "both",
        "parents_speak_arabic": "yes",
        "arabic_exposure": "school",
        "previous_arabic_experience": "regular",
        "can_recognise_letters": "yes",
        "can_recognise_letter_positions": "yes",
        "can_understand_vowels": "yes",
        "can_read_words": "yes",
        "can_read_sentences": "yes",
        "can_understand_stories": "somewhat",
        "can_write_letters_words": "yes",
        "can_understand_spoken": "yes",
        "can_speak_independently": "somewhat",
        "can_understand_basic_grammar": "somewhat",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "yes",
        "studies_independently": "somewhat",
        "learning_goals": ["grammar", "vocabulary", "comprehensive"],
        "learning_pace": "steady",
        "session_minutes": "25",
        "study_days": ["mon", "wed", "fri"],
    },
    "advanced": {
        "learner_kind": "child",
        "age_years": 14,
        "home_language": "arabic",
        "parents_speak_arabic": "yes",
        "arabic_exposure": "daily_home",
        "previous_arabic_experience": "regular",
        "can_recognise_letters": "yes",
        "can_recognise_letter_positions": "yes",
        "can_understand_vowels": "yes",
        "can_read_words": "yes",
        "can_read_sentences": "yes",
        "can_understand_stories": "yes",
        "can_write_letters_words": "yes",
        "can_understand_spoken": "yes",
        "can_speak_independently": "yes",
        "can_understand_basic_grammar": "yes",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "yes",
        "studies_independently": "yes",
        "learning_goals": ["grammar", "writing"],
        "learning_pace": "intensive",
        "session_minutes": "30",
        "study_days": ["mon", "tue", "wed", "thu", "fri"],
    },
    "no_adult_help": {
        "learner_kind": "child",
        "age_years": 9,
        "home_language": "english",
        "parents_speak_arabic": "no",
        "arabic_exposure": "none",
        "previous_arabic_experience": "none",
        "can_recognise_letters": "somewhat",
        "can_recognise_letter_positions": "no",
        "can_understand_vowels": "no",
        "can_read_words": "no",
        "can_read_sentences": "no",
        "can_understand_stories": "no",
        "can_write_letters_words": "no",
        "can_understand_spoken": "no",
        "can_speak_independently": "no",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "no",
        "assistant_speaks_arabic": "no",
        "studies_independently": "yes",
        "learning_goals": ["reading"],
        "learning_pace": "gentle",
        "session_minutes": "15",
        "study_days": ["sat", "sun"],
    },
}


async def simulate(db, name: str, answers: dict, *, always_correct: bool | None = None) -> dict:
    state = engine.init_engine_state(answers)
    records = []
    gaps_all = []
    for _ in range(int(state["max_items"]) + 2):
        q, state, gaps = await engine.select_next_question(db, state)
        gaps_all.extend(gaps or [])
        if q is None:
            break
        # Choose answer
        row = (
            await db.execute(
                select(PlacementQuestion).where(
                    PlacementQuestion.bank_id == engine.DEFAULT_BANK_ID,
                    PlacementQuestion.question_id == q["id"],
                )
            )
        ).scalar_one()
        if always_correct is True:
            opt = row.correct_option_id
        elif always_correct is False:
            opts = json.loads(row.options_json)
            wrong = next((o["id"] for o in opts if str(o["id"]) != str(row.correct_option_id)), None)
            opt = wrong
        else:
            # Mix: alternate
            opts = json.loads(row.options_json)
            opt = row.correct_option_id if len(records) % 2 == 0 else next(
                (o["id"] for o in opts if str(o["id"]) != str(row.correct_option_id)), row.correct_option_id
            )
        rec, state = await engine.apply_answer(db, state, question_id=q["id"], selected_option_id=opt)
        records.append(rec)
    result = engine.build_result(answers, records, state, gaps_all)
    skills_asked = Counter(r["skill"] for r in records)
    return {
        "profile": name,
        "age_band": state.get("age_band"),
        "start_diff": qn.estimated_start_difficulty(answers),
        "skill_focus": state.get("skill_focus"),
        "items": len(records),
        "skills_asked": dict(skills_asked),
        "evidence": state.get("skill_evidence"),
        "recommended": result.get("recommended_starting_level"),
        "demonstrated": result.get("demonstrated_skills"),
        "needs_work": result.get("areas_requiring_improvement"),
        "insufficient": result.get("insufficient_evidence_skills"),
        "unassessable": result.get("unassessable_by_this_format"),
        "confidence": result.get("confidence"),
        "gaps": result.get("coverage_gaps"),
        "stop_reason": "adult" if state.get("adult_limitation") else ("max" if len(records) >= state["max_items"] else "engine_stop"),
    }


async def main() -> None:
    async with AsyncSessionLocal() as db:
        bank = (
            await db.execute(select(PlacementBank).where(PlacementBank.bank_id == engine.DEFAULT_BANK_ID))
        ).scalar_one_or_none()
        rows = (
            await db.execute(select(PlacementQuestion).where(PlacementQuestion.bank_id == engine.DEFAULT_BANK_ID))
        ).scalars().all()
        print("=== BANK ===")
        print(json.dumps({
            "present": bank is not None,
            "status": getattr(bank, "status", None),
            "educational_approved": getattr(bank, "educational_approved", None),
            "calibration_status": getattr(bank, "calibration_status", None),
            "total": len(rows),
            "status_counts": dict(Counter(r.status for r in rows)),
            "type_counts": dict(Counter(r.question_type for r in rows)),
            "age_counts": dict(Counter(r.age_band for r in rows)),
            "skill_counts": dict(Counter(r.skill for r in rows)),
            "usable": len([r for r in rows if r.question_type != "audio_single_choice" and r.status != "blocked_audio_required"]),
            "vocab_by_age": dict(Counter(r.age_band for r in rows if r.skill == "vocabulary" and r.question_type != "audio_single_choice")),
            "missing_correct": sum(1 for r in rows if not r.correct_option_id),
        }, ensure_ascii=False, indent=2))

        print("\n=== SIMULATIONS ===")
        for name, ans in PROFILES.items():
            out = await simulate(db, name, ans)
            print(json.dumps(out, ensure_ascii=False, indent=2))
            print("---")
        # extreme correctness
        for label, flag in [("all_wrong", False), ("all_correct", True)]:
            out = await simulate(db, f"intermediate_{label}", PROFILES["intermediate"], always_correct=flag)
            print(json.dumps(out, ensure_ascii=False, indent=2))
            print("---")
        await db.rollback()  # don't persist usage_count noise


if __name__ == "__main__":
    asyncio.run(main())
