"""Batch propose Skills Map entries from existing lesson metadata. Never auto-approves."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import skills_taxonomy as tax


def _difficulty_int(lesson: StudyLesson, meta: dict[str, Any]) -> int:
    d = lesson.difficulty or meta.get("difficulty") or "medium"
    if isinstance(d, int):
        return max(1, min(3, d))
    return tax.DIFFICULTY_TO_INT.get(str(d), 2)


def propose_entries_for_lesson(lesson: StudyLesson) -> list[dict[str, Any]]:
    if not inv.lesson_catalog_eligible(lesson):
        return []
    meta = inv.parse_library_meta(lesson.library_meta_json)
    category_id = meta.get("category_id")
    skills = tax.map_category_to_skills(str(category_id) if category_id else None)
    if not skills:
        # Fallback: try Arabic category label aliases via resolve would be heavier; skip unknown.
        return []
    objectives = meta.get("objectives_ar") if isinstance(meta.get("objectives_ar"), list) else []
    obj_ar = objectives[0] if objectives else None
    prereq_skills = []
    for s in skills:
        prereq_skills.extend(tax.PREREQUISITES.get(s, []))
    prereq_skills = sorted(set(prereq_skills))
    age_bands = [lesson.age_band] if lesson.age_band else []
    level_id = str(meta.get("level_id") or "")
    # Sequence: level * 100 + difficulty
    level_num = int(level_id[1]) if level_id.startswith("L") and level_id[1:].isdigit() else 3
    diff_i = _difficulty_int(lesson, meta)
    has_audio = bool(meta.get("audio_required") or meta.get("audio_availability"))
    independent = lesson.difficulty in (None, "easy", "medium") and category_id != "listening"
    minutes = lesson.estimated_minutes or meta.get("estimated_minutes") or 15
    try:
        minutes = int(minutes)
    except (TypeError, ValueError):
        minutes = 15

    out: list[dict[str, Any]] = []
    for idx, skill_id in enumerate(skills):
        out.append(
            {
                "skill_id": skill_id,
                "lesson_id": lesson.id,
                "learning_objective_ar": obj_ar,
                "prerequisites_json": json.dumps(prereq_skills if idx == 0 else tax.PREREQUISITES.get(skill_id, []), ensure_ascii=False),
                "age_bands_json": json.dumps(age_bands, ensure_ascii=False),
                "proficiency": lesson.proficiency or tax.level_to_proficiency(level_id or None),
                "difficulty": diff_i,
                "sequence_hint": level_num * 100 + diff_i * 10 + idx,
                "estimated_minutes": minutes,
                "requires_adult_assistance": bool(category_id in ("listening", "literature") and lesson.age_band in ("4-6", "7-9")),
                "has_audio": has_audio,
                "has_visual_explanation": True,
                "independent_study_suitable": independent and not (category_id == "listening" and not has_audio),
                "approval_status": "pending",
                "mapping_source": "library_meta_category",
                "mapping_confidence": "high" if category_id in tax.CATEGORY_TO_SKILLS else "low",
            }
        )
    return out


async def batch_propose_skill_map(
    db: AsyncSession,
    *,
    limit: int | None = None,
    only_unmapped: bool = True,
) -> dict[str, Any]:
    lessons = (
        await db.execute(
            select(StudyLesson).where(StudyLesson.external_id.like("MAD-AR-%")).order_by(StudyLesson.external_id)
        )
    ).scalars().all()
    if limit is not None:
        lessons = lessons[:limit]

    existing = (
        await db.execute(select(SelfStudySkillMapEntry))
    ).scalars().all()
    existing_pairs = {(e.lesson_id, e.skill_id) for e in existing}

    created = 0
    skipped = 0
    samples: list[dict[str, Any]] = []
    for lesson in lessons:
        proposals = propose_entries_for_lesson(lesson)
        if not proposals:
            skipped += 1
            continue
        for prop in proposals:
            key = (prop["lesson_id"], prop["skill_id"])
            if only_unmapped and key in existing_pairs:
                skipped += 1
                continue
            # Strip non-column keys (instruction_language is VARCHAR(16))
            source = prop.pop("mapping_source", None)
            confidence = prop.pop("mapping_confidence", None)
            row = SelfStudySkillMapEntry(**prop)
            # Compact provenance only — full source stays in admin list via mapping heuristics
            if not row.instruction_language:
                conf = "h" if confidence == "high" else "l"
                row.instruction_language = f"ar|{conf}"[:16]
            db.add(row)
            existing_pairs.add(key)
            created += 1
            if len(samples) < 15:
                samples.append(
                    {
                        "lesson_id": lesson.id,
                        "external_id": lesson.external_id,
                        "title": lesson.title,
                        "skill_id": prop["skill_id"],
                        "approval_status": "pending",
                        "source": source,
                        "confidence": confidence,
                    }
                )
    await db.flush()
    return {
        "created_pending": created,
        "skipped": skipped,
        "sample": samples,
        "note": "All new mappings are pending. None were auto-approved.",
    }


async def bulk_set_approval(
    db: AsyncSession,
    *,
    entry_ids: list[int],
    status: str,
    admin_user_id: int,
) -> dict[str, Any]:
    if status not in ("approved", "rejected", "pending", "fixture"):
        raise ValueError("invalid status")
    updated = 0
    now = datetime.now(timezone.utc)
    for eid in entry_ids:
        row = await db.get(SelfStudySkillMapEntry, eid)
        if row is None:
            continue
        row.approval_status = status
        if status == "approved":
            row.approved_by_user_id = admin_user_id
            row.approved_at = now
        elif status == "fixture":
            # Dev/test fixture — not educator educational approval (D8)
            row.approved_by_user_id = admin_user_id
            row.approved_at = now
        elif status == "pending":
            row.approved_by_user_id = None
            row.approved_at = None
        updated += 1
    await db.flush()
    return {"updated": updated, "status": status}


async def list_skill_map(
    db: AsyncSession,
    *,
    approval_status: str | None = None,
    skill_id: str | None = None,
    limit: int = 200,
    offset: int = 0,
) -> dict[str, Any]:
    stmt = select(SelfStudySkillMapEntry).order_by(SelfStudySkillMapEntry.id)
    if approval_status:
        stmt = stmt.where(SelfStudySkillMapEntry.approval_status == approval_status)
    if skill_id:
        stmt = stmt.where(SelfStudySkillMapEntry.skill_id == skill_id)
    rows = (await db.execute(stmt.offset(offset).limit(limit))).scalars().all()
    items = []
    for r in rows:
        lesson = await db.get(StudyLesson, r.lesson_id)
        items.append(
            {
                "id": r.id,
                "skill_id": r.skill_id,
                "lesson_id": r.lesson_id,
                "external_id": lesson.external_id if lesson else None,
                "title": lesson.title if lesson else None,
                "lesson_status": lesson.status if lesson else None,
                "learning_objective_ar": r.learning_objective_ar,
                "prerequisites": json.loads(r.prerequisites_json or "[]"),
                "age_bands": json.loads(r.age_bands_json or "[]"),
                "proficiency": r.proficiency,
                "difficulty": r.difficulty,
                "sequence_hint": r.sequence_hint,
                "estimated_minutes": r.estimated_minutes,
                "independent_study_suitable": r.independent_study_suitable,
                "requires_adult_assistance": r.requires_adult_assistance,
                "approval_status": r.approval_status,
                "provenance": r.instruction_language,
            }
        )
    return {"items": items, "count": len(items), "offset": offset, "limit": limit}
