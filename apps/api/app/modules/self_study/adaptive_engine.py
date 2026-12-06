"""Adaptive placement assessment engine (server-side scoring).

Age does not automatically determine proficiency.
Listening items without approved audio are never selected.
Never invents questions to fill gaps — reports coverage gaps instead.
Formal calibration remains pending until educational approval.
Customer-facing labels are provisional and evidence-based only.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import PlacementQuestion
from app.modules.self_study import questionnaire as qn
from app.modules.self_study.placement_bank_import import question_public_view

DEFAULT_BANK_ID = "madrasti-arabic-placement-v1"
TARGET_ITEMS = 16
MAX_ITEMS = 24
MIN_EVIDENCE_PER_SKILL = 3

# Skills that text MCQ cannot verify — never scored as "weak"
UNASSESSABLE_BY_MCQ = {"speaking", "handwriting", "free_writing", "listening"}

AGE_ORDER = ["4-6", "7-9", "10-12", "13-16"]

SKILL_LABELS: dict[str, dict[str, str]] = {
    "letters": {"en": "Letter recognition", "ar": "التعرّف على الحروف"},
    "vowels": {"en": "Short vowels (tashkeel)", "ar": "الحركات القصيرة"},
    "word_decoding": {"en": "Word decoding", "ar": "فك ترميز الكلمات"},
    "vocabulary": {"en": "Vocabulary", "ar": "المفردات"},
    "reading": {"en": "Reading", "ar": "القراءة"},
    "writing": {"en": "Writing (multiple-choice)", "ar": "الكتابة (اختيار من متعدد)"},
    "grammar": {"en": "Basic grammar", "ar": "القواعد الأساسية"},
    "morphology": {"en": "Word forms", "ar": "الصرف"},
    "syntax": {"en": "Sentence structure", "ar": "تركيب الجملة"},
    "listening": {"en": "Listening", "ar": "الاستماع"},
    "speaking": {"en": "Speaking", "ar": "المحادثة"},
    "handwriting": {"en": "Handwriting", "ar": "الخط اليدوي"},
    "free_writing": {"en": "Free writing", "ar": "الكتابة الحرة"},
}

SKILL_PRIORITY_FROM_REPORTED = [
    ("can_recognise_letters", "letters"),
    ("can_recognise_letter_positions", "letters"),
    ("can_understand_vowels", "vowels"),
    ("can_read_words", "word_decoding"),
    ("can_read_sentences", "reading"),
    ("can_understand_stories", "reading"),
    ("can_write_letters_words", "writing"),
    ("can_understand_basic_grammar", "grammar"),
]

FOUNDATION_SKILLS = {"letters", "vowels", "word_decoding"}


def skill_label(skill: str, lang: str = "en") -> str:
    row = SKILL_LABELS.get(skill) or {"en": skill.replace("_", " "), "ar": skill}
    return row["ar"] if lang == "ar" else row["en"]


def _usable_rows(rows: list[PlacementQuestion]) -> list[PlacementQuestion]:
    return [
        r
        for r in rows
        if r.question_type != "audio_single_choice"
        and r.status != "blocked_audio_required"
        and not (r.question_type.startswith("audio") and not r.audio_approved)
    ]


async def load_all_usable_questions(
    db: AsyncSession,
    *,
    bank_id: str = DEFAULT_BANK_ID,
) -> list[PlacementQuestion]:
    stmt = select(PlacementQuestion).where(PlacementQuestion.bank_id == bank_id)
    rows = (await db.execute(stmt)).scalars().all()
    return _usable_rows(list(rows))


def _band_rank(band: str | None) -> int:
    if band in AGE_ORDER:
        return AGE_ORDER.index(band)
    return 99


def _estimate_skill_focus(answers: dict[str, Any]) -> list[str]:
    """Build assessable skill focus from questionnaire — independent of age band."""
    weak: list[str] = []
    for field, skill in SKILL_PRIORITY_FROM_REPORTED:
        if answers.get(field) in ("no", "somewhat", None):
            if skill not in weak and skill not in UNASSESSABLE_BY_MCQ:
                weak.append(skill)

    goals = answers.get("learning_goals") or []
    goal_map = {
        "reading": "reading",
        "writing": "writing",
        "vocabulary": "vocabulary",
        "grammar": "grammar",
        "listening": None,  # not selectable without audio
        "comprehensive": None,
    }
    for g in goals:
        sk = goal_map.get(g)
        if sk and sk not in weak and sk not in UNASSESSABLE_BY_MCQ:
            weak.append(sk)

    # Non-Arabic home / limited exposure → ensure foundations are in focus
    # Field ids match questionnaire.py screens.
    home = answers.get("main_home_language") or answers.get("home_language")
    mother = answers.get("mother_speaks_arabic")
    father = answers.get("father_speaks_arabic")
    parents_ar = "yes" if mother == "yes" or father == "yes" else (
        "no" if mother == "no" and father == "no" else "somewhat"
    )
    hear = answers.get("hear_arabic_frequency") or answers.get("arabic_exposure")
    if home in ("english", "other") or parents_ar == "no" or hear in ("never", "rarely", "none", "rare"):
        for sk in ("letters", "vowels", "word_decoding", "vocabulary"):
            if sk not in weak:
                weak.insert(0, sk)

    # Spoken Arabic at home but weak reading → prioritise reading/decoding
    if parents_ar == "yes" and answers.get("can_read_sentences") in ("no", "somewhat"):
        for sk in ("reading", "word_decoding", "vowels"):
            if sk not in weak:
                weak.insert(0, sk)

    if not weak:
        weak = ["letters", "vowels", "word_decoding", "vocabulary", "reading"]

    # Cap focus list but keep goals
    return weak[:8]


def init_engine_state(answers: dict[str, Any]) -> dict[str, Any]:
    age_band = qn.age_band_from_answers(answers)
    start_diff = qn.estimated_start_difficulty(answers)
    return {
        "age_band": age_band,
        "current_difficulty": start_diff,
        "target_items": TARGET_ITEMS,
        "max_items": MAX_ITEMS,
        "skill_focus": _estimate_skill_focus(answers),
        "asked_ids": [],
        "skill_evidence": {},
        "calibration_status": "requires_calibration",
        "adult_limitation": age_band == "adult",
        "reported_only_note": "Questionnaire answers are parent-reported, not verified.",
        "main_home_language": answers.get("main_home_language"),
        "mother_speaks_arabic": answers.get("mother_speaks_arabic"),
        "father_speaks_arabic": answers.get("father_speaks_arabic"),
        "hear_arabic_frequency": answers.get("hear_arabic_frequency"),
        "adult_assistance_available": answers.get("adult_assistance_available"),
    }


def _candidates_for_skill(
    pool: list[PlacementQuestion],
    *,
    skill: str,
    age_band: str | None,
    asked: set[str],
) -> list[PlacementQuestion]:
    rows = [q for q in pool if q.skill == skill and q.question_id not in asked]
    if not rows:
        return []
    if not age_band or age_band == "adult":
        return rows
    primary = [q for q in rows if q.age_band == age_band]
    if primary:
        return primary
    # Cross-band: prefer same-or-younger bands (foundations for older beginners)
    target = _band_rank(age_band)
    younger_or_same = [q for q in rows if _band_rank(q.age_band) <= target]
    if younger_or_same:
        younger_or_same.sort(key=lambda q: abs(_band_rank(q.age_band) - target))
        return younger_or_same
    return rows


def _pick_next(
    pool: list[PlacementQuestion],
    state: dict[str, Any],
) -> PlacementQuestion | None:
    asked = set(state.get("asked_ids") or [])
    difficulty = int(state.get("current_difficulty") or 2)
    focus = list(state.get("skill_focus") or [])
    evidence: dict[str, dict[str, int]] = state.get("skill_evidence") or {}
    age_band = state.get("age_band")

    # Prefer assessable focus skills that still need evidence AND have pool items
    needy: list[str] = []
    for s in focus:
        if s in UNASSESSABLE_BY_MCQ:
            continue
        total = int((evidence.get(s) or {}).get("total") or 0)
        if total >= MIN_EVIDENCE_PER_SKILL:
            continue
        if _candidates_for_skill(pool, skill=s, age_band=age_band, asked=asked):
            needy.append(s)

    prefer_skills = needy or [s for s in focus if s not in UNASSESSABLE_BY_MCQ]

    # Build candidate set: needy skills first (cross-band allowed), else any unused in preferred bands
    candidates: list[PlacementQuestion] = []
    for s in prefer_skills:
        candidates.extend(_candidates_for_skill(pool, skill=s, age_band=age_band, asked=asked))
    if not candidates:
        # Fall back to any unused usable question near age band
        rest = [q for q in pool if q.question_id not in asked]
        if age_band and age_band != "adult":
            near = [q for q in rest if abs(_band_rank(q.age_band) - _band_rank(age_band)) <= 1]
            candidates = near or rest
        else:
            candidates = rest
    if not candidates:
        return None

    def score(q: PlacementQuestion) -> tuple:
        skill_bonus = 0 if q.skill in prefer_skills else 2
        needy_bonus = 0 if q.skill in needy else 1
        diff_penalty = abs(int(q.difficulty) - difficulty)
        band_penalty = abs(_band_rank(q.age_band) - _band_rank(age_band))
        return (needy_bonus, skill_bonus, diff_penalty, band_penalty, q.usage_count, q.question_id)

    candidates.sort(key=score)
    return candidates[0]


def _assessable_focus_with_pool(
    pool: list[PlacementQuestion],
    state: dict[str, Any],
) -> list[str]:
    asked = set(state.get("asked_ids") or [])
    out = []
    for s in state.get("skill_focus") or []:
        if s in UNASSESSABLE_BY_MCQ:
            continue
        if _candidates_for_skill(pool, skill=s, age_band=state.get("age_band"), asked=asked) or int(
            (state.get("skill_evidence") or {}).get(s, {}).get("total") or 0
        ) > 0:
            out.append(s)
    return out


async def select_next_question(
    db: AsyncSession,
    state: dict[str, Any],
    *,
    bank_id: str = DEFAULT_BANK_ID,
) -> tuple[dict[str, Any] | None, dict[str, Any], list[dict[str, Any]]]:
    """Returns (public_question_or_none, updated_state, coverage_gaps)."""
    gaps: list[dict[str, Any]] = []
    if state.get("adult_limitation"):
        gaps.append(
            {
                "code": "no_adult_bank_items",
                "message_en": "Suitable adult assessment content is not available in the current question bank.",
                "message_ar": "لا يتوفر محتوى تقييم مناسب للبالغين في بنك الأسئلة الحالي.",
            }
        )
        return None, state, gaps

    asked = state.get("asked_ids") or []
    max_items = int(state.get("max_items") or MAX_ITEMS)
    target = int(state.get("target_items") or TARGET_ITEMS)

    pool = await load_all_usable_questions(db, bank_id=bank_id)
    if not pool:
        gaps.append(
            {
                "code": "insufficient_bank_coverage",
                "age_band": state.get("age_band"),
                "message_en": "Not enough suitable questions for this learner profile.",
                "message_ar": "لا توجد أسئلة كافية لهذا الملف التعليمي.",
            }
        )
        return None, state, gaps

    if len(asked) >= max_items:
        return None, state, gaps

    evidence = state.get("skill_evidence") or {}
    assessable = _assessable_focus_with_pool(pool, state)
    # Skills still needing evidence that still have candidates
    still_need = []
    for s in assessable:
        total = int((evidence.get(s) or {}).get("total") or 0)
        if total < MIN_EVIDENCE_PER_SKILL and _candidates_for_skill(
            pool, skill=s, age_band=state.get("age_band"), asked=set(asked)
        ):
            still_need.append(s)

    if len(asked) >= target and not still_need:
        return None, state, gaps

    # Before target: also stop early only if no candidates left
    nxt = _pick_next(pool, state)
    if nxt is None:
        for s in (state.get("skill_focus") or []):
            if s in UNASSESSABLE_BY_MCQ:
                continue
            total = int((evidence.get(s) or {}).get("total") or 0)
            if total < MIN_EVIDENCE_PER_SKILL:
                gaps.append(
                    {
                        "code": "skill_coverage_gap",
                        "skill": s,
                        "age_band": state.get("age_band"),
                        "message_en": f"Not enough questions to fully assess {skill_label(s)} for this age group.",
                        "message_ar": f"لا توجد أسئلة كافية لتقييم {skill_label(s, 'ar')} لهذه الفئة العمرية.",
                    }
                )
        gaps.append(
            {
                "code": "pool_exhausted",
                "message_en": "Question pool exhausted before all focus skills were fully assessed.",
                "message_ar": "نفد بنك الأسئلة قبل اكتمال تقييم كل المهارات المستهدفة.",
            }
        )
        return None, state, gaps

    return question_public_view(nxt), state, gaps


async def apply_answer(
    db: AsyncSession,
    state: dict[str, Any],
    *,
    question_id: str,
    selected_option_id: str | None,
    bank_id: str = DEFAULT_BANK_ID,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Score one answer server-side. Returns (answer_record, updated_state)."""
    row = (
        await db.execute(
            select(PlacementQuestion).where(
                PlacementQuestion.bank_id == bank_id,
                PlacementQuestion.question_id == question_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        raise ValueError("Unknown question")

    asked = list(state.get("asked_ids") or [])
    if question_id in asked:
        raise ValueError("Question already answered")

    no_answer = selected_option_id is None or selected_option_id == ""
    correct = (not no_answer) and str(selected_option_id) == str(row.correct_option_id)

    evidence = dict(state.get("skill_evidence") or {})
    sk = row.skill
    slot = dict(evidence.get(sk) or {"correct": 0, "total": 0, "no_answer": 0})
    if no_answer:
        slot["no_answer"] = int(slot.get("no_answer") or 0) + 1
    else:
        slot["total"] = int(slot.get("total") or 0) + 1
        if correct:
            slot["correct"] = int(slot.get("correct") or 0) + 1
    evidence[sk] = slot

    diff = int(state.get("current_difficulty") or 2)
    if not no_answer:
        if correct:
            diff = min(3, diff + 1)
        else:
            diff = max(1, diff - 1)

    asked.append(question_id)
    state = {
        **state,
        "asked_ids": asked,
        "skill_evidence": evidence,
        "current_difficulty": diff,
    }
    row.usage_count = int(row.usage_count or 0) + 1

    record = {
        "question_id": question_id,
        "version": row.current_version,
        "skill": row.skill,
        "difficulty": row.difficulty,
        "age_band": row.age_band,
        "selected_option_id": selected_option_id,
        "no_answer": no_answer,
        "correct": False if no_answer else correct,
    }
    return record, state


def _provisional_level(
    *,
    age_band: str | None,
    difficulty_hint: int,
    demonstrated: list[dict[str, Any]],
    needs_work: list[dict[str, Any]],
    items: int,
) -> dict[str, Any]:
    """Evidence-based provisional placement — not a calibrated formal level."""
    if items < 6:
        return {
            "code": "provisional_insufficient",
            "provisional": True,
            "label_en": "Not enough answers yet for a clear starting level",
            "label_ar": "لا توجد إجابات كافية بعد لتحديد مستوى بداية واضح",
            "summary_en": "We could not gather enough assessment evidence. Saving your questionnaire still helps us plan; you can continue with more questions after registration.",
            "summary_ar": "لم نجمع أدلة تقييم كافية. حفظ الاستبيان يساعدنا على التخطيط، ويمكنك متابعة المزيد من الأسئلة بعد التسجيل.",
            "age_band": age_band,
            "difficulty_hint": difficulty_hint,
        }

    dem_skills = {d["skill"] for d in demonstrated}
    need_skills = {n["skill"] for n in needs_work}
    foundations_ok = FOUNDATION_SKILLS.issubset(dem_skills) or (
        len(FOUNDATION_SKILLS & dem_skills) >= 2 and not (FOUNDATION_SKILLS & need_skills)
    )
    reading_ok = "reading" in dem_skills or "word_decoding" in dem_skills
    advanced_ok = len(dem_skills) >= 4 and difficulty_hint >= 3 and not (FOUNDATION_SKILLS & need_skills)

    if advanced_ok and "grammar" in dem_skills:
        code = "confident"
        label_en = "Provisional starting point: Confident reader / grammar practice"
        label_ar = "نقطة بداية مؤقتة: قارئ واثق مع تدريب على القواعد"
        summary_en = "Based on this test, the learner showed strong multiple-choice reading and language skills. Formal level calibration is still pending educator review."
        summary_ar = "بناءً على هذا الاختبار، أظهر المتعلم مهارات قوية في القراءة واللغة عبر أسئلة الاختيار من متعدد. ما زالت المعايرة الرسمية بانتظار مراجعة تربوية."
    elif foundations_ok and reading_ok and difficulty_hint >= 2:
        code = "developing"
        label_en = "Provisional starting point: Developing reader"
        label_ar = "نقطة بداية مؤقتة: قارئ في مرحلة التطوير"
        summary_en = "Based on this test, foundations look workable and reading can be built step by step. This is a planning guide, not a final certified level."
        summary_ar = "بناءً على هذا الاختبار، تبدو الأساسيات قابلة للعمل ويمكن بناء القراءة خطوة بخطوة. هذا دليل تخطيط وليس مستوى معتمدًا نهائيًا."
    elif foundations_ok or (len(dem_skills) >= 2 and difficulty_hint >= 2):
        code = "early_reading"
        label_en = "Provisional starting point: Early reading"
        label_ar = "نقطة بداية مؤقتة: قراءة مبكرة"
        summary_en = "Based on this test, start with guided early reading and vocabulary, while reinforcing letters and vowels where needed."
        summary_ar = "بناءً على هذا الاختبار، ابدأ بقراءة مبكرة موجّهة ومفردات، مع تعزيز الحروف والحركات عند الحاجة."
    elif need_skills & FOUNDATION_SKILLS or difficulty_hint <= 1:
        code = "foundations"
        label_en = "Provisional starting point: Arabic foundations"
        label_ar = "نقطة بداية مؤقتة: أساسيات العربية"
        summary_en = "Based on this test, begin with letters, vowels and simple words before longer reading. Results remain provisional until educational calibration."
        summary_ar = "بناءً على هذا الاختبار، ابدأ بالحروف والحركات والكلمات البسيطة قبل القراءة الأطول. تبقى النتائج مؤقتة حتى المعايرة التربوية."
    else:
        code = "early_reading"
        label_en = "Provisional starting point: Guided beginner path"
        label_ar = "نقطة بداية مؤقتة: مسار مبتدئ موجّه"
        summary_en = "Based on the answers collected, a guided beginner path is the safest planning start. More evidence will refine this after further lessons."
        summary_ar = "بناءً على الإجابات المجمّعة، المسار المبتدئ الموجّه هو بداية التخطيط الأكثر أمانًا. مزيد من الأدلة سيُحسّن ذلك بعد دروس إضافية."

    return {
        "code": code,
        "provisional": True,
        "label_en": label_en,
        "label_ar": label_ar,
        "summary_en": summary_en,
        "summary_ar": summary_ar,
        "age_band": age_band,
        "difficulty_hint": difficulty_hint,
    }


def _skill_entry(skill: str, slot: dict[str, Any], *, status: str) -> dict[str, Any]:
    total = int(slot.get("total") or 0)
    correct = int(slot.get("correct") or 0)
    rate = (correct / total) if total else None
    return {
        "skill": skill,
        "label_en": skill_label(skill, "en"),
        "label_ar": skill_label(skill, "ar"),
        "correct": correct,
        "total": total,
        "accuracy": round(rate, 3) if rate is not None else None,
        "status": status,
    }


def build_result(
    answers_questionnaire: dict[str, Any],
    answer_records: list[dict[str, Any]],
    state: dict[str, Any],
    coverage_gaps: list[dict[str, Any]],
) -> dict[str, Any]:
    evidence = state.get("skill_evidence") or {}
    focus = list(state.get("skill_focus") or [])
    demonstrated: list[dict[str, Any]] = []
    needs_work: list[dict[str, Any]] = []
    thin_evidence: list[dict[str, Any]] = []
    not_assessed: list[dict[str, Any]] = []

    assessed_skills = set(evidence.keys())

    for skill, slot in evidence.items():
        if skill in UNASSESSABLE_BY_MCQ:
            continue
        total = int(slot.get("total") or 0)
        correct = int(slot.get("correct") or 0)
        if total <= 0:
            continue
        if total < MIN_EVIDENCE_PER_SKILL:
            thin_evidence.append(
                {
                    **_skill_entry(skill, slot, status="limited_evidence"),
                    "reason_en": f"{skill_label(skill)} was only partly assessed ({total} question(s)).",
                    "reason_ar": f"تم تقييم {skill_label(skill, 'ar')} جزئيًا فقط ({total} سؤال/أسئلة).",
                }
            )
            continue
        rate = correct / total
        if rate >= 0.67:
            demonstrated.append(_skill_entry(skill, slot, status="strength"))
        else:
            needs_work.append(_skill_entry(skill, slot, status="needs_practice"))

    # Focus skills never asked — not weak, just not assessed
    for skill in focus:
        if skill in UNASSESSABLE_BY_MCQ:
            continue
        if skill not in assessed_skills or int((evidence.get(skill) or {}).get("total") or 0) == 0:
            gap = next((g for g in coverage_gaps if g.get("skill") == skill), None)
            not_assessed.append(
                {
                    "skill": skill,
                    "label_en": skill_label(skill, "en"),
                    "label_ar": skill_label(skill, "ar"),
                    "reason_en": (
                        gap.get("message_en")
                        if gap
                        else f"{skill_label(skill)} was not assessed in this test."
                    ),
                    "reason_ar": (
                        gap.get("message_ar")
                        if gap
                        else f"لم يُقيَّم {skill_label(skill, 'ar')} في هذا الاختبار."
                    ),
                }
            )

    # Format limitations — never listed as insufficient evidence / weakness
    format_not_assessed = []
    for skill in sorted(UNASSESSABLE_BY_MCQ):
        if skill == "listening":
            reason_en = "Listening was not assessed because approved audio is not available yet."
            reason_ar = "لم يُقيَّم الاستماع لأن الصوت المعتمد غير متوفر بعد."
        else:
            reason_en = f"{skill_label(skill)} was not assessed in this multiple-choice test."
            reason_ar = f"لم يُقيَّم {skill_label(skill, 'ar')} في اختبار الاختيار من متعدد هذا."
        format_not_assessed.append(
            {
                "skill": skill,
                "label_en": skill_label(skill, "en"),
                "label_ar": skill_label(skill, "ar"),
                "reason_en": reason_en,
                "reason_ar": reason_ar,
            }
        )

    difficulty_hint = int(state.get("current_difficulty") or 2)
    age_band = state.get("age_band")
    if state.get("adult_limitation") and not answer_records:
        recommended = {
            "code": "unavailable_adult",
            "provisional": True,
            "label_en": "Adult assessment content is not available yet",
            "label_ar": "محتوى تقييم البالغين غير متوفر بعد",
            "summary_en": "The current question bank has no adult items. Your questionnaire answers are still saved for planning once adult content is approved.",
            "summary_ar": "بنك الأسئلة الحالي لا يحتوي عناصر للبالغين. تبقى إجابات الاستبيان محفوظة للتخطيط عند اعتماد محتوى البالغين.",
            "age_band": "adult",
            "difficulty_hint": difficulty_hint,
        }
    else:
        recommended = _provisional_level(
            age_band=age_band,
            difficulty_hint=difficulty_hint,
            demonstrated=demonstrated,
            needs_work=needs_work,
            items=len(answer_records),
        )

    approach = _recommended_approach(answers_questionnaire, needs_work, demonstrated)
    session_minutes = answers_questionnaire.get("session_minutes") or "20"
    study_days = answers_questionnaire.get("study_days") or []
    minutes = int(session_minutes) if str(session_minutes).isdigit() else 20

    learning_focus = []
    for n in needs_work:
        learning_focus.append(
            {
                "skill": n["skill"],
                "label_en": n["label_en"],
                "label_ar": n["label_ar"],
                "priority": "practice",
            }
        )
    for t in thin_evidence:
        if t["skill"] not in {x["skill"] for x in learning_focus}:
            learning_focus.append(
                {
                    "skill": t["skill"],
                    "label_en": t["label_en"],
                    "label_ar": t["label_ar"],
                    "priority": "gather_more_evidence",
                }
            )
    if not learning_focus and recommended.get("code") == "foundations":
        for sk in ("letters", "vowels", "vocabulary"):
            learning_focus.append(
                {
                    "skill": sk,
                    "label_en": skill_label(sk, "en"),
                    "label_ar": skill_label(sk, "ar"),
                    "priority": "start_here",
                }
            )

    next_topics = _next_topics(recommended.get("code"), learning_focus, answers_questionnaire)

    public_report = {
        "headline_en": recommended.get("label_en"),
        "headline_ar": recommended.get("label_ar"),
        "summary_en": recommended.get("summary_en"),
        "summary_ar": recommended.get("summary_ar"),
        "provisional": True,
        "assessment_summary_en": (
            f"This free placement used {len(answer_records)} multiple-choice questions. "
            "It is a planning guide based on demonstrated answers, not a final certified level."
        ),
        "assessment_summary_ar": (
            f"استخدم اختبار التحديد المجاني هذا {len(answer_records)} سؤال اختيار من متعدد. "
            "هو دليل تخطيط مبني على الإجابات الظاهرة، وليس مستوى معتمدًا نهائيًا."
        ),
        "strengths": demonstrated,
        "areas_to_improve": needs_work,
        "limited_evidence": thin_evidence,
        "not_assessed": not_assessed + format_not_assessed,
        "recommended_learning_focus": learning_focus,
        "suggested_next_topics": next_topics,
        "suggested_weekly_schedule": {
            "days": study_days,
            "session_minutes": minutes,
            "note_en": "Based on the schedule preferences you shared in the questionnaire.",
            "note_ar": "بناءً على تفضيلات الجدول التي ذكرتها في الاستبيان.",
        },
        "learning_approach": approach,
        "items_administered": len(answer_records),
        "disclaimer_en": "Parent-reported questionnaire answers are not treated as proven academic performance. Speaking, handwriting, free writing and listening (without approved audio) are not scored from this test format.",
        "disclaimer_ar": "إجابات الاستبيان التي يبلغ عنها ولي الأمر لا تُعامل كأداء أكاديمي مثبت. المحادثة والخط والكتابة الحرة والاستماع (بدون صوت معتمد) لا تُقيَّم من صيغة هذا الاختبار.",
    }

    return {
        "questionnaire_version": qn.QUESTIONNAIRE_VERSION,
        "assessment_date": None,
        "public_report": public_report,
        # Back-compat fields used by coach/curriculum — enriched labels
        "recommended_starting_level": recommended,
        "demonstrated_skills": demonstrated,
        "areas_requiring_improvement": needs_work,
        "insufficient_evidence_skills": [t["skill"] for t in thin_evidence],
        "not_assessed_skills": [n["skill"] for n in not_assessed],
        "unassessable_by_this_format": sorted(UNASSESSABLE_BY_MCQ),
        "recommended_learning_approach": approach,
        "suggested_weekly_schedule": public_report["suggested_weekly_schedule"],
        "estimated_session_duration_minutes": minutes,
        "topic_preview": next_topics,
        "coverage_gaps": coverage_gaps,
        "distinctions": {
            "questionnaire_vs_assessment_en": public_report["disclaimer_en"],
            "questionnaire_vs_assessment_ar": public_report["disclaimer_ar"],
        },
        "items_administered": len(answer_records),
        "selected_question_ids": [a["question_id"] for a in answer_records],
        "confidence": _confidence(answer_records, evidence),
        # Admin-only diagnostics (UI must not show to customers)
        "diagnostics": {
            "calibration_status": "requires_calibration",
            "educational_approval_required": True,
            "bank_status_note": "Placement bank remains draft until educational approval and calibration.",
            "age_band": age_band,
            "difficulty_hint": difficulty_hint,
            "skill_focus": focus,
            "skill_evidence_raw": evidence,
            "coverage_gaps": coverage_gaps,
        },
        # Keep key for older clients but do not surface in public UI
        "calibration_status": "requires_calibration",
    }


def _next_topics(
    level_code: str | None,
    learning_focus: list[dict[str, Any]],
    answers: dict[str, Any],
) -> list[dict[str, str]]:
    """Skill-based topic suggestions only — no invented lesson IDs."""
    topics: list[dict[str, str]] = []
    code = level_code or "foundations"
    if code in ("foundations", "provisional_insufficient", "unavailable_adult"):
        topics.extend(
            [
                {
                    "en": "Arabic letters and sounds",
                    "ar": "حروف العربية وأصواتها",
                },
                {
                    "en": "Short vowels with simple words",
                    "ar": "الحركات القصيرة مع كلمات بسيطة",
                },
            ]
        )
    if code in ("early_reading", "developing"):
        topics.append({"en": "Guided reading of short sentences", "ar": "قراءة موجّهة لجمل قصيرة"})
        topics.append({"en": "Everyday vocabulary sets", "ar": "مجموعات مفردات يومية"})
    if code == "confident":
        topics.append({"en": "Grammar in context", "ar": "القواعد في السياق"})
        topics.append({"en": "Longer reading passages", "ar": "قطع قراءة أطول"})
    for item in learning_focus[:3]:
        topics.append(
            {
                "en": f"Practice: {item['label_en']}",
                "ar": f"تدريب: {item['label_ar']}",
            }
        )
    goals = answers.get("learning_goals") or []
    if "vocabulary" in goals and not any("vocabulary" in t["en"].lower() or "مفردات" in t["ar"] for t in topics):
        topics.append({"en": "Theme-based vocabulary", "ar": "مفردات حسب الموضوع"})
    # de-dupe
    seen = set()
    out = []
    for t in topics:
        key = t["en"]
        if key in seen:
            continue
        seen.add(key)
        out.append(t)
    return out[:6]


def _recommended_approach(
    answers: dict[str, Any],
    needs_work: list[dict[str, Any]],
    demonstrated: list[dict[str, Any]],
) -> dict[str, Any]:
    assistance = answers.get("adult_assistance_available")
    assistant_ar = answers.get("assistant_speaks_arabic")
    independent = answers.get("studies_independently")
    prefer_visual = assistance == "no" or assistant_ar == "no" or independent == "yes"
    return {
        "prefer_visual_audio_feedback": prefer_visual,
        "avoid_adult_dependent_content": prefer_visual,
        "pace": answers.get("learning_pace") or "steady",
        "goals": answers.get("learning_goals") or [],
        "focus_skills": [n["skill"] for n in needs_work],
        "strength_skills": [d["skill"] for d in demonstrated],
        "main_home_language": answers.get("main_home_language"),
        "note_en": "Curriculum will only use approved mapped lessons; gaps are reported, never invented.",
        "note_ar": "المنهج يستخدم دروسًا معتمدة فقط؛ يُبلَّغ عن الفجوات ولا تُختلق محتويات.",
    }


def _confidence(records: list[dict[str, Any]], evidence: dict[str, Any]) -> str:
    if len(records) < 8:
        return "low"
    skilled = sum(
        1
        for s, v in evidence.items()
        if s not in UNASSESSABLE_BY_MCQ and int(v.get("total") or 0) >= MIN_EVIDENCE_PER_SKILL
    )
    if skilled >= 3 and len(records) >= TARGET_ITEMS:
        return "moderate"
    return "low"
