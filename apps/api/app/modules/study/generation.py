"""Lesson generation schemas, prompts, cost estimates, and persistence helpers."""

from __future__ import annotations

import json
import re
import uuid
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError, field_validator

from app.core.config import settings

DEEPSEEK_INPUT_PER_1M = Decimal("0.14")
DEEPSEEK_OUTPUT_PER_1M = Decimal("0.28")
RECRAFT_IMAGE_USD = Decimal("0.04")
GROK_IMAGE_USD = Decimal("0.04")  # grok-imagine-image-2.0 low / 1k ~$0.04/image

ContentType = Literal["story", "grammar", "morphology", "vocabulary", "lesson"]
Difficulty = Literal["easy", "medium", "hard"]
Diacritics = Literal["none", "partial", "full"]
ActivityType = Literal["true_false", "fill_blanks", "drag_text", "matching", "custom"]

H5P_SAMPLE_MAP = {
    "true_false": "/h5p-content/sample-true-false",
    "fill_blanks": "/h5p-content/sample-blanks",
    "drag_text": "/h5p-content/sample-drag-text",
    "matching": "/h5p-content/sample-matching",
}


class LessonPage(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=8000)


class ActivitySpec(BaseModel):
    activity_type: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=300)
    engine: str = Field(default="custom")
    payload: dict[str, Any] = Field(default_factory=dict)
    max_score: int = Field(default=100, ge=1, le=1000)
    h5p_package_path: str | None = None


class LessonPlan(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    objectives: list[str] = Field(default_factory=list)
    outline: list[str] = Field(default_factory=list)
    image_prompts: list[str] = Field(default_factory=list)

    @field_validator("objectives", "outline", "image_prompts")
    @classmethod
    def _trim_lists(cls, v: list[str]) -> list[str]:
        return [str(x).strip() for x in v if str(x).strip()][:12]


class LessonContent(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    pages: list[LessonPage] = Field(min_length=1, max_length=20)
    objectives: str | None = None


class LessonActivities(BaseModel):
    activities: list[ActivitySpec] = Field(default_factory=list, max_length=10)


class WizardPayload(BaseModel):
    content_type: ContentType = "story"
    page_count: int = Field(default=3, ge=1, le=8)
    difficulty: Difficulty = "easy"
    diacritics: Diacritics = "partial"
    instructions: str = ""
    images_enabled: bool = True
    image_count: int = Field(default=1, ge=0, le=4)
    illustration_style: str = "قصص أطفال ملونة، أسلوب كتاب مدرسي عربي"
    character_consistency: bool = True
    character_mode: Literal["auto", "specific", "none"] = "auto"
    character_ids: list[int] = Field(default_factory=list)
    activities_enabled: bool = True
    activity_type: ActivityType = "true_false"
    activity_count: int = Field(default=1, ge=0, le=5)
    question_count: int = Field(default=3, ge=1, le=10)
    allow_duplicate: bool = False
    budget_approved: bool = False
    estimated_cost_usd: float | None = None


def estimate_chat_cost_usd(*, tokens_in: int, tokens_out: int) -> Decimal:
    cost = (Decimal(tokens_in) / Decimal(1_000_000)) * DEEPSEEK_INPUT_PER_1M
    cost += (Decimal(tokens_out) / Decimal(1_000_000)) * DEEPSEEK_OUTPUT_PER_1M
    return cost.quantize(Decimal("0.000001"))


def estimate_image_cost_usd(n: int = 1) -> Decimal:
    provider = (getattr(settings, "study_image_provider", None) or "grok").strip().lower()
    unit = GROK_IMAGE_USD if provider != "recraft" else RECRAFT_IMAGE_USD
    return (unit * Decimal(max(n, 0))).quantize(Decimal("0.000001"))


def estimate_wizard_cost(payload: WizardPayload) -> dict[str, Any]:
    # Heuristic token budgets per DeepSeek call
    plan_in, plan_out = 900, 700
    content_in, content_out = 1200 + payload.page_count * 200, 900 + payload.page_count * 350
    acts_in = acts_out = 0
    if payload.activities_enabled and payload.activity_count > 0:
        acts_in, acts_out = 1000, 800 + payload.activity_count * 200
    deepseek = (
        estimate_chat_cost_usd(tokens_in=plan_in, tokens_out=plan_out)
        + estimate_chat_cost_usd(tokens_in=content_in, tokens_out=content_out)
        + estimate_chat_cost_usd(tokens_in=acts_in, tokens_out=acts_out)
    )
    images = payload.image_count if payload.images_enabled else 0
    image_usd = estimate_image_cost_usd(images)
    total = deepseek + image_usd
    provider = (getattr(settings, "study_image_provider", None) or "grok").strip().lower()
    return {
        "currency": "USD",
        "deepseek_usd": float(deepseek),
        "image_provider": provider,
        "image_usd": float(image_usd),
        "recraft_usd": float(image_usd),  # legacy key (now active image provider)
        "total_usd": float(total),
        "images": images,
        "deepseek_calls": 2 + (1 if acts_in else 0),
        "media_workflow": [
            "generate_structured_content",
            "select_visual_templates",
            "select_game_templates",
            "identify_illustrations_vocabulary_audio",
            "search_approved_assets_reuse_first",
            "estimate_cost_budget_approval",
            "generate_only_missing",
            "link_page_level_media",
            "admin_review",
        ],
        "audio_tts": {
            "provider": "deepinfra",
            "default_model": "ResembleAI/chatterbox-multilingual",
            "arabic_tts_available": True,
            "requires_model_category_approval": True,
            "action": "search_approved_audio_then_generate_missing_via_deepinfra",
        },
        "notes": [
            "تقدير تقريبي قبل التنفيذ؛ التكلفة الفعلية تُسجَّل في سجل الاستخدام.",
            "لن يُنفَّذ التوليد بدون اعتماد الميزانية وتفعيل التوليد المدفوع.",
            "ابحث في مكتبة الوسائط المعتمدة قبل توليد أي صورة جديدة.",
            "الصوت العربي عبر DeepInfra فقط بعد اعتماد النموذج للفئة التعليمية — لا تستخدم نموذجاً غير معتمد.",
            "Deepgram للنسخ الصوتي (STT) ومقارنة الكلمات فقط — ليس تقييماً لمخارج الحروف.",
        ],
    }


def parse_json_model(model_cls: type[BaseModel], data: Any) -> BaseModel:
    try:
        return model_cls.model_validate(data)
    except ValidationError as e:
        raise RuntimeError(f"Invalid {model_cls.__name__}: {e}") from e


def _diacritics_instruction(level: Diacritics) -> str:
    if level == "none":
        return "اكتب النص بدون تشكيل."
    if level == "full":
        return "اكتب النص بتشكيل كامل مناسب للأطفال."
    return "أضف تشكيلاً جزئياً على الكلمات الصعبة فقط."


def _content_type_ar(t: ContentType) -> str:
    return {
        "story": "قصة تعليمية مصوّرة",
        "grammar": "درس نحو",
        "morphology": "درس صرف",
        "vocabulary": "درس مفردات",
        "lesson": "درس تعليمي عام",
    }.get(t, "درس تعليمي")


def plan_system_prompt(wizard: WizardPayload | None = None) -> str:
    w = wizard or WizardPayload()
    return (
        "أنت مصمم مناهج عربية لمنصة مدرستي. أعد JSON فقط بالمفاتيح: "
        "title, objectives (مصفوفة نصوص), outline (أهداف الصفحات), image_prompts (مصفوفة أوامر صور). "
        f"نوع المحتوى: {_content_type_ar(w.content_type)}. "
        f"عدد الصفحات المطلوب في outline: {w.page_count}. "
        f"الصعوبة: {w.difficulty}. {_diacritics_instruction(w.diacritics)} "
        f"أسلوب الرسوم في image_prompts: {w.illustration_style}. "
        f"عدد أوامر الصور المطلوب: {w.image_count if w.images_enabled else 0}. "
        "المحتوى عربي فصيح مناسب للأطفال."
    )


def content_system_prompt(wizard: WizardPayload | None = None, category_id: str | None = None) -> str:
    w = wizard or WizardPayload()
    from app.modules.study.content_schemas import generation_json_schema_hint
    
    base_prompt = (
        "اكتب صفحات درس عربية للأطفال. أعد JSON فقط: "
        '{"title":string,"objectives":string,"pages":[{"id":string,"text":string,'
        '"image_concept":string,"audio_script":string,"vocabulary":[string]}],'
        '"media_requirements":{"cover_concept":string,"diagrams":[string],'
        '"listening_scripts":[string],"dictation_scripts":[string]},'
        '"audio_requirements":[{"text_vocalised":string,"purpose":string,'
        '"educational_category":string,"reading_context":string,'
        '"connected_or_pausing":"connected|pausing","lesson_page_id":string,'
        '"student_recording_required":boolean}]}. '
        f"عدد الصفحات: {w.page_count}. نوع المحتوى: {_content_type_ar(w.content_type)}. "
        f"الصعوبة: {w.difficulty}. {_diacritics_instruction(w.diacritics)} "
        "كل صفحة فقرة إلى ثلاث فقرات قصيرة. بدون ماركداون. "
        "حدّد متطلبات الوسائط لكل صفحة (مفهوم الصورة ونص السرد) دون تخطيط بصري يدوي. "
        "أنتج audio_requirements بنص مشكّل كامل وغرض تعليمي (story|reading|vocab|letter|grammar|morphology|dictation|conversation). "
        "لا تولّد الصوت بنفسك — المنصة تبحث في المكتبة المعتمدة ثم DeepInfra بعد الاعتماد. "
        "لا تضع نصاً عربياً داخل أوامر الصور — النحو والألوان عبر قوالب الشرح المرئي. "
    )
    
    if category_id:
        schema_hint = generation_json_schema_hint(category_id)
        base_prompt += (
            f"\n{schema_hint}\n"
            "استخدم sections منفصلة للقواعد والأمثلة (لا تدمجها في فقرة واحدة). "
            "للقصص: استخدم story_pages مع فقرة كاملة لكل صفحة (لا تقسم عند الفاصلة). "
            "علامات الترقيم العربية فقط (ممنوع النقطة الأردية ۔)."
        )
    
    return base_prompt


def activities_system_prompt(wizard: WizardPayload | None = None) -> str:
    w = wizard or WizardPayload()
    return (
        "صمّم أنشطة تفاعلية عربية مبنية على نص الدرس الفعلي. أعد JSON فقط: "
        '{"activities":[{"activity_type":"true_false|fill_blanks|drag_text|matching|read_record|custom",'
        '"title":string,"engine":"h5p|custom","payload":object,"max_score":number}]}. '
        f"نوع النشاط المفضل: {w.activity_type}. عدد الأنشطة: {w.activity_count}. "
        f"عدد الأسئلة تقريباً: {w.question_count}. "
        "إذا كان النوع مدعوماً في H5P اجعل engine=h5p وإلا custom. "
        "يمكن إضافة نشاط read_record مع payload: "
        '{"text_vocalised":string,"reference_audio_url":string|null,"max_attempts":number,"recording_required":boolean}. '
        "payload يجب أن يحتوي أسئلة مرتبطة بنص الدرس."
    )


def build_prompt_previews(*, curriculum: dict[str, Any], wizard: WizardPayload) -> dict[str, Any]:
    base = {
        "curriculum_title": curriculum.get("title"),
        "age_band": curriculum.get("age_band"),
        "category": curriculum.get("category"),
        "objectives": curriculum.get("objectives"),
        "wizard": wizard.model_dump(),
    }
    image_preview = []
    if wizard.images_enabled and wizard.image_count > 0:
        for i in range(wizard.image_count):
            image_preview.append(
                f"{wizard.illustration_style}. مشهد {i + 1} لدرس «{curriculum.get('title') or 'عربي'}» "
                f"للفئة {curriculum.get('age_band')}. اتساق شخصية الأطفال={wizard.character_consistency}."
            )
    return {
        "deepseek_plan_system": plan_system_prompt(wizard),
        "deepseek_content_system": content_system_prompt(wizard),
        "deepseek_activities_system": activities_system_prompt(wizard) if wizard.activities_enabled else None,
        "deepseek_user_context": base,
        "recraft_image_prompts_preview": image_preview,
    }


def map_activity_to_h5p(activity_type: str) -> str | None:
    return H5P_SAMPLE_MAP.get(activity_type)


def slugify(text: str) -> str:
    s = re.sub(r"[^\w\s-]", "", text, flags=re.UNICODE).strip().lower()
    s = re.sub(r"[-\s]+", "-", s)
    return (s or "lesson")[:80]


def media_root() -> Path:
    return Path(__file__).resolve().parents[3] / "uploads" / "study"


def image_root() -> Path:
    root = media_root() / "images"
    root.mkdir(parents=True, exist_ok=True)
    return root


def public_image_url(filename: str) -> str:
    return f"{settings.api_public_url.rstrip('/')}/uploads/study/images/{filename}"


def new_image_filename(ext: str = ".png") -> str:
    return f"{uuid.uuid4().hex}{ext}"


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False)
