"""Objective-level evidence read/write for Arabic Self Study adaptation (D2/D7)."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyObjectiveEvidence
from app.modules.self_study import objective_graph as ograph


def evaluate_mastery(obj: dict[str, Any], row: SelfStudyObjectiveEvidence) -> str:
    crit = obj.get("mastery_criteria") or {}
    min_correct = int(crit.get("min_correct") or 3)
    min_attempts = int(crit.get("min_attempts") or 4)
    min_acc = float(crit.get("min_accuracy") or 0.75)
    min_occ = int(crit.get("independent_occasions") or 2)
    if row.total <= 0:
        return "developing"
    acc = (row.correct / row.total) if row.total else 0.0
    if row.total >= min_attempts and row.correct >= min_correct and acc >= min_acc and row.occasions >= min_occ:
        return "mastered"
    if row.total < 3:
        return "limited"
    return "developing"


async def load_evidence_map(db: AsyncSession, learner_id: int) -> dict[str, SelfStudyObjectiveEvidence]:
    rows = (
        await db.execute(
            select(SelfStudyObjectiveEvidence).where(SelfStudyObjectiveEvidence.learner_id == learner_id)
        )
    ).scalars().all()
    return {r.objective_id: r for r in rows}


async def mastered_objective_ids(db: AsyncSession, learner_id: int) -> set[str]:
    m = await load_evidence_map(db, learner_id)
    return {oid for oid, row in m.items() if row.status == "mastered"}


async def record_objective_attempt(
    db: AsyncSession,
    learner_id: int,
    objective_id: str,
    *,
    correct: int,
    total: int,
    provenance: str = "activity",
    extra: dict[str, Any] | None = None,
) -> SelfStudyObjectiveEvidence:
    obj = ograph.get_objective(objective_id) or {
        "id": objective_id,
        "skill": None,
        "mastery_criteria": {},
        "graph_version": ograph.GRAPH_VERSION,
    }
    row = (
        await db.execute(
            select(SelfStudyObjectiveEvidence).where(
                SelfStudyObjectiveEvidence.learner_id == learner_id,
                SelfStudyObjectiveEvidence.objective_id == objective_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = SelfStudyObjectiveEvidence(
            learner_id=learner_id,
            objective_id=objective_id,
            skill_id=obj.get("skill"),
            graph_version=obj.get("graph_version") or ograph.GRAPH_VERSION,
        )
        db.add(row)
    row.correct = int(row.correct or 0) + int(correct)
    row.total = int(row.total or 0) + int(total)
    row.occasions = int(row.occasions or 0) + 1
    row.provenance = provenance
    row.last_result_json = json.dumps(
        {"correct": correct, "total": total, "extra": extra or {}}, ensure_ascii=False
    )
    row.status = evaluate_mastery(obj, row)
    await db.flush()
    return row


async def seed_placement_into_objectives(
    db: AsyncSession,
    learner: SelfStudyLearner,
    placement: dict[str, Any],
) -> list[str]:
    """Map placement skill signals to provisional objective evidence (not blanket mastery)."""
    touched: list[str] = []
    strength_skills = {r.get("skill") for r in (placement.get("strengths") or []) if r.get("skill")}
    weak_skills = {r.get("skill") for r in (placement.get("weak") or []) if r.get("skill")}
    # Only touch the earliest objective per skill — never blanket-master subordinates
    seen_skills: set[str] = set()
    for obj in ograph.objectives_for_skills(sorted(strength_skills | weak_skills)):
        skill = obj["skill"]
        if skill in seen_skills:
            continue
        seen_skills.add(skill)
        existing = (
            await db.execute(
                select(SelfStudyObjectiveEvidence).where(
                    SelfStudyObjectiveEvidence.learner_id == learner.id,
                    SelfStudyObjectiveEvidence.objective_id == obj["id"],
                )
            )
        ).scalar_one_or_none()
        if existing is not None and existing.provenance != "placement":
            continue
        if skill in strength_skills:
            await record_objective_attempt(
                db,
                learner.id,
                obj["id"],
                correct=2,
                total=3,
                provenance="placement",
                extra={"note": "provisional_placement_strength_not_mastery"},
            )
            touched.append(obj["id"])
        elif skill in weak_skills:
            await record_objective_attempt(
                db,
                learner.id,
                obj["id"],
                correct=1,
                total=4,
                provenance="placement",
                extra={"note": "placement_weakness_signal"},
            )
            touched.append(obj["id"])
    return touched


def evidence_summary(rows: dict[str, SelfStudyObjectiveEvidence]) -> dict[str, Any]:
    by_status: dict[str, list[str]] = {}
    for oid, r in rows.items():
        by_status.setdefault(r.status, []).append(oid)
    return {
        "count": len(rows),
        "by_status": {k: sorted(v) for k, v in by_status.items()},
        "mastered": sorted(by_status.get("mastered") or []),
        "developing": sorted(by_status.get("developing") or []),
        "limited": sorted(by_status.get("limited") or []),
    }
