"""Adaptive curriculum execution after reviews and monthly assessments."""

from __future__ import annotations

import json
from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import (
    SelfStudyCurriculum,
    SelfStudySchedule,
    SelfStudySession,
)
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import objective_evidence as oev


async def adapt_after_assessment(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    trigger: str,
    use_deepseek: bool = True,
) -> dict[str, Any]:
    """Regenerate from latest evidence, atomically activate, refresh future sessions.

    Preserves completed history and in-progress sessions. Never leaves an entitled
    learner without an active curriculum.
    """
    evidence = await oev.load_evidence_map(db, learner.id)
    signals = oev.recent_strengths_weaknesses(evidence)

    # Capture in-progress work before materialisation deletes upcoming
    in_progress = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.status == "in_progress",
            )
        )
    ).scalars().all()
    in_progress_snapshots = [
        {
            "id": s.id,
            "continue_position_json": s.continue_position_json,
            "objectives_json": s.objectives_json,
            "lesson_id": s.lesson_id,
            "session_kind": s.session_kind,
            "scheduled_on": s.scheduled_on.isoformat() if s.scheduled_on else None,
        }
        for s in in_progress
    ]

    previous_active = (
        await db.execute(
            select(SelfStudyCurriculum).where(
                SelfStudyCurriculum.learner_id == learner.id,
                SelfStudyCurriculum.status == "active",
            )
        )
    ).scalar_one_or_none()

    # Generate new plan as draft first
    draft = await cur_eng.generate_curriculum(
        db,
        learner,
        use_deepseek=use_deepseek,
        status_override="draft",
        activate=False,
    )
    # Stamp adaptation meta
    try:
        goals = json.loads(draft.goals_json or "{}")
        if isinstance(goals, list):
            goals = {"goals": goals}
        goals["adaptation"] = {
            "trigger": trigger,
            "strength_objective_ids": signals["strength_objective_ids"],
            "weak_objective_ids": signals["weak_objective_ids"],
            "previous_active_version": previous_active.version if previous_active else None,
        }
        draft.goals_json = json.dumps(goals, ensure_ascii=False)
    except json.JSONDecodeError:
        pass

    items = json.loads(draft.items_json or "[]")
    eligible = any(it.get("lesson_id") for it in items)

    activated = False
    if eligible:
        # Atomic activate: archive other actives, promote draft
        others = (
            await db.execute(
                select(SelfStudyCurriculum).where(
                    SelfStudyCurriculum.learner_id == learner.id,
                    SelfStudyCurriculum.id != draft.id,
                    SelfStudyCurriculum.status == "active",
                )
            )
        ).scalars().all()
        for o in others:
            o.status = "archived"
        draft.status = "active"
        activated = True
    elif previous_active is not None:
        # Keep previous active — do not strand the learner
        draft.status = "draft"
        activated = False

    await db.flush()

    active = draft if activated else previous_active
    schedule = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner.id))
    ).scalar_one_or_none()
    created_sessions = 0
    if active is not None and schedule is not None and activated:
        # Preserve in-progress rows (materialise deletes upcoming only)
        sessions = await cur_eng.materialise_upcoming_sessions(
            db, learner, active, schedule, weeks=4
        )
        created_sessions = len(sessions)
        # Re-attach in-progress continue positions if matching lesson still scheduled
        for snap in in_progress_snapshots:
            row = await db.get(SelfStudySession, snap["id"])
            if row and row.status == "in_progress":
                row.continue_position_json = snap["continue_position_json"]

    await db.flush()
    return {
        "trigger": trigger,
        "draft_curriculum_id": draft.id,
        "draft_version": draft.version,
        "activated": activated,
        "active_curriculum_id": active.id if active else None,
        "active_version": active.version if active else None,
        "strength_objective_ids": signals["strength_objective_ids"],
        "weak_objective_ids": signals["weak_objective_ids"],
        "future_sessions_created": created_sessions,
        "preserved_in_progress": len(in_progress_snapshots),
        "kept_previous_active": (not activated) and previous_active is not None,
    }


async def completed_review_lesson_fingerprint(db: AsyncSession, learner_id: int) -> set[str]:
    """Fingerprints of completed reviews to avoid re-scheduling the same set."""
    rows = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner_id,
                SelfStudySession.session_kind == "review",
                SelfStudySession.status == "completed",
            )
        )
    ).scalars().all()
    out: set[str] = set()
    for s in rows:
        try:
            obj = json.loads(s.objectives_json or "{}")
        except json.JSONDecodeError:
            continue
        ids = sorted(
            str(a.get("lesson_id"))
            for a in (obj.get("activities") or [])
            if a.get("lesson_id")
        )
        if ids:
            out.add("|".join(ids))
    return out
