"""Idempotent import of Madrasti Curriculum Pilot batch-001 (Run 01 only).

Exchange JSON is NOT the DB schema — this adapter maps MAD-AR drafts onto
existing StudyLesson / StudyActivity / flow models without publishing.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.content_integrity import validate_referential_integrity
from app.modules.study.lesson_flow import build_default_flow
from app.modules.study.template_registry import ensure_templates_seeded

PACK_ROOT_CANDIDATES = [
    # .../apps/api/app/modules/study/this.py → parents[5] = repo root
    Path(__file__).resolve().parents[5] / "content" / "madrasti-curriculum-pilot",
    Path(__file__).resolve().parents[4] / "content" / "madrasti-curriculum-pilot",
    Path.cwd() / "content" / "madrasti-curriculum-pilot",
    Path.cwd().parent / "content" / "madrasti-curriculum-pilot",
]

CATEGORY_LABELS = {
    "letters": "الحروف والكتابة",
    "grammar": "النحو والإعراب",
    "morphology": "الصرف",
    "spelling": "الإملاء",
    "reading": "القصص وفهم المقروء",
    "stories": "القصص وفهم المقروء",
    "vocabulary": "المفردات",
    "syntax": "التعبير والبلاغة",
    "writing": "التعبير والبلاغة",
    "rhetoric": "التعبير والبلاغة",
    "literature": "التعبير والبلاغة",
    "listening": "الاستماع والمحادثة",
    "assessment": "المراجعة والتقييم",
}

LEVEL_TO_AGE = {
    "L1": "4-6",
    "L2": "4-6",
    "L3": "7-9",
    "L4": "10-12",
    "L5": "13-16",
    "L6": "13-16",
}

KIND_TO_TYPE = {
    "multiple_choice": "multiple_choice",
    "fill_blank": "fill_blanks",
    "word_match": "matching",
    "letter_order": "letter_order",
    "sentence_order": "sentence_order",
    "story_order": "story_sequence",
    "classify": "classify",
    "parsing": "parsing",
    "tracing": "tracing",
    "read_record": "read_record",
    "teacher_review": "teacher_review",
}


# Production delivery limit (was 50). Catalog batches may now arrive as several partial
# deliveries (e.g. batch 6 part 01 = MAD-AR-0251..0270). Original catalog IDs and the
# original ``batch`` number are preserved; only the per-delivery size check changes.
MAX_LESSONS_PER_DELIVERY = 20
LEGACY_FULL_BATCHES = frozenset({1, 2, 3, 4, 5})
_MAD_ID_RE = re.compile(r"^MAD-AR-\d{4}$")


def validate_delivery_shape(batch: dict[str, Any], *, batch_num: int, partial: bool) -> list[str]:
    """Return structural problems for a delivery file (empty list = OK). Never edits content."""
    problems: list[str] = []
    acts = batch.get("activities") or []
    if int(batch.get("batch") or 0) != int(batch_num):
        problems.append(f"batch_mismatch: file says {batch.get('batch')}, expected {batch_num}")
    if partial or batch_num not in LEGACY_FULL_BATCHES:
        if not (1 <= len(acts) <= MAX_LESSONS_PER_DELIVERY):
            problems.append(
                f"delivery_size: {len(acts)} lessons; allowed 1..{MAX_LESSONS_PER_DELIVERY} per delivery"
            )
    elif len(acts) != 50:
        problems.append(f"legacy_batch_size: expected 50 activities, found {len(acts)}")
    ids = [str(a.get("id") or "") for a in acts if isinstance(a, dict)]
    if len(set(ids)) != len(ids):
        problems.append("duplicate_activity_ids")
    for a in acts:
        mad_id = str(a.get("id") or "")
        if not _MAD_ID_RE.match(mad_id):
            problems.append(f"bad_catalog_id: {mad_id!r}")
        if int(a.get("batch") or 0) != int(batch_num):
            problems.append(f"activity_batch_mismatch: {mad_id} batch={a.get('batch')}")
    return problems


def resolve_pack_root() -> Path:
    for p in PACK_ROOT_CANDIDATES:
        if (p / "batches" / "batch-001.json").is_file() or (p / "exercise-catalog.json").is_file():
            return p
    raise FileNotFoundError(
        "madrasti-curriculum-pilot package not found under content/; expected batches/batch-001.json"
    )


def batch_file_path(root: Path, batch_num: int) -> Path:
    return root / "batches" / f"batch-{int(batch_num):03d}.json"


def _slug(mad_id: str) -> str:
    return f"mad-ar-{mad_id.replace('MAD-AR-', '').lower()}-v1"


def _interaction_type(hints: list[str] | None, content_type: str | None) -> str:
    hints = hints or []
    if "read_record" in hints or content_type == "speaking":
        return "speaking"
    if content_type == "listening" or "dictation" in hints:
        return "listening"
    if "tracing" in hints or content_type == "writing":
        return "writing"
    if "teacher_review" in hints:
        return "open_response"
    if any(h in hints for h in ("letter_order", "sentence_order", "story_order", "classify", "word_match")):
        return "interactive"
    return "practice"


def build_library_meta(act: dict[str, Any], *, skills_by_id: dict[str, Any]) -> dict[str, Any]:
    skill_id = act.get("skill_id")
    skill = skills_by_id.get(str(skill_id or ""), {}) if skill_id else {}
    primary = {
        "id": skill_id,
        "title_ar": skill.get("title_ar") or act.get("unit_ar"),
    }
    # Secondary skills: explicit field if present; else empty (do not invent)
    secondary_raw = act.get("secondary_skill_ids") or act.get("secondary_skills") or []
    secondary: list[dict[str, Any]] = []
    for sid in secondary_raw:
        if isinstance(sid, dict):
            secondary.append(sid)
        else:
            s = skills_by_id.get(str(sid), {})
            secondary.append({"id": sid, "title_ar": s.get("title_ar")})

    topics = list(act.get("theme_tags_ar") or [])
    return {
        "external_id": act["id"],
        "revision": int(act.get("revision") or 1),
        "batch": int(act.get("batch") or 1),
        "category_id": act.get("category_id"),
        "category_label_ar": CATEGORY_LABELS.get(str(act.get("category_id") or ""), act.get("category_id")),
        "unit_ar": act.get("unit_ar"),
        "topic": topics[0] if topics else act.get("unit_ar"),
        "topics": topics,
        "level_id": act.get("level_id"),
        "age_min": act.get("age_min"),
        "age_max": act.get("age_max"),
        "age_is_advisory": bool(act.get("age_is_advisory", True)),
        "primary_skill": primary,
        "secondary_skills": secondary,
        "objectives_ar": list(act.get("objectives_ar") or []),
        "prerequisite_skills_ar": list(act.get("prerequisite_skills_ar") or []),
        "difficulty": act.get("difficulty"),
        "content_type": act.get("content_type"),
        "interaction_type": _interaction_type(act.get("template_hints"), act.get("content_type")),
        "curriculum_reference": {
            "mapping_status": act.get("mapping_status"),
            "source_context": act.get("source_context") or [],
            "source_evidence": act.get("source_evidence"),
            "source_mapping_note": act.get("source_mapping_note"),
            "grade_mappings_unverified": act.get("grade_mappings") or [],
            "curriculum_review_required_before_publication": bool(
                act.get("curriculum_review_required_before_publication", True)
            ),
        },
        "estimated_minutes": act.get("estimated_minutes"),
        "audio_required": bool(act.get("audio_required")),
        "audio_availability": "required"
        if act.get("audio_required")
        else ("optional" if act.get("recording_jobs") else "none"),
        "keywords_ar": list(act.get("keywords_ar") or []),
        "learner_profile": act.get("learner_profile"),
        "review_gates": act.get("review_gates") or {},
        "publication_allowed": bool(act.get("publication_allowed")),
        "recording_jobs": act.get("recording_jobs") or [],
        "image_jobs": act.get("image_jobs") or [],
        "instruction_ar": act.get("instruction_ar"),
        "explanation_ar": act.get("explanation_ar"),
        "passage_ar": act.get("passage_ar"),
        "text_display": act.get("text_display") or "paragraph",
        "recording_text_preparation": act.get("recording_text_preparation") or [],
    }


def question_to_payload(q: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    kind = str(q.get("kind") or "")
    activity_type = KIND_TO_TYPE.get(kind)
    if not activity_type:
        raise ValueError(f"Unsupported question kind: {kind}")

    feedback = q.get("feedback") or ""
    if kind == "multiple_choice":
        options = q.get("options") or []
        correct_ids = set(q.get("correct_option_ids") or [])
        answer_index = 0
        texts: list[str] = []
        for i, opt in enumerate(options):
            if isinstance(opt, dict):
                texts.append(str(opt.get("text") or ""))
                if opt.get("id") in correct_ids:
                    answer_index = i
            else:
                texts.append(str(opt))
        block: dict[str, Any] = {
            "id": q.get("id"),
            "prompt": q.get("prompt"),
            "options": texts,
            "answer_index": answer_index,
            "correct_option_ids": list(correct_ids),
            "explanation": feedback,
        }
        mc_payload: dict[str, Any] = {
            "questions": [block],
            "exchange_kind": kind,
            "grading": q.get("grading") or "automatic",
        }
        audio_job_id = str(q.get("audio_job_id") or "").strip()
        if audio_job_id:
            # Audio-dependent question: keep the link to its human recording job and flag it so the
            # player holds the question back until an approved recording exists.
            block["audio_job_id"] = audio_job_id
            block["audio_required"] = True
            mc_payload["audio_job_id"] = audio_job_id
            mc_payload["audio_required"] = True
        return activity_type, mc_payload

    if kind == "fill_blank":
        accepted = [
            str(x).strip()
            for x in (q.get("accepted_answers") or q.get("answers") or [])
            if str(x).strip()
        ]
        primary = (
            str(q.get("answer") or q.get("model_answer") or "").strip()
            or (accepted[0] if accepted else "")
        )
        if primary and primary not in accepted:
            accepted = [primary, *accepted]
        return activity_type, {
            "prompt": q.get("prompt"),
            "accepted_answers": accepted,
            "audio_job_id": q.get("audio_job_id"),
            "items": [
                {
                    "id": q.get("id"),
                    "prompt": q.get("prompt"),
                    "text": q.get("sentence") or q.get("text") or "",
                    "answer": primary,
                    "answers": accepted,
                    "accepted_answers": accepted,
                    "blanks": accepted[:1] if accepted else [],
                    "options": q.get("options") or [],
                    "explanation": feedback,
                    "exact_nfc": bool(q.get("exact_nfc")),
                    "normalization": q.get("normalization"),
                    "audio_job_id": q.get("audio_job_id"),
                }
            ],
            "exchange_kind": kind,
            "grading": q.get("grading") or "automatic",
            "feedback": feedback,
        }

    if kind == "word_match":
        pairs = q.get("pairs") or []
        mapped = []
        for i, p in enumerate(pairs):
            if isinstance(p, dict):
                mapped.append(
                    {
                        "id": str(p.get("id") or i),
                        "left": p.get("left") or p.get("word") or "",
                        "right": p.get("right") or p.get("match") or "",
                        "image": p.get("image"),
                    }
                )
        return activity_type, {"pairs": mapped, "exchange_kind": kind, "grading": "automatic"}

    if kind == "letter_order":
        raw_tokens = q.get("tokens") or q.get("letters") or q.get("words") or []
        normalized: list[dict[str, str]] = []
        for i, tok in enumerate(raw_tokens):
            if isinstance(tok, dict):
                normalized.append(
                    {
                        "id": str(tok.get("id") or f"t{i+1}"),
                        "text": str(tok.get("text") or tok.get("label") or tok.get("letter") or ""),
                    }
                )
            else:
                normalized.append({"id": f"t{i+1}", "text": str(tok)})
        normalized = [t for t in normalized if t["text"]]
        by_id = {t["id"]: t["text"] for t in normalized}
        correct_ids = [str(x) for x in (q.get("correct_token_ids") or [])]
        answer_texts = [by_id[i] for i in correct_ids if i in by_id]
        if not answer_texts:
            answer_texts = [t["text"] for t in normalized]
        return activity_type, {
            "word": "".join(answer_texts) or (q.get("answer") or q.get("model_answer") or q.get("target") or ""),
            "prompt": q.get("prompt"),
            "letters": answer_texts or [t["text"] for t in normalized],
            "tokens": normalized,
            "answer": answer_texts,
            "correct_token_ids": correct_ids,
            "exchange_kind": kind,
            "grading": "automatic",
            "feedback": feedback,
        }

    if kind == "sentence_order":
        raw_tokens = q.get("tokens") or q.get("words") or []
        normalized: list[dict[str, str]] = []
        for i, tok in enumerate(raw_tokens):
            if isinstance(tok, dict):
                normalized.append(
                    {
                        "id": str(tok.get("id") or f"t{i+1}"),
                        "text": str(tok.get("text") or tok.get("label") or tok.get("word") or ""),
                    }
                )
            else:
                normalized.append({"id": f"t{i+1}", "text": str(tok)})
        normalized = [t for t in normalized if t["text"]]
        by_id = {t["id"]: t["text"] for t in normalized}
        correct_ids = [str(x) for x in (q.get("correct_token_ids") or [])]
        answer_texts = [by_id[i] for i in correct_ids if i in by_id]
        if not answer_texts:
            answer_texts = [t["text"] for t in normalized]
        return activity_type, {
            "sentence": " ".join(answer_texts),
            "tokens": normalized,
            "answer": answer_texts,
            "correct_token_ids": correct_ids,
            "prompt": q.get("prompt"),
            "exchange_kind": kind,
            "grading": "automatic",
            "feedback": feedback,
        }

    if kind == "story_order":
        cards = q.get("cards") or q.get("events") or []
        mapped = []
        for i, c in enumerate(cards):
            if isinstance(c, dict):
                mapped.append(
                    {
                        "id": str(c.get("id") or i),
                        "text": c.get("text") or c.get("label") or "",
                        "order": int(c.get("order", i)),
                        "image": c.get("image"),
                    }
                )
            else:
                mapped.append({"id": str(i), "text": str(c), "order": i})
        # Batch exchange often uses tokens + correct_token_ids (same as sentence_order)
        if not mapped:
            raw_tokens = q.get("tokens") or []
            by_id: dict[str, str] = {}
            for i, tok in enumerate(raw_tokens):
                if isinstance(tok, dict):
                    tid = str(tok.get("id") or f"t{i+1}")
                    text = str(tok.get("text") or tok.get("label") or "").strip()
                else:
                    tid = f"t{i+1}"
                    text = str(tok).strip()
                if text:
                    by_id[tid] = text
            correct_ids = [str(x) for x in (q.get("correct_token_ids") or [])]
            ordered = correct_ids or list(by_id.keys())
            mapped = [
                {"id": tid, "text": by_id[tid], "order": i}
                for i, tid in enumerate(ordered)
                if tid in by_id
            ]
            # Include leftover tokens so player can shuffle
            for tid, text in by_id.items():
                if tid not in {m["id"] for m in mapped}:
                    mapped.append({"id": tid, "text": text, "order": len(mapped)})
        return activity_type, {
            "cards": mapped,
            "tokens": q.get("tokens") or [],
            "correct_token_ids": q.get("correct_token_ids") or [],
            "prompt": q.get("prompt"),
            "exchange_kind": kind,
            "grading": "automatic",
            "feedback": feedback,
        }

    if kind == "classify":
        raw_groups = q.get("groups") or q.get("categories") or []
        flat_items = list(q.get("items") or [])
        group_labels: list[str] = []
        # Nested batch shape: groups[{label, items[]}] → flat groups + items[{text, answer}]
        if raw_groups and all(isinstance(g, dict) for g in raw_groups):
            for g in raw_groups:
                label = str(g.get("label") or g.get("name") or g.get("title") or "").strip()
                if not label:
                    continue
                group_labels.append(label)
                for m in g.get("items") or g.get("words") or []:
                    if isinstance(m, dict):
                        text = str(m.get("text") or m.get("word") or "").strip()
                    else:
                        text = str(m).strip()
                    if text:
                        flat_items.append({"text": text, "answer": label})
        else:
            group_labels = [str(g).strip() for g in raw_groups if str(g).strip()]
        return activity_type, {
            "prompt": q.get("prompt"),
            "groups": group_labels or raw_groups,
            "items": flat_items,
            "exchange_kind": kind,
            "grading": "automatic",
            "feedback": feedback,
        }

    if kind == "parsing":
        fields = q.get("answer_fields") or {}
        word = str(q.get("target_word") or q.get("word") or "").strip()
        role = fields.get("role") or q.get("role")
        case = fields.get("case") or q.get("case")
        mark = fields.get("mark") or q.get("mark")
        items = q.get("items") or []
        if not items and word and role:
            items = [{"word": word, "role": role, "case": case, "mark": mark}]
        return activity_type, {
            "prompt": q.get("prompt"),
            "sentence": q.get("sentence") or "",
            "target_word": word,
            "role": role,
            "case": case,
            "mark": mark,
            "answer_fields": {"role": role, "case": case, "mark": mark},
            "items": items,
            "explanation": feedback,
            "exchange_kind": kind,
            "grading": "automatic",
            "feedback": feedback,
        }

    if kind == "tracing":
        return activity_type, {
            "letter": q.get("model_answer") or q.get("answer") or "",
            "instruction": q.get("prompt"),
            "rubric": q.get("rubric") or [],
            "rubric_max_points": q.get("rubric_max_points"),
            "model_answer_policy": q.get("model_answer_policy"),
            "exchange_kind": kind,
            "grading": "teacher_review",
            "student_hidden": {"model_answer": q.get("model_answer")},
        }

    if kind == "read_record":
        return activity_type, {
            "text": q.get("model_answer") or q.get("prompt") or "",
            "text_vocalised": q.get("model_answer") or "",
            "prompt": q.get("prompt"),
            "audio_job_id": q.get("audio_job_id"),
            "rubric": q.get("rubric") or [],
            "rubric_max_points": q.get("rubric_max_points"),
            "recording_required": True,
            "exchange_kind": kind,
            "grading": q.get("grading") or "teacher_review",
            "reason": "يحتاج تسجيلاً بشرياً معتمداً قبل التفعيل",
        }

    if kind == "teacher_review":
        return activity_type, {
            "prompt": q.get("prompt"),
            "rubric": q.get("rubric") or [],
            "rubric_max_points": q.get("rubric_max_points") or 0,
            "model_answer": q.get("model_answer"),
            "model_answer_policy": q.get("model_answer_policy") or "illustrative_not_exclusive",
            "feedback": feedback,
            "exchange_kind": kind,
            "grading": "teacher_review",
            "student_hidden": {"model_answer": q.get("model_answer")},
        }

    raise ValueError(f"Unhandled kind: {kind}")


def strip_student_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Remove answer keys / model answers / hidden scripts for student play responses."""
    out = json.loads(json.dumps(payload))  # deep copy via json
    hidden = out.pop("student_hidden", None)
    if isinstance(hidden, dict):
        for k in hidden:
            out.pop(k, None)
    out.pop("model_answer", None)
    for q in out.get("questions") or []:
        if isinstance(q, dict):
            q.pop("answer_index", None)
            q.pop("correct_option_ids", None)
            q.pop("explanation", None)
            q.pop("explanation_en", None)
    is_parsing = bool(out.get("exchange_kind") == "parsing" or out.get("target_word") or out.get("answer_fields"))
    for it in out.get("items") or []:
        if isinstance(it, dict):
            it.pop("answer", None)
            it.pop("answers", None)
            it.pop("explanation", None)
            it.pop("explanation_en", None)
            if is_parsing:
                it.pop("role", None)
                it.pop("case", None)
                it.pop("mark", None)
    out.pop("answer_fields", None)
    if is_parsing:
        out.pop("explanation", None)
    out.pop("role", None)
    out.pop("case", None)
    out.pop("mark", None)
    # listening / hidden passage must not leak via payload
    out.pop("hidden_script", None)
    out.pop("listening_script_ar", None)
    return out


# Keys on a recording job / page that carry the spoken text or word-level timing of the transcript.
_TRANSCRIPT_JOB_KEYS = (
    "text",
    "text_vocalised",
    "script_ar",
    "tts_input",
    "script_sha256",
    "alignment",
    "word_timings",
    "words",
    "tokens",
    "timings",
)
_TRANSCRIPT_PAGE_KEYS = ("recording_script_ar", "word_timings", "alignment")


def is_hidden_transcript_job(job: Any) -> bool:
    """True for listening jobs whose transcript must stay hidden from students."""
    if not isinstance(job, dict):
        return False
    return (
        str(job.get("visibility") or "") == "audio_only_before_answer"
        or str(job.get("student_transcript_visibility") or "") == "after_submission_only"
        or str(job.get("target_ref") or "") == "hidden_listening_passage"
    )


def sanitize_library_meta_for_student(meta: Any) -> Any:
    """Student copy of lesson ``library_meta``: no passage / recording preparation, and no spoken
    text or word timings for hidden-transcript listening jobs. The stored data is not changed."""
    if not isinstance(meta, dict):
        return meta
    out = dict(meta)
    out.pop("passage_ar", None)
    out.pop("recording_text_preparation", None)
    jobs = out.get("recording_jobs")
    if isinstance(jobs, list):
        safe_jobs: list[Any] = []
        for job in jobs:
            if is_hidden_transcript_job(job):
                job = {k: v for k, v in job.items() if k not in _TRANSCRIPT_JOB_KEYS}
            safe_jobs.append(job)
        out["recording_jobs"] = safe_jobs
    return out


def sanitize_content_for_student(content: Any) -> Any:
    """Student copy of lesson ``content``: sanitized ``library_meta`` and no transcript fields on
    pages that are marked ``student_transcript_visibility = after_submission_only``."""
    if not isinstance(content, dict):
        return content
    out = dict(content)
    if isinstance(out.get("library_meta"), dict):
        out["library_meta"] = sanitize_library_meta_for_student(out["library_meta"])
    pages = out.get("pages")
    if isinstance(pages, list):
        safe_pages: list[Any] = []
        for p in pages:
            if isinstance(p, dict) and str(p.get("student_transcript_visibility") or "") == "after_submission_only":
                p = {k: v for k, v in p.items() if k not in _TRANSCRIPT_PAGE_KEYS}
            safe_pages.append(p)
        out["pages"] = safe_pages
    return out


def dry_run_report(batch: dict[str, Any]) -> dict[str, Any]:
    acts = batch.get("activities") or []
    kind_counts: dict[str, int] = {}
    matrix: list[dict[str, str]] = []
    unsupported: list[str] = []
    for a in acts:
        for q in a.get("questions") or []:
            kind = str(q.get("kind") or "")
            kind_counts[kind] = kind_counts.get(kind, 0) + 1
            mapped = KIND_TO_TYPE.get(kind)
            if not mapped:
                unsupported.append(f"{a.get('id')}:{q.get('id')}:{kind}")
            else:
                matrix.append({"question_id": str(q.get("id")), "kind": kind, "activity_type": mapped})
    return {
        "batch": batch.get("batch"),
        "status": batch.get("status"),
        "activity_count": len(acts),
        "question_count": sum(kind_counts.values()),
        "kind_counts": kind_counts,
        "mapping_matrix_sample": matrix[:20],
        "mapping_matrix_count": len(matrix),
        "unsupported": unsupported,
        "recording_job_count": sum(len(a.get("recording_jobs") or []) for a in acts),
        "image_job_count": sum(len(a.get("image_jobs") or []) for a in acts),
        "publication_allowed_any": any(bool(a.get("publication_allowed")) for a in acts),
    }


async def import_batch(
    db: AsyncSession,
    *,
    batch_num: int = 1,
    dry_run: bool = True,
    user_id: int | None = None,
    delivery_file: Path | None = None,
) -> dict[str, Any]:
    """Import a catalog batch (full legacy batch, or a partial delivery via ``delivery_file``)."""
    root = resolve_pack_root()
    partial = delivery_file is not None
    batch_path = Path(delivery_file) if partial else batch_file_path(root, batch_num)
    if not batch_path.is_file():
        raise FileNotFoundError(f"Missing authored batch file: {batch_path}")
    batch = json.loads(batch_path.read_text(encoding="utf-8"))
    shape_problems = validate_delivery_shape(batch, batch_num=batch_num, partial=partial)
    if shape_problems:
        raise ValueError("; ".join(shape_problems))

    skills_path = root / "skills.json"
    skills_list = json.loads(skills_path.read_text(encoding="utf-8")) if skills_path.is_file() else []
    skills_by_id = {str(s.get("id")): s for s in skills_list if isinstance(s, dict)}

    report = dry_run_report(batch)
    report["pack_root"] = str(root)
    report["dry_run"] = dry_run
    report["batch_file"] = str(batch_path)
    report["partial_delivery"] = partial
    report["delivery_ids"] = [str(a.get("id")) for a in batch.get("activities") or []]
    report.setdefault("skipped_activities", [])
    if report["unsupported"]:
        report["ok"] = False
        return report

    try:
        await ensure_templates_seeded(db)
    except Exception as e:
        # Local/incomplete DBs may lack template table; lessons still import.
        report["template_seed_warning"] = str(e)[:300]

    if dry_run:
        report["ok"] = True
        report["note"] = "Dry-run only — no DB writes"
        return report

    created = 0
    updated = 0
    skipped = 0
    activity_rows = 0
    for act in batch["activities"]:
        mad_id = str(act["id"])
        revision = int(act.get("revision") or 1)
        slug = _slug(mad_id)
        existing = (
            await db.execute(select(StudyLesson).where(StudyLesson.external_id == mad_id))
        ).scalar_one_or_none()
        if not existing:
            existing = (
                await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))
            ).scalar_one_or_none()

        meta = build_library_meta(act, skills_by_id=skills_by_id)
        age_band = LEVEL_TO_AGE.get(str(act.get("level_id") or ""), "7-9")
        category = CATEGORY_LABELS.get(str(act.get("category_id") or ""), "المراجعة والتقييم")
        tags = list(
            dict.fromkeys(
                [
                    *(act.get("keywords_ar") or []),
                    *(act.get("theme_tags_ar") or []),
                    str(act.get("category_id") or ""),
                    str(act.get("level_id") or ""),
                    str(act.get("unit_ar") or ""),
                ]
            )
        )
        objectives = "\n".join(act.get("objectives_ar") or [])

        from app.modules.study.student_text import build_student_page_fields, clear_redundant_alt
        from app.modules.study.content_pipeline import run_pipeline_on_activity, attach_pipeline_meta

        # Clear student path: instruction → hero text → teaching parts (never mash)
        page_fields = build_student_page_fields(act)
        page0 = {
            "id": "p1",
            **{k: v for k, v in page_fields.items() if v is not None},
        }
        clear_redundant_alt(page0, str(act.get("title_ar") or ""))
        
        # Content Quality pipeline gate
        pipeline_result = run_pipeline_on_activity(act)
        meta = attach_pipeline_meta(meta, pipeline_result)
        
        # Block import if critical/high schema errors
        if not pipeline_result.get("ok"):
            errors = pipeline_result.get("errors") or []
            high_errors = [e for e in errors if any(x in str(e).lower() for x in ["schema:", "critical", "high"])]
            if high_errors:
                report["skipped_activities"].append(
                    {
                        "id": mad_id,
                        "title": act.get("title_ar"),
                        "reason": "content_quality_blocked",
                        "errors": high_errors[:5],
                    }
                )
                continue
        
        pages = [page0]
        # Preserve existing trailing media/image pages when refreshing a draft
        if existing:
            try:
                prev_ver = (
                    await db.execute(
                        select(StudyLessonVersion).where(
                            StudyLessonVersion.lesson_id == existing.id,
                            StudyLessonVersion.version == (existing.current_version or 1),
                        )
                    )
                ).scalar_one_or_none()
                if prev_ver:
                    prev_content = json.loads(prev_ver.content_json or "{}")
                    prev_pages = prev_content.get("pages") or []
                    for pp in prev_pages[1:]:
                        if isinstance(pp, dict) and (pp.get("image") or pp.get("image_url") or str(pp.get("id") or "").startswith("img-")):
                            pages.append(pp)
            except Exception:
                pass

        if existing:
            # Protect manual editor edits: only refresh if same revision and still draft unmarked
            if (
                existing.external_revision == revision
                and existing.status not in ("published", "approved")
                and not existing.linguistic_approved
                and not existing.educational_approved
            ):
                lesson = existing
                updated += 1
            elif existing.external_revision == revision:
                skipped += 1
                continue
            else:
                lesson = existing
                updated += 1
        else:
            lesson = StudyLesson(
                slug=slug,
                title=str(act.get("title_ar") or mad_id),
                description=act.get("instruction_ar"),
                age_band=age_band or "7-9",
                category=category or "المراجعة والتقييم",
                status="draft",
                school_distributed=False,
                linguistic_approved=False,
                educational_approved=False,
                created_by_user_id=user_id,
            )
            db.add(lesson)
            await db.flush()
            created += 1

        lesson.external_id = mad_id
        lesson.external_revision = revision
        lesson.title = str(act.get("title_ar") or mad_id)
        lesson.description = act.get("instruction_ar")
        lesson.age_band = age_band or "7-9"
        lesson.category = category or "المراجعة والتقييم"
        lesson.difficulty = act.get("difficulty")
        lesson.estimated_minutes = act.get("estimated_minutes")
        lesson.tags_json = json.dumps(tags, ensure_ascii=False)
        lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)
        lesson.status = "draft"
        lesson.school_distributed = False
        # Never auto-approve
        lesson.linguistic_approved = False
        lesson.educational_approved = False

        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == lesson.current_version,
                )
            )
        ).scalar_one_or_none()
        content = {
            "pages": pages,
            "images": [],
            "locale": "ar",
            "direction": "rtl",
            "player_mode": "sequential",
            "library_meta": meta,
            "curriculum_pack": "madrasti-curriculum-pilot",
            "batch": int(batch_num),
        }
        if not ver:
            ver = StudyLessonVersion(
                lesson_id=lesson.id,
                version=lesson.current_version or 1,
                status="draft",
                content_json=json.dumps(content, ensure_ascii=False),
                objectives=objectives,
                change_note=f"Import batch-{int(batch_num):03d} MAD-AR draft",
                created_by_user_id=user_id,
            )
            db.add(ver)
            await db.flush()
        else:
            # Preserve approved media URLs if editor already attached
            try:
                old = json.loads(ver.content_json or "{}")
            except json.JSONDecodeError:
                old = {}
            if isinstance(old.get("images"), list) and old["images"]:
                content["images"] = old["images"]
            if old.get("cover_url"):
                content["cover_url"] = old["cover_url"]
            ver.content_json = json.dumps(content, ensure_ascii=False)
            ver.objectives = objectives
            ver.status = "draft"

        # Replace draft activities for this version only when not published
        old_acts = (
            await db.execute(
                select(StudyActivity).where(
                    StudyActivity.lesson_id == lesson.id,
                    StudyActivity.lesson_version == lesson.current_version,
                )
            )
        ).scalars().all()
        for oa in old_acts:
            await db.delete(oa)
        await db.flush()

        act_dicts: list[dict[str, Any]] = []
        for seq, q in enumerate(act.get("questions") or [], start=1):
            atype, payload = question_to_payload(q)
            # Attach hidden listening passage reference on audio-required MCQs (server-only)
            if act.get("content_type") == "listening" and act.get("passage_ar"):
                payload["listening_script_ar"] = act.get("passage_ar")
                payload["student_hidden"] = {
                    **(payload.get("student_hidden") or {}),
                    "listening_script_ar": act.get("passage_ar"),
                }
            row = StudyActivity(
                lesson_id=lesson.id,
                lesson_version=lesson.current_version or 1,
                activity_type=atype,
                title=str(q.get("prompt") or q.get("id") or f"Q{seq}")[:300],
                description=str(q.get("id") or ""),
                engine="custom",
                payload_json=json.dumps(payload, ensure_ascii=False),
                max_score=int(q.get("rubric_max_points") or 1) * 10
                if q.get("kind") in ("teacher_review", "tracing", "read_record")
                else 100,
                sequence=seq,
                standalone_available=True,
                depends_on_lesson=True,
                estimated_minutes=1,
            )
            db.add(row)
            await db.flush()
            activity_rows += 1
            act_dicts.append(
                {
                    "id": row.id,
                    "title": row.title,
                    "activity_type": row.activity_type,
                    "sequence": row.sequence,
                }
            )

        content["flow"] = build_default_flow(pages=pages, activities=act_dicts, has_cover=False)
        integrity = validate_referential_integrity(
            {
                "id": lesson.id,
                "status": "draft",
                "version_status": "draft",
                "current_version": lesson.current_version or 1,
                "school_distributed": False,
                "content": content,
                "activities": [
                    {
                        **a,
                        "payload": {},
                    }
                    for a in act_dicts
                ],
            }
        )
        if not integrity.get("ok"):
            codes = [i.get("code") for i in (integrity.get("issues") or [])[:8]]
            raise ValueError(f"curriculum import integrity failed for {lesson.id}: {codes}")
        ver.content_json = json.dumps(content, ensure_ascii=False)

    await db.commit()
    report["ok"] = True
    report["created_lessons"] = created
    report["updated_lessons"] = updated
    report["skipped_lessons"] = skipped
    report["activity_rows"] = activity_rows
    report["note"] = "Imported as draft only — not published, not school_distributed, approvals false"
    return report


async def import_batch_001(
    db: AsyncSession,
    *,
    dry_run: bool = True,
    user_id: int | None = None,
) -> dict[str, Any]:
    """Backward-compatible alias for Run 01."""
    return await import_batch(db, batch_num=1, dry_run=dry_run, user_id=user_id)


def load_recording_queue(batch_num: int = 1) -> dict[str, Any]:
    root = resolve_pack_root()
    path = root / f"recording-queue-batch-{int(batch_num):03d}.json"
    return json.loads(path.read_text(encoding="utf-8"))


def load_image_queue(batch_num: int = 1) -> dict[str, Any]:
    root = resolve_pack_root()
    path = root / f"image-queue-batch-{int(batch_num):03d}.json"
    return json.loads(path.read_text(encoding="utf-8"))
