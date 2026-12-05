"""Permanent reusable educational activity template registry."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyActivityTemplate

# Seed template_id → Madrasti activity_type / renderer key
TEMPLATE_TYPE_MAP: dict[str, str] = {
    "true_false": "true_false",
    "multiple_choice": "multiple_choice",
    "fill_blank": "fill_blanks",
    "image_match": "image_match",
    "word_match": "matching",
    "memory": "memory",
    "letter_order": "letter_order",
    "sentence_order": "sentence_order",
    "story_order": "story_sequence",
    "classify": "classify",
    "parsing": "parsing",
    "conjugation": "conjugation",
    "dictation": "dictation",
    "hotspot": "hotspot",
    "flashcard": "flashcard",
    "tracing": "tracing",
    "pronunciation": "pronunciation",
    "read_record": "read_record",
    "teacher_review": "teacher_review",
    "dialogue": "dialogue",
    "interactive_video": "interactive_video",
    "assessment": "assessment",
}

TEMPLATE_META: dict[str, dict[str, Any]] = {
    "true_false": {
        "title_ar": "صح أو خطأ",
        "category": "المراجعة والتقييم",
        "description_ar": "أسئلة صح/خطأ مع تغذية راجعة تعليمية.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_question", "points": 1},
        "completion": {"require_all_answered": True},
        "feedback": {"show_explanation": True},
    },
    "multiple_choice": {
        "title_ar": "اختيار الإجابة الصحيحة",
        "category": "المراجعة والتقييم",
        "description_ar": "اختيار من متعدد مع إجابة صحيحة واحدة أو أكثر.",
        "grading": "automatic",
        "media": {"image": "optional"},
        "scoring": {"type": "per_question", "points": 1},
        "completion": {"require_all_answered": True},
        "feedback": {"show_explanation": True},
    },
    "fill_blank": {
        "title_ar": "أكمل الفراغ",
        "category": "القراءة",
        "description_ar": "إكمال جملة بفراغات من خيارات أو كتابة.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_blank", "points": 1},
        "completion": {"require_all_blanks": True},
        "feedback": {"show_correct_answer": True},
    },
    "image_match": {
        "title_ar": "توصيل الكلمات بالصور",
        "category": "المفردات",
        "description_ar": "مطابقة كلمة عربية بصورة تعليمية.",
        "grading": "automatic",
        "media": {"image": "required"},
        "scoring": {"type": "per_pair", "points": 1},
        "completion": {"require_all_pairs": True},
        "feedback": {"celebrate_complete": True},
    },
    "word_match": {
        "title_ar": "توصيل الكلمات",
        "category": "المفردات",
        "description_ar": "مطابقة كلمة بكلمة (مترادف/ضد/معنى).",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_pair", "points": 1},
        "completion": {"require_all_pairs": True},
        "feedback": {"celebrate_complete": True},
    },
    "memory": {
        "title_ar": "لعبة الذاكرة",
        "category": "المفردات",
        "description_ar": "بطاقات ذاكرة كلمة/صورة.",
        "grading": "automatic",
        "media": {"image": "optional"},
        "scoring": {"type": "per_pair", "points": 1},
        "completion": {"require_all_pairs": True},
        "feedback": {"celebrate_complete": True},
    },
    "letter_order": {
        "title_ar": "ترتيب الحروف",
        "category": "الحروف العربية",
        "description_ar": "ترتيب حروف كلمة عربية.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "binary", "points": 1},
        "completion": {"exact_order": True},
        "feedback": {"show_target_word": True},
    },
    "sentence_order": {
        "title_ar": "ترتيب الكلمات والجمل",
        "category": "التعبير",
        "description_ar": "ترتيب كلمات لتكوين جملة مفيدة.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "binary", "points": 1},
        "completion": {"exact_order": True},
        "feedback": {"show_correct_sentence": True},
    },
    "story_order": {
        "title_ar": "ترتيب أحداث القصة",
        "category": "القصص وفهم المقروء",
        "description_ar": "ترتيب أحداث قصة مصوّرة أو نصية.",
        "grading": "automatic",
        "media": {"image": "optional"},
        "scoring": {"type": "per_item", "points": 1},
        "completion": {"exact_order": True},
        "feedback": {"celebrate_complete": True},
    },
    "classify": {
        "title_ar": "السحب والإفلات",
        "category": "النحو",
        "description_ar": "تصنيف عناصر في مجموعات (اسم/فعل…).",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_item", "points": 1},
        "completion": {"require_all_items": True},
        "feedback": {"show_group_labels": True},
    },
    "parsing": {
        "title_ar": "الإعراب التفاعلي",
        "category": "الإعراب",
        "description_ar": "تحديد الوظيفة النحوية والحالة وعلامة الإعراب.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_field", "points": 1},
        "completion": {"require_all_words": True},
        "feedback": {"structured_explanation": True},
    },
    "conjugation": {
        "title_ar": "تصريف الأفعال",
        "category": "الصرف",
        "description_ar": "تصريف فعل مع الضمائر والأزمنة.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_item", "points": 1},
        "completion": {"require_all_forms": True},
        "feedback": {"show_correct_form": True},
    },
    "dictation": {
        "title_ar": "الاستماع والإملاء",
        "category": "الإملاء",
        "description_ar": "استماع ثم كتابة. يحتاج صوت عربي معتمد.",
        "grading": "automatic",
        "media": {"audio": "required"},
        "scoring": {"type": "exact_or_normalized", "points": 1},
        "completion": {"require_answer": True},
        "feedback": {"preserve_spelling_differences": True},
        "requirements": ["reviewed_arabic_audio"],
        "status": "disabled",
    },
    "hotspot": {
        "title_ar": "اكتشف الصورة",
        "category": "القصص وفهم المقروء",
        "description_ar": "النقر على منطقة صحيحة داخل صورة.",
        "grading": "automatic",
        "media": {"image": "required"},
        "scoring": {"type": "binary", "points": 1},
        "completion": {"hit_region": True},
        "feedback": {"highlight_region_after": True},
    },
    "flashcard": {
        "title_ar": "البطاقات التعليمية",
        "category": "المفردات",
        "description_ar": "بطاقات مفردات للعرض والاستماع (إكمال).",
        "grading": "completion",
        "media": {"image": "optional", "audio": "optional"},
        "scoring": {"type": "completion"},
        "completion": {"view_all_cards": True},
        "feedback": {"positive_only": True},
    },
    "tracing": {
        "title_ar": "تتبع الحروف",
        "category": "الكتابة",
        "description_ar": "تتبع حرف عربي على لوحة رسم. تقييم يدوي.",
        "grading": "manual",
        "media": {"canvas": "required"},
        "scoring": {"type": "manual"},
        "completion": {"stroke_attempt": True},
        "feedback": {"teacher_review": True},
        "requirements": ["drawing_canvas"],
    },
    "pronunciation": {
        "title_ar": "تدريب النطق",
        "category": "النطق",
        "description_ar": "تسجيل صوت الطالب ومقارنة نصية عبر STT — ليست تقييماً صوتياً فنياً.",
        "grading": "manual",
        "media": {"audio": "optional", "microphone": "required"},
        "scoring": {"type": "word_match_only"},
        "completion": {"recording_submitted": True},
        "feedback": {"word_diff_no_phonetic_score": True},
        "requirements": ["reviewed_arabic_audio", "microphone", "consent"],
        "status": "disabled",
    },
    "read_record": {
        "title_ar": "اقرأ وسجّل صوتك",
        "category": "القراءة",
        "description_ar": "استماع للصوت المعتمد ثم تسجيل قراءة الطالب ومقارنة الكلمات عبر Deepgram — دون درجات مخارج أو تشكيل.",
        "grading": "hybrid",
        "media": {"audio": "required", "image": "optional", "microphone": "required"},
        "scoring": {"type": "word_match_only", "label": "تطابق الكلمات المقروءة"},
        "completion": {"recording_submitted": True, "max_attempts_configurable": True},
        "feedback": {
            "word_diff_no_phonetic_score": True,
            "messages": [
                "أحسنت!",
                "حاول مرة أخرى.",
                "استمع إلى الكلمة ثم أعد قراءتها.",
                "لم يتم التعرّف على هذه الكلمة بوضوح.",
                "استمع إلى تسجيلك وقارنه بالصوت الصحيح.",
            ],
        },
        "requirements": ["approved_library_audio", "microphone", "consent"],
        "teacher_review": {
            "articulation": True,
            "diacritics": True,
            "grammatical_endings": True,
            "separate_from_word_match": True,
        },
        "status": "active",
    },
    "dialogue": {
        "title_ar": "المحادثة التفاعلية",
        "category": "المحادثة",
        "description_ar": "اختيار الرد المناسب في محادثة.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_turn", "points": 1},
        "completion": {"require_response": True},
        "feedback": {"show_explanation": True},
    },
    "interactive_video": {
        "title_ar": "الفيديو التفاعلي",
        "category": "الاستماع",
        "description_ar": "أسئلة عند نقاط زمنية في فيديو معتمد.",
        "grading": "automatic",
        "media": {"video": "required"},
        "scoring": {"type": "per_cue", "points": 1},
        "completion": {"answer_cues": True},
        "feedback": {"show_explanation": True},
        "requirements": ["reviewed_video"],
        "status": "disabled",
    },
    "assessment": {
        "title_ar": "الاختبار النهائي",
        "category": "المراجعة والتقييم",
        "description_ar": "مجموعة أسئلة ختامية مرتبطة بالدرس.",
        "grading": "automatic",
        "media": {},
        "scoring": {"type": "per_question", "points": 1},
        "completion": {"require_all_answered": True},
        "feedback": {"summary_score": True},
    },
    "teacher_review": {
        "title_ar": "إجابة مفتوحة — مراجعة المعلّم",
        "category": "التعبير",
        "description_ar": "إجابة حرة تُصحَّح بمعايير بشرية (ليست اختياراً من متعدد).",
        "grading": "manual",
        "media": {},
        "scoring": {"type": "rubric_manual"},
        "completion": {"response_submitted": True},
        "feedback": {"teacher_review": True, "model_answer_illustrative": True},
        "status": "active",
    },
}

AGE_BANDS_DEFAULT = ["4-6", "7-9", "10-12", "13-16"]


def _dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False)


def template_to_dict(row: StudyActivityTemplate) -> dict[str, Any]:
    def loads(raw: str | None) -> Any:
        if not raw:
            return None
        try:
            return json.loads(raw)
        except Exception:
            return raw

    return {
        "id": row.id,
        "template_uid": row.template_uid,
        "title_ar": row.title_ar,
        "category": row.category,
        "description_ar": row.description_ar,
        "age_bands": loads(row.age_bands_json) or AGE_BANDS_DEFAULT,
        "engine": row.engine,
        "activity_type": row.activity_type,
        "data_schema": loads(row.data_schema_json),
        "config_fields": loads(row.config_fields_json),
        "media": loads(row.media_json) or {},
        "interaction_rules": loads(row.interaction_rules_json),
        "scoring_rules": loads(row.scoring_rules_json),
        "completion_requirements": loads(row.completion_rules_json),
        "feedback_behaviour": loads(row.feedback_rules_json),
        "example_payload": loads(row.example_payload_json),
        "preview_url": row.preview_url,
        "requirements": loads(row.requirements_json) or [],
        "grading": row.grading,
        "version": row.version,
        "status": row.status,
        "locale": row.locale,
        "direction": row.direction,
        "meta": loads(row.meta_json),
    }


async def ensure_templates_seeded(
    db: AsyncSession,
    examples: list[dict[str, Any]] | None = None,
) -> dict[str, int]:
    """Upsert the 20 permanent templates. Idempotent by template_uid."""
    created = updated = 0
    by_id = {str(t.get("id")): t for t in (examples or [])}
    for uid, meta in TEMPLATE_META.items():
        activity_type = TEMPLATE_TYPE_MAP.get(uid, uid)
        example = by_id.get(uid, {}).get("example")
        existing = (
            await db.execute(select(StudyActivityTemplate).where(StudyActivityTemplate.template_uid == uid))
        ).scalar_one_or_none()
        status = str(meta.get("status") or "active")
        fields = dict(
            title_ar=meta["title_ar"],
            category=meta["category"],
            description_ar=meta.get("description_ar"),
            age_bands_json=_dumps(AGE_BANDS_DEFAULT),
            engine="custom",
            activity_type=activity_type,
            media_json=_dumps(meta.get("media") or {}),
            scoring_rules_json=_dumps(meta.get("scoring") or {}),
            completion_rules_json=_dumps(meta.get("completion") or {}),
            feedback_rules_json=_dumps(meta.get("feedback") or {}),
            example_payload_json=_dumps(example) if example is not None else None,
            requirements_json=_dumps(meta.get("requirements") or []),
            grading=str(meta.get("grading") or "automatic"),
            version=int(by_id.get(uid, {}).get("version") or 1),
            status=status,
            locale="ar",
            direction="rtl",
            meta_json=_dumps({"seed_id": uid, "source": "madrasti-reference-v1"}),
        )
        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(StudyActivityTemplate(template_uid=uid, **fields))
            created += 1
    await db.flush()
    return {"created": created, "updated": updated, "total": len(TEMPLATE_META)}


async def list_templates(
    db: AsyncSession,
    *,
    status: str | None = None,
    category: str | None = None,
) -> list[dict[str, Any]]:
    q = select(StudyActivityTemplate).order_by(StudyActivityTemplate.id.asc())
    if status:
        q = q.where(StudyActivityTemplate.status == status)
    if category:
        q = q.where(StudyActivityTemplate.category == category)
    rows = (await db.execute(q)).scalars().all()
    return [template_to_dict(r) for r in rows]


async def get_template(db: AsyncSession, template_uid: str) -> StudyActivityTemplate | None:
    return (
        await db.execute(select(StudyActivityTemplate).where(StudyActivityTemplate.template_uid == template_uid))
    ).scalar_one_or_none()
