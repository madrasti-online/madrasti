"""AI Learning Coach — structured planner via DeepSeek; deterministic fallback.

Validates every recommendation against an allowlist of real lesson IDs.
Integrated into curriculum generation; never invents content.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyCoachRecommendation, SelfStudySkillMapEntry
from app.models.study import StudyLesson
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import curriculum_engine as cur_eng


async def _approved_lesson_id_set(db: AsyncSession) -> set[int]:
    from app.modules.self_study.curriculum_engine import _map_approval_statuses

    rows = (
        await db.execute(
            select(SelfStudySkillMapEntry.lesson_id).where(
                SelfStudySkillMapEntry.approval_status.in_(_map_approval_statuses())
            )
        )
    ).scalars().all()
    valid: set[int] = set()
    for lid in rows:
        lesson = await db.get(StudyLesson, lid)
        if lesson and inv.lesson_catalog_eligible(lesson):
            valid.add(int(lid))
    return valid


def _deterministic_plan(
    learner: SelfStudyLearner,
    *,
    approved_ids: list[int],
    gaps: list[dict[str, Any]],
    skill_plan: dict[str, Any] | None = None,
) -> dict[str, Any]:
    profile = {}
    if learner.profile_json:
        try:
            profile = json.loads(learner.profile_json)
        except json.JSONDecodeError:
            profile = {}
    result = profile.get("placement_result") or {}
    reinforcement = []
    if skill_plan:
        reinforcement = list(skill_plan.get("reinforcement_skills") or [])
    if not reinforcement:
        reinforcement = [
            a.get("skill") for a in (result.get("areas_requiring_improvement") or []) if a.get("skill")
        ]
    return {
        "starting_level": result.get("recommended_starting_level"),
        "lesson_ids": approved_ids[:40],
        "reinforcement_skills": reinforcement,
        "pace": (profile.get("questionnaire") or {}).get("learning_pace") or "steady",
        "notes_en": "Deterministic fallback plan using approved mapped lessons only.",
        "notes_ar": "خطة احتياطية حتمية تستخدم دروسًا معتمدة فقط.",
        "coverage_gaps": gaps,
        "source": "deterministic_fallback",
        "skill_plan": skill_plan,
    }


async def recommend(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    trigger: str = "initial",
    use_deepseek: bool = True,
    allowlist_lesson_ids: list[int] | None = None,
    skill_plan: dict[str, Any] | None = None,
) -> SelfStudyCoachRecommendation:
    approved = await _approved_lesson_id_set(db)
    if allowlist_lesson_ids is not None:
        approved_ids = [int(x) for x in allowlist_lesson_ids if int(x) in approved]
        gaps: list[dict[str, Any]] = []
    else:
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
                "You are Madrasti Self Study Learning Coach for Arabic. "
                "Return JSON only with keys: lesson_ids (array of integers from the allowlist, "
                "ordered as a learning sequence), reinforcement_skills (array of skill id strings), "
                "pace (gentle|steady|intensive), notes_en, notes_ar. "
                "Build a comprehensive sequence covering multiple Arabic skills. "
                "Put extra emphasis on reinforcement_skills without dropping other skills. "
                "ONLY use lesson_ids from the allowlist. Never invent IDs, answers, or prerequisites."
            )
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
                    "allowlist_lesson_ids": approved_ids[:80],
                    "learner_age_band": learner.age_band,
                    "questionnaire": safe_qn,
                    "placement_result": {
                        "recommended_starting_level": (profile.get("placement_result") or {}).get(
                            "recommended_starting_level"
                        ),
                        "demonstrated_skills": (profile.get("placement_result") or {}).get("demonstrated_skills"),
                        "areas_requiring_improvement": (profile.get("placement_result") or {}).get(
                            "areas_requiring_improvement"
                        ),
                        "insufficient_evidence_skills": (profile.get("placement_result") or {}).get(
                            "insufficient_evidence_skills"
                        ),
                        "not_assessed_skills": (profile.get("placement_result") or {}).get("not_assessed_skills"),
                    },
                    "skill_plan": skill_plan,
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
                "reinforcement_skills": (parsed.get("reinforcement_skills") if isinstance(parsed, dict) else None)
                or (skill_plan or {}).get("reinforcement_skills")
                or [],
                "pace": (parsed.get("pace") if isinstance(parsed, dict) else None) or "steady",
                "notes_en": parsed.get("notes_en") if isinstance(parsed, dict) else None,
                "notes_ar": parsed.get("notes_ar") if isinstance(parsed, dict) else None,
                "coverage_gaps": gaps,
                "source": "deepseek",
                "skill_plan": skill_plan,
            }
            provider = "deepseek"
            status = "proposed"
        except Exception as exc:  # noqa: BLE001 — fallback required
            recommendation = _deterministic_plan(
                learner, approved_ids=approved_ids, gaps=gaps, skill_plan=skill_plan
            )
            recommendation["fallback_error"] = str(exc)[:500]
            provider = "deterministic"
            status = "fallback"
    else:
        recommendation = _deterministic_plan(
            learner, approved_ids=approved_ids, gaps=gaps, skill_plan=skill_plan
        )

    row = SelfStudyCoachRecommendation(
        learner_id=learner.id if getattr(learner, "id", 0) else 0,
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
    # Avoid FK failure for preview learner id 0
    if not getattr(learner, "id", None):
        row.learner_id = 0
        # Don't persist orphan coach rows for anonymous preview
        return row

    db.add(row)
    await db.flush()
    return row
