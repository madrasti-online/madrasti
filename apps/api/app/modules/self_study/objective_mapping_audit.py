"""Audit objective ↔ lesson mappings for educational suitability (not skill-only)."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.self_study import objective_graph as ograph
from app.modules.self_study.content_inventory import lesson_catalog_eligible
from app.modules.study.lesson_flow import parse_content


def _text_blob(lesson: StudyLesson, content: dict[str, Any], objective: dict[str, Any]) -> str:
    parts = [lesson.title or "", lesson.external_id or ""]
    for p in content.get("pages") or []:
        if isinstance(p, dict):
            parts.append(str(p.get("title") or ""))
            parts.append(str(p.get("text") or "")[:500])
    parts.append(objective.get("title_ar") or "")
    parts.append(objective.get("title_en") or "")
    return " ".join(parts).lower()


def _heuristic_suitability(
    *,
    objective: dict[str, Any],
    lesson: StudyLesson,
    entry: SelfStudySkillMapEntry,
    content: dict[str, Any],
    activity_types: list[str],
) -> dict[str, Any]:
    """Conservative educational heuristics — gaps reported, never invent suitability."""
    issues: list[dict[str, str]] = []
    blob = _text_blob(lesson, content, objective)
    cats = set(objective.get("category_ids") or [])
    skill = objective["skill"]

    # Skill mismatch on map entry
    if entry.skill_id != skill and entry.skill_id not in cats:
        issues.append(
            {
                "code": "skill_mismatch",
                "message_en": f"Map skill '{entry.skill_id}' does not match objective skill '{skill}'.",
            }
        )

    # Band / difficulty rough check using entry.proficiency / difficulty
    band = objective.get("band") or ""
    prof = (entry.proficiency or "").lower()
    if band.startswith("foundation") and any(x in prof for x in ("intermediate", "advanced", "l5", "l6")):
        issues.append(
            {
                "code": "unsuitable_difficulty",
                "message_en": "Mapped lesson proficiency looks advanced for a foundation objective.",
            }
        )
    if band.startswith("intermediate") and any(x in prof for x in ("foundation", "beginner", "l1")):
        issues.append(
            {
                "code": "unsuitable_difficulty",
                "message_en": "Mapped lesson proficiency looks too basic for an intermediate objective.",
            }
        )

    if objective.get("requires_audio") and not entry.has_audio:
        issues.append(
            {
                "code": "unavailable_activity_type",
                "message_en": "Objective requires audio but mapped entry has_audio=false.",
            }
        )

    needed = set(objective.get("evidence_types") or [])
    if "activity_score" in needed and not activity_types:
        issues.append(
            {
                "code": "unavailable_activity_type",
                "message_en": "Objective expects scored activities but lesson has none.",
            }
        )

    # Weak title/body overlap with objective keywords (Arabic letters objectives need letter cues)
    if skill in ("letters", "letter_sounds") and "حرف" not in blob and "letter" not in blob:
        issues.append(
            {
                "code": "weak_objective_alignment",
                "message_en": "Lesson text/title shows weak alignment with letter-focused objective.",
            }
        )

    suitable = len(issues) == 0
    return {
        "suitable": suitable,
        "issues": issues,
        "activity_types": activity_types,
        "approval_status": entry.approval_status,
    }


async def audit_objectives(db: AsyncSession) -> dict[str, Any]:
    report: list[dict[str, Any]] = []
    for oid, obj in ograph.OBJECTIVES.items():
        entries = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.skill_id == obj["skill"])
            )
        ).scalars().all()
        # Prefer entries whose learning_objective mentions objective id or title
        mapped: list[dict[str, Any]] = []
        for e in entries:
            lesson = await db.get(StudyLesson, e.lesson_id)
            if lesson is None or not lesson_catalog_eligible(lesson):
                continue
            ver = (
                await db.execute(
                    select(StudyLessonVersion)
                    .where(StudyLessonVersion.lesson_id == lesson.id)
                    .order_by(StudyLessonVersion.version.desc())
                    .limit(1)
                )
            ).scalar_one_or_none()
            content = parse_content(ver.content_json if ver else None)
            acts = (
                await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson.id))
            ).scalars().all()
            types = sorted({a.activity_type for a in acts if a.activity_type})
            suit = _heuristic_suitability(
                objective=obj, lesson=lesson, entry=e, content=content, activity_types=types
            )
            mapped.append(
                {
                    "entry_id": e.id,
                    "lesson_id": lesson.id,
                    "external_id": lesson.external_id,
                    "title": lesson.title,
                    "map_skill_id": e.skill_id,
                    **suit,
                }
            )

        suitable = [m for m in mapped if m.get("suitable")]
        report.append(
            {
                "objective_id": oid,
                "skill": obj["skill"],
                "band": obj["band"],
                "title_en": obj["title_en"],
                "mapped_count": len(mapped),
                "suitable_count": len(suitable),
                "coverage": "ok" if suitable else ("partial" if mapped else "missing"),
                "mappings": mapped[:12],
                "gap": None
                if suitable
                else {
                    "code": "missing_objective_coverage"
                    if not mapped
                    else "no_suitable_objective_mapping",
                    "message_en": (
                        f"No library lessons mapped for objective {oid}."
                        if not mapped
                        else f"Mapped lessons for {oid} failed suitability checks."
                    ),
                },
            }
        )

    missing = [r for r in report if r["coverage"] == "missing"]
    partial = [r for r in report if r["coverage"] == "partial"]
    return {
        "graph_version": ograph.GRAPH_VERSION,
        "objective_count": len(report),
        "missing_coverage": len(missing),
        "partial_coverage": len(partial),
        "ok_coverage": sum(1 for r in report if r["coverage"] == "ok"),
        "objectives": report,
    }
