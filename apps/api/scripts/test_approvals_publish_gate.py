#!/usr/bin/env python3
"""Linguistic + educational approvals remain mandatory before publish."""
from __future__ import annotations

import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack  # noqa: E402

s = load_quality_stack(API)
gate = s["content_pipeline"].gate_generated_content
check = s["content_quality"].check_lesson
blocks = s["content_quality"].blocks_publication


def main() -> None:
    # Structurally valid draft from gate must never auto-approve
    g = gate(
        title="اختبار الموافقات",
        pages=[{"id": "p1", "text": "الْكِتَابُ مُفِيدٌ.", "template_id": "nominal"}],
        objectives="يتعرف الطالب على الجملة الاسمية.",
        category="النحو والإعراب",
        activities=[
            {
                "id": 1,
                "activity_type": "multiple_choice",
                "title": "سؤال",
                "payload": {
                    "questions": [
                        {
                            "id": "q1",
                            "prompt": "ما المبتدأ؟",
                            "options": [{"id": "a", "text": "الكتاب"}, {"id": "b", "text": "مفيد"}],
                            "correct_option_ids": ["a"],
                        }
                    ]
                },
            }
        ],
    )
    lesson = g["lesson_with_flow"]
    assert lesson.get("linguistic_approved") is False
    assert lesson.get("educational_approved") is False
    assert lesson.get("status") == "draft"

    # Even with integrity OK, published without approvals is blocked by quality
    published = {
        **lesson,
        "status": "published",
        "linguistic_approved": False,
        "educational_approved": False,
        "cover_url": "https://example.com/c.png",
    }
    report = check(published)
    blocked, reasons = blocks(report)
    assert any(i.get("code") == "published_without_linguistic" for i in report["issues"])
    assert any(i.get("code") == "published_without_educational" for i in report["issues"])
    assert blocked

    # With both approvals + structural OK → quality publication blockers for approvals clear
    approved = {
        **lesson,
        "status": "published",
        "linguistic_approved": True,
        "educational_approved": True,
        "cover_url": "https://example.com/c.png",
    }
    report2 = check(approved)
    assert not any(i.get("code") == "published_without_linguistic" for i in report2["issues"])
    assert not any(i.get("code") == "published_without_educational" for i in report2["issues"])
    print({"ok": True, "tests": 3, "gate_ok": g.get("ok"), "blocked_without_approvals": blocked})


if __name__ == "__main__":
    main()
