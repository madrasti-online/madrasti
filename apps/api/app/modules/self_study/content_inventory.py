"""Audit existing Arabic Study library for Self Study Skills Map / curriculum."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyActivity, StudyCurriculumEntry, StudyLesson
from app.modules.self_study import skills_taxonomy as tax


def parse_library_meta(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def lesson_catalog_eligible(lesson: StudyLesson) -> bool:
    """Self Study may reference MAD-AR catalog lessons that are not school-published.

    School distribution remains `published` + `school_distributed` and is unchanged.
    Educational gate for curriculum use is an **approved** Skills Map entry.
    """
    if lesson.status == "archived":
        return False
    eid = lesson.external_id or ""
    return eid.startswith("MAD-AR-")


def lesson_inventory_row(lesson: StudyLesson, *, activity_count: int = 0) -> dict[str, Any]:
    meta = parse_library_meta(lesson.library_meta_json)
    category_id = meta.get("category_id") or None
    skills = tax.map_category_to_skills(str(category_id) if category_id else None)
    level_id = meta.get("level_id")
    objectives = meta.get("objectives_ar") if isinstance(meta.get("objectives_ar"), list) else []
    prereqs = meta.get("prerequisite_skills_ar") if isinstance(meta.get("prerequisite_skills_ar"), list) else []
    audio = bool(meta.get("audio_required") or meta.get("audio_availability"))
    tags = []
    if lesson.tags_json:
        try:
            tags = json.loads(lesson.tags_json) or []
        except json.JSONDecodeError:
            tags = []
    return {
        "lesson_id": lesson.id,
        "external_id": lesson.external_id,
        "title": lesson.title,
        "status": lesson.status,
        "age_band": lesson.age_band,
        "difficulty": lesson.difficulty,
        "estimated_minutes": lesson.estimated_minutes or meta.get("estimated_minutes"),
        "category": lesson.category,
        "category_id": category_id,
        "level_id": level_id,
        "proficiency": lesson.proficiency or tax.level_to_proficiency(str(level_id) if level_id else None),
        "proposed_skills": skills,
        "primary_skill_meta": meta.get("primary_skill"),
        "objectives_ar": objectives[:8],
        "prerequisite_skills_ar": prereqs[:8],
        "has_audio_flag": audio,
        "linguistic_approved": bool(lesson.linguistic_approved),
        "educational_approved": bool(lesson.educational_approved),
        "school_distributed": bool(lesson.school_distributed),
        "catalog_eligible": lesson_catalog_eligible(lesson),
        "activity_count": activity_count,
        "tags": tags[:12] if isinstance(tags, list) else [],
        "independent_study_suitable_guess": bool(
            not audio or meta.get("audio_availability") in (True, "available", "ready")
        )
        and lesson.difficulty in (None, "easy", "medium"),
    }


async def audit_arabic_library(db: AsyncSession) -> dict[str, Any]:
    lessons = (
        await db.execute(select(StudyLesson).where(StudyLesson.external_id.like("MAD-AR-%")).order_by(StudyLesson.id))
    ).scalars().all()
    by_status = Counter(l.status for l in lessons)
    acts_total = (await db.execute(select(func.count()).select_from(StudyActivity))).scalar() or 0
    ents = (await db.execute(select(func.count()).select_from(StudyCurriculumEntry))).scalar() or 0

    lids = [l.id for l in lessons]
    act_counts: dict[int, int] = {}
    if lids:
        rows = (
            await db.execute(
                select(StudyActivity.lesson_id, func.count())
                .where(StudyActivity.lesson_id.in_(lids))
                .group_by(StudyActivity.lesson_id)
            )
        ).all()
        act_counts = {int(a): int(c) for a, c in rows}

    rows = [lesson_inventory_row(l, activity_count=act_counts.get(l.id, 0)) for l in lessons]
    skill_coverage: dict[str, int] = defaultdict(int)
    age_counts: Counter[str] = Counter()
    cat_counts: Counter[str] = Counter()
    for r in rows:
        age_counts[str(r.get("age_band") or "unknown")] += 1
        cat_counts[str(r.get("category_id") or "unknown")] += 1
        for s in r.get("proposed_skills") or []:
            skill_coverage[s] += 1

    map_rows = (await db.execute(select(SelfStudySkillMapEntry))).scalars().all()
    map_by_status = Counter(m.approval_status for m in map_rows)
    mapped_lesson_ids = {m.lesson_id for m in map_rows}
    unmapped = [r for r in rows if r["lesson_id"] not in mapped_lesson_ids]

    missing_skills = [s for s in tax.SKILLS if skill_coverage.get(s, 0) == 0]

    return {
        "audited_lesson_count": len(rows),
        "activities_total": int(acts_total),
        "curriculum_entries": int(ents),
        "by_status": dict(by_status),
        "by_age_band": dict(age_counts),
        "by_category_id": dict(cat_counts),
        "skill_coverage_from_categories": dict(skill_coverage),
        "missing_category_bridge_skills": missing_skills,
        "skills_map": {
            "total": len(map_rows),
            "by_status": dict(map_by_status),
            "mapped_lesson_ids": len(mapped_lesson_ids),
            "unmapped_lesson_count": len(unmapped),
        },
        "published_count": sum(1 for r in rows if r["status"] == "published"),
        "catalog_eligible_count": sum(1 for r in rows if r["catalog_eligible"]),
        "lessons": rows,
        "unmapped_external_ids_sample": [u["external_id"] for u in unmapped[:40]],
        "notes": [
            "Study Studio published count may be 0; Self Study uses approved Skills Map as educational gate.",
            "school_distributed is never modified by Self Study mapping.",
            "Unverified mappings must remain pending until administrator approval.",
        ],
    }
