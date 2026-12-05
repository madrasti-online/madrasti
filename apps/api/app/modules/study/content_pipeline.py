"""Mandatory educational content generation / import pipeline.

Steps (must not be skipped):
1. Select objectives from skill framework (caller supplies — never invent official mappings)
2. Determine level + category
3. Generate / accept structured content
4. Validate category schema
5. Arabic linguistic review (advisory AI optional + deterministic)
6. Educational accuracy review hooks
7. Validate questions / answers / feedback
8. Assign compatible presentation template (adapt template to content)
9. Validate rendered text integrity
10. Prepare image + human recording requirements
11. Save as draft
12. Require human review before publication
"""

from __future__ import annotations

import json
from typing import Any

from app.modules.study.arabic_integrity import canonical_arabic, scrub_internal_meta
from app.modules.study.content_quality import blocks_generation, blocks_publication, check_lesson
from app.modules.study.content_schemas import (
    CATEGORY_TEMPLATES,
    preferred_template,
    resolve_category_id,
    structured_from_curriculum_act,
    validate_activity_against_category,
)
from app.modules.study.student_text import build_student_page_fields, student_facing_title


PIPELINE_STEPS = [
    "select_objectives",
    "determine_level_category",
    "generate_structured_content",
    "validate_content_schema",
    "arabic_linguistic_review",
    "educational_accuracy_review",
    "validate_questions_answers",
    "assign_compatible_template",
    "validate_text_integrity",
    "prepare_media_requirements",
    "save_draft",
    "require_human_approval",
]


def run_pipeline_on_activity(act: dict[str, Any]) -> dict[str, Any]:
    """Validate + normalize a curriculum activity through the mandatory pipeline.

    Returns {ok, steps, structured, page_fields, quality, errors}.
    Never silently truncates invalid content — returns errors for correction.
    """
    steps: list[dict[str, Any]] = []
    errors: list[str] = []

    # 1–2 objectives + category
    objectives = [canonical_arabic(str(o)) for o in (act.get("objectives_ar") or []) if str(o).strip()]
    steps.append({"step": "select_objectives", "ok": bool(objectives), "count": len(objectives)})
    if not objectives:
        errors.append("objectives_ar required — select from approved skill framework (do not invent)")

    cid = resolve_category_id(act.get("category_id") or act.get("category"))
    level = act.get("level_id")
    steps.append(
        {
            "step": "determine_level_category",
            "ok": bool(cid),
            "category_id": cid,
            "level_id": level,
        }
    )
    if not cid:
        errors.append("category_id required")

    # 3 structured content
    structured = structured_from_curriculum_act(act) if cid else None
    steps.append(
        {
            "step": "generate_structured_content",
            "ok": structured is not None,
            "has_passage": bool(act.get("passage_ar")),
            "question_count": len(act.get("questions") or []),
        }
    )

    # 4 schema
    schema_issues = validate_activity_against_category(act) if cid else []
    steps.append(
        {
            "step": "validate_content_schema",
            "ok": not any(i.get("severity") in ("critical", "high") for i in schema_issues),
            "issue_count": len(schema_issues),
            "issues": schema_issues,
        }
    )
    for iss in schema_issues:
        if iss.get("severity") in ("critical", "high"):
            errors.append(f"schema:{iss.get('code')}:{iss.get('message')}")

    # 5–6 linguistic / educational (deterministic; AI advisory separate)
    for field in ("instruction_ar", "explanation_ar", "passage_ar"):
        if act.get(field):
            act[field] = scrub_internal_meta(canonical_arabic(str(act[field])))
    steps.append({"step": "arabic_linguistic_review", "ok": True, "mode": "deterministic_scrub"})
    steps.append(
        {
            "step": "educational_accuracy_review",
            "ok": True,
            "mode": "pending_human",
            "note": "المراجعة التربوية البشرية إلزامية قبل النشر",
        }
    )

    # 7 questions
    qs = act.get("questions") or []
    q_errors = []
    for q in qs:
        if not isinstance(q, dict):
            q_errors.append("invalid_question_object")
            continue
        if not str(q.get("prompt") or "").strip():
            q_errors.append(f"empty_prompt:{q.get('id')}")
        kind = str(q.get("kind") or "")
        if kind in ("multiple_choice", "true_false") and not (
            q.get("correct_option_ids") or q.get("answer") is not None or q.get("correct") is not None
        ):
            q_errors.append(f"missing_answer:{q.get('id')}")
    steps.append(
        {
            "step": "validate_questions_answers",
            "ok": not q_errors,
            "errors": q_errors,
        }
    )
    errors.extend(q_errors)

    # 8 template — adapt template to content, never truncate content to fit
    tmpl = preferred_template(cid) if cid else "vocabulary"
    if act.get("passage_ar"):
        tmpl = "reading"
    act = {**act, "template_id": tmpl}
    steps.append({"step": "assign_compatible_template", "ok": True, "template_id": tmpl})

    # 9 build page fields + integrity
    page_fields = build_student_page_fields(act)
    page_fields["template_id"] = tmpl
    page_fields["title"] = student_facing_title(str(act.get("title_ar") or ""))
    # Preserve full educational text — never truncate to fit template
    if act.get("passage_ar"):
        page_fields["text"] = canonical_arabic(str(act["passage_ar"]))
        # Re-apply story line breaks without losing sentences
        from app.modules.study.student_text import format_story_passage

        body, display = format_story_passage(page_fields["text"], authored_display=page_fields.get("text_display"))
        page_fields["text"] = body
        page_fields["text_display"] = display
        page_fields["sentence"] = (body.split("\n", 1)[0] if body else "")[:500]

    lesson_stub = {
        "id": act.get("lesson_id"),
        "external_id": act.get("id"),
        "title": act.get("title_ar"),
        "category": cid,
        "library_meta": {"category_id": cid},
        "objectives": "\n".join(objectives),
        "content": {"pages": [page_fields]},
        "activities": [],
        "status": "draft",
        "linguistic_approved": False,
        "educational_approved": False,
    }
    # Attach questions as activity payloads for checker
    if qs:
        lesson_stub["activities"] = [
            {
                "id": "preview",
                "title": "أسئلة",
                "activity_type": str(qs[0].get("kind") or "multiple_choice"),
                "payload": {"questions": qs},
            }
        ]

    quality = check_lesson(lesson_stub, source_act=act)
    steps.append(
        {
            "step": "validate_text_integrity",
            "ok": not quality.get("publish_blocked"),
            "issue_count": quality.get("issue_count"),
            "blocking_count": quality.get("blocking_count"),
        }
    )
    blocked, reasons = blocks_publication(quality)
    if blocked:
        errors.extend(reasons)

    # 10 media requirements
    recording_jobs = act.get("recording_jobs") or []
    image_jobs = act.get("image_jobs") or []
    steps.append(
        {
            "step": "prepare_media_requirements",
            "ok": True,
            "recording_jobs": len(recording_jobs),
            "image_jobs": len(image_jobs),
            "audio_required": bool(act.get("audio_required")),
        }
    )

    # 11–12 draft + human approval
    steps.append({"step": "save_draft", "ok": not errors, "status": "draft"})
    steps.append(
        {
            "step": "require_human_approval",
            "ok": True,
            "linguistic_approved": False,
            "educational_approved": False,
            "publication_allowed": False,
        }
    )

    return {
        "ok": not errors,
        "pipeline_steps": PIPELINE_STEPS,
        "steps": steps,
        "structured": structured.model_dump() if structured else None,
        "page_fields": page_fields,
        "quality": quality,
        "errors": errors,
        "normalized_activity": act,
    }


def gate_generated_content(
    *,
    title: str,
    pages: list[dict[str, Any]],
    objectives: str | None,
    category: str | None,
    activities: list[dict[str, Any]] | None = None,
    allow_duplicate: bool = False,
    cover_url: str | None = None,
    flow: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Gate used by the AI worker before persisting a generated lesson."""
    from app.modules.study.content_integrity import (
        sync_flow_to_content,
        validate_referential_integrity,
    )

    lesson = {
        "title": title,
        "category": category,
        "objectives": objectives,
        "content": {"pages": pages, "flow": flow or []},
        "activities": activities or [],
        "status": "draft",
        "version_status": "draft",
        "current_version": 1,
        "cover_url": cover_url,
        "school_distributed": False,
        "linguistic_approved": False,
        "educational_approved": False,
    }
    lesson = sync_flow_to_content(lesson, force_rebuild=not flow)
    report = check_lesson(lesson)
    # Generation uses the stricter defect set (not publish-only)
    blocked, reasons = blocks_generation(report)
    integrity = validate_referential_integrity(lesson)
    if not integrity.get("ok"):
        blocked = True
        reasons = list(reasons) + [
            f"integrity:{i.get('code')}:{i.get('message')}" for i in (integrity.get("issues") or [])[:12]
        ]
    return {
        "ok": not blocked,
        "quality": report,
        "integrity": integrity,
        "errors": reasons,
        "allow_duplicate": allow_duplicate,
        "lesson_with_flow": lesson,
    }


def attach_pipeline_meta(library_meta: dict[str, Any], pipeline_result: dict[str, Any]) -> dict[str, Any]:
    meta = dict(library_meta or {})
    meta["content_pipeline"] = {
        "ok": pipeline_result.get("ok"),
        "errors": pipeline_result.get("errors") or [],
        "quality_issue_count": (pipeline_result.get("quality") or {}).get("issue_count"),
        "steps_ok": [
            s["step"] for s in (pipeline_result.get("steps") or []) if s.get("ok")
        ],
    }
    return meta
