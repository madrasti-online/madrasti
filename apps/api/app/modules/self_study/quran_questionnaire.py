"""Quran Self Study readiness questionnaire (Self Study product layer).

Memorisation/playback reuses the Quran Foundation module (`/modules/quran`).
This questionnaire does not claim Tajweed or memorisation accuracy.
"""

from __future__ import annotations

from typing import Any

from app.modules.self_study import questionnaire as base

QURAN_QUESTIONNAIRE_VERSION = "quran-v1"

SCREENS: list[dict[str, Any]] = [
    {
        "id": "quran_readiness",
        "group": "readiness",
        "title_en": "Quran readiness",
        "title_ar": "الاستعداد للقرآن",
        "note_en": "Answers are self/parent-reported and unverified unless confirmed later.",
        "note_ar": "الإجابات مبلغ عنها وغير موثقة ما لم تُؤكَّد لاحقًا.",
        "fields": [
            {
                "id": "can_recognise_letters",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Can the learner recognise Arabic letters?",
                "label_ar": "هل يميّز المتعلم الحروف العربية؟",
            },
            {
                "id": "can_read_with_vowels",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Can the learner read Arabic with vowel marks?",
                "label_ar": "هل يقرأ المتعلم العربية مع التشكيل؟",
            },
            {
                "id": "can_read_quran_independently",
                "type": "yes_no_somewhat",
                "required": True,
                "label_en": "Can the learner read Quranic verses independently?",
                "label_ar": "هل يقرأ المتعلم آيات القرآن باستقلالية؟",
            },
        ],
    },
    {
        "id": "prior_memorisation",
        "group": "memorisation",
        "title_en": "Previous memorisation",
        "title_ar": "حفظ سابق",
        "fields": [
            {
                "id": "has_memorised_before",
                "type": "single_choice",
                "required": True,
                "label_en": "Has the learner previously memorised any Surahs or Juz?",
                "label_ar": "هل حفظ المتعلم سابقًا سورًا أو أجزاء؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                    {"id": "unsure", "label_en": "Unsure", "label_ar": "غير متأكد"},
                ],
            },
            {
                "id": "memorised_notes",
                "type": "text",
                "required": False,
                "max_length": 500,
                "label_en": "Which Surahs or verses are already memorised? (unverified)",
                "label_ar": "ما السور أو الآيات المحفوظة؟ (غير موثق)",
            },
        ],
    },
    {
        "id": "recitation_support",
        "group": "support",
        "title_en": "Recitation support",
        "title_ar": "دعم التلاوة",
        "fields": [
            {
                "id": "listener_available",
                "type": "single_choice",
                "required": True,
                "label_en": "Is someone available to listen to the learner's recitation?",
                "label_ar": "هل يتوفر من يستمع لتلاوة المتعلم؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "sometimes", "label_en": "Sometimes", "label_ar": "أحيانًا"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                ],
            },
            {
                "id": "listener_can_correct",
                "type": "single_choice",
                "required": True,
                "label_en": "Can that person reliably correct recitation?",
                "label_ar": "هل يستطيع ذلك الشخص تصحيح التلاوة بموثوقية؟",
                "options": [
                    {"id": "yes", "label_en": "Yes", "label_ar": "نعم"},
                    {"id": "somewhat", "label_en": "Somewhat", "label_ar": "إلى حد ما"},
                    {"id": "no", "label_en": "No", "label_ar": "لا"},
                    {"id": "na", "label_en": "Not applicable", "label_ar": "لا ينطبق"},
                ],
            },
        ],
    },
    {
        "id": "quran_goals",
        "group": "goals",
        "title_en": "Memorisation goals",
        "title_ar": "أهداف الحفظ",
        "fields": [
            {
                "id": "memorisation_goal",
                "type": "single_choice",
                "required": True,
                "label_en": "What is the memorisation goal?",
                "label_ar": "ما هدف الحفظ؟",
                "options": [
                    {"id": "short_surahs", "label_en": "Short Surahs", "label_ar": "سور قصيرة"},
                    {"id": "juz_amma", "label_en": "Juz Amma", "label_ar": "جزء عمّ"},
                    {"id": "specific_surah", "label_en": "A specific Surah", "label_ar": "سورة محددة"},
                    {"id": "revision", "label_en": "Revision of what is memorised", "label_ar": "مراجعة المحفوظ"},
                ],
            },
            {
                "id": "study_days",
                "type": "multi_choice",
                "required": True,
                "label_en": "Days per week available",
                "label_ar": "أيام الأسبوع المتاحة",
                "options": [
                    {"id": "mon", "label_en": "Monday", "label_ar": "الإثنين"},
                    {"id": "tue", "label_en": "Tuesday", "label_ar": "الثلاثاء"},
                    {"id": "wed", "label_en": "Wednesday", "label_ar": "الأربعاء"},
                    {"id": "thu", "label_en": "Thursday", "label_ar": "الخميس"},
                    {"id": "fri", "label_en": "Friday", "label_ar": "الجمعة"},
                    {"id": "sat", "label_en": "Saturday", "label_ar": "السبت"},
                    {"id": "sun", "label_en": "Sunday", "label_ar": "الأحد"},
                ],
            },
            {
                "id": "session_minutes",
                "type": "single_choice",
                "required": True,
                "label_en": "Minutes per session",
                "label_ar": "دقائق لكل حصة",
                "options": [
                    {"id": "15", "label_en": "15", "label_ar": "١٥"},
                    {"id": "20", "label_en": "20", "label_ar": "٢٠"},
                    {"id": "30", "label_en": "30", "label_ar": "٣٠"},
                    {"id": "45", "label_en": "45", "label_ar": "٤٥"},
                ],
            },
            {
                "id": "preferred_reciter_note",
                "type": "text",
                "required": False,
                "max_length": 120,
                "label_en": "Preferred reciter (optional — must match enabled platform reciters)",
                "label_ar": "القارئ المفضل (اختياري — يجب أن يطابق القرّاء المفعّلين)",
            },
        ],
    },
]


def visible_screens(answers: dict[str, Any]) -> list[dict[str, Any]]:
    out = []
    for screen in SCREENS:
        item = {
            "id": screen["id"],
            "group": screen["group"],
            "title_en": screen["title_en"],
            "title_ar": screen["title_ar"],
            "fields": [base._expand_field(f) for f in screen["fields"]],
        }
        if screen.get("note_en"):
            item["note_en"] = screen["note_en"]
            item["note_ar"] = screen.get("note_ar")
        out.append(item)
    return out


def next_screen(answers: dict[str, Any], current_id: str | None) -> dict[str, Any] | None:
    screens = visible_screens(answers)
    if not screens:
        return None
    if current_id is None:
        return screens[0]
    ids = [s["id"] for s in screens]
    if current_id not in ids:
        return screens[0]
    idx = ids.index(current_id)
    if idx + 1 >= len(screens):
        return None
    return screens[idx + 1]


def readiness_advice(answers: dict[str, Any]) -> dict[str, Any]:
    """Recommend preparatory Arabic learning when independent Quran reading is not ready."""
    needs_prep = answers.get("can_read_quran_independently") in ("no", "somewhat") or answers.get(
        "can_read_with_vowels"
    ) in ("no", "somewhat")
    return {
        "needs_preparatory_arabic": needs_prep,
        "unverified_memorisation": answers.get("has_memorised_before") == "yes",
        "can_practise_without_teacher": True,
        "note_en": "This questionnaire does not determine Tajweed proficiency or verified memorisation.",
        "note_ar": "هذا الاستبيان لا يحدد إتقان التجويد أو الحفظ الموثق.",
        "recommend_en": (
            "Start with approved preparatory Arabic lessons where available."
            if needs_prep
            else "Quran Self Study programme can be configured using the Quran Foundation personal APIs when enabled."
        ),
        "recommend_ar": (
            "ابدأ بدروس عربية تحضيرية معتمدة إن توفرت."
            if needs_prep
            else "يمكن ضبط برنامج دراسة القرآن الذاتية عبر واجهات القرآن الشخصية عند التفعيل."
        ),
    }
