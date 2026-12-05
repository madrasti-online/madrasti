"""Export intro + questionnaire samples + real placement examples for Lovable design."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parents[1]
sys.path.insert(0, str(ROOT))

from app.modules.self_study.questionnaire import QUESTIONNAIRE_VERSION, SCREENS

BANK_PATH = REPO / "content" / "self-study" / "placement" / "madrasti-arabic-placement-v1.json"
OUT_PATH = REPO / "content" / "self-study" / "placement" / "lovable-assessment-pack.json"


def main() -> None:
    bank = json.loads(BANK_PATH.read_text(encoding="utf-8"))
    qs = bank["questions"]
    usable = [
        q
        for q in qs
        if q.get("type") == "single_choice" and q.get("status") != "blocked_audio_required"
    ]

    picked: list[dict] = []
    seen_skill: set[str] = set()
    for prefer_age in ("4-6", "7-9", "10-12", "13-16"):
        for q in usable:
            if q["age_band"] != prefer_age:
                continue
            if q["skill"] in seen_skill:
                continue
            picked.append(q)
            seen_skill.add(q["skill"])
    for q in usable:
        if len(picked) >= 12:
            break
        if q["id"] not in {x["id"] for x in picked}:
            picked.append(q)

    examples = []
    for q in picked[:12]:
        examples.append(
            {
                "id": q["id"],
                "age_band": q["age_band"],
                "skill": q["skill"],
                "difficulty": q["difficulty"],
                "type": q["type"],
                "prompt_ar": q["prompt_ar"],
                "options": q["options"],
                "correct_option_id": q["correct_option_id"],
                "explanation_ar": q.get("explanation_ar"),
                "status": q.get("status"),
            }
        )

    qn_pages = []
    for s in SCREENS[:5]:
        qn_pages.append(
            {
                "id": s["id"],
                "title_en": s.get("title_en"),
                "title_ar": s.get("title_ar"),
                "note_en": s.get("note_en"),
                "note_ar": s.get("note_ar"),
                "fields": s.get("fields"),
            }
        )

    # Skills screen is the best "many questions one page" example
    skills = next((s for s in SCREENS if s["id"] == "reported_skills"), None)

    out = {
        "product": "Madrasti Self Study — Free Arabic Placement Assessment",
        "note": "Draft content for design/demo. Not educationally calibrated. Listening items excluded from examples.",
        "intro": {
            "title_en": "Discover Your Child's Arabic Level",
            "title_ar": "اكتشف مستوى طفلك في اللغة العربية",
            "paragraphs_en": [
                "This assessment is specially designed for children and young learners living outside the Arab world who are learning Arabic as a second or heritage language.",
                "It helps us understand your child's abilities and educational needs to create a personalised learning journey suited to their proficiency and language environment.",
                "Madrasti Self Study is a supplementary learning programme designed to support, not replace, Arabic schools or formal educational curricula.",
                "Registration is not required for the basic result. We do not ask for the child's name, email, or full date of birth here.",
            ],
            "paragraphs_ar": [
                "صُمّم هذا التقييم خصيصاً للأطفال والناشئة المقيمين خارج الوطن العربي، ممن يتعلمون العربية كلغة ثانية أو لغة تراثية.",
                "يساعدنا التقييم على فهم قدرات طفلك واحتياجاته التعليمية، لبناء مسار تعلّم شخصي يتناسب مع مستواه وبيئته اللغوية.",
                "برنامج مدرستي للتعلّم الذاتي هو برنامج تعليمي داعم ومكمّل للتعليم المدرسي، وليس بديلاً عن المدارس العربية أو المناهج الدراسية الرسمية.",
                "لا يلزم التسجيل لعرض النتيجة الأساسية. لا نطلب اسم الطفل أو بريده أو تاريخ ميلاده الكامل هنا.",
            ],
        },
        "brand": {
            "primary_teal": "#11818F",
            "saffron": "#E5B445",
            "background": "#F4FBFC",
            "text": "#1A353F",
            "border": "#D7E6EA",
        },
        "questionnaire": {
            "version": QUESTIONNAIRE_VERSION,
            "total_screens": len(SCREENS),
            "sample_pages": qn_pages,
            "many_questions_one_page_example": skills,
        },
        "placement_examples": {
            "source_bank_id": bank.get("bank_id"),
            "full_bank_file": "content/self-study/placement/madrasti-arabic-placement-v1.json",
            "full_bank_counts": {
                "total": len(qs),
                "usable_mcq": len(usable),
                "listening_blocked_until_audio": 12,
            },
            "questions": examples,
        },
    }

    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {OUT_PATH}")
    for q in examples[:8]:
        print(f"- {q['id']} [{q['age_band']}/{q['skill']}] {q['prompt_ar']}")


if __name__ == "__main__":
    main()
