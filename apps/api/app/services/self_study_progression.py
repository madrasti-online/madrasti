"""Provisional Arabic progression policy. Lesson bodies stay unchanged."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner, SelfStudyMistake
from app.models.study import StudyLesson

# Provisional configurable policy: 80 promotes, 50 holds, below 50 queues review.
PROGRESSION_POLICY = {
    "promote_min_pct": 80,
    "hold_min_pct": 50,
    "provisional": True,
}


def policy() -> dict[str, Any]:
    return dict(PROGRESSION_POLICY)


def decide(score_pct: int, current_level: str | None = None) -> dict[str, Any]:
    score = max(0, min(100, int(score_pct)))
    if score >= PROGRESSION_POLICY["promote_min_pct"]:
        action = "promote"
    elif score >= PROGRESSION_POLICY["hold_min_pct"]:
        action = "hold"
    else:
        action = "review"
    return {
        "score_pct": score,
        "action": action,
        "level": current_level,
        "policy": policy(),
    }


async def seed_free_sample_lessons(db: AsyncSession) -> None:
    existing = (
        await db.execute(select(func.count()).select_from(StudyLesson).where(StudyLesson.is_free_sample.is_(True)))
    ).scalar_one()
    if int(existing or 0) > 0:
        return
    rows = (
        await db.execute(
            select(StudyLesson)
            .where(
                StudyLesson.status == "published",
                StudyLesson.external_id.like("MAD-AR-%"),
            )
            .order_by(StudyLesson.category, StudyLesson.id)
        )
    ).scalars().all()
    seen: set[str] = set()
    changed = False
    for lesson in rows:
        key = (lesson.category or "").strip() or f"id:{lesson.id}"
        if key in seen:
            continue
        seen.add(key)
        lesson.is_free_sample = True
        changed = True
    if changed:
        await db.commit()


async def record_progress(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    score_pct: int,
    lesson_id: int | None = None,
    mistakes: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    current = learner.level_override
    decision = decide(score_pct, current)
    state = {}
    if learner.progression_json:
        try:
            state = json.loads(learner.progression_json) or {}
        except json.JSONDecodeError:
            state = {}
    state["last"] = decision
    state["policy"] = policy()
    learner.progression_json = json.dumps(state, ensure_ascii=False)
    for item in mistakes or []:
        prompt = str(item.get("prompt") or "").strip()
        if not prompt:
            continue
        db.add(
            SelfStudyMistake(
                learner_id=learner.id,
                lesson_id=lesson_id,
                prompt=prompt[:500],
                expected=(str(item.get("expected") or "")[:500] or None),
                given_answer=(str(item.get("given") or item.get("given_answer") or "")[:500] or None),
            )
        )
    await db.flush()
    return decision


async def mistake_queue(db: AsyncSession, learner_id: int) -> list[dict[str, Any]]:
    rows = (
        await db.execute(
            select(SelfStudyMistake)
            .where(SelfStudyMistake.learner_id == learner_id, SelfStudyMistake.resolved.is_(False))
            .order_by(SelfStudyMistake.id.desc())
            .limit(50)
        )
    ).scalars().all()
    return [
        {
            "id": row.id,
            "lesson_id": row.lesson_id,
            "prompt": row.prompt,
            "expected": row.expected,
            "given": row.given_answer,
        }
        for row in rows
    ]
