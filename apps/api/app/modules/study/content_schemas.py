"""Validated educational content schemas by category.

Generation and import must emit structured content matching these shapes —
never unstructured blobs that are split afterwards to fit a template.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

from app.modules.study.arabic_integrity import canonical_arabic, looks_incomplete_sentence

CategoryId = Literal[
    "letters",
    "grammar",
    "morphology",
    "spelling",
    "reading",
    "stories",
    "vocabulary",
    "syntax",
    "writing",
    "rhetoric",
    "literature",
    "listening",
    "assessment",
]

CATEGORY_LABELS_AR: dict[str, str] = {
    "letters": "الحروف والتأسيس",
    "grammar": "النحو والإعراب",
    "morphology": "الصرف والتصريف",
    "spelling": "الإملاء والكتابة الصحيحة",
    "reading": "القراءة وفهم المقروء",
    "stories": "القصص وتحليل النصوص",
    "vocabulary": "المفردات والمعاني",
    "syntax": "التراكيب وبناء الجمل",
    "writing": "التعبير الكتابي",
    "rhetoric": "البلاغة والأساليب",
    "literature": "الأدب والشعر والعروض",
    "listening": "الاستماع والنطق والمحادثة",
    "assessment": "المراجعة والتقييم",
}

# Compatible visual / activity templates per category (never force-fit)
CATEGORY_TEMPLATES: dict[str, dict[str, Any]] = {
    "letters": {
        "page_template": "letter",
        "preferred_activities": ["letter_order", "tracing", "flashcard", "multiple_choice", "read_record"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar"],
    },
    "grammar": {
        "page_template": "nominal",
        "preferred_activities": ["classify", "parsing", "multiple_choice", "fill_blank", "true_false"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "morphology": {
        "page_template": "morphology",
        "preferred_activities": ["conjugation", "classify", "multiple_choice", "fill_blank"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "spelling": {
        "page_template": "spelling",
        "preferred_activities": ["dictation", "fill_blank", "multiple_choice", "true_false"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "reading": {
        "page_template": "reading",
        "preferred_activities": ["multiple_choice", "true_false", "fill_blank", "read_record"],
        "required_fields": ["instruction_ar", "passage_ar", "objectives_ar", "questions"],
    },
    "stories": {
        "page_template": "reading",
        "preferred_activities": ["story_order", "multiple_choice", "true_false", "read_record"],
        "required_fields": ["instruction_ar", "passage_ar", "objectives_ar", "questions"],
    },
    "vocabulary": {
        "page_template": "vocabulary",
        "preferred_activities": ["matching", "memory", "flashcard", "multiple_choice", "fill_blank"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "syntax": {
        "page_template": "nominal",
        "preferred_activities": ["sentence_order", "classify", "fill_blank", "multiple_choice"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "writing": {
        "page_template": "vocabulary",
        "preferred_activities": ["teacher_review", "sentence_order", "fill_blank"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "rhetoric": {
        "page_template": "comparison",
        "preferred_activities": ["classify", "multiple_choice", "true_false", "teacher_review"],
        "required_fields": ["instruction_ar", "explanation_ar", "objectives_ar", "questions"],
    },
    "literature": {
        "page_template": "reading",
        "preferred_activities": ["multiple_choice", "teacher_review", "read_record", "true_false"],
        # Body may live in explanation_ar when passage_ar is empty (authored batch pattern)
        "required_fields": ["instruction_ar", "objectives_ar", "questions"],
    },
    "listening": {
        "page_template": "reading",
        "preferred_activities": ["read_record", "dictation", "multiple_choice", "true_false"],
        "required_fields": ["instruction_ar", "objectives_ar", "questions"],
    },
    "assessment": {
        "page_template": "vocabulary",
        "preferred_activities": ["assessment", "multiple_choice", "true_false", "fill_blank"],
        "required_fields": ["instruction_ar", "objectives_ar", "questions"],
    },
}

CATEGORY_ALIASES: dict[str, str] = {
    "القصص وفهم المقروء": "stories",
    "النحو والإعراب": "grammar",
    "النحو": "grammar",
    "الصرف": "morphology",
    "المفردات": "vocabulary",
    "الحروف والكتابة": "letters",
    "الإملاء": "spelling",
    "التعبير والبلاغة": "rhetoric",
    "الاستماع والمحادثة": "listening",
    "الألعاب والمراجعة": "assessment",
}


def resolve_category_id(raw: str | None, *, library_meta: dict | None = None) -> str | None:
    if library_meta and library_meta.get("category_id"):
        cid = str(library_meta["category_id"]).strip()
        if cid in CATEGORY_TEMPLATES:
            return cid
    t = (raw or "").strip()
    if t in CATEGORY_TEMPLATES:
        return t
    if t in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[t]
    for cid, label in CATEGORY_LABELS_AR.items():
        if t == label or label in t or t in label:
            return cid
    return None


class TeachingSection(BaseModel):
    """Structured educational section — never a free-form mash."""

    kind: Literal["rule", "definition", "example", "note", "objective", "instruction"] = "note"
    label: str = ""
    text: str = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def _canon(cls, v: str) -> str:
        return canonical_arabic(v)


class StoryPage(BaseModel):
    """One story scene / paragraph — template adapts; content is not truncated."""

    id: str
    paragraph_ar: str = Field(min_length=1)
    illustration_concept: str | None = None
    audio_script_ar: str | None = None

    @field_validator("paragraph_ar", "audio_script_ar")
    @classmethod
    def _canon_opt(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return canonical_arabic(v)


class QuestionSpec(BaseModel):
    id: str
    kind: str
    prompt: str = Field(min_length=1)
    feedback: str = ""
    options: list[dict[str, Any]] = Field(default_factory=list)
    correct_option_ids: list[str] = Field(default_factory=list)
    answer: Any = None
    rubric: Any = None  # teacher_review / open-ended (string or criteria list)
    groups: list[dict[str, Any]] | None = None

    @field_validator("prompt", "feedback")
    @classmethod
    def _canon_opt(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return canonical_arabic(v)


class StructuredLessonContent(BaseModel):
    """Canonical structured lesson emitted by generation / import."""

    category_id: CategoryId
    title_ar: str = Field(min_length=1)
    level_id: str | None = None
    objectives_ar: list[str] = Field(min_length=1)
    prerequisite_skills_ar: list[str] = Field(default_factory=list)
    instruction_ar: str = Field(min_length=1)
    explanation_ar: str | None = None
    passage_ar: str | None = None
    sections: list[TeachingSection] = Field(default_factory=list)
    story_pages: list[StoryPage] = Field(default_factory=list)
    questions: list[QuestionSpec] = Field(default_factory=list)
    recording_script_ar: str | None = None
    template_id: str | None = None

    @field_validator(
        "title_ar",
        "instruction_ar",
        "explanation_ar",
        "passage_ar",
        "recording_script_ar",
    )
    @classmethod
    def _canon_opt(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return canonical_arabic(v)

    @field_validator("objectives_ar", "prerequisite_skills_ar")
    @classmethod
    def _canon_list(cls, v: list[str]) -> list[str]:
        return [canonical_arabic(x) for x in v if canonical_arabic(x)]


def preferred_template(category_id: str) -> str:
    meta = CATEGORY_TEMPLATES.get(category_id) or {}
    return str(meta.get("page_template") or "vocabulary")


def validate_activity_against_category(act: dict[str, Any]) -> list[dict[str, Any]]:
    """Deterministic schema checks for a curriculum activity dict."""
    issues: list[dict[str, Any]] = []
    cid = resolve_category_id(
        act.get("category_id") or act.get("category"),
        library_meta=act.get("library_meta") if isinstance(act.get("library_meta"), dict) else None,
    )
    if not cid:
        issues.append(
            {
                "code": "unknown_category",
                "severity": "high",
                "message": "فئة تعليمية غير معروفة",
                "field": "category_id",
            }
        )
        return issues

    meta = CATEGORY_TEMPLATES[cid]
    for field in meta["required_fields"]:
        val = act.get(field)
        empty = val is None or val == "" or val == []
        if empty:
            issues.append(
                {
                    "code": "missing_required_field",
                    "severity": "high",
                    "message": f"الحقل المطلوب ناقص: {field}",
                    "field": field,
                    "category_id": cid,
                }
            )
    # Literature/reading body: require passage_ar OR non-empty explanation_ar
    if cid == "literature":
        if not (act.get("passage_ar") or act.get("explanation_ar")):
            issues.append(
                {
                    "code": "missing_required_field",
                    "severity": "high",
                    "message": "الحقل المطلوب ناقص: passage_ar أو explanation_ar",
                    "field": "passage_ar|explanation_ar",
                    "category_id": cid,
                }
            )

    # Passage categories need readable body text (passage_ar, else explanation for literature)
    if cid in ("stories", "reading", "literature"):
        passage = canonical_arabic(str(act.get("passage_ar") or ""))
        expl = canonical_arabic(str(act.get("explanation_ar") or ""))
        body = passage or (expl if cid == "literature" else "")
        if not body:
            issues.append(
                {
                    "code": "missing_passage",
                    "severity": "high",
                    "message": "نص القراءة/القصة مطلوب في passage_ar (أو explanation_ar للأدب)",
                    "field": "passage_ar",
                    "category_id": cid,
                }
            )
        elif looks_incomplete_sentence(body.split("\n")[-1]):
            issues.append(
                {
                    "code": "incomplete_passage_sentence",
                    "severity": "medium",
                    "message": "جملة أخيرة في النص تبدو ناقصة",
                    "field": "passage_ar" if passage else "explanation_ar",
                    "category_id": cid,
                }
            )

    # Open-ended must keep rubric / teacher_review — do not force MCQ
    for q in act.get("questions") or []:
        if not isinstance(q, dict):
            continue
        kind = str(q.get("kind") or "")
        if kind in ("teacher_review", "open_ended", "essay"):
            if not (q.get("rubric") or q.get("feedback") or q.get("assessment_criteria")):
                issues.append(
                    {
                        "code": "open_ended_missing_rubric",
                        "severity": "medium",
                        "message": "سؤال مفتوح بلا معايير تقييم للمعلم",
                        "field": f"questions.{q.get('id')}",
                        "category_id": cid,
                    }
                )

    # Template compatibility: if authored template conflicts, flag (do not rewrite content)
    authored = str(act.get("template_id") or act.get("page_template") or "").strip()
    preferred = preferred_template(cid)
    if authored and authored not in (preferred, "reading", "vocabulary", "comparison", "nominal", "morphology", "letter", "spelling", "parsing"):
        issues.append(
            {
                "code": "unknown_template",
                "severity": "low",
                "message": f"قالب غير معروف: {authored}",
                "field": "template_id",
                "category_id": cid,
                "suggested": preferred,
            }
        )

    return issues


def structured_from_curriculum_act(act: dict[str, Any]) -> StructuredLessonContent | None:
    """Best-effort wrap of a batch activity into StructuredLessonContent."""
    cid = resolve_category_id(act.get("category_id"))
    if not cid:
        return None
    sections: list[TeachingSection] = []
    expl = act.get("explanation_ar")
    if expl:
        sections.append(TeachingSection(kind="rule", label="الشرح", text=str(expl)))
    story_pages: list[StoryPage] = []
    passage = act.get("passage_ar")
    if passage and cid in ("stories", "reading", "literature"):
        # Prefer authored scene splits if present
        scenes = act.get("story_pages") or act.get("scenes") or []
        if isinstance(scenes, list) and scenes:
            for i, sc in enumerate(scenes):
                if isinstance(sc, dict):
                    story_pages.append(
                        StoryPage(
                            id=str(sc.get("id") or f"p{i+1}"),
                            paragraph_ar=str(sc.get("paragraph_ar") or sc.get("text") or ""),
                            illustration_concept=sc.get("illustration_concept"),
                            audio_script_ar=sc.get("audio_script_ar"),
                        )
                    )
        elif cid == "stories":
            # Stories only: one scene per sentence-ending boundary — never comma-split
            from app.modules.study.arabic_integrity import sentence_fragments

            parts = sentence_fragments(str(passage))
            if len(parts) <= 1:
                story_pages.append(StoryPage(id="p1", paragraph_ar=str(passage)))
            else:
                for i, para in enumerate(parts):
                    story_pages.append(StoryPage(id=f"p{i+1}", paragraph_ar=para))
        else:
            # Reading / literature: keep as one passage page (step_lines applied later)
            story_pages.append(StoryPage(id="p1", paragraph_ar=str(passage)))

    questions = []
    for q in act.get("questions") or []:
        if isinstance(q, dict) and q.get("id") and q.get("prompt"):
            try:
                questions.append(QuestionSpec.model_validate(q))
            except Exception:
                # Keep pipeline resilient — invalid question shapes are reported by quality checker
                continue

    return StructuredLessonContent(
        category_id=cid,  # type: ignore[arg-type]
        title_ar=str(act.get("title_ar") or ""),
        level_id=act.get("level_id"),
        objectives_ar=[str(o) for o in (act.get("objectives_ar") or []) if str(o).strip()],
        prerequisite_skills_ar=[str(o) for o in (act.get("prerequisite_skills_ar") or []) if str(o).strip()],
        instruction_ar=str(act.get("instruction_ar") or ""),
        explanation_ar=str(expl) if expl else None,
        passage_ar=str(passage) if passage else None,
        sections=sections,
        story_pages=story_pages,
        questions=questions,
        # Never fall back to instruction_ar — that is a command line, not narrated text.
        recording_script_ar=act.get("recording_script_ar") or passage or expl or None,
        template_id=preferred_template(cid),
    )


def generation_json_schema_hint(category_id: str) -> str:
    """Prompt fragment: force structured JSON for the category (no post-hoc splitting)."""
    meta = CATEGORY_TEMPLATES.get(category_id) or CATEGORY_TEMPLATES["vocabulary"]
    fields = ", ".join(meta["required_fields"])
    tmpl = meta["page_template"]
    acts = ", ".join(meta["preferred_activities"][:5])
    base = (
        "أعد JSON منظّماً فقط بالمفاتيح: "
        "title_ar, category_id, level_id, objectives_ar[], prerequisite_skills_ar[], "
        "instruction_ar, explanation_ar, passage_ar|null, "
        "sections[{kind,label,text}], story_pages[{id,paragraph_ar,illustration_concept,audio_script_ar}], "
        "questions[{id,kind,prompt,feedback,options,correct_option_ids,rubric}], "
        "recording_script_ar, template_id. "
        f"category_id={category_id}. template_id المفضّل={tmpl}. "
        f"الحقول الإلزامية: {fields}. أنواع أسئلة مناسبة: {acts}. "
        "لا تدمج القواعد والأمثلة في فقرة واحدة — ضع كل قاعدة/تعريف/مثال في sections. "
        "للقصص: فقرة كاملة في كل story_pages[].paragraph_ar دون قطع عند الفاصلة. "
        "الأسئلة المفتوحة kind=teacher_review مع rubric. "
        "لا تولّد نصاً غير منظم ثم تقسمه لاحقاً. "
        "علامات الترقيم العربية فقط: ، ؛ ؟ . : ! — ممنوع ۔"
    )
    return base
