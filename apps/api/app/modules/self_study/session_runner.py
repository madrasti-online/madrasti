"""Daily Learning session runner — ordered Study player steps with runtime prereqs."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCurriculum, SelfStudySession
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import objective_graph as ograph
from app.modules.study.lesson_flow import ensure_flow, parse_content, resolve_flow_steps


STEP_ROLE = {
    "cover": "retrieve",
    "page": "explanation",
    "activity": "practice",
    "results": "assessment",
}


def _parse(session: SelfStudySession) -> dict[str, Any]:
    try:
        return json.loads(session.objectives_json or "{}")
    except json.JSONDecodeError:
        return {}


def _cont(session: SelfStudySession) -> dict[str, Any]:
    try:
        return json.loads(session.continue_position_json or "{}")
    except json.JSONDecodeError:
        return {}


async def _lesson_flow_steps(db: AsyncSession, lesson_id: int) -> list[dict[str, Any]]:
    lesson = await db.get(StudyLesson, lesson_id)
    if lesson is None:
        return []
    ver = (
        await db.execute(
            select(StudyLessonVersion)
            .where(StudyLessonVersion.lesson_id == lesson_id)
            .order_by(StudyLessonVersion.version.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    content = parse_content(ver.content_json if ver else None)
    acts = (
        await db.execute(select(StudyActivity).where(StudyActivity.lesson_id == lesson_id))
    ).scalars().all()
    act_dicts = []
    for a in acts:
        payload = {}
        raw_payload = getattr(a, "config_json", None) or getattr(a, "payload_json", None)
        if raw_payload:
            try:
                payload = json.loads(raw_payload)
            except json.JSONDecodeError:
                payload = {}
        act_dicts.append(
            {
                "id": a.id,
                "title": getattr(a, "title", None) or getattr(a, "name", None),
                "activity_type": getattr(a, "activity_type", None) or getattr(a, "type", None),
                "payload": payload,
            }
        )
    pages = content.get("pages") if isinstance(content.get("pages"), list) else []
    flow = ensure_flow(content, activities=act_dicts, cover_url=lesson.cover_url)
    steps = resolve_flow_steps(flow, pages=pages, activities=act_dicts, cover_url=lesson.cover_url)
    out: list[dict[str, Any]] = []
    for i, s in enumerate(steps):
        kind = str(s.get("kind") or "page")
        role = STEP_ROLE.get(kind, "practice")
        # Reinforcement: second+ practice activities
        if kind == "activity" and sum(1 for x in out if x.get("kind") == "activity") >= 1:
            role = "reinforcement"
        out.append(
            {
                "index": i,
                "key": s.get("key") or f"{kind}-{i}",
                "kind": kind,
                "role": role,
                "title": s.get("title"),
                "page_id": s.get("page_id"),
                "activity_id": s.get("activity_id") or (s.get("activity") or {}).get("id"),
                "required": bool(s.get("required", kind == "activity")),
                "completed": False,
            }
        )
    return out


async def build_session_plan(
    db: AsyncSession,
    session: SelfStudySession,
    *,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Ordered multi-lesson plan: retrieve → explain → practice → reinforce → check."""
    obj = _parse(session)
    if obj.get("runner_steps") and not force_rebuild:
        return obj

    lesson_ids: list[int] = []
    if obj.get("activities"):
        for a in obj["activities"]:
            if a.get("lesson_id"):
                lesson_ids.append(int(a["lesson_id"]))
    elif obj.get("lesson_ids"):
        lesson_ids = [int(x) for x in obj["lesson_ids"] if x]
    elif session.lesson_id:
        lesson_ids = [int(session.lesson_id)]

    # Deduplicate preserving order
    seen: set[int] = set()
    ordered_ids: list[int] = []
    for lid in lesson_ids:
        if lid not in seen:
            seen.add(lid)
            ordered_ids.append(lid)

    curriculum_items = []
    if session.curriculum_id:
        cur = await db.get(SelfStudyCurriculum, session.curriculum_id)
        if cur:
            try:
                curriculum_items = json.loads(cur.items_json or "[]")
            except json.JSONDecodeError:
                curriculum_items = []
    by_lesson = {int(it["lesson_id"]): it for it in curriculum_items if it.get("lesson_id")}

    runner_steps: list[dict[str, Any]] = []
    blocks: list[dict[str, Any]] = []
    global_idx = 0
    for lid in ordered_ids:
        item = by_lesson.get(lid) or {}
        oid = item.get("objective_id")
        flow = await _lesson_flow_steps(db, lid)
        block_steps = []
        for st in flow:
            step = {
                **st,
                "index": global_idx,
                "lesson_id": lid,
                "objective_id": oid,
                "external_id": item.get("external_id"),
                "lesson_title": item.get("title"),
                "selection_reason": item.get("selection_reason"),
            }
            runner_steps.append(step)
            block_steps.append(step)
            global_idx += 1
        blocks.append(
            {
                "lesson_id": lid,
                "objective_id": oid,
                "title": item.get("title"),
                "step_count": len(block_steps),
                "gap": None
                if block_steps
                else {
                    "code": "missing_lesson_flow",
                    "message_en": f"Lesson {lid} has no playable pages/activities.",
                },
            }
        )

    obj["runner_steps"] = runner_steps
    obj["runner_blocks"] = blocks
    obj["runner_version"] = 1
    obj["estimated_minutes"] = obj.get("estimated_minutes") or max(10, 5 * max(1, len(ordered_ids)))
    session.objectives_json = json.dumps(obj, ensure_ascii=False)
    await db.flush()
    return obj


async def runtime_start_allowed(
    db: AsyncSession,
    learner_id: int,
    objective_id: str | None,
) -> tuple[bool, list[str]]:
    if not objective_id:
        return True, []
    mastered = await oev.mastered_objective_ids(db, learner_id)
    missing = ograph.locked_reason(objective_id, mastered)
    return (len(missing) == 0), missing


async def start_or_resume(
    db: AsyncSession,
    session: SelfStudySession,
    learner: SelfStudyLearner,
) -> dict[str, Any]:
    plan = await build_session_plan(db, session)
    steps = list(plan.get("runner_steps") or [])
    cont = _cont(session)
    step_index = int(cont.get("step_index") or 0)
    completed_keys = set(cont.get("completed_step_keys") or [])

    # Recalculate availability from latest evidence
    for st in steps:
        oid = st.get("objective_id")
        ok, missing = await runtime_start_allowed(db, learner.id, oid)
        st["runtime_start_allowed"] = ok
        st["missing_prerequisites"] = missing
        st["completed"] = st.get("key") in completed_keys

    # Advance past completed
    while step_index < len(steps) and steps[step_index].get("key") in completed_keys:
        step_index += 1

    current = steps[step_index] if step_index < len(steps) else None
    if current and not current.get("runtime_start_allowed"):
        # Skip to next allowed independent branch step if any
        nxt = next(
            (i for i, s in enumerate(steps[step_index:], start=step_index) if s.get("runtime_start_allowed")),
            None,
        )
        if nxt is None:
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "prerequisite_not_mastered",
                    "missing": current.get("missing_prerequisites"),
                    "objective_id": current.get("objective_id"),
                },
            )
        step_index = nxt
        current = steps[step_index]

    if session.status == "upcoming":
        session.status = "in_progress"
    cont["step_index"] = step_index
    cont["completed_step_keys"] = sorted(completed_keys)
    cont["updated_at"] = datetime.now(timezone.utc).isoformat()
    session.continue_position_json = json.dumps(cont, ensure_ascii=False)
    # Keep primary lesson_id aligned with current step
    if current and current.get("lesson_id"):
        session.lesson_id = int(current["lesson_id"])
    await db.flush()

    return {
        "session_id": session.id,
        "session_kind": session.session_kind,
        "status": session.status,
        "step_index": step_index,
        "total_steps": len(steps),
        "current_step": current,
        "steps": steps,
        "blocks": plan.get("runner_blocks") or [],
        "action": "continue" if completed_keys else "start",
        "player_path": f"/study/lesson/{current['lesson_id']}?from=self_study&ss_session={session.id}&ss_step={step_index}"
        if current and current.get("lesson_id")
        else None,
        "why": plan.get("why") or plan.get("type"),
        "why_ar": plan.get("why_ar"),
        "estimated_minutes": plan.get("estimated_minutes"),
    }


async def complete_step(
    db: AsyncSession,
    session: SelfStudySession,
    learner: SelfStudyLearner,
    *,
    step_key: str,
    activity_score: dict[str, Any] | None = None,
) -> dict[str, Any]:
    plan = await build_session_plan(db, session)
    steps = list(plan.get("runner_steps") or [])
    by_key = {s["key"]: s for s in steps}
    step = by_key.get(step_key)
    if step is None:
        raise HTTPException(status_code=404, detail="Step not found in session plan")

    ok, missing = await runtime_start_allowed(db, learner.id, step.get("objective_id"))
    if not ok:
        raise HTTPException(
            status_code=409,
            detail={"code": "prerequisite_not_mastered", "missing": missing},
        )

    cont = _cont(session)
    completed_keys = set(cont.get("completed_step_keys") or [])
    completed_keys.add(step_key)

    # Server-validated evidence: only when activity_id is in the session plan
    if step.get("kind") == "activity" and step.get("objective_id"):
        planned_activity_ids = {s.get("activity_id") for s in steps if s.get("activity_id")}
        score = activity_score or {}
        aid = score.get("activity_id") or step.get("activity_id")
        if aid and int(aid) in {int(x) for x in planned_activity_ids if x is not None}:
            correct = int(score.get("correct") or score.get("score") or 0)
            total = int(score.get("total") or score.get("max_score") or 0)
            if total <= 0 and "passed" in score:
                total = 1
                correct = 1 if score.get("passed") else 0
            if total > 0:
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(step["objective_id"]),
                    correct=correct,
                    total=total,
                    provenance=session.session_kind or oev.PROVENANCE_ACTIVITY,
                    evidence_type="activity_score",
                    extra={"activity_id": aid, "session_id": session.id, "step_key": step_key},
                )
            else:
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(step["objective_id"]),
                    correct=0,
                    total=1,
                    provenance=session.session_kind or oev.PROVENANCE_ACTIVITY,
                    evidence_type="practised_only",
                    extra={"activity_id": aid, "session_id": session.id, "practised_only": True},
                )
        elif activity_score:
            # Client sent scores for unknown activity — store unverified only
            await oev.record_validated_attempt(
                db,
                learner.id,
                str(step["objective_id"]),
                correct=int(activity_score.get("correct") or 0),
                total=int(activity_score.get("total") or 1),
                provenance=oev.PROVENANCE_CLIENT_UNVERIFIED,
                evidence_type="activity_score",
                extra={"rejected_reason": "activity_not_in_session_plan"},
                allow_client_unverified=True,
            )

    # Advance index
    idxs = [i for i, s in enumerate(steps) if s["key"] == step_key]
    next_index = (idxs[0] + 1) if idxs else int(cont.get("step_index") or 0) + 1
    cont["step_index"] = next_index
    cont["completed_step_keys"] = sorted(completed_keys)
    cont["updated_at"] = datetime.now(timezone.utc).isoformat()
    session.continue_position_json = json.dumps(cont, ensure_ascii=False)
    if session.status == "upcoming":
        session.status = "in_progress"

    all_required_done = all(
        (not s.get("required")) or s["key"] in completed_keys for s in steps
    ) if steps else False
    session_complete = all_required_done or next_index >= len(steps)

    await db.flush()
    return {
        "session_id": session.id,
        "completed_step_key": step_key,
        "step_index": next_index,
        "session_complete": session_complete,
        "continue_position": cont,
        "next": await start_or_resume(db, session, learner) if not session_complete else None,
    }
