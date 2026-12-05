#!/usr/bin/env python3
"""Verify generation/import gate + integrity across all educational categories."""
from __future__ import annotations

import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack

s = load_quality_stack(API)
cp = s["content_pipeline"]
cs = s["content_schemas"]
ci = s["content_integrity"]

SAMPLES = {
    "letters": {
        "title_ar": "حرف تجريبي",
        "instruction_ar": "لاحظ الحرف.",
        "explanation_ar": "الباء حرف له نقطة واحدة تحت جسمه.",
        "objectives_ar": ["يميز الحرف."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "أين نقطة الباء؟",
                "feedback": "تحت",
                "options": [{"id": "a", "text": "تحت"}, {"id": "b", "text": "فوق"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "grammar": {
        "title_ar": "مبتدأ وخبر",
        "instruction_ar": "حدد المبتدأ.",
        "explanation_ar": "الجملة الاسمية تتكون من مبتدأ وخبر.",
        "objectives_ar": ["يميز المبتدأ."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ما المبتدأ؟",
                "feedback": "الكتاب",
                "options": [{"id": "a", "text": "الكتاب"}, {"id": "b", "text": "مفيد"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "stories": {
        "title_ar": "قصة قصيرة",
        "instruction_ar": "اقرأ القصة.",
        "passage_ar": "ذَهَبَ أَحْمَدُ إِلَى الْحَدِيقَةِ. رَأَى عصفوراً.",
        "objectives_ar": ["يفهم الأحداث."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "إلى أين ذهب؟",
                "feedback": "الحديقة",
                "options": [{"id": "a", "text": "الحديقة"}, {"id": "b", "text": "السوق"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "morphology": {
        "title_ar": "ماضٍ",
        "instruction_ar": "ميز الفعل.",
        "explanation_ar": "الفعل الماضي يدل على حدث انتهى، مثل: كَتَبَ، ذَهَبَ.",
        "objectives_ar": ["يميز الماضي."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "أيها ماضٍ؟",
                "feedback": "كتب",
                "options": [{"id": "a", "text": "كتب"}, {"id": "b", "text": "يكتب"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "spelling": {
        "title_ar": "فاصلة",
        "instruction_ar": "اختر الرسم.",
        "explanation_ar": "النقطة (.) تنهي الجملة، والفاصلة (،) تفصل بين العناصر.",
        "objectives_ar": ["يميز الفاصلة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "رمز الفاصلة؟",
                "feedback": "،",
                "options": [{"id": "a", "text": "،"}, {"id": "b", "text": "."}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "reading": {
        "title_ar": "بطاقة",
        "instruction_ar": "اقرأ.",
        "passage_ar": "الِاسْمُ: سَلْمَى. الْعُمْرُ: سَبْعُ سَنَوَاتٍ.",
        "objectives_ar": ["يستخرج معلومة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "كم عمرها؟",
                "feedback": "سبع",
                "options": [{"id": "a", "text": "سبع"}, {"id": "b", "text": "عشر"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "vocabulary": {
        "title_ar": "فواكه",
        "instruction_ar": "اختر المعنى.",
        "explanation_ar": "التفاحة فاكهة حمراء أو خضراء.",
        "objectives_ar": ["يعرف المعنى."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "التفاحة؟",
                "feedback": "فاكهة",
                "options": [{"id": "a", "text": "فاكهة"}, {"id": "b", "text": "حيوان"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "syntax": {
        "title_ar": "ترتيب",
        "instruction_ar": "رتب.",
        "explanation_ar": "نرتب الكلمات لتكوين جملة مفيدة.",
        "objectives_ar": ["يرتب جملة."],
        "questions": [
            {
                "id": "q1",
                "kind": "sentence_order",
                "prompt": "رتب",
                "feedback": "حسن",
                "sentence": "قرأ الولد الكتاب",
                "tokens": ["قرأ", "الولد", "الكتاب"],
            }
        ],
    },
    "writing": {
        "title_ar": "وصف",
        "instruction_ar": "خطط.",
        "explanation_ar": "عند وصف مكان نبدأ باسمه وموقعه، ثم ما فيه.",
        "objectives_ar": ["ينظم وصفاً."],
        "questions": [
            {
                "id": "q1",
                "kind": "teacher_review",
                "prompt": "اكتب وصفاً",
                "feedback": "راجع",
                "rubric": "التنظيم",
            }
        ],
    },
    "rhetoric": {
        "title_ar": "تشبيه",
        "instruction_ar": "حدد الأركان.",
        "explanation_ar": "التشبيه يدل على مشاركة طرفين في صفة.",
        "objectives_ar": ["يميز التشبيه."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ما المشبه؟",
                "feedback": "الطفل",
                "options": [{"id": "a", "text": "الطفل"}, {"id": "b", "text": "الزهرة"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "literature": {
        "title_ar": "شعر ونثر",
        "instruction_ar": "ميز.",
        "explanation_ar": "الشعر كلام موزون، والنثر لا يلتزم بالوزن.",
        "objectives_ar": ["يميز الشعر."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ما الموزون؟",
                "feedback": "شعر",
                "options": [{"id": "a", "text": "شعر"}, {"id": "b", "text": "نثر"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "listening": {
        "title_ar": "استماع",
        "instruction_ar": "استمع ثم أجب.",
        "explanation_ar": "نصغي جيداً قبل الإجابة.",
        "objectives_ar": ["يفهم المسموع."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ماذا سمعت؟",
                "feedback": "قصة",
                "options": [{"id": "a", "text": "قصة"}, {"id": "b", "text": "أغنية"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "assessment": {
        "title_ar": "مراجعة",
        "instruction_ar": "أجب.",
        "explanation_ar": "راجع ما تعلمته في الوحدة.",
        "objectives_ar": ["يراجع."],
        "questions": [
            {
                "id": "q1",
                "kind": "true_false",
                "prompt": "الجملة الاسمية لها مبتدأ.",
                "feedback": "صح",
                "options": [{"id": "a", "text": "صح"}, {"id": "b", "text": "خطأ"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
}

results = []
for cid, base in SAMPLES.items():
    act = {"id": f"TEST-{cid}", "category_id": cid, **base}
    pipe = cp.run_pipeline_on_activity(act)
    page = pipe.get("page_fields") or {}
    lesson = {
        "title": act["title_ar"],
        "category": cid,
        "status": "draft",
        "version_status": "draft",
        "current_version": 1,
        "school_distributed": False,
        "objectives": "\n".join(act["objectives_ar"]),
        "content": {"pages": [{"id": "p1", **page}]},
        "activities": [
            {
                "id": 1,
                "title": "q",
                "activity_type": "multiple_choice",
                "payload": {"questions": act["questions"]},
            }
        ],
        "cover_url": "https://example.com/c.png",
    }
    lesson = ci.sync_flow_to_content(lesson, force_rebuild=True)
    integrity = ci.validate_referential_integrity(lesson)
    gate = cp.gate_generated_content(
        title=act["title_ar"],
        pages=[{"id": "p1", **page}],
        objectives="\n".join(act["objectives_ar"]),
        category=cid,
        activities=lesson["activities"],
        cover_url=lesson["cover_url"],
    )
    ok = bool(pipe.get("ok") and integrity.get("ok") and gate.get("ok"))
    results.append({"category": cid, "ok": ok, "pipeline": pipe.get("ok"), "integrity": integrity.get("ok"), "gate": gate.get("ok")})
    if not ok:
        print("FAIL", cid, pipe.get("errors"), integrity.get("issues"), gate.get("errors"))

failed = [r for r in results if not r["ok"]]
print({"ok": not failed, "categories": len(results), "failed": failed})
raise SystemExit(0 if not failed else 1)
