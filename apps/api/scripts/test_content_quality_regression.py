#!/usr/bin/env python3
"""Regression tests for Arabic integrity + content quality (no DB required)."""
from __future__ import annotations

import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack

s = load_quality_stack(API)
ai = s["arabic_integrity"]
cq = s["content_quality"]
st = s["student_text"]
cs = s["content_schemas"]
cp = s["content_pipeline"]


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


# 1) Integrity preserves punctuation / diacritics / newlines
raw = "ذَهَبَتْ سَلْمَى إِلَى الْحَدِيقَةِ، وَرَأَتْ فَرَاشَةً.\nجَلَسَتْ."
canon = ai.canonical_arabic(raw)
assert_true("،" in canon, "Arabic comma preserved")
assert_true("َ" in canon or "ِ" in canon or "ْ" in canon, "diacritics preserved")
assert_true("\n" in canon, "newline preserved")
assert_true(ai.URDU_FULL_STOP not in ai.canonical_arabic("نص۔"), "Urdu stop scrubbed")

# 2) Never split on commas for sentences
frags = ai.sentence_fragments("الحقيقة استعمال اللفظ في معناه الحقيقي، والمجاز استعماله في غير معناه.")
assert_true(len(frags) == 1, "comma must not create sentence split")

# 3) Story formatting keeps commas, splits on stops
body, display = st.format_story_passage(
    "ذَهَبَتْ سَلْمَى إِلَى الْحَدِيقَةِ، وَرَأَتْ فَرَاشَةً. جَلَسَتْ عَلَى مَقْعَدٍ."
)
assert_true("،" in body, "story keeps Arabic comma")
assert_true("\n" in body and display == "step_lines", "multi-sentence story becomes step_lines")

# 4) Schema + pipeline for a reading activity
act = {
    "id": "MAD-AR-TEST",
    "category_id": "stories",
    "title_ar": "قصة اختبار",
    "level_id": "L2",
    "objectives_ar": ["يفهم أحداث القصة"],
    "instruction_ar": "اقرأ القصة ثم أجب.",
    "passage_ar": "ذَهَبَ أَحْمَدُ إِلَى الْمَدْرَسَةِ. رَأَى صَدِيقَهُ.",
    "questions": [
        {
            "id": "q1",
            "kind": "multiple_choice",
            "prompt": "أَيْنَ ذَهَبَ أَحْمَدُ؟",
            "feedback": "أحسنت",
            "options": [{"id": "a", "text": "إلى المدرسة"}, {"id": "b", "text": "إلى السوق"}],
            "correct_option_ids": ["a"],
        }
    ],
}
pipe = cp.run_pipeline_on_activity(act)
assert_true(pipe["ok"], f"pipeline should pass: {pipe.get('errors')}")
assert_true(pipe["page_fields"]["template_id"] == "reading", "stories use reading template")
assert_true("التعليمات" in str(pipe["page_fields"].get("definitions")), "instruction present")

# 5) Quality checker blocks metadata leaks
bad = {
    "title": "اختبار",
    "category": "stories",
    "objectives": "هدف",
    "status": "draft",
    "content": {
        "pages": [
            {
                "template_id": "reading",
                "text": "رسم كرتوني بلا أي نص أو حروف لطفل",
                "definitions": [{"label": "التعليمات", "text": "اقرأ"}],
            }
        ]
    },
    "activities": [],
}
rep = cq.check_lesson(bad)
blocked, reasons = cq.blocks_publication(rep)
assert_true(blocked, "metadata leak must block publication")
assert_true(any("image_brief" in r or "metadata" in r for r in reasons), reasons)

# 6) Category templates cover all curriculum categories
for cid in cs.CATEGORY_TEMPLATES:
    assert_true(cs.preferred_template(cid), f"template for {cid}")

print({"ok": True, "tests": 6})
