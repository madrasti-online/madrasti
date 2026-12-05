"""AI Learning Coach — structured planner via DeepSeek; deterministic fallback.

Never invents lesson IDs. Validates every recommendation against DB.
Not called on every login — only initial / reassessment / adjustment triggers.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCoachRecommendation, SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import curriculum_engine as cur_eng


async def _approved_lesson_id_set(db: AsyncSession) -> set[int]:
    rows = (
        await db.execute(
            select(SelfStudySkillMapEntry.lesson_id).where(
                SelfStudySkillMapEntry.approval_status == "approved"
            )
        )
    ).scalars().all()
    valid: set[int] = set()
    for lid in rows:
        lesson = await db.get(StudyLesson, lid)
        if lesson and lesson.status == "published":
            valid.add(int(lid))
    return valid


def _deterministic_plan(
    learner: SelfStudyLearner,
    *,
    approved_ids: list[int],
    gaps: list[dict[str, Any]],
) -> dict[str, Any]:
    profile = {}
    if learner.profile_json:
        try:
            profile = json.loads(learner.profile_json)
        except json.JSONDecodeError:
            profile = {}
    result = profile.get("placement_result") or {}
    return {
        "starting_level": result.get("recommended_starting_level"),
        "lesson_ids": approved_ids[:20],
        "reinforcement_skills": [
            a.get("skill") for a in (result.get("areas_requiring_improvement") or []) if a.get("skill")
        ],
        "pace": (profile.get("questionnaire") or {}).get("learning_pace") or "steady",
        "notes_en": "Deterministic fallback plan using approved mapped lessons only.",
        "notes_ar": "خطة احتياطية حتمية تستخدم دروسًا معتمدة فقط.",
        "coverage_gaps": gaps,
        "source": "deterministic_fallback",
    }


async def recommend(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    trigger: str = "initial",
    use_deepseek: bool = True,
) -> SelfStudyCoachRecommendation:
    approved = await _approved_lesson_id_set(db)
    entries, gaps = await cur_eng.approved_mapped_lessons(
        db,
        independent_only=True,
        age_band=learner.age_band,
    )
    approved_ids = [e.lesson_id for e in entries if e.lesson_id in approved]

    recommendation: dict[str, Any]
    provider = "deterministic"
    token_usage = None
    cost = None
    invented: list[Any] = []
    status = "fallback"

    if use_deepseek and approved_ids:
        try:
            from app.modules.study.providers import deepseek_chat_json

            profile = json.loads(learner.profile_json or "{}")
            system = (
                "You are Madrasti Self Study Learning Coach. "
                "Return JSON only with keys: lesson_ids (array of integers from the provided allowlist), "
                "reinforcement_skills (array of strings), pace (gentle|steady|intensive), notes_en, notes_ar. "
                "ONLY use lesson_ids from the allowlist. Never invent IDs, answers, or prerequisites."
            )
            # Never send child PII / names / emails to DeepSeek — age band + skill signals only.
            qn = profile.get("questionnaire") or {}
            safe_qn = {
                k: v
                for k, v in qn.items()
                if k
                not in {
                    "display_name",
                    "full_name",
                    "name",
                    "email",
                    "phone",
                    "date_of_birth",
                    "child_name",
                }
            }
            user_msg = json.dumps(
                {
                    "allowlist_lesson_ids": approved_ids[:50],
                    "learner_age_band": learner.age_band,
                    "questionnaire": safe_qn,
                    "placement_result": profile.get("placement_result"),
                    "trigger": trigger,
                },
                ensure_ascii=False,
            )
            ds = await deepseek_chat_json(system=system, user=user_msg)
            parsed = ds.get("content") if isinstance(ds, dict) else None
            usage = ds.get("usage") if isinstance(ds, dict) else {}
            token_usage = usage
            if isinstance(usage, dict) and usage.get("estimated_cost_usd") is not None:
                cost = str(usage.get("estimated_cost_usd"))
            proposed_ids = parsed.get("lesson_ids") if isinstance(parsed, dict) else None
            if not isinstance(proposed_ids, list):
                raise ValueError("Invalid AI response")
            valid = [int(x) for x in proposed_ids if int(x) in approved]
            invented = [x for x in proposed_ids if int(x) not in approved]
            if not valid:
                raise ValueError("AI returned no valid lesson IDs")
            recommendation = {
                "starting_level": (profile.get("placement_result") or {}).get("recommended_starting_level"),
                "lesson_ids": valid,
                "reinforcement_skills": (parsed.get("reinforcement_skills") if isinstance(parsed, dict) else None) or [],
                "pace": (parsed.get("pace") if isinstance(parsed, dict) else None) or "steady",
                "notes_en": parsed.get("notes_en") if isinstance(parsed, dict) else None,
                "notes_ar": parsed.get("notes_ar") if isinstance(parsed, dict) else None,
                "coverage_gaps": gaps,
                "source": "deepseek",
            }
            provider = "deepseek"
            status = "proposed"
        except Exception as exc:  # noqa: BLE001 — fallback required
            recommendation = _deterministic_plan(learner, approved_ids=approved_ids, gaps=gaps)
            recommendation["fallback_error"] = str(exc)[:500]
            provider = "deterministic"
            status = "fallback"
    else:
        recommendation = _deterministic_plan(learner, approved_ids=approved_ids, gaps=gaps)

    row = SelfStudyCoachRecommendation(
        learner_id=learner.id,
        trigger=trigger,
        status=status,
        provider=provider,
        recommendation_json=json.dumps(recommendation, ensure_ascii=False),
        validated_lesson_ids_json=json.dumps(recommendation.get("lesson_ids") or [], ensure_ascii=False),
        rejected_invented_ids_json=json.dumps(invented, ensure_ascii=False),
        reason=f"trigger={trigger}; provider={provider}",
        token_usage_json=json.dumps(token_usage, ensure_ascii=False) if token_usage else None,
        estimated_cost_usd=cost,
    )
    db.add(row)
    await db.flush()
    return row
