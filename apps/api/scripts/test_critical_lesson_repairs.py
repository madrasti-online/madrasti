#!/usr/bin/env python3
"""Regression: critical lessons must keep source punctuation and complete sentences."""
from __future__ import annotations

import json
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack

s = load_quality_stack(API)
st = s["student_text"]
cq = s["content_quality"]


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


# Letter connectivity — must keep letter list commas
act24 = {
    "id": "MAD-AR-0008",
    "category_id": "letters",
    "title_ar": "اتصال الحروف في الكلمة",
    "instruction_ar": "لَاحِظْ أَشْكَالَ الْحُرُوفِ فِي الْكَلِمَةِ.",
    "explanation_ar": "الحروف ا، د، ذ، ر، ز، و لا تتصل بما يليها في ترتيب الكلمة، بينما تتصل بما قبلها إذا أمكن.",
    "objectives_ar": ["يتعرف على صور الحرف المتصل والمنفصل في كلمات صحيحة."],
    "questions": [],
}
p24 = st.build_student_page_fields(act24)
assert_true("ا، د، ذ، ر، ز" in p24["text"] or "ا، د، ذ، ر، ز، و" in p24["text"], p24["text"])
assert_true("\nلا تتصل" not in p24["text"], "must not fragment after ا")

# Past tense — must not invent period before مثل
act69 = {
    "id": "MAD-AR-0053",
    "category_id": "morphology",
    "title_ar": "الفعل الماضي الصحيح",
    "instruction_ar": "اِنْتَبِهْ إِلَى صِيغَةِ الْفِعْلِ.",
    "explanation_ar": "الفعل الماضي يدل على حدث انتهى قبل الكلام، ويأتي غالباً بصيغة مثل: كَتَبَ، ذَهَبَ، لَعِبَ.",
    "objectives_ar": ["يميز الصيغة."],
    "questions": [],
}
p69 = st.build_student_page_fields(act69)
assert_true(". مثل:" not in p69["text"], p69["text"])
assert_true("مثل:" in p69["text"], p69["text"])
assert_true("كَتَبَ" in p69["text"], p69["text"])

# Punctuation lesson — must keep (،)
act148 = {
    "id": "MAD-AR-0132",
    "category_id": "spelling",
    "title_ar": "النقطة والفاصلة",
    "instruction_ar": "اِنْتَبِهْ إِلَى آخِرِ الْكَلِمَةِ.",
    "explanation_ar": "النقطة (.) تُوضع في نهاية الجملة التامة، والفاصلة (،) تفصل بين الأشياء المتعددة أو الجمل القصيرة داخل الكلام.",
    "objectives_ar": ["يميز الرسم."],
    "questions": [],
}
p148 = st.build_student_page_fields(act148)
assert_true("(،)" in p148["text"], p148["text"])
assert_true("الفاصلة (\n)" not in p148["text"], p148["text"])

# Writing plan — keep full rule, not ثم-only fragments
act127 = {
    "id": "MAD-AR-0111",
    "category_id": "writing",
    "title_ar": "كتابة وصف مكان",
    "instruction_ar": "رَتِّبِ الْكَلِمَاتِ لِتَكُونَ جُمْلَةً صَحِيحَةً.",
    "explanation_ar": "عند وصف مكان نبدأ باسمه وموقعه، ثم نذكر ما فيه، ثم ما نسمعه، ثم رأينا فيه.",
    "objectives_ar": ["ينظم الأفكار."],
    "questions": [],
}
p127 = st.build_student_page_fields(act127)
assert_true("عند وصف مكان نبدأ" in p127["text"], p127["text"])
assert_true(not p127["text"].startswith("ثُمَّ:"), p127["text"])

# Legacy smashed story reconstruction
page1 = {
    "template_id": "reading",
    "text": "ذهبَ الأطفالُ إلى الحديقةِ في صباحٍ جميلٍ",
    "definitions": [
        {"label": "كانتِ الفراشاتُ تُطيرُ", "text": "كانتِ الفراشاتُ تُطيرُ بين الأزهارِ وتلعبُ في الهواءِ"},
    ],
}
trail = [
    {
        "template_id": "reading",
        "text": "جلسَ الأطفالُ تحتَ شجرةٍ كبيرةٍ وأكلوا طعامَهُم",
        "definitions": [
            {"label": "ثم عادوا إلى", "text": "ثم عادوا إلى البيتِ سعداءَ بعدَ يومٍ جميلٍ"},
        ],
    }
]
fixed = st.repair_existing_page(page1, lesson_title="رحلة", trailing_pages=trail)
assert_true("الفراشات" in fixed["text"], fixed["text"])
assert_true("البيت" in fixed["text"], fixed["text"])
assert_true(fixed["text"].count(".") >= 3 or "\n" in fixed["text"], fixed["text"])

# Quality checker catches destroyed comma
bad = {
    "title": "نقطة",
    "category": "spelling",
    "objectives": "هدف",
    "external_id": "MAD-AR-0132",
    "status": "draft",
    "content": {
        "pages": [
            {
                "template_id": "spelling",
                "text": "النقطة (.) تُوضع في نهاية الجملة التامة\nالفاصلة (\n) تفصل",
                "definitions": [{"label": "التعليمات", "text": "اقرأ"}],
            }
        ]
    },
    "activities": [],
}
rep = cq.check_lesson(bad, source_act=act148)
codes = [i["code"] for i in rep["issues"]]
assert_true("destroyed_arabic_comma" in codes or "source_body_corrupted" in codes, codes)

print({"ok": True, "tests": 6})
