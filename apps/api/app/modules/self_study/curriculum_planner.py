"""Objective-aware curriculum planning (D1–D3, D7).

Hard prerequisite locks. Placement weaknesses add early reinforcement.
Latest objective evidence drives selection. No invented lesson IDs.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import objective_graph as ograph
from app.modules.self_study import proficiency_mapping as pmap
from app.modules.self_study import skills_taxonomy as tax


def _starting_band(placement: dict[str, Any], learner: SelfStudyLearner) -> str:
    level = placement.get("starting_level") or {}
    code = level.get("code") if isinstance(level, dict) else None
    return pmap.resolve_band(placement_code=code)


async def _rank_entries(
    db: AsyncSession,
    entries: list[SelfStudySkillMapEntry],
    objective: dict[str, Any],
    *,
    used_lessons: set[int],
    gaps: list[dict[str, Any]],
) -> list[SelfStudySkillMapEntry]:
    ranked: list[SelfStudySkillMapEntry] = []
    allowed_bands = set(pmap.bands_suitable_for_learner(objective["band"]))
    for e in entries:
        if e.lesson_id in used_lessons:
            continue
        lesson = await db.get(StudyLesson, e.lesson_id)
        if lesson is None or not inv.lesson_catalog_eligible(lesson):
            continue
        meta = inv.parse_library_meta(lesson.library_meta_json)
        lesson_band = pmap.resolve_band(
            level_id=str(meta.get("level_id") or "") or None,
            proficiency=e.proficiency,
        )
        if lesson_band not in allowed_bands:
            continue
        if objective.get("requires_audio") and not e.has_audio:
            gaps.append(
                {
                    "code": "missing_audio_for_objective",
                    "objective_id": objective["id"],
                    "lesson_id": e.lesson_id,
                }
            )
            continue
        ranked.append(e)
    ranked.sort(key=lambda e: (e.sequence_hint, e.id))
    return ranked


async def _lesson_for_objective(
    db: AsyncSession,
    objective: dict[str, Any],
    *,
    independent: bool,
    age_band: str | None,
    used_lessons: set[int],
) -> tuple[SelfStudySkillMapEntry | None, StudyLesson | None, list[dict[str, Any]], str | None]:
    """Return entry, lesson, gaps, age_fallback_note.

    D1: older beginners may use foundation content from adjacent age bands when
    same-age catalogue has no suitable approved mapping — never invent content.
    """
    gaps: list[dict[str, Any]] = []
    skill = objective["skill"]
    age_note = None
    entries, g = await cur_eng.approved_mapped_lessons(
        db,
        skill_ids=[skill],
        independent_only=independent,
        age_band=age_band,
    )
    gaps.extend(g)
    ranked = await _rank_entries(db, entries, objective, used_lessons=used_lessons, gaps=gaps)

    if not ranked and age_band:
        # Fallback: any age band for foundation/beginner objectives (age-appropriate note)
        entries_any, g2 = await cur_eng.approved_mapped_lessons(
            db,
            skill_ids=[skill],
            independent_only=independent,
            age_band=None,
        )
        gaps.extend(g2)
        ranked = await _rank_entries(db, entries_any, objective, used_lessons=used_lessons, gaps=gaps)
        if ranked:
            age_note = f"age_band_fallback_from:{age_band}"

    if not ranked:
        gaps.append(
            {
                "code": "no_mapped_lesson_for_objective",
                "objective_id": objective["id"],
                "skill_id": skill,
            }
        )
        return None, None, gaps, None
    chosen = ranked[0]
    lesson = await db.get(StudyLesson, chosen.lesson_id)
    return chosen, lesson, gaps, age_note


async def plan_curriculum_items(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    skill_plan: dict[str, Any],
    placement: dict[str, Any],
    independent: bool,
    session_minutes: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    gaps: list[dict[str, Any]] = []
    items: list[dict[str, Any]] = []
    used_lessons: set[int] = set()
    locked: list[dict[str, Any]] = []

    starting_band = _starting_band(placement, learner)
    suitable_bands = pmap.bands_suitable_for_learner(starting_band)
    mastered = await oev.mastered_objective_ids(db, learner.id)
    evidence_map = await oev.load_evidence_map(db, learner.id)
    # Planning satisfaction: mastered evidence OR already sequenced earlier in this plan.
    # Runtime Start/Continue still requires demonstrated evidence (hard gate).
    planned_satisfied: set[str] = set(mastered)

    # Candidate objectives from comprehensive skills within suitable bands
    candidates = ograph.objectives_for_skills(
        skill_plan.get("comprehensive_skills") or tax.age_band_skills(learner.age_band),
        bands=suitable_bands,
    )

    # Ensure reinforcement skills' foundational objectives appear early
    reinforce_skills = skill_plan.get("reinforcement_skills") or []
    early_reinforce = ograph.objectives_for_skills(reinforce_skills, bands=suitable_bands)

    meta: dict[str, Any] = {
        "planner": "objective_graph_v1",
        "graph_version": ograph.GRAPH_VERSION,
        "mapping_version": pmap.MAPPING_VERSION,
        "starting_band": starting_band,
        "suitable_bands": suitable_bands,
        "mastered_objectives": sorted(mastered),
        "skill_distribution": {},
        "objective_distribution": {},
        "session_minutes": session_minutes,
        "evidence": oev.evidence_summary(evidence_map),
    }

    async def add_objective(
        objective: dict[str, Any],
        *,
        reason: str,
        reason_ar: str,
        weight: str,
        force_early: bool = False,
    ) -> None:
        nonlocal planned_satisfied
        oid = objective["id"]
        if any(it.get("objective_id") == oid and it.get("lesson_id") for it in items):
            return
        if not ograph.prerequisites_met(oid, planned_satisfied):
            missing = ograph.locked_reason(oid, planned_satisfied)
            # Schedule missing prerequisites first (ordered unlock chain)
            for mid in missing:
                pre = ograph.get_objective(mid)
                if pre:
                    await add_objective(
                        pre,
                        reason=f"prerequisite_for:{oid}",
                        reason_ar=f"متطلب سابق للهدف {oid}",
                        weight="prerequisite",
                    )
            # Re-check after scheduling prereqs into this plan
            if not ograph.prerequisites_met(oid, planned_satisfied):
                locked.append(
                    {
                        "objective_id": oid,
                        "missing_prerequisites": ograph.locked_reason(oid, planned_satisfied),
                        "status": "locked",
                    }
                )
                gaps.append(
                    {
                        "code": "objective_locked_hard_prerequisite",
                        "objective_id": oid,
                        "requires": ograph.locked_reason(oid, planned_satisfied),
                    }
                )
                return

        entry, lesson, g, age_note = await _lesson_for_objective(
            db,
            objective,
            independent=independent,
            age_band=learner.age_band,
            used_lessons=used_lessons,
        )
        gaps.extend(g)
        if entry is None or lesson is None:
            return
        sel_reason = reason + (f"|{age_note}" if age_note else "")
        # Runtime gate: only evidence-mastered prereqs → available; else sequenced_locked_until_evidence
        runtime_unlocked = ograph.prerequisites_met(oid, mastered)
        item = {
            "lesson_id": entry.lesson_id,
            "external_id": lesson.external_id,
            "title": lesson.title,
            "skill_id": objective["skill"],
            "objective_id": oid,
            "objective_title_ar": objective.get("title_ar"),
            "objective_title_en": objective.get("title_en"),
            "band": objective["band"],
            "estimated_minutes": entry.estimated_minutes or 15,
            "requires_adult_assistance": entry.requires_adult_assistance
            or bool(objective.get("requires_adult_assistance")),
            "objectives_ar": entry.learning_objective_ar or objective.get("title_ar"),
            "proficiency": entry.proficiency,
            "difficulty": entry.difficulty,
            "prerequisites": objective.get("prerequisite_ids") or [],
            "selection_reason": sel_reason,
            "selection_reason_ar": reason_ar,
            "weight": weight,
            "status": "unlocked" if runtime_unlocked else "sequenced_awaiting_evidence",
            "runtime_start_allowed": runtime_unlocked,
            "age_band_fallback": age_note,
        }
        if force_early:
            items.insert(0, item)
        else:
            items.append(item)
        used_lessons.add(entry.lesson_id)
        planned_satisfied.add(oid)
        meta["skill_distribution"][objective["skill"]] = meta["skill_distribution"].get(objective["skill"], 0) + 1
        meta["objective_distribution"][oid] = meta["objective_distribution"].get(oid, 0) + 1

    # 1) Early reinforcement objectives first (D7 / framework: distribute from earliest sessions)
    for obj in early_reinforce:
        if obj["id"] in mastered:
            continue
        await add_objective(
            obj,
            reason=f"placement_weakness_early_reinforcement:{obj['skill']}",
            reason_ar=f"تعزيز مبكر لضعف التعيين: {obj.get('title_ar')}",
            weight="reinforcement",
            force_early=True,
        )

    # 2) Comprehensive unlocked objectives
    for obj in candidates:
        if obj["id"] in mastered and obj["skill"] not in reinforce_skills:
            # Reduce unnecessary repetition of mastered material
            continue
        if any(it.get("objective_id") == obj["id"] for it in items):
            continue
        await add_objective(
            obj,
            reason=f"comprehensive_objective:{obj['band']}",
            reason_ar=f"هدف شامل: {obj.get('title_ar')}",
            weight="core",
        )

    # 3) Diagnostic for unassessed skills (not failed)
    for skill in skill_plan.get("diagnostic_skills") or []:
        objs = ograph.objectives_for_skills([skill], bands=suitable_bands)
        for obj in objs[:1]:
            if any(it.get("objective_id") == obj["id"] for it in items):
                continue
            await add_objective(
                obj,
                reason=f"diagnostic_unassessed:{skill}",
                reason_ar=f"تشخيص لمهارة غير مختبرة: {obj.get('title_ar')}",
                weight="diagnostic",
            )

    # Locked dependents kept as conditional plan entries (no lesson until unlocked)
    for lock in locked:
        oid = lock["objective_id"]
        if any(it.get("objective_id") == oid for it in items):
            continue
        obj = ograph.get_objective(oid)
        if not obj:
            continue
        items.append(
            {
                "lesson_id": None,
                "objective_id": oid,
                "skill_id": obj["skill"],
                "objective_title_ar": obj.get("title_ar"),
                "objective_title_en": obj.get("title_en"),
                "band": obj["band"],
                "estimated_minutes": 0,
                "prerequisites": lock.get("missing_prerequisites") or [],
                "selection_reason": "conditionally_planned_locked",
                "selection_reason_ar": "مخطط شرطياً — مقفل حتى تتحقق المتطلبات",
                "weight": "locked",
                "status": "locked",
            }
        )

    meta["locked_objectives"] = locked

    if not any(it.get("lesson_id") for it in items):
        gaps.append(
            {
                "code": "no_suitable_approved_content",
                "message_en": "No unlocked approved mapped lessons for current objectives.",
                "message_ar": "لا توجد دروس معتمدة مفتوحة للأهداف الحالية.",
            }
        )

    return items, gaps, meta


def build_review_activities(
    curriculum_items: list[dict[str, Any]],
    *,
    completed_lesson_ids: set[int],
    max_items: int = 4,
) -> list[dict[str, Any]]:
    """Executable review from previously studied objectives/lessons (D7)."""
    studied = [
        it
        for it in curriculum_items
        if it.get("lesson_id") and int(it["lesson_id"]) in completed_lesson_ids and it.get("status") != "locked"
    ]
    if not studied:
        # Fall back to sequenced plan items with real lesson IDs (still not invented)
        studied = [
            it
            for it in curriculum_items
            if it.get("lesson_id")
            and it.get("status") != "locked"
            and it.get("weight") in ("reinforcement", "core", "prerequisite", "diagnostic")
        ]
    out = []
    for it in studied[:max_items]:
        out.append(
            {
                "lesson_id": it["lesson_id"],
                "external_id": it.get("external_id"),
                "title": it.get("title"),
                "skill_id": it.get("skill_id"),
                "objective_id": it.get("objective_id"),
                "selection_reason": "cumulative_review_studied_objective",
                "selection_reason_ar": "مراجعة تراكمية لهدف مدروس",
            }
        )
    return out


def build_monthly_activities(
    curriculum_items: list[dict[str, Any]],
    *,
    studied_objective_ids: set[str],
    max_items: int = 6,
) -> list[dict[str, Any]]:
    """Monthly assessment covers studied objectives only (D7)."""
    studied = [
        it
        for it in curriculum_items
        if it.get("lesson_id")
        and it.get("objective_id") in studied_objective_ids
        and it.get("status") != "locked"
    ]
    if not studied:
        return []
    return [
        {
            "lesson_id": it["lesson_id"],
            "external_id": it.get("external_id"),
            "title": it.get("title"),
            "skill_id": it.get("skill_id"),
            "objective_id": it.get("objective_id"),
            "selection_reason": "monthly_assessment_studied_only",
            "selection_reason_ar": "تقييم شهري للمادة المدروسة فقط",
        }
        for it in studied[:max_items]
    ]
