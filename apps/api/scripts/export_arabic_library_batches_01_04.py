#!/usr/bin/env python3
"""Read-only export of Arabic Library batches 01–04 for external Batch 05 prep.

Does NOT modify, repair, regenerate, or delete any content.
Preserves Arabic text exactly as stored (UTF-8, diacritics intact).
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

# Allow running from apps/api with PYTHONPATH=.
from app.core.config import settings
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion

try:
    from app.modules.study.content_schemas import (
        CATEGORY_LABELS_AR,
        CATEGORY_TEMPLATES,
    )
    from app.modules.study.template_registry import TEMPLATE_META, TEMPLATE_TYPE_MAP
except Exception:  # pragma: no cover - still export core data if imports fail
    CATEGORY_LABELS_AR = {}
    CATEGORY_TEMPLATES = {}
    TEMPLATE_META = {}
    TEMPLATE_TYPE_MAP = {}

def _repo_pack_candidate() -> Path | None:
    here = Path(__file__).resolve()
    for parent in here.parents:
        cand = parent / "content" / "madrasti-curriculum-pilot"
        if (cand / "batches" / "batch-001.json").exists():
            return cand
    return None


ROOT_CANDIDATES = [
    Path("/www/madrasti/content/madrasti-curriculum-pilot"),
    Path(r"C:\Madrasti\content\madrasti-curriculum-pilot"),
]
_repo = _repo_pack_candidate()
if _repo is not None:
    ROOT_CANDIDATES.append(_repo)

MAD_RE = re.compile(r"^MAD-AR-0(0[0-9]{2}|1[0-9]{2}|200)$")  # 0001..0200


def _find_pack_root() -> Path:
    for p in ROOT_CANDIDATES:
        if (p / "batches" / "batch-001.json").exists():
            return p
    raise FileNotFoundError("madrasti-curriculum-pilot pack root not found")


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"_unparsed_raw": raw}


def _sha256_text(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _batch_for_external_id(eid: str) -> int | None:
    m = re.match(r"^MAD-AR-(\d{4})$", eid or "")
    if not m:
        return None
    n = int(m.group(1))
    if 1 <= n <= 50:
        return 1
    if 51 <= n <= 100:
        return 2
    if 101 <= n <= 150:
        return 3
    if 151 <= n <= 200:
        return 4
    return None


def _load_pack_section(root: Path) -> dict[str, Any]:
    batches: dict[str, Any] = {}
    batch_stats: list[dict[str, Any]] = []
    for b in (1, 2, 3, 4):
        path = root / "batches" / f"batch-{b:03d}.json"
        doc = _load_json(path)
        acts = doc.get("activities") if isinstance(doc, dict) else []
        q_count = 0
        img_jobs = 0
        rec_jobs = 0
        for a in acts or []:
            q_count += len(a.get("questions") or [])
            img_jobs += len(a.get("image_jobs") or [])
            rec_jobs += len(a.get("recording_jobs") or [])
        batches[str(b)] = doc
        batch_stats.append(
            {
                "batch": b,
                "path": str(path),
                "activity_count": len(acts or []),
                "question_count": q_count,
                "image_job_count": img_jobs,
                "recording_job_count": rec_jobs,
                "sha256_file": _sha256_text(path.read_text(encoding="utf-8")),
            }
        )

    def maybe(name: str) -> Any | None:
        p = root / name
        return _load_json(p) if p.exists() else None

    image_queues = {}
    recording_queues = {}
    for b in (1, 2, 3, 4):
        iq = root / f"image-queue-batch-{b:03d}.json"
        rq = root / f"recording-queue-batch-{b:03d}.json"
        image_queues[str(b)] = {
            "path": str(iq) if iq.exists() else None,
            "present": iq.exists(),
            "data": _load_json(iq) if iq.exists() else None,
        }
        recording_queues[str(b)] = {
            "path": str(rq) if rq.exists() else None,
            "present": rq.exists(),
            "data": _load_json(rq) if rq.exists() else None,
        }

    # Derived indexes from authored batch payloads (read-only; does not invent jobs).
    derived_image_jobs: dict[str, list[Any]] = {}
    derived_recording_jobs: dict[str, list[Any]] = {}
    for b, doc in batches.items():
        imgs: list[Any] = []
        recs: list[Any] = []
        for a in doc.get("activities") or []:
            aid = a.get("id")
            for job in a.get("image_jobs") or []:
                item = dict(job) if isinstance(job, dict) else {"raw": job}
                item.setdefault("activity_id", aid)
                imgs.append(item)
            for job in a.get("recording_jobs") or []:
                item = dict(job) if isinstance(job, dict) else {"raw": job}
                item.setdefault("activity_id", aid)
                recs.append(item)
        derived_image_jobs[b] = imgs
        derived_recording_jobs[b] = recs

    schema_path = root / "content-schema.json"
    return {
        "pack_root": str(root),
        "authored_batches": batches,
        "authored_batch_stats": batch_stats,
        "image_queues": image_queues,
        "recording_queues": recording_queues,
        "derived_jobs_from_authored_batches": {
            "note": "Flattened from authored batch activity.image_jobs / recording_jobs; exact copies.",
            "image_jobs": derived_image_jobs,
            "recording_jobs": derived_recording_jobs,
            "counts": {
                b: {
                    "image_jobs": len(derived_image_jobs[b]),
                    "recording_jobs": len(derived_recording_jobs[b]),
                }
                for b in derived_image_jobs
            },
        },
        "catalog": {
            "exercise_catalog": maybe("exercise-catalog.json"),
            "story_catalog": maybe("story-catalog.json"),
            "batch_plan": maybe("batch-plan.json"),
            "categories": maybe("categories.json"),
            "skills": maybe("skills.json"),
            "levels": maybe("levels.json"),
            "sources": maybe("sources.json"),
        },
        "exchange_schema": {
            "path": str(schema_path) if schema_path.exists() else None,
            "schema": _load_json(schema_path) if schema_path.exists() else None,
            "note": "Draft batch exchange schema (not the live DB schema).",
        },
    }


async def _load_live_lessons() -> dict[str, Any]:
    eng = create_async_engine(settings.database_url)
    lessons_out: list[dict[str, Any]] = []
    async with eng.connect() as conn:
        # Read-only SELECT path
        rows = (
            await conn.execute(
                text(
                    """
                    SELECT id, slug, title, description, status, age_band, category,
                           proficiency, difficulty, estimated_minutes, external_id,
                           external_revision, current_version, cover_url,
                           school_distributed, linguistic_approved, educational_approved,
                           published_at, tags_json, library_meta_json,
                           created_at, updated_at
                    FROM study_lessons
                    WHERE external_id REGEXP '^MAD-AR-0(0[0-9]{2}|1[0-9]{2}|200)$'
                    ORDER BY external_id
                    """
                )
            )
        ).mappings().all()

        for lr in rows:
            eid = str(lr["external_id"] or "")
            lid = int(lr["id"])
            ver_no = int(lr["current_version"] or 1)
            ver = (
                await conn.execute(
                    text(
                        """
                        SELECT id, version, status, content_json, objectives, change_note, created_at
                        FROM study_lesson_versions
                        WHERE lesson_id = :lid AND version = :ver
                        LIMIT 1
                        """
                    ),
                    {"lid": lid, "ver": ver_no},
                )
            ).mappings().first()
            acts = (
                await conn.execute(
                    text(
                        """
                        SELECT id, title, description, activity_type, engine, sequence,
                               max_score, estimated_minutes, standalone_available,
                               depends_on_lesson, h5p_package_path, payload_json,
                               lesson_version
                        FROM study_activities
                        WHERE lesson_id = :lid AND lesson_version = :ver
                        ORDER BY sequence, id
                        """
                    ),
                    {"lid": lid, "ver": ver_no},
                )
            ).mappings().all()

            content_raw = ver["content_json"] if ver else None
            content = _loads(content_raw, {})
            pages = content.get("pages") if isinstance(content, dict) else None
            flow = content.get("flow") if isinstance(content, dict) else None
            activities = []
            for a in acts:
                payload = _loads(a["payload_json"], {})
                activities.append(
                    {
                        "id": int(a["id"]),
                        "title": a["title"],
                        "description": a["description"],
                        "activity_type": a["activity_type"],
                        "template_id": a["activity_type"],
                        "engine": a["engine"],
                        "sequence": a["sequence"],
                        "max_score": a["max_score"],
                        "estimated_minutes": a["estimated_minutes"],
                        "standalone_available": bool(a["standalone_available"]),
                        "depends_on_lesson": bool(a["depends_on_lesson"]),
                        "h5p_package_path": a["h5p_package_path"],
                        "lesson_version": a["lesson_version"],
                        "payload": payload,
                    }
                )

            lessons_out.append(
                {
                    "batch": _batch_for_external_id(eid),
                    "id": lid,
                    "slug": lr["slug"],
                    "title": lr["title"],
                    "description": lr["description"],
                    "status": lr["status"],
                    "age_band": lr["age_band"],
                    "category": lr["category"],
                    "proficiency": lr["proficiency"],
                    "difficulty": lr["difficulty"],
                    "estimated_minutes": lr["estimated_minutes"],
                    "external_id": eid,
                    "external_revision": lr["external_revision"],
                    "current_version": ver_no,
                    "version_row_id": int(ver["id"]) if ver else None,
                    "version_status": ver["status"] if ver else None,
                    "objectives": ver["objectives"] if ver else None,
                    "change_note": ver["change_note"] if ver else None,
                    "cover_url": lr["cover_url"],
                    "school_distributed": bool(lr["school_distributed"]),
                    "linguistic_approved": bool(lr["linguistic_approved"]),
                    "educational_approved": bool(lr["educational_approved"]),
                    "published_at": lr["published_at"].isoformat()
                    if lr["published_at"]
                    else None,
                    "created_at": lr["created_at"].isoformat()
                    if lr["created_at"]
                    else None,
                    "updated_at": lr["updated_at"].isoformat()
                    if lr["updated_at"]
                    else None,
                    "tags": _loads(lr["tags_json"], []),
                    "library_meta": _loads(lr["library_meta_json"], {}),
                    "pages": pages,
                    "flow": flow,
                    "content": content,
                    "content_json_sha256": _sha256_text(content_raw or ""),
                    "activities": activities,
                }
            )

    by_batch: dict[str, int] = {"1": 0, "2": 0, "3": 0, "4": 0, "other": 0}
    for L in lessons_out:
        b = L.get("batch")
        if b in (1, 2, 3, 4):
            by_batch[str(b)] += 1
        else:
            by_batch["other"] += 1

    return {
        "lesson_count": len(lessons_out),
        "by_batch": by_batch,
        "lessons": lessons_out,
        "note": "Exact current DB snapshot for MAD-AR-0001..0200 (batches 01–04).",
    }


async def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
        "/tmp/madrasti_arabic_library_batches_01_04_export.json"
    )
    root = _find_pack_root()
    pack = _load_pack_section(root)
    live = await _load_live_lessons()

    payload = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "export_mode": "read_only",
        "scope": {
            "batches": [1, 2, 3, 4],
            "external_id_range": "MAD-AR-0001..MAD-AR-0200",
            "purpose": "external_batch_05_preparation",
        },
        "integrity": {
            "content_modified": False,
            "repairs_applied": False,
            "regeneration_performed": False,
            "deletes_performed": False,
            "arabic_encoding": "utf-8",
            "diacritics": "preserved_exactly_as_stored",
        },
        "validation_rules": {
            "exchange_schema": pack.get("exchange_schema"),
            "category_labels_ar": CATEGORY_LABELS_AR,
            "category_templates": CATEGORY_TEMPLATES,
            "template_type_map": TEMPLATE_TYPE_MAP,
            "template_meta": TEMPLATE_META,
            "notes": [
                "Exchange schema validates authored batch JSON packages.",
                "CATEGORY_TEMPLATES / TEMPLATE_* reflect live Madrasti generation/import gates.",
                "Do not invent grade mappings; mapping_status must stay educator-reviewed.",
            ],
        },
        "curriculum_catalog": pack.get("catalog"),
        "image_queues": pack.get("image_queues"),
        "recording_queues": pack.get("recording_queues"),
        "derived_jobs_from_authored_batches": pack.get(
            "derived_jobs_from_authored_batches"
        ),
        "authored_batches": pack.get("authored_batches"),
        "authored_batch_stats": pack.get("authored_batch_stats"),
        "live_lessons": live,
    }

    out.parent.mkdir(parents=True, exist_ok=True)
    # ensure_ascii=False keeps Arabic + diacritics exact
    text_out = json.dumps(payload, ensure_ascii=False, indent=2)
    out.write_text(text_out, encoding="utf-8")

    # Quick diacritic smoke on first authored explanation that has marks
    sample_has_diacritics = False
    for b in ("1", "2", "3", "4"):
        for a in (payload["authored_batches"].get(b) or {}).get("activities") or []:
            expl = str(a.get("explanation_ar") or "")
            if any(ord(ch) in range(0x064B, 0x0653) for ch in expl):
                sample_has_diacritics = True
                break
        if sample_has_diacritics:
            break

    summary = {
        "ok": True,
        "path": str(out),
        "bytes": out.stat().st_size,
        "live_lesson_count": live["lesson_count"],
        "live_by_batch": live["by_batch"],
        "authored_batch_stats": pack["authored_batch_stats"],
        "recording_queues_present": {
            k: bool(v.get("present")) for k, v in (pack.get("recording_queues") or {}).items()
        },
        "image_queues_present": {
            k: bool(v.get("present")) for k, v in (pack.get("image_queues") or {}).items()
        },
        "sample_diacritics_preserved": sample_has_diacritics,
        "sha256": _sha256_text(text_out),
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
