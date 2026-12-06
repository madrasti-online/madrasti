"""Phase 2 — questionnaire, bank import, adaptive assessment, free result before auth."""

from __future__ import annotations

import asyncio
import logging
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ["SELF_STUDY_PUBLIC_ASSESSMENT_ENABLED"] = "true"
os.environ["SELF_STUDY_PAID_CHECKOUT_ENABLED"] = "false"
os.environ["SELF_STUDY_QURAN_ENABLED"] = "false"

logging.disable(logging.INFO)

from app.core.config import get_settings

get_settings.cache_clear()

from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine as db_engine
from app.modules.self_study import adaptive_engine as adapt
from app.modules.self_study import questionnaire as qn
from app.modules.self_study.placement_bank_import import (
    import_placement_bank,
    validate_bank_json,
)
import json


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


def sample_child_answers() -> dict:
    answers: dict = {}
    # Walk all screens with plausible answers
    step = None
    # Simulate progressive answering
    presets = {
        "learner_kind": "child",
        "age_years": 8,
        "country_code": "GB",
        "preferred_language": "ar",
        "previous_arabic_experience": "informal",
        "main_home_language": "english",
        "mother_speaks_arabic": "no",
        "father_speaks_arabic": "somewhat",
        "others_speak_arabic": "no",
        "hear_arabic_frequency": "rarely",
        "speak_arabic_frequency": "never",
        "understands_conversations": "little",
        "arabic_variety": "msa",
        "instruction_language": "en",
        "can_recognise_letters": "somewhat",
        "can_recognise_letter_positions": "no",
        "can_understand_vowels": "no",
        "can_read_words": "no",
        "can_read_sentences": "no",
        "can_understand_stories": "no",
        "can_write_letters_words": "no",
        "can_understand_spoken": "somewhat",
        "can_speak_independently": "no",
        "can_understand_basic_grammar": "no",
        "studies_independently": "mostly",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "somewhat",
        "assistant_reads_writes_arabic": "no",
        "assistance_frequency": "most_sessions",
        "learning_goals": ["reading", "vocabulary"],
        "study_days": ["sat", "sun"],
        "session_minutes": "20",
        "learning_pace": "gentle",
    }
    # Fill by walking screens
    while True:
        screen = qn.next_screen(answers, step)
        if screen is None:
            break
        payload = {}
        for f in screen["fields"]:
            fid = f["id"]
            if fid in presets:
                payload[fid] = presets[fid]
        cleaned = qn.validate_screen_answers(screen, payload)
        answers.update(cleaned)
        step = screen["id"]
    return answers


async def main() -> None:
    print("=== Self Study Phase 2 tests ===")
    await ensure_schema()

    bank_path = (
        Path(__file__).resolve().parents[3]
        / "content"
        / "self-study"
        / "placement"
        / "madrasti-arabic-placement-v1.json"
    )
    raw = json.loads(bank_path.read_text(encoding="utf-8"))
    errs = validate_bank_json(raw)
    ok("bank JSON validates", errs == [], str(errs[:3]))
    ok("bank is draft", raw.get("status") == "draft")
    ok("108 questions", len(raw["questions"]) == 108)

    # Questionnaire completeness
    screens = qn.visible_screens({"learner_kind": "child", "age_years": 8})
    ok("child questionnaire has many screens", len(screens) >= 10, str(len(screens)))
    groups = {s["group"] for s in qn.SCREENS}
    for g in ("learner_info", "home_language", "reported_skills", "assistance", "goals"):
        ok(f"questionnaire group {g}", g in groups)

    adult_first = qn.next_screen({"learner_kind": "adult"}, "learner_kind")
    ok("adult skips age_years", adult_first is not None and adult_first["id"] != "age_years", str(adult_first and adult_first["id"]))

    child_answers = sample_child_answers()
    ok("full child questionnaire completes", qn.questionnaire_complete(child_answers))
    ok("age band 7-9", qn.age_band_from_answers(child_answers) == "7-9")
    ok("no child PII fields required", "full_name" not in child_answers and "email" not in child_answers and "date_of_birth" not in child_answers)

    async with AsyncSessionLocal() as db:
        dry = await import_placement_bank(db, dry_run=True)
        ok("dry-run import ok", dry.get("ok") is True, str(dry.get("errors")))
        ok("dry-run count 108", dry.get("question_count") == 108)
        ok("listening blocked in coverage", dry["coverage"]["listening_blocked"] == 12)

        applied = await import_placement_bank(db, dry_run=False)
        await db.commit()
        ok("apply import ok", applied.get("ok") is True)
        ok("inserted or unchanged 108", applied["inserted"] + applied["unchanged"] + applied["updated"] == 108, str(applied))
        ok("bank remains draft", applied.get("status") == "draft")
        ok("not educationally approved", applied.get("educational_approved") is False)

        again = await import_placement_bank(db, dry_run=False)
        await db.commit()
        ok("idempotent re-import", again["unchanged"] == 108 and again["inserted"] == 0, str(again))

        # Adaptive: non-Arabic household child beginner
        state = adapt.init_engine_state(child_answers)
        ok("start difficulty low/mid", state["current_difficulty"] in (1, 2), str(state["current_difficulty"]))
        records = []
        gaps_all = []
        for _ in range(30):
            q, state, gaps = await adapt.select_next_question(db, state)
            gaps_all.extend(gaps)
            if q is None:
                break
            ok("public question hides answer key", "correct_option_id" not in q and "explanation_ar" not in q)
            opt = (q.get("options") or [{"id": "1"}])[0]["id"]
            rec, state = await adapt.apply_answer(db, state, question_id=q["id"], selected_option_id=opt)
            records.append(rec)
            from app.models.self_study import PlacementQuestion
            from sqlalchemy import select

            row = (
                await db.execute(
                    select(PlacementQuestion).where(PlacementQuestion.question_id == q["id"])
                )
            ).scalar_one()
            ok("no blocked listening row served", row.question_type != "audio_single_choice")

        await db.commit()
        ok("administered some items", len(records) >= 8, str(len(records)))
        result = adapt.build_result(child_answers, records, state, gaps_all)
        ok("result has recommended level", "recommended_starting_level" in result)
        ok("result uncalibrated", result.get("calibration_status") == "requires_calibration")
        ok("result distinguishes questionnaire", "distinctions" in result)
        ok("speaking unassessable listed", "speaking" in result.get("unassessable_by_this_format", []))

        adult_answers = {"learner_kind": "adult", "adult_acknowledged": "yes", "preferred_language": "en"}
        adult_state = adapt.init_engine_state({**adult_answers, "previous_arabic_experience": "none"})
        ok("adult limitation flag", adult_state.get("adult_limitation") is True)
        aq, adult_state2, agaps = await adapt.select_next_question(db, adult_state)
        ok("adult gets no questions", aq is None)
        ok("adult coverage gap reported", any(g.get("code") == "no_adult_bank_items" for g in agaps), str(agaps))

        for age, band in ((5, "4-6"), (8, "7-9"), (11, "10-12"), (14, "13-16")):
            a = {**child_answers, "age_years": age}
            st = adapt.init_engine_state(a)
            ok(f"band {band}", st["age_band"] == band)
            qq, st2, _ = await adapt.select_next_question(db, st)
            ok(f"band {band} has question", qq is not None, str(qq and qq.get("id")))

    print("=== Phase 2 ALL PASS ===")


if __name__ == "__main__":
    asyncio.run(main())
