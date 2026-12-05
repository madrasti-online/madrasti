#!/usr/bin/env python3
"""Temporary generation-pipeline previews for every educational category.

Does NOT publish, approve, or write production batches.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
from scripts._import_study_lib import load_quality_stack  # noqa: E402

OUT_JSON = Path(r"C:\Madrasti\content\exports\generation_pipeline_previews.json")
OUT_HTML = Path(r"C:\Madrasti\content\exports\generation_pipeline_previews.html")

SAMPLES = {
    "letters": {
        "title_ar": "معاينة حرف النون",
        "instruction_ar": "لاحظ شكل النون.",
        "explanation_ar": "النون حرف له نقطة واحدة فوق جسمه. يتغير شكله بحسب موضعه في الكلمة.",
        "objectives_ar": ["يميز حرف النون في أول الكلمة ووسطها وآخرها."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "أين نقطة النون؟",
                "options": [{"id": "a", "text": "فوق"}, {"id": "b", "text": "تحت"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "grammar": {
        "title_ar": "معاينة المبتدأ والخبر",
        "instruction_ar": "حدد المبتدأ والخبر.",
        "explanation_ar": "الجملة الاسمية تتكون من مبتدأ وخبر، وكلاهما مرفوع.",
        "objectives_ar": ["يميز المبتدأ والخبر في جملة اسمية قصيرة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ما المبتدأ في: الْكِتَابُ مُفِيدٌ؟",
                "options": [{"id": "a", "text": "الْكِتَابُ"}, {"id": "b", "text": "مُفِيدٌ"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "stories": {
        "title_ar": "معاينة قصة قصيرة",
        "instruction_ar": "اقرأ القصة ثم أجب.",
        "passage_ar": "ذَهَبَ سَامِي إِلَى الْحَدِيقَةِ.\nرَأَى عُصْفُوراً صَغِيراً عَلَى الشَّجَرَةِ.\nفَرِحَ سَامِي وَعَادَ إِلَى الْبَيْتِ سَعِيداً.",
        "objectives_ar": ["يفهم أحداث القصة القصيرة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "إلى أين ذهب سامي؟",
                "options": [{"id": "a", "text": "إلى الحديقة"}, {"id": "b", "text": "إلى السوق"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "morphology": {
        "title_ar": "معاينة الفعل الماضي",
        "instruction_ar": "ميز صيغة الماضي.",
        "explanation_ar": "الفعل الماضي يدل على حدث انتهى قبل الكلام، مثل: كَتَبَ، ذَهَبَ، لَعِبَ.",
        "objectives_ar": ["يميز الفعل الماضي من المضارع."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "أي فعل ماضٍ؟",
                "options": [{"id": "a", "text": "كَتَبَ"}, {"id": "b", "text": "يَكْتُبُ"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "spelling": {
        "title_ar": "معاينة الفاصلة والنقطة",
        "instruction_ar": "اختر الرسم الصحيح.",
        "explanation_ar": "النقطة (.) تُوضع في نهاية الجملة التامة، والفاصلة (،) تفصل بين العناصر.",
        "objectives_ar": ["يميز الفاصلة من النقطة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ما رمز الفاصلة العربية؟",
                "options": [{"id": "a", "text": "،"}, {"id": "b", "text": "."}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "reading": {
        "title_ar": "معاينة بطاقة تعريف",
        "instruction_ar": "اقرأ البطاقة.",
        "passage_ar": "الِاسْمُ: سَلْمَى.\nالْعُمْرُ: سَبْعُ سَنَوَاتٍ.\nالْهَوَايَةُ: الْقِرَاءَةُ.",
        "objectives_ar": ["يستخرج معلومة من بطاقة قصيرة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "كم عمر سلمى؟",
                "options": [{"id": "a", "text": "سبع سنوات"}, {"id": "b", "text": "عشر سنوات"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "vocabulary": {
        "title_ar": "معاينة المفردات: التفاحة",
        "instruction_ar": "اختر المعنى المناسب.",
        "explanation_ar": "التفاحة فاكهة حمراء أو خضراء تؤكل طازجة.",
        "objectives_ar": ["يعرف معنى كلمة تفاحة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "التفاحة من؟",
                "options": [{"id": "a", "text": "الفواكه"}, {"id": "b", "text": "الملابس"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "syntax": {
        "title_ar": "معاينة ترتيب الجملة",
        "instruction_ar": "رتب كلمات الجملة.",
        "explanation_ar": "نرتب كلمات الجملة الفعلية: فعل ثم فاعل ثم مفعول به عند الحاجة.",
        "objectives_ar": ["يرتب كلمات جملة فعلية قصيرة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "الترتيب الصحيح؟",
                "options": [
                    {"id": "a", "text": "قَرَأَ التِّلْمِيذُ الْكِتَابَ"},
                    {"id": "b", "text": "الْكِتَابَ قَرَأَ التِّلْمِيذُ"},
                ],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "writing": {
        "title_ar": "معاينة وصف مكان",
        "instruction_ar": "خطط لوصف المكان.",
        "explanation_ar": "عند وصف مكان نبدأ باسمه وموقعه، ثم نذكر ما فيه، ثم ما نسمعه، ثم رأينا فيه.",
        "objectives_ar": ["ينظم أفكار وصف مكان قصير."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "بماذا نبدأ وصف المكان؟",
                "options": [{"id": "a", "text": "باسمه وموقعه"}, {"id": "b", "text": "بالرأي فقط"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "rhetoric": {
        "title_ar": "معاينة التشبيه",
        "instruction_ar": "حدد أركان التشبيه.",
        "explanation_ar": "التشبيه يربط بين مشبّه ومشبّه به بأداة، ويظهر وجه الشبه.",
        "objectives_ar": ["يميز أركان التشبيه في جملة قصيرة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "المشبّه به في: الْوَلَدُ كَالْأَسَدِ؟",
                "options": [{"id": "a", "text": "الأسد"}, {"id": "b", "text": "الولد"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "literature": {
        "title_ar": "معاينة السرد والوصف",
        "instruction_ar": "ميز السرد من الوصف.",
        "explanation_ar": "السرد يتابع أحداثاً. الوصف يبرز السمات. الحوار ينقل تبادل الكلام.",
        "objectives_ar": ["يميز مؤشرات السرد والوصف."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "أي نمط يتابع الأحداث؟",
                "options": [{"id": "a", "text": "السرد"}, {"id": "b", "text": "الوصف"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "listening": {
        "title_ar": "معاينة الاستماع: النبتة",
        "instruction_ar": "استمع ثم أجب.",
        "explanation_ar": "تحتاج النبتة إلى الماء والضوء لتنمو نمواً سليماً.",
        "objectives_ar": ["يفهم جملة مسموعة قصيرة عن نمو النبتة."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "ماذا تحتاج النبتة؟",
                "options": [{"id": "a", "text": "الماء والضوء"}, {"id": "b", "text": "الملح فقط"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
    "assessment": {
        "title_ar": "معاينة مراجعة قصيرة",
        "instruction_ar": "أجب عن أسئلة المراجعة.",
        "explanation_ar": "هذه مراجعة سريعة لمفاهيم سبق دراستها في الجملة الاسمية.",
        "objectives_ar": ["يراجع مفهوم المبتدأ والخبر."],
        "questions": [
            {
                "id": "q1",
                "kind": "multiple_choice",
                "prompt": "المبتدأ يكون؟",
                "options": [{"id": "a", "text": "مرفوعاً"}, {"id": "b", "text": "منصوباً دائماً"}],
                "correct_option_ids": ["a"],
            }
        ],
    },
}


def main() -> None:
    s = load_quality_stack(API)
    cp = s["content_pipeline"]
    cs = s["content_schemas"]
    rows = []
    failed = []

    for cid, sample in SAMPLES.items():
        act = {
            "id": f"PREVIEW-{cid}",
            "category_id": cid,
            "title_ar": sample["title_ar"],
            **{k: v for k, v in sample.items() if k != "title_ar"},
        }
        pipe = cp.run_pipeline_on_activity(act)
        pages = []
        if pipe.get("page_fields"):
            pf = dict(pipe["page_fields"])
            pf["id"] = str(pf.get("id") or "p1")
            if not pf.get("recording_script_ar"):
                pf["recording_script_ar"] = str(pf.get("text") or "").replace("\n", " ")
            pages = [pf]
        elif pipe.get("normalized_activity"):
            na = pipe["normalized_activity"]
            pages = [
                {
                    "id": "p1",
                    "text": na.get("explanation_ar") or na.get("passage_ar") or sample.get("explanation_ar") or sample.get("passage_ar"),
                    "template_id": cs.preferred_template(cid),
                    "recording_script_ar": (sample.get("passage_ar") or sample.get("explanation_ar") or "").replace("\n", " "),
                }
            ]
        else:
            pages = [
                {
                    "id": "p1",
                    "text": sample.get("explanation_ar") or sample.get("passage_ar") or sample["title_ar"],
                    "template_id": cs.preferred_template(cid),
                    "recording_script_ar": (sample.get("passage_ar") or sample.get("explanation_ar") or sample["title_ar"]).replace("\n", " "),
                }
            ]
        activities = [
            {
                "id": 9000 + i,
                "activity_type": q.get("kind") or "multiple_choice",
                "title": q.get("prompt") or f"q{i}",
                "payload": {"questions": [q]},
                "sequence": i + 1,
            }
            for i, q in enumerate(sample.get("questions") or [])
        ]
        gate = cp.gate_generated_content(
            title=sample["title_ar"],
            pages=pages,
            objectives="\n".join(sample.get("objectives_ar") or []),
            category=cs.CATEGORY_LABELS_AR.get(cid, cid),
            activities=activities,
        )
        lesson = gate.get("lesson_with_flow") or {}
        quality = gate.get("quality") or {}
        integrity = gate.get("integrity") or {}
        codes = [i.get("code") for i in (quality.get("issues") or [])]
        blocking = [c for c in codes if c in ("missing_correct_answer", "incomplete_sentence", "template_mismatch", "story_looks_like_definitions")]
        # Approvals must remain false
        approvals_ok = (
            lesson.get("linguistic_approved") is False
            and lesson.get("educational_approved") is False
            and lesson.get("status") == "draft"
        )
        row = {
            "category_id": cid,
            "title": sample["title_ar"],
            "pipeline_ok": bool(pipe.get("ok")),
            "gate_ok": bool(gate.get("ok")),
            "integrity_ok": bool(integrity.get("ok")),
            "approvals_remain_false": approvals_ok,
            "preferred_template": cs.preferred_template(cid),
            "page_text": (pages[0].get("text") if pages else "")[:240],
            "recording_script": (pages[0].get("recording_script_ar") if pages else "")[:240],
            "flow_steps": (
                len((((lesson.get("content") or {}).get("flow") or {}).get("steps") or []))
                if isinstance(((lesson.get("content") or {}).get("flow")), dict)
                else len(((lesson.get("content") or {}).get("flow") or []))
            ),
            "issue_codes": codes,
            "blocking_residual": blocking,
            "errors": (pipe.get("errors") or []) + (gate.get("errors") or []),
        }
        if not (row["pipeline_ok"] and row["gate_ok"] and row["integrity_ok"] and approvals_ok and not blocking):
            failed.append(cid)
        rows.append(row)

    OUT_JSON.write_text(json.dumps({"ok": not failed, "failed": failed, "previews": rows}, ensure_ascii=False, indent=2), encoding="utf-8")

    html = [
        "<!doctype html><html lang=ar dir=rtl><meta charset=utf-8>",
        "<title>Generation pipeline category previews</title>",
        "<style>body{font-family:Tahoma,Arial,sans-serif;padding:24px;background:#f7f4ef;color:#1a1a1a}"
        "section{background:#fff;border:1px solid #ddd;border-radius:12px;padding:16px;margin:12px 0}"
        "h1{font-size:1.4rem}h2{font-size:1.1rem;margin:0 0 8px}.meta{color:#555;font-size:.9rem}"
        ".ok{color:#0a7} .bad{color:#b00} pre{white-space:pre-wrap;background:#fafafa;padding:8px;border-radius:8px}</style>",
        "<h1>معاينات مؤقتة من محرك التوليد — كل الفئات</h1>",
        f"<p class='meta'>ok={not failed} failed={failed}</p>",
    ]
    for r in rows:
        cls = "ok" if r["category_id"] not in failed else "bad"
        html.append(f"<section><h2 class='{cls}'>{r['category_id']} — {r['title']}</h2>")
        html.append(
            f"<p class='meta'>pipeline={r['pipeline_ok']} gate={r['gate_ok']} integrity={r['integrity_ok']} "
            f"approvals_false={r['approvals_remain_false']} tmpl={r['preferred_template']} flow_steps={r['flow_steps']}</p>"
        )
        html.append(f"<pre>{r['page_text']}</pre>")
        html.append(f"<p class='meta'>script: {r['recording_script']}</p>")
        html.append(f"<p class='meta'>issues: {', '.join(r['issue_codes']) or 'none'}</p>")
        html.append("</section>")
    html.append("</html>")
    OUT_HTML.write_text("\n".join(html), encoding="utf-8")
    print(json.dumps({"ok": not failed, "failed": failed, "categories": len(rows), "out": str(OUT_HTML)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
