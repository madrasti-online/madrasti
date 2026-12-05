#!/usr/bin/env python3
"""Ensure question_possibly_unrelated still catches genuine topical mismatches."""
from __future__ import annotations

import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack  # noqa: E402

s = load_quality_stack(API)
check = s["content_quality"].check_lesson


def main() -> None:
    # Genuine mismatch: story about garden vs chemistry question
    bad = {
        "id": 999001,
        "title": "رحلة إلى الحديقة",
        "category": "القصص وفهم المقروء",
        "objectives": "يفهم أحداث القصة.",
        "status": "draft",
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "template_id": "reading",
                    "text": "ذهبَ الأطفالُ إلى الحديقةِ في صباحٍ جميلٍ.\nكانتِ الفراشاتُ تَطِيرُ بين الأزهارِ.",
                }
            ]
        },
        "activities": [
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "سؤال كيمياء",
                "payload": {
                    "questions": [
                        {
                            "id": "q1",
                            "prompt": "ما رمز عنصر الصوديوم في الجدول الدوري؟",
                            "options": [{"id": "a", "text": "Na"}, {"id": "b", "text": "Fe"}],
                            "correct_option_ids": ["a"],
                        }
                    ]
                },
            }
        ],
    }
    r = check(bad)
    codes = [i.get("code") for i in r.get("issues") or []]
    assert "question_possibly_unrelated" in codes, codes

    # Topical grammar question should NOT flag after lexicon expansion
    good = {
        "id": 999002,
        "title": "الجملة الاسمية",
        "category": "النحو والإعراب",
        "objectives": "يميز المبتدأ والخبر.",
        "status": "draft",
        "content": {
            "pages": [
                {
                    "id": "p1",
                    "template_id": "nominal",
                    "text": "تتكون الجملة الاسمية من مبتدأ وخبر.",
                    "definitions": [{"label": "مثال", "text": "الطالب مجتهد"}],
                }
            ]
        },
        "activities": [
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "ما المبتدأ",
                "payload": {
                    "questions": [
                        {
                            "id": "q1",
                            "prompt": "ما المبتدأ في: الطالب مجتهد؟",
                            "options": [{"id": "a", "text": "الطالب"}, {"id": "b", "text": "مجتهد"}],
                            "correct_option_ids": ["a"],
                        }
                    ]
                },
            }
        ],
    }
    r2 = check(good)
    codes2 = [i.get("code") for i in r2.get("issues") or []]
    assert "question_possibly_unrelated" not in codes2, codes2
    assert "missing_correct_answer" not in codes2, codes2
    print({"ok": True, "genuine_flagged": True, "topical_cleared": True})


if __name__ == "__main__":
    main()
