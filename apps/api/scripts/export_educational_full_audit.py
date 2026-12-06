#!/usr/bin/env python3
"""Read-only full educational library export for independent linguistic/pedagogical review.

Exports exactly what exists in the live DB. Does not modify content, approvals, or architecture.
Does not call LLMs. Preserves Arabic UTF-8 and diacritics exactly.
"""
from __future__ import annotations

import copy
import hashlib
import json
import re
import shutil
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.curriculum_batch_import import strip_student_payload
from app.modules.study.lesson_flow import (
    absolutize_payload_media,
    ensure_flow,
    normalize_page_media,
    resolve_flow_steps,
)

EXPORT_FOLDER_NAME = "Madrasti-Educational-Full-Audit"
BATCH_SIZE = 25
MAD_RE = re.compile(r"^MAD-AR-(\d{4})$")


def _loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"_unparsed_raw": raw, "_parse_error": True}


def _sha256_text(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _iso(dt: Any) -> str | None:
    if dt is None:
        return None
    if hasattr(dt, "isoformat"):
        return dt.isoformat()
    return str(dt)


def _find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "content" / "madrasti-curriculum-pilot" / "exercise-catalog.json").exists():
            return parent
    # Production layout
    for cand in (Path("/www/madrasti"), Path(r"C:\Madrasti")):
        if (cand / "content" / "madrasti-curriculum-pilot" / "exercise-catalog.json").exists():
            return cand
    raise FileNotFoundError("Could not locate repo root with exercise-catalog.json")


def _production_batch(external_id: str | None, library_meta: dict[str, Any]) -> Any:
    if isinstance(library_meta, dict) and library_meta.get("batch") is not None:
        try:
            return int(library_meta["batch"])
        except (TypeError, ValueError):
            pass
    m = MAD_RE.match(str(external_id or ""))
    if not m:
        return None
    n = int(m.group(1))
    # 50-lesson authored batches historically; still useful for grouping
    return ((n - 1) // 50) + 1 if n >= 1 else None


def _count_questions(payload: Any) -> int:
    if not isinstance(payload, dict):
        return 0
    qs = payload.get("questions")
    if isinstance(qs, list):
        return len(qs)
    items = payload.get("items")
    if isinstance(items, list) and items:
        return len(items)
    # Single-prompt activities (ordering, writing, etc.)
    if any(
        k in payload
        for k in (
            "prompt",
            "prompt_ar",
            "sentence",
            "letters",
            "pairs",
            "groups",
            "model_answer",
            "rubric",
            "correct_order",
            "target",
        )
    ):
        return 1
    return 0


def _collect_recording_scripts(content: dict[str, Any], library_meta: dict[str, Any], activities: list[dict]) -> list[dict[str, Any]]:
    scripts: list[dict[str, Any]] = []
    pages = content.get("pages") if isinstance(content.get("pages"), list) else []
    for i, p in enumerate(pages):
        if not isinstance(p, dict):
            continue
        for key in ("recording_script_ar", "audio_script", "text", "canonical_explanation_ar", "canonical_passage_ar"):
            val = p.get(key)
            if isinstance(val, str) and val.strip():
                scripts.append(
                    {
                        "source": "page",
                        "page_index": i,
                        "page_id": p.get("id"),
                        "field": key,
                        "text": val,
                        "audio_url": p.get("audio_url") or p.get("audio"),
                        "audio_clip_id": p.get("audio_clip_id"),
                        "word_timings_present": bool(p.get("word_timings")),
                        "audio_approved": p.get("audio_approved"),
                    }
                )
                break
    if isinstance(library_meta, dict):
        for key in ("passage_ar", "explanation_ar", "instruction_ar"):
            val = library_meta.get(key)
            if isinstance(val, str) and val.strip():
                scripts.append({"source": "library_meta", "field": key, "text": val})
        for job in library_meta.get("recording_jobs") or []:
            if isinstance(job, dict):
                scripts.append(
                    {
                        "source": "library_meta.recording_jobs",
                        "job": job,
                        "text": job.get("script_ar") or job.get("text_ar") or job.get("script") or "",
                    }
                )
        for prep in library_meta.get("recording_text_preparation") or []:
            if isinstance(prep, dict):
                scripts.append(
                    {
                        "source": "library_meta.recording_text_preparation",
                        "item": prep,
                        "text": prep.get("script_ar") or prep.get("text") or "",
                    }
                )
            elif isinstance(prep, str) and prep.strip():
                scripts.append({"source": "library_meta.recording_text_preparation", "text": prep})
    for a in activities:
        payload = a.get("payload") if isinstance(a.get("payload"), dict) else {}
        for key in (
            "hidden_script",
            "listening_script_ar",
            "recording_script_ar",
            "passage_ar",
            "script_ar",
            "dictation_script_ar",
            "model_answer",
        ):
            val = payload.get(key)
            if isinstance(val, str) and val.strip():
                scripts.append(
                    {
                        "source": "activity_payload",
                        "activity_id": a.get("id"),
                        "field": key,
                        "text": val,
                    }
                )
        hidden = payload.get("student_hidden")
        if isinstance(hidden, dict):
            for k, v in hidden.items():
                if isinstance(v, str) and v.strip():
                    scripts.append(
                        {
                            "source": "activity_payload.student_hidden",
                            "activity_id": a.get("id"),
                            "field": k,
                            "text": v,
                        }
                    )
    return scripts


def _missing_answer_keys(activity: dict[str, Any]) -> list[str]:
    issues: list[str] = []
    payload = activity.get("payload") if isinstance(activity.get("payload"), dict) else {}
    qs = payload.get("questions")
    if isinstance(qs, list):
        for qi, q in enumerate(qs):
            if not isinstance(q, dict):
                issues.append(f"activity:{activity.get('id')}:question[{qi}]:not_object")
                continue
            has = any(
                q.get(k) not in (None, "", [])
                for k in (
                    "answer_index",
                    "correct_option_ids",
                    "answer",
                    "answers",
                    "correct",
                    "correct_order",
                    "accepted_answers",
                )
            )
            if not has and q.get("kind") not in ("open_response", "writing", "speaking", "teacher_rubric"):
                # also accept nested options with correct flags
                opts = q.get("options") or []
                if isinstance(opts, list) and any(
                    isinstance(o, dict) and o.get("correct") in (True, 1, "true") for o in opts
                ):
                    has = True
                if not has:
                    issues.append(
                        f"activity:{activity.get('id')}:question[{qi}]:id={q.get('id')}:missing_answer_key"
                    )
    items = payload.get("items")
    if isinstance(items, list):
        for ii, it in enumerate(items):
            if isinstance(it, dict) and not any(
                it.get(k) not in (None, "", []) for k in ("answer", "answers", "correct", "match")
            ):
                # matching pairs may encode answers differently
                if "left" in it and "right" in it:
                    continue
                issues.append(f"activity:{activity.get('id')}:item[{ii}]:missing_answer")
    return issues


def _empty_fields(lesson: dict[str, Any]) -> list[str]:
    empty: list[str] = []
    for k in ("title", "description", "category", "age_band", "proficiency", "difficulty"):
        if lesson.get(k) in (None, ""):
            empty.append(f"lesson.{k}")
    stored = lesson.get("stored") or {}
    pages = stored.get("pages") or []
    if not pages:
        empty.append("stored.pages")
    for i, p in enumerate(pages):
        if not isinstance(p, dict):
            empty.append(f"stored.pages[{i}]:not_object")
            continue
        if not str(p.get("text") or "").strip() and not str(p.get("recording_script_ar") or "").strip():
            empty.append(f"stored.pages[{i}].text")
    if not (lesson.get("activities") or []):
        empty.append("activities")
    return empty


def _json_paths_diff(a: Any, b: Any, path: str = "") -> list[dict[str, Any]]:
    """Report structural/value differences (truncated values)."""
    diffs: list[dict[str, Any]] = []

    def trunc(v: Any) -> Any:
        if isinstance(v, str) and len(v) > 240:
            return v[:240] + "…"
        return v

    if type(a) is not type(b) and not (a is None or b is None):
        diffs.append({"path": path or "$", "stored_type": type(a).__name__, "student_type": type(b).__name__})
        return diffs
    if isinstance(a, dict) and isinstance(b, dict):
        keys = set(a) | set(b)
        for k in sorted(keys, key=str):
            p = f"{path}.{k}" if path else str(k)
            if k not in a:
                diffs.append({"path": p, "change": "added_in_student_facing", "student_value": trunc(b[k])})
            elif k not in b:
                diffs.append({"path": p, "change": "removed_for_student_facing", "stored_value": trunc(a[k])})
            else:
                diffs.extend(_json_paths_diff(a[k], b[k], p))
        return diffs
    if isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            diffs.append({"path": path, "change": "list_length", "stored_len": len(a), "student_len": len(b)})
        for i in range(min(len(a), len(b))):
            diffs.extend(_json_paths_diff(a[i], b[i], f"{path}[{i}]"))
        return diffs
    if a != b:
        diffs.append({"path": path or "$", "change": "value", "stored_value": trunc(a), "student_value": trunc(b)})
    return diffs


def _build_student_facing(
    *,
    content: dict[str, Any],
    library_meta: dict[str, Any],
    activities: list[dict[str, Any]],
    cover_url: str | None,
) -> dict[str, Any]:
    """Apply the same student-delivery transforms as get_lesson for non-studio users.

    Read-only: does not persist flow. Does not invent educational text.
    """
    content_sf = copy.deepcopy(content) if isinstance(content, dict) else {}
    pages_raw = content_sf.get("pages") if isinstance(content_sf.get("pages"), list) else []
    pages = [normalize_page_media(p) if isinstance(p, dict) else p for p in pages_raw]
    images_raw = content_sf.get("images") if isinstance(content_sf.get("images"), list) else []
    images: list[dict[str, Any]] = []
    for im in images_raw:
        if not isinstance(im, dict):
            continue
        row = dict(im)
        if row.get("url"):
            from app.modules.study.lesson_flow import absolute_media_url

            row["url"] = absolute_media_url(str(row.get("url")))
        images.append(row)
    content_sf["pages"] = pages
    content_sf["images"] = images

    lm = copy.deepcopy(library_meta) if isinstance(library_meta, dict) else {}
    lm.pop("passage_ar", None)
    lm.pop("recording_text_preparation", None)

    acts_sf: list[dict[str, Any]] = []
    for a in activities:
        row = copy.deepcopy(a)
        payload = row.get("payload") if isinstance(row.get("payload"), dict) else {}
        row["payload"] = absolutize_payload_media(strip_student_payload(payload))
        acts_sf.append(row)

    # Flow resolution without DB write
    flow = ensure_flow(content_sf, activities=acts_sf, cover_url=cover_url)
    steps = resolve_flow_steps(
        flow,
        pages=pages,
        activities=acts_sf,
        cover_url=cover_url,
        images=images,
    )
    return {
        "representation": "student_facing_effective_delivery",
        "note": (
            "Derived with existing app transforms only: normalize_page_media, "
            "strip_student_payload (answer keys/hidden scripts removed), "
            "library_meta.passage_ar and recording_text_preparation stripped, "
            "ensure_flow + resolve_flow_steps. No LLM rewrite."
        ),
        "library_meta": lm,
        "content": content_sf,
        "pages": pages,
        "flow": flow,
        "steps": steps,
        "activities": acts_sf,
    }


async def _export_all(out_root: Path) -> dict[str, Any]:
    eng = create_async_engine(settings.database_url)
    lessons_out: list[dict[str, Any]] = []
    export_errors: list[dict[str, Any]] = []
    db_lesson_ids: list[int] = []
    db_page_count = 0
    db_activity_count = 0
    db_question_count = 0
    db_script_count = 0

    async with eng.connect() as conn:
        # Confirm read-only path: SELECT only
        rows = (
            await conn.execute(
                text(
                    """
                    SELECT id, curriculum_entry_id, slug, title, description, status, age_band,
                           category, proficiency, difficulty, estimated_minutes, external_id,
                           external_revision, current_version, cover_url, school_distributed,
                           linguistic_approved, educational_approved, published_at,
                           tags_json, library_meta_json, created_by_user_id, created_at, updated_at
                    FROM study_lessons
                    ORDER BY
                      CASE WHEN external_id IS NULL THEN 1 ELSE 0 END,
                      external_id,
                      id
                    """
                )
            )
        ).mappings().all()

        db_lesson_count = len(rows)
        for lr in rows:
            lid = int(lr["id"])
            db_lesson_ids.append(lid)
            try:
                ver_no = int(lr["current_version"] or 1)
                versions = (
                    await conn.execute(
                        text(
                            """
                            SELECT id, version, status, content_json, objectives, change_note,
                                   created_by_user_id, created_at
                            FROM study_lesson_versions
                            WHERE lesson_id = :lid
                            ORDER BY version
                            """
                        ),
                        {"lid": lid},
                    )
                ).mappings().all()
                ver = next((v for v in versions if int(v["version"]) == ver_no), None)
                if ver is None and versions:
                    ver = versions[-1]
                    ver_no = int(ver["version"])

                acts = (
                    await conn.execute(
                        text(
                            """
                            SELECT id, title, description, activity_type, engine, sequence,
                                   max_score, estimated_minutes, standalone_available,
                                   depends_on_lesson, h5p_package_path, payload_json,
                                   lesson_version, created_at
                            FROM study_activities
                            WHERE lesson_id = :lid AND lesson_version = :ver
                            ORDER BY sequence, id
                            """
                        ),
                        {"lid": lid, "ver": ver_no},
                    )
                ).mappings().all()

                # Also capture activities on other versions for inventory (not mixed into current)
                other_act_counts = (
                    await conn.execute(
                        text(
                            """
                            SELECT lesson_version, COUNT(*) AS c
                            FROM study_activities
                            WHERE lesson_id = :lid
                            GROUP BY lesson_version
                            """
                        ),
                        {"lid": lid},
                    )
                ).mappings().all()

                content_raw = ver["content_json"] if ver else None
                content = _loads(content_raw, {})
                if not isinstance(content, dict):
                    content = {"_non_object_content": content}
                library_meta = _loads(lr["library_meta_json"], {})
                if not isinstance(library_meta, dict):
                    library_meta = {"_non_object_library_meta": library_meta}

                pages = content.get("pages") if isinstance(content.get("pages"), list) else []
                flow = content.get("flow") if isinstance(content.get("flow"), list) else None
                db_page_count += len(pages)

                activities: list[dict[str, Any]] = []
                q_count = 0
                missing_keys: list[str] = []
                for a in acts:
                    payload = _loads(a["payload_json"], {})
                    act_row = {
                        "id": int(a["id"]),
                        "title": a["title"],
                        "description": a["description"],
                        "activity_type": a["activity_type"],
                        "engine": a["engine"],
                        "sequence": a["sequence"],
                        "max_score": a["max_score"],
                        "estimated_minutes": a["estimated_minutes"],
                        "standalone_available": bool(a["standalone_available"]),
                        "depends_on_lesson": bool(a["depends_on_lesson"]),
                        "h5p_package_path": a["h5p_package_path"],
                        "lesson_version": a["lesson_version"],
                        "created_at": _iso(a["created_at"]),
                        "payload": payload,
                        "payload_json_sha256": _sha256_text(a["payload_json"] or ""),
                    }
                    qc = _count_questions(payload)
                    act_row["question_count"] = qc
                    q_count += qc
                    missing_keys.extend(_missing_answer_keys(act_row))
                    activities.append(act_row)
                db_activity_count += len(activities)
                db_question_count += q_count

                scripts = _collect_recording_scripts(content, library_meta, activities)
                db_script_count += len(scripts)

                version_summaries = []
                all_versions_content: list[dict[str, Any]] = []
                for v in versions:
                    v_content = _loads(v["content_json"], {})
                    version_summaries.append(
                        {
                            "id": int(v["id"]),
                            "version": int(v["version"]),
                            "status": v["status"],
                            "objectives": v["objectives"],
                            "change_note": v["change_note"],
                            "created_at": _iso(v["created_at"]),
                            "is_current": int(v["version"]) == ver_no,
                            "content_json_sha256": _sha256_text(v["content_json"] or ""),
                            "page_count": len(v_content.get("pages") or [])
                            if isinstance(v_content, dict)
                            else None,
                        }
                    )
                    all_versions_content.append(
                        {
                            "id": int(v["id"]),
                            "version": int(v["version"]),
                            "status": v["status"],
                            "objectives": v["objectives"],
                            "change_note": v["change_note"],
                            "created_at": _iso(v["created_at"]),
                            "is_current": int(v["version"]) == ver_no,
                            "content": v_content,
                            "content_json_raw_preserved": True,
                            "content_json_sha256": _sha256_text(v["content_json"] or ""),
                        }
                    )

                student_facing = _build_student_facing(
                    content=content,
                    library_meta=library_meta,
                    activities=activities,
                    cover_url=lr["cover_url"],
                )

                stored_block = {
                    "representation": "original_stored",
                    "note": "Exact DB content_json / library_meta / activity payloads. Answer keys included.",
                    "content_json_sha256": _sha256_text(content_raw or ""),
                    "content": content,
                    "pages": pages,
                    "flow": flow,
                    "library_meta": library_meta,
                    "version": {
                        "id": int(ver["id"]) if ver else None,
                        "version": ver_no,
                        "status": ver["status"] if ver else None,
                        "objectives": ver["objectives"] if ver else None,
                        "change_note": ver["change_note"] if ver else None,
                        "created_at": _iso(ver["created_at"]) if ver else None,
                    },
                }

                diffs = _json_paths_diff(
                    {
                        "pages": pages,
                        "library_meta": library_meta,
                        "activities": [
                            {"id": a["id"], "payload": a["payload"]} for a in activities
                        ],
                    },
                    {
                        "pages": student_facing["pages"],
                        "library_meta": student_facing["library_meta"],
                        "activities": [
                            {"id": a["id"], "payload": a["payload"]}
                            for a in student_facing["activities"]
                        ],
                    },
                )

                batch = _production_batch(lr["external_id"], library_meta)
                lesson_obj = {
                    "id": lid,
                    "curriculum_entry_id": lr["curriculum_entry_id"],
                    "slug": lr["slug"],
                    "title": lr["title"],
                    "description": lr["description"],
                    "status": lr["status"],
                    "age_band": lr["age_band"],
                    "category": lr["category"],
                    "proficiency": lr["proficiency"],
                    "difficulty": lr["difficulty"],
                    "estimated_minutes": lr["estimated_minutes"],
                    "external_id": lr["external_id"],
                    "external_revision": lr["external_revision"],
                    "current_version": ver_no,
                    "cover_url": lr["cover_url"],
                    "school_distributed": bool(lr["school_distributed"]),
                    "linguistic_approved": bool(lr["linguistic_approved"]),
                    "educational_approved": bool(lr["educational_approved"]),
                    "published_at": _iso(lr["published_at"]),
                    "created_by_user_id": lr["created_by_user_id"],
                    "created_at": _iso(lr["created_at"]),
                    "updated_at": _iso(lr["updated_at"]),
                    "tags": _loads(lr["tags_json"], []),
                    "production_batch": batch,
                    "unit": (library_meta or {}).get("unit_ar") if isinstance(library_meta, dict) else None,
                    "skill": (library_meta or {}).get("primary_skill") if isinstance(library_meta, dict) else None,
                    "level_id": (library_meta or {}).get("level_id") if isinstance(library_meta, dict) else None,
                    "content_type": (library_meta or {}).get("content_type") if isinstance(library_meta, dict) else None,
                    "template_hints": (library_meta or {}).get("template_hints")
                    if isinstance(library_meta, dict)
                    else None,
                    "learning_objectives": (library_meta or {}).get("objectives_ar")
                    if isinstance(library_meta, dict)
                    else None,
                    "prerequisites": (library_meta or {}).get("prerequisite_skills_ar")
                    if isinstance(library_meta, dict)
                    else None,
                    "page_count": len(pages),
                    "activity_count": len(activities),
                    "question_count": q_count,
                    "recording_script_count": len(scripts),
                    "recording_scripts": scripts,
                    "missing_answer_keys": missing_keys,
                    "activities": activities,
                    "stored": stored_block,
                    "student_facing": student_facing,
                    "stored_vs_student_facing_differences": diffs,
                    "stored_vs_student_facing_difference_count": len(diffs),
                    "all_versions": all_versions_content,
                    "version_summaries": version_summaries,
                    "activities_by_version_counts": [
                        {"lesson_version": int(r["lesson_version"]), "count": int(r["c"])}
                        for r in other_act_counts
                    ],
                }
                lesson_obj["empty_content_fields"] = _empty_fields(lesson_obj)
                lessons_out.append(lesson_obj)
            except Exception as exc:  # noqa: BLE001 — capture per-lesson export failures
                export_errors.append(
                    {
                        "lesson_id": lid,
                        "external_id": lr.get("external_id"),
                        "title": lr.get("title"),
                        "reason": f"{type(exc).__name__}: {exc}",
                    }
                )

    await eng.dispose()

    # Index + batches
    review_dir = out_root / "review-batches"
    review_dir.mkdir(parents=True, exist_ok=True)
    index_entries: list[dict[str, Any]] = []
    for i in range(0, len(lessons_out), BATCH_SIZE):
        chunk = lessons_out[i : i + BATCH_SIZE]
        batch_idx = (i // BATCH_SIZE) + 1
        fname = f"review-batch-{batch_idx:03d}.json"
        batch_payload = {
            "batch_file": fname,
            "batch_index": batch_idx,
            "lesson_count": len(chunk),
            "lesson_id_range": {
                "first": chunk[0]["id"] if chunk else None,
                "last": chunk[-1]["id"] if chunk else None,
            },
            "external_ids": [L.get("external_id") for L in chunk],
            "lessons": chunk,
            "integrity": {
                "lessons_not_split": True,
                "max_lessons_per_file": BATCH_SIZE,
                "encoding": "utf-8",
                "ensure_ascii": False,
            },
        }
        (review_dir / fname).write_text(
            json.dumps(batch_payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        for L in chunk:
            index_entries.append(
                {
                    "id": L["id"],
                    "external_id": L.get("external_id"),
                    "title": L.get("title"),
                    "category": L.get("category"),
                    "level": L.get("level_id") or L.get("proficiency"),
                    "age_band": L.get("age_band"),
                    "status": L.get("status"),
                    "production_batch": L.get("production_batch"),
                    "page_count": L.get("page_count"),
                    "question_count": L.get("question_count"),
                    "activity_count": L.get("activity_count"),
                    "review_filename": f"review-batches/{fname}",
                }
            )

    complete = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "export_mode": "read_only",
        "purpose": "independent_linguistic_and_pedagogical_review",
        "encoding": "utf-8",
        "arabic_characters": "readable_ensure_ascii_false",
        "diacritics": "preserved_exactly_as_stored",
        "database_modifications": False,
        "llm_processing": False,
        "content_corrections": False,
        "lesson_count": len(lessons_out),
        "lessons": lessons_out,
    }
    complete_path = out_root / "MADRASTI_ALL_LESSONS_COMPLETE.json"
    complete_text = json.dumps(complete, ensure_ascii=False, indent=2)
    complete_path.write_text(complete_text, encoding="utf-8")

    index_payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "lesson_count": len(index_entries),
        "review_batch_size": BATCH_SIZE,
        "lessons": index_entries,
    }
    (out_root / "MADRASTI_CONTENT_INDEX.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # Integrity reconciliation
    exported_ids = [L["id"] for L in lessons_out]
    missing_ids = sorted(set(db_lesson_ids) - set(exported_ids))
    extra_ids = sorted(set(exported_ids) - set(db_lesson_ids))
    dup_external = [
        eid
        for eid, c in Counter(
            [L.get("external_id") for L in lessons_out if L.get("external_id")]
        ).items()
        if c > 1
    ]
    dup_ids = [i for i, c in Counter(exported_ids).items() if c > 1]

    by_category: dict[str, int] = Counter(str(L.get("category") or "") for L in lessons_out)
    by_level: dict[str, int] = Counter(
        str(L.get("level_id") or L.get("proficiency") or "") for L in lessons_out
    )
    by_batch: dict[str, int] = Counter(str(L.get("production_batch")) for L in lessons_out)
    by_status: dict[str, int] = Counter(str(L.get("status") or "") for L in lessons_out)

    empty_field_lessons = [
        {"id": L["id"], "external_id": L.get("external_id"), "fields": L.get("empty_content_fields")}
        for L in lessons_out
        if L.get("empty_content_fields")
    ]
    missing_answer_lessons = [
        {
            "id": L["id"],
            "external_id": L.get("external_id"),
            "issues": L.get("missing_answer_keys"),
        }
        for L in lessons_out
        if L.get("missing_answer_keys")
    ]
    lessons_with_sf_diff = sum(
        1 for L in lessons_out if (L.get("stored_vs_student_facing_difference_count") or 0) > 0
    )
    total_sf_diffs = sum(L.get("stored_vs_student_facing_difference_count") or 0 for L in lessons_out)

    # Arabic truncation / exactness smoke: compare page text length vs re-serialized
    arabic_truncation_issues: list[dict[str, Any]] = []
    for L in lessons_out:
        for i, p in enumerate((L.get("stored") or {}).get("pages") or []):
            if not isinstance(p, dict):
                continue
            for field in ("text", "recording_script_ar", "note", "sentence"):
                val = p.get(field)
                if not isinstance(val, str) or not val:
                    continue
                # Round-trip through JSON for this field only
                rt = json.loads(json.dumps({field: val}, ensure_ascii=False))[field]
                if rt != val:
                    arabic_truncation_issues.append(
                        {
                            "lesson_id": L["id"],
                            "page_index": i,
                            "field": field,
                            "reason": "json_roundtrip_mismatch",
                        }
                    )

    integrity = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "export_mode": "read_only",
        "database_modifications_occurred": False,
        "confirmation": (
            "Export used SELECT-only SQLAlchemy connections. No UPDATE/INSERT/DELETE. "
            "No content corrections, regenerations, diacritic stripping, or LLM rewrites."
        ),
        "actual_database_lesson_count": db_lesson_count,
        "exported_lesson_count": len(lessons_out),
        "lesson_id_reconciliation": {
            "db_ids": db_lesson_ids,
            "exported_ids": exported_ids,
            "missing_from_export": missing_ids,
            "extra_in_export": extra_ids,
            "complete": missing_ids == [] and extra_ids == [] and len(exported_ids) == db_lesson_count,
        },
        "totals": {
            "educational_pages": db_page_count,
            "activities": db_activity_count,
            "questions": db_question_count,
            "recording_scripts": db_script_count,
            "exported_pages": sum(L.get("page_count") or 0 for L in lessons_out),
            "exported_activities": sum(L.get("activity_count") or 0 for L in lessons_out),
            "exported_questions": sum(L.get("question_count") or 0 for L in lessons_out),
            "exported_recording_scripts": sum(L.get("recording_script_count") or 0 for L in lessons_out),
        },
        "counts_by_category": dict(by_category),
        "counts_by_level": dict(by_level),
        "counts_by_production_batch": dict(by_batch),
        "counts_by_status": dict(by_status),
        "duplicate_identifiers": {
            "duplicate_lesson_ids": dup_ids,
            "duplicate_external_ids": dup_external,
        },
        "missing_or_empty_content_fields": {
            "lesson_count_with_empty_fields": len(empty_field_lessons),
            "lessons": empty_field_lessons,
        },
        "missing_answer_keys": {
            "lesson_count_with_issues": len(missing_answer_lessons),
            "lessons": missing_answer_lessons,
        },
        "stored_vs_student_facing": {
            "lessons_with_differences": lessons_with_sf_diff,
            "total_difference_entries": total_sf_diffs,
            "note": (
                "Differences are expected where student delivery strips answer keys, "
                "hidden scripts, and some library_meta recording/passage fields, "
                "and where media URLs are absolutized."
            ),
        },
        "arabic_preservation": {
            "encoding": "utf-8",
            "ensure_ascii": False,
            "json_roundtrip_mismatches": arabic_truncation_issues,
            "ok": len(arabic_truncation_issues) == 0,
        },
        "could_not_export": export_errors,
        "complete_file_sha256": _sha256_text(complete_text),
        "complete_file_bytes": complete_path.stat().st_size,
        "review_batch_files": sorted(p.name for p in review_dir.glob("review-batch-*.json")),
    }
    (out_root / "MADRASTI_EXPORT_INTEGRITY_REPORT.json").write_text(
        json.dumps(integrity, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    return {
        "out_root": str(out_root),
        "lesson_count": len(lessons_out),
        "db_lesson_count": db_lesson_count,
        "integrity_complete": integrity["lesson_id_reconciliation"]["complete"],
        "export_errors": export_errors,
        "complete_bytes": complete_path.stat().st_size,
    }


def _copy_catalog(repo_root: Path, out_root: Path) -> dict[str, Any]:
    src = repo_root / "content" / "madrasti-curriculum-pilot" / "exercise-catalog.json"
    dest_dir = out_root / "original-master-catalog"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / "exercise-catalog.json"
    shutil.copy2(src, dest)
    text_src = src.read_text(encoding="utf-8")
    text_dest = dest.read_text(encoding="utf-8")
    data = json.loads(text_src)
    # catalog may be list or object with activities
    if isinstance(data, list):
        count = len(data)
    elif isinstance(data, dict):
        count = len(data.get("activities") or data.get("items") or data.get("exercises") or [])
        if count == 0:
            count = data.get("count") or data.get("total") or len(data)
    else:
        count = None
    return {
        "source": str(src),
        "copied_to": str(dest.relative_to(out_root)),
        "bytes": dest.stat().st_size,
        "sha256_source": _sha256_text(text_src),
        "sha256_copy": _sha256_text(text_dest),
        "unchanged": text_src == text_dest,
        "entry_count_heuristic": count,
    }


def _zip_folder(folder: Path, zip_path: Path) -> dict[str, Any]:
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(folder.rglob("*")):
            if path.is_file():
                zf.write(path, arcname=str(path.relative_to(folder.parent)))
    return {"zip_path": str(zip_path), "bytes": zip_path.stat().st_size}


async def main() -> None:
    repo_root = _find_repo_root()
    out_base = Path(sys.argv[1]) if len(sys.argv) > 1 else (repo_root / "content" / "exports")
    out_root = out_base / EXPORT_FOLDER_NAME
    if out_root.exists():
        shutil.rmtree(out_root)
    out_root.mkdir(parents=True, exist_ok=True)

    summary = await _export_all(out_root)
    catalog_info = _copy_catalog(repo_root, out_root)
    # Attach catalog info into integrity report
    integrity_path = out_root / "MADRASTI_EXPORT_INTEGRITY_REPORT.json"
    integrity = json.loads(integrity_path.read_text(encoding="utf-8"))
    integrity["original_master_catalog"] = catalog_info
    integrity_path.write_text(json.dumps(integrity, ensure_ascii=False, indent=2), encoding="utf-8")

    zip_path = out_base / f"{EXPORT_FOLDER_NAME}.zip"
    zip_info = _zip_folder(out_root, zip_path)

    readme = {
        "title": "Madrasti Educational Full Audit Export",
        "purpose": "Independent linguistic and pedagogical review",
        "files": [
            "MADRASTI_ALL_LESSONS_COMPLETE.json",
            "review-batches/review-batch-*.json (max 25 complete lessons each)",
            "MADRASTI_CONTENT_INDEX.json",
            "MADRASTI_EXPORT_INTEGRITY_REPORT.json",
            "original-master-catalog/exercise-catalog.json",
        ],
        "notes": [
            "stored = exact DB educational data including answer keys and hidden scripts",
            "student_facing = effective delivery after existing app transforms (no invented UI)",
            "No database modifications. No content corrections. No LLM rewrites.",
        ],
        "summary": summary,
        "catalog": catalog_info,
        "zip": zip_info,
    }
    (out_root / "README_EXPORT.json").write_text(
        json.dumps(readme, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    # Re-zip to include README
    zip_info = _zip_folder(out_root, zip_path)

    print(
        json.dumps(
            {
                "ok": True,
                "folder": str(out_root),
                "zip": zip_info,
                "lesson_count": summary["lesson_count"],
                "db_lesson_count": summary["db_lesson_count"],
                "integrity_complete": summary["integrity_complete"],
                "export_errors": summary["export_errors"],
                "complete_bytes": summary["complete_bytes"],
                "catalog_unchanged": catalog_info["unchanged"],
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    import asyncio

    asyncio.run(main())
