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
from app.modules.self_study import activity_scoring as scoring
from app.modules.self_study import objective_evidence as oev
from app.modules.self_study import objective_graph as ograph
from app.modules.study.lesson_flow import ensure_flow, parse_content, resolve_flow_steps


STEP_ROLE = {
    "cover": "retrieve",
    "page": "explanation",
    "activity": "practice",
    "results": "assessment",
}

RUNNER_VERSION = 2  # unique multi-lesson step keys + server scoring contract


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


def global_step_key(lesson_id: int, local_key: str) -> str:
    """Globally unique step key across multi-lesson sessions."""
    return f"L{int(lesson_id)}:{local_key}"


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
        if kind == "activity" and sum(1 for x in out if x.get("kind") == "activity") >= 1:
            role = "reinforcement"
        local_key = str(s.get("key") or f"{kind}-{i}")
        out.append(
            {
                "index": i,
                "local_key": local_key,
                "key": global_step_key(lesson_id, local_key),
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
    if (
        obj.get("runner_steps")
        and not force_rebuild
        and int(obj.get("runner_version") or 0) >= RUNNER_VERSION
    ):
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
    # Also accept objective_id from session activities payload (runner-only sessions)
    for a in obj.get("activities") or []:
        if a.get("lesson_id") and a.get("objective_id"):
            lid = int(a["lesson_id"])
            if lid not in by_lesson:
                by_lesson[lid] = dict(a)
            elif not by_lesson[lid].get("objective_id"):
                by_lesson[lid]["objective_id"] = a.get("objective_id")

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

    # Ensure keys are unique
    keys = [s["key"] for s in runner_steps]
    if len(keys) != len(set(keys)):
        raise HTTPException(status_code=500, detail="Duplicate runner step keys")

    obj["runner_steps"] = runner_steps
    obj["runner_blocks"] = blocks
    obj["runner_version"] = RUNNER_VERSION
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


def _first_incomplete_index(steps: list[dict[str, Any]], completed_keys: set[str]) -> int:
    for i, s in enumerate(steps):
        if s.get("key") not in completed_keys:
            return i
    return len(steps)


async def start_or_resume(
    db: AsyncSession,
    session: SelfStudySession,
    learner: SelfStudyLearner,
) -> dict[str, Any]:
    plan = await build_session_plan(db, session)
    steps = list(plan.get("runner_steps") or [])
    cont = _cont(session)
    completed_keys = set(cont.get("completed_step_keys") or [])
    step_index = _first_incomplete_index(steps, completed_keys)

    for st in steps:
        oid = st.get("objective_id")
        ok, missing = await runtime_start_allowed(db, learner.id, oid)
        st["runtime_start_allowed"] = ok
        st["missing_prerequisites"] = missing
        st["completed"] = st.get("key") in completed_keys

    current = steps[step_index] if step_index < len(steps) else None
    if current and not current.get("runtime_start_allowed"):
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
    answers: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Complete one plan step with server-side scoring and order/idempotency guards.

    - Scores are derived from submitted answers when activity type is supported.
    - Client correct/total without answers stays unverified.
    - Repeated completion of the same step is idempotent (no evidence inflation).
    - Out-of-order / unknown activity IDs are rejected.
    """
    if session.learner_id != learner.id:
        raise HTTPException(status_code=403, detail="Session does not belong to learner")

    plan = await build_session_plan(db, session)
    steps = list(plan.get("runner_steps") or [])
    by_key = {s["key"]: s for s in steps}
    step = by_key.get(step_key)
    if step is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "step_not_in_plan", "message": "Step not found in session plan"},
        )

    ok, missing = await runtime_start_allowed(db, learner.id, step.get("objective_id"))
    if not ok:
        raise HTTPException(
            status_code=409,
            detail={"code": "prerequisite_not_mastered", "missing": missing},
        )

    cont = _cont(session)
    completed_keys = set(cont.get("completed_step_keys") or [])
    scored_keys = set(cont.get("scored_step_keys") or [])

    # Idempotent: already completed — return current state without re-scoring
    if step_key in completed_keys:
        next_index = _first_incomplete_index(steps, completed_keys)
        all_required_done = all(
            (not s.get("required")) or s["key"] in completed_keys for s in steps
        ) if steps else False
        return {
            "session_id": session.id,
            "completed_step_key": step_key,
            "step_index": next_index,
            "session_complete": all_required_done or next_index >= len(steps),
            "idempotent": True,
            "evidence_recorded": False,
            "score": cont.get("step_scores", {}).get(step_key),
            "continue_position": cont,
            "next": await start_or_resume(db, session, learner)
            if not (all_required_done or next_index >= len(steps))
            else None,
        }

    # Reject out-of-order: may only complete the first incomplete step
    expected_index = _first_incomplete_index(steps, completed_keys)
    step_index = next(i for i, s in enumerate(steps) if s["key"] == step_key)
    if step_index != expected_index:
        raise HTTPException(
            status_code=409,
            detail={
                "code": "out_of_order_step",
                "message": "Complete the current step before skipping ahead.",
                "expected_step_key": steps[expected_index]["key"] if expected_index < len(steps) else None,
                "attempted_step_key": step_key,
            },
        )

    score_result: dict[str, Any] | None = None
    evidence_recorded = False

    if step.get("kind") == "activity":
        planned_aid = step.get("activity_id")
        client = activity_score or {}
        client_aid = client.get("activity_id")
        if client_aid is not None and planned_aid is not None and int(client_aid) != int(planned_aid):
            raise HTTPException(
                status_code=409,
                detail={
                    "code": "activity_id_mismatch",
                    "message": "Activity ID does not match the planned step.",
                    "planned_activity_id": planned_aid,
                    "submitted_activity_id": client_aid,
                },
            )
        if planned_aid is None:
            raise HTTPException(status_code=409, detail={"code": "step_missing_activity_id"})

        # Prefer answers for server scoring; fall back to nested answers in activity_score
        submitted_answers = answers
        if submitted_answers is None and isinstance(client.get("answers"), dict):
            submitted_answers = client.get("answers")

        score_result = await scoring.score_study_activity(db, int(planned_aid), submitted_answers)
        score_result = {
            **score_result,
            "learner_id": learner.id,
            "session_id": session.id,
            "step_key": step_key,
            "activity_id": int(planned_aid),
            "objective_id": step.get("objective_id"),
        }

        if step.get("objective_id") and step_key not in scored_keys:
            if score_result.get("verified") and score_result.get("total", 0) > 0:
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(step["objective_id"]),
                    correct=int(score_result["correct"]),
                    total=int(score_result["total"]),
                    provenance=session.session_kind or oev.PROVENANCE_ACTIVITY,
                    evidence_type="activity_score",
                    extra={
                        "activity_id": int(planned_aid),
                        "session_id": session.id,
                        "step_key": step_key,
                        "scoring": "server",
                        "detail": score_result.get("detail"),
                    },
                    idempotency_key=f"ss:{session.id}:{step_key}",
                )
                evidence_recorded = True
            elif score_result.get("practised_only"):
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(step["objective_id"]),
                    correct=0,
                    total=1,
                    provenance=session.session_kind or oev.PROVENANCE_ACTIVITY,
                    evidence_type="practised_only",
                    extra={
                        "activity_id": int(planned_aid),
                        "session_id": session.id,
                        "step_key": step_key,
                        "practised_only": True,
                        "code": score_result.get("code"),
                    },
                    idempotency_key=f"ss:{session.id}:{step_key}",
                )
                evidence_recorded = True
            elif client and not submitted_answers:
                # Client numeric scores without answers — store unverified only
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(step["objective_id"]),
                    correct=int(client.get("correct") or 0),
                    total=int(client.get("total") or 1),
                    provenance=oev.PROVENANCE_CLIENT_UNVERIFIED,
                    evidence_type="activity_score",
                    extra={
                        "rejected_reason": "client_score_without_answers",
                        "session_id": session.id,
                        "step_key": step_key,
                        "activity_id": int(planned_aid),
                    },
                    allow_client_unverified=True,
                    idempotency_key=f"ss:{session.id}:{step_key}:unverified",
                )
            scored_keys.add(step_key)

    completed_keys.add(step_key)
    next_index = _first_incomplete_index(steps, completed_keys)
    step_scores = dict(cont.get("step_scores") or {})
    if score_result is not None:
        step_scores[step_key] = {
            "verified": bool(score_result.get("verified")),
            "correct": score_result.get("correct"),
            "total": score_result.get("total"),
            "code": score_result.get("code"),
            "activity_id": score_result.get("activity_id"),
        }
    cont["step_index"] = next_index
    cont["completed_step_keys"] = sorted(completed_keys)
    cont["scored_step_keys"] = sorted(scored_keys)
    cont["step_scores"] = step_scores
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
        "idempotent": False,
        "evidence_recorded": evidence_recorded,
        "score": step_scores.get(step_key),
        "continue_position": cont,
        "next": await start_or_resume(db, session, learner) if not session_complete else None,
    }
