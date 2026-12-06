"""Objective-level evidence for Arabic Self Study — integrity hardened.

Rules:
- Placement imports are provisional signals only (never synthetic attempt counts).
- Placement import is idempotent (same fingerprint → no duplicate occasions).
- Demonstrated mastery comes only from server-validated activity/review evidence.
- Client-reported scores are stored as unverified and never grant mastery.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyObjectiveEvidence
from app.modules.self_study import objective_graph as ograph

# Provenance classes
PROVENANCE_PLACEMENT = "placement_signal"
PROVENANCE_ACTIVITY = "activity"
PROVENANCE_REVIEW = "review"
PROVENANCE_MONTHLY = "monthly_assessment"
PROVENANCE_DIAGNOSTIC = "diagnostic"
PROVENANCE_CLIENT_UNVERIFIED = "client_reported_unverified"

# Statuses that never count as demonstrated mastery
NON_MASTERY_STATUSES = {"placement_signal", "locked", "unverified"}


def evaluate_mastery(obj: dict[str, Any], row: SelfStudyObjectiveEvidence) -> str:
    """Mastery from demonstrated attempts only — placement signals never master."""
    if (row.provenance or "").startswith("placement") or row.provenance == PROVENANCE_PLACEMENT:
        return "placement_signal"
    if row.provenance == PROVENANCE_CLIENT_UNVERIFIED:
        return "unverified"
    crit = obj.get("mastery_criteria") or {}
    min_correct = int(crit.get("min_correct") or 3)
    min_attempts = int(crit.get("min_attempts") or 4)
    min_acc = float(crit.get("min_accuracy") or 0.75)
    min_occ = int(crit.get("independent_occasions") or 2)
    if int(row.total or 0) <= 0:
        return "developing"
    acc = (row.correct / row.total) if row.total else 0.0
    if (
        row.total >= min_attempts
        and row.correct >= min_correct
        and acc >= min_acc
        and row.occasions >= min_occ
    ):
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
    return {
        oid
        for oid, r in m.items()
        if r.status == "mastered" and r.provenance not in (PROVENANCE_PLACEMENT, PROVENANCE_CLIENT_UNVERIFIED)
        and not (r.provenance or "").startswith("placement")
    }


def placement_fingerprint(placement: dict[str, Any]) -> str:
    """Stable hash of placement skill outcomes used for idempotent import."""
    payload = {
        "strengths": sorted(
            {
                f"{r.get('skill')}:{r.get('correct')}:{r.get('total')}:{r.get('accuracy')}"
                for r in (placement.get("strengths") or [])
                if isinstance(r, dict) and r.get("skill")
            }
        ),
        "weak": sorted(
            {
                f"{r.get('skill')}:{r.get('correct')}:{r.get('total')}:{r.get('accuracy')}"
                for r in (placement.get("weak") or [])
                if isinstance(r, dict) and r.get("skill")
            }
        ),
        "starting": placement.get("starting_level"),
    }
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def _parse_last(row: SelfStudyObjectiveEvidence) -> dict[str, Any]:
    try:
        return json.loads(row.last_result_json or "{}")
    except json.JSONDecodeError:
        return {}


async def record_validated_attempt(
    db: AsyncSession,
    learner_id: int,
    objective_id: str,
    *,
    correct: int,
    total: int,
    provenance: str,
    evidence_type: str,
    extra: dict[str, Any] | None = None,
    allow_client_unverified: bool = False,
    idempotency_key: str | None = None,
) -> SelfStudyObjectiveEvidence | None:
    """Record an attempt only for known objectives and allowed evidence types.

    When ``idempotency_key`` is provided, a second call with the same key does not
    inflate correct/total/occasions (prevents repeated submissions).
    """
    obj = ograph.get_objective(objective_id)
    if obj is None:
        return None
    allowed_types = set(obj.get("evidence_types") or [])
    if evidence_type not in allowed_types and evidence_type not in ("activity_score", "practised_only", "review_score"):
        # Still allow practised_only / activity_score as generic activity evidence
        if evidence_type not in ("practised_only",):
            return None

    if provenance == PROVENANCE_CLIENT_UNVERIFIED and not allow_client_unverified:
        provenance = PROVENANCE_CLIENT_UNVERIFIED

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
            correct=0,
            total=0,
            occasions=0,
        )
        db.add(row)

    prev = _parse_last(row)
    seen_keys = list(prev.get("idempotency_keys") or [])
    if idempotency_key and idempotency_key in seen_keys:
        # Already applied — do not inflate
        await db.flush()
        return row

    # Client-unverified: store marker only — do not inflate mastery counters
    if provenance == PROVENANCE_CLIENT_UNVERIFIED:
        reports = list(prev.get("unverified_reports") or [])
        reports.append({"correct": int(correct), "total": int(total), "extra": extra or {}})
        if idempotency_key:
            seen_keys = (seen_keys + [idempotency_key])[-50:]
        row.last_result_json = json.dumps(
            {
                **prev,
                "unverified_reports": reports[-20:],
                "idempotency_keys": seen_keys,
                "note": "client_scores_not_verified",
            },
            ensure_ascii=False,
        )
        if row.status not in ("mastered",):
            row.status = "unverified"
            row.provenance = PROVENANCE_CLIENT_UNVERIFIED
        await db.flush()
        return row

    # Placement rows may exist with zero counters — converting to real evidence upgrades provenance
    if (row.provenance or "").startswith("placement") or row.provenance == PROVENANCE_PLACEMENT:
        row.provenance = provenance
        row.correct = 0
        row.total = 0
        row.occasions = 0

    row.correct = int(row.correct or 0) + max(0, int(correct))
    row.total = int(row.total or 0) + max(0, int(total))
    row.occasions = int(row.occasions or 0) + 1
    row.provenance = provenance
    if idempotency_key:
        seen_keys = (seen_keys + [idempotency_key])[-50:]
    row.last_result_json = json.dumps(
        {
            "correct": int(correct),
            "total": int(total),
            "evidence_type": evidence_type,
            "extra": extra or {},
            "idempotency_keys": seen_keys,
        },
        ensure_ascii=False,
    )
    row.status = evaluate_mastery(obj, row)
    row.graph_version = obj.get("graph_version") or ograph.GRAPH_VERSION
    await db.flush()
    return row


# Back-compat alias used by older call sites — routes through validation
async def record_objective_attempt(
    db: AsyncSession,
    learner_id: int,
    objective_id: str,
    *,
    correct: int,
    total: int,
    provenance: str = "activity",
    extra: dict[str, Any] | None = None,
) -> SelfStudyObjectiveEvidence | None:
    if provenance in ("client", "client_reported", PROVENANCE_CLIENT_UNVERIFIED):
        return await record_validated_attempt(
            db,
            learner_id,
            objective_id,
            correct=correct,
            total=total,
            provenance=PROVENANCE_CLIENT_UNVERIFIED,
            evidence_type="activity_score",
            extra=extra,
            allow_client_unverified=True,
        )
    return await record_validated_attempt(
        db,
        learner_id,
        objective_id,
        correct=correct,
        total=total,
        provenance=provenance,
        evidence_type="activity_score" if total > 0 and correct >= 0 else "practised_only",
        extra=extra,
    )


async def seed_placement_into_objectives(
    db: AsyncSession,
    learner: SelfStudyLearner,
    placement: dict[str, Any],
) -> list[str]:
    """Idempotent provisional placement signals — no synthetic 2/3 or 1/4 attempt counts."""
    fp = placement_fingerprint(placement)
    touched: list[str] = []
    strength_rows = {
        r.get("skill"): r for r in (placement.get("strengths") or []) if isinstance(r, dict) and r.get("skill")
    }
    weak_rows = {
        r.get("skill"): r for r in (placement.get("weak") or []) if isinstance(r, dict) and r.get("skill")
    }
    skills = sorted(set(strength_rows) | set(weak_rows))
    seen_skills: set[str] = set()

    for obj in ograph.objectives_for_skills(skills):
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

        # Never overwrite demonstrated activity evidence with placement
        if existing is not None and existing.provenance not in (
            PROVENANCE_PLACEMENT,
            "placement",
            None,
            "",
        ):
            if not (existing.provenance or "").startswith("placement"):
                continue

        if existing is not None:
            prev = _parse_last(existing)
            if prev.get("placement_fingerprint") == fp:
                # Idempotent: already imported this placement snapshot
                continue

        signal = "strength" if skill in strength_rows else "weakness"
        src = strength_rows.get(skill) or weak_rows.get(skill) or {}
        payload = {
            "placement_fingerprint": fp,
            "signal": signal,
            "skill": skill,
            "placement_correct": src.get("correct"),
            "placement_total": src.get("total"),
            "placement_accuracy": src.get("accuracy"),
            "note": "provisional_placement_signal_not_mastery",
            "counts_toward_mastery": False,
        }

        if existing is None:
            existing = SelfStudyObjectiveEvidence(
                learner_id=learner.id,
                objective_id=obj["id"],
                skill_id=skill,
                graph_version=obj.get("graph_version") or ograph.GRAPH_VERSION,
                correct=0,
                total=0,
                occasions=0,
                status="placement_signal",
                provenance=PROVENANCE_PLACEMENT,
                last_result_json=json.dumps(payload, ensure_ascii=False),
            )
            db.add(existing)
        else:
            # Update signal metadata only — do not bump occasions/correct/total
            existing.correct = 0
            existing.total = 0
            # Keep occasions at 0 for pure placement rows
            if (existing.provenance or "").startswith("placement") or existing.provenance in (
                PROVENANCE_PLACEMENT,
                "placement",
            ):
                existing.occasions = 0
            existing.status = "placement_signal"
            existing.provenance = PROVENANCE_PLACEMENT
            existing.last_result_json = json.dumps(payload, ensure_ascii=False)
            existing.graph_version = obj.get("graph_version") or ograph.GRAPH_VERSION
        touched.append(obj["id"])

    await db.flush()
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
        "placement_signal": sorted(by_status.get("placement_signal") or []),
        "unverified": sorted(by_status.get("unverified") or []),
    }


def recent_strengths_weaknesses(
    rows: dict[str, SelfStudyObjectiveEvidence],
) -> dict[str, list[str]]:
    """Derive adaptation signals from demonstrated evidence only."""
    strengths: list[str] = []
    weaknesses: list[str] = []
    for oid, r in rows.items():
        if r.status == "mastered":
            strengths.append(oid)
        elif r.status in ("limited", "developing") and int(r.total or 0) > 0:
            weaknesses.append(oid)
        elif r.status == "placement_signal":
            prev = _parse_last(r)
            if prev.get("signal") == "weakness":
                weaknesses.append(oid)
    return {"strength_objective_ids": sorted(strengths), "weak_objective_ids": sorted(weaknesses)}
