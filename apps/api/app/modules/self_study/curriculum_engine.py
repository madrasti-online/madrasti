"""Personalised comprehensive Arabic curriculum + schedule.

Uses placement evidence for *additional* reinforcement, not sole selection.
Never invents lesson IDs. Approved Skills Map is the educational gate.
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import (
    SelfStudyCurriculum,
    SelfStudySchedule,
    SelfStudySession,
    SelfStudySkillMapEntry,
)
from app.models.study import StudyLesson
from app.modules.self_study import content_inventory as inv
from app.modules.self_study import skills_taxonomy as tax

_DAY_MAP = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}
DAY_LABELS = {
    "mon": {"en": "Monday", "ar": "الاثنين"},
    "tue": {"en": "Tuesday", "ar": "الثلاثاء"},
    "wed": {"en": "Wednesday", "ar": "الأربعاء"},
    "thu": {"en": "Thursday", "ar": "الخميس"},
    "fri": {"en": "Friday", "ar": "الجمعة"},
    "sat": {"en": "Saturday", "ar": "السبت"},
    "sun": {"en": "Sunday", "ar": "الأحد"},
}


def day_label(day: str, lang: str = "en") -> str:
    row = DAY_LABELS.get(day) or {"en": day, "ar": day}
    return row["ar"] if lang == "ar" else row["en"]


def _profile(learner: SelfStudyLearner) -> dict[str, Any]:
    if not learner.profile_json:
        return {}
    try:
        data = json.loads(learner.profile_json)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def _placement_signals(profile: dict[str, Any]) -> dict[str, Any]:
    result = profile.get("placement_result") or {}
    if not isinstance(result, dict):
        result = {}
    strengths = []
    weak = []
    limited = []
    not_assessed = []
    for row in result.get("demonstrated_skills") or []:
        if isinstance(row, dict) and row.get("skill"):
            strengths.append(row)
    for row in result.get("areas_requiring_improvement") or []:
        if isinstance(row, dict) and row.get("skill"):
            # Do not treat unassessable / listening without evidence as failed
            if row.get("skill") in ("speaking", "handwriting", "free_writing"):
                continue
            weak.append(row)
    for row in result.get("insufficient_evidence_skills") or []:
        if isinstance(row, dict) and row.get("skill"):
            limited.append(row)
    for row in result.get("not_assessed_skills") or []:
        if isinstance(row, dict) and row.get("skill"):
            not_assessed.append(row)
        elif isinstance(row, str):
            not_assessed.append({"skill": row})
    # Also accept public_report shapes
    pub = result.get("public_report") or {}
    if not weak and pub.get("areas_to_improve"):
        weak = [r for r in pub["areas_to_improve"] if isinstance(r, dict) and r.get("skill")]
    if not strengths and pub.get("strengths"):
        strengths = [r for r in pub["strengths"] if isinstance(r, dict) and r.get("skill")]
    if not limited and pub.get("limited_evidence"):
        limited = [r for r in pub["limited_evidence"] if isinstance(r, dict) and r.get("skill")]
    if not not_assessed and pub.get("not_assessed"):
        not_assessed = [r for r in pub["not_assessed"] if isinstance(r, dict) and r.get("skill")]

    weak_ids = [r["skill"] for r in weak if r.get("skill")]
    # Expand reading weakness to comprehension when reading is weak
    if "reading" in weak_ids and "reading_comprehension" not in weak_ids:
        weak_ids.append("reading_comprehension")
    strength_ids = [r["skill"] for r in strengths if r.get("skill")]
    limited_ids = [r["skill"] for r in limited if r.get("skill")]
    unassessed_ids = [r.get("skill") for r in not_assessed if r.get("skill")]
    # Never treat unassessed as failed
    unassessed_ids = [s for s in unassessed_ids if s not in weak_ids]

    return {
        "result": result,
        "strengths": strengths,
        "weak": weak,
        "limited": limited,
        "not_assessed": not_assessed,
        "weak_ids": weak_ids,
        "strength_ids": strength_ids,
        "limited_ids": limited_ids,
        "unassessed_ids": unassessed_ids,
        "starting_level": result.get("recommended_starting_level"),
        "unassessable": result.get("unassessable_by_this_format") or ["speaking", "handwriting", "free_writing", "listening"],
    }


def build_skill_plan(
    *,
    age_band: str | None,
    questionnaire: dict[str, Any],
    placement: dict[str, Any],
) -> dict[str, Any]:
    """Comprehensive skill set + reinforcement set (not fixed percentages)."""
    base = list(tax.age_band_skills(age_band))
    goals = questionnaire.get("learning_goals") or ["comprehensive"]
    goal_skills: list[str] = []
    for g in goals:
        goal_skills.extend(tax.GOAL_TO_SKILLS.get(g, []))

    # Prior experience: skip early foundations when parent reports solid basics AND placement agrees
    reported_strong = set()
    for field, skill in (
        ("can_recognise_letters", "letters"),
        ("can_understand_vowels", "vowels"),
        ("can_read_words", "word_decoding"),
        ("can_read_sentences", "reading"),
    ):
        if questionnaire.get(field) == "yes" and skill in placement.get("strength_ids", []):
            reported_strong.add(skill)

    # Home language / exposure: more foundations if little Arabic at home
    home = str(questionnaire.get("home_language") or questionnaire.get("languages_at_home") or "").lower()
    exposure = str(questionnaire.get("arabic_exposure") or questionnaire.get("prior_arabic_study") or "").lower()
    low_exposure = any(x in exposure for x in ("none", "no", "beginner", "new")) or home in ("en", "english", "other")

    if low_exposure or not placement.get("strength_ids"):
        for s in ("letters", "letter_sounds", "vowels", "word_decoding"):
            if s not in base:
                base.insert(0, s)

    # Goals add skills but do not remove comprehensive base
    for s in goal_skills:
        if s and s not in base:
            base.append(s)

    # Remove speaking (no MCQ evidence path) unless mapped content exists later
    base = [s for s in base if s != "speaking"]

    # Drop foundation skills clearly mastered (strength + reported) — keep at least reading ladder
    reduced = []
    for s in base:
        if s in reported_strong and s in ("letters", "vowels") and s not in placement.get("weak_ids", []):
            continue
        reduced.append(s)
    if not reduced:
        reduced = list(tax.age_band_skills(age_band))

    ordered = tax.topological_skills(reduced)
    reinforcement = [s for s in placement.get("weak_ids", []) if s in tax.SKILLS]
    # Goal-aligned weak skills get reinforcement priority
    for s in goal_skills:
        if s in placement.get("weak_ids", []) and s not in reinforcement:
            reinforcement.append(s)

    diagnostics = [
        s
        for s in placement.get("unassessed_ids", [])
        if s in tax.SKILLS and s not in (placement.get("unassessable") or [])
    ]

    prereq_errors = tax.validate_prerequisite_graph()
    return {
        "comprehensive_skills": ordered,
        "reinforcement_skills": reinforcement,
        "diagnostic_skills": diagnostics,
        "goal_skills": goal_skills,
        "goals": goals,
        "low_exposure": low_exposure,
        "prerequisite_validation_errors": prereq_errors,
    }


def _map_approval_statuses() -> list[str]:
    """Genuine educator approvals always included. Fixtures only when explicitly allowed (D8)."""
    import os

    statuses = ["approved"]
    if os.getenv("SELF_STUDY_ALLOW_MAP_FIXTURES", "").lower() in ("1", "true", "yes"):
        statuses.append("fixture")
    return statuses


async def approved_mapped_lessons(
    db: AsyncSession,
    *,
    skill_ids: list[str] | None = None,
    independent_only: bool = False,
    age_band: str | None = None,
    approval_status: str | None = None,
) -> tuple[list[SelfStudySkillMapEntry], list[dict[str, Any]]]:
    statuses = [approval_status] if approval_status else _map_approval_statuses()
    stmt = select(SelfStudySkillMapEntry).where(SelfStudySkillMapEntry.approval_status.in_(statuses))
    rows = (await db.execute(stmt)).scalars().all()
    gaps: list[dict[str, Any]] = []
    out: list[SelfStudySkillMapEntry] = []
    for row in rows:
        if skill_ids and row.skill_id not in skill_ids:
            continue
        if independent_only and not row.independent_study_suitable:
            continue
        if age_band:
            bands = json.loads(row.age_bands_json or "[]")
            if bands and age_band not in bands and age_band != "adult":
                # adults may use 13-16 content
                if not (age_band == "adult" and "13-16" in bands):
                    continue
        lesson = await db.get(StudyLesson, row.lesson_id)
        if lesson is None or not inv.lesson_catalog_eligible(lesson):
            gaps.append(
                {
                    "code": "mapped_lesson_unavailable",
                    "lesson_id": row.lesson_id,
                    "skill_id": row.skill_id,
                }
            )
            continue
        out.append(row)
    out.sort(key=lambda r: (r.sequence_hint, r.id))
    if skill_ids:
        found = {r.skill_id for r in out}
        for sid in skill_ids:
            if sid not in found:
                gaps.append({"code": "missing_approved_skill_content", "skill_id": sid})
    return out, gaps


def _item_from_entry(
    e: SelfStudySkillMapEntry,
    lesson: StudyLesson | None,
    *,
    selection_reason: str,
    selection_reason_ar: str,
    weight: str,
) -> dict[str, Any]:
    return {
        "lesson_id": e.lesson_id,
        "external_id": lesson.external_id if lesson else None,
        "title": lesson.title if lesson else None,
        "skill_id": e.skill_id,
        "estimated_minutes": e.estimated_minutes or 15,
        "requires_adult_assistance": e.requires_adult_assistance,
        "objectives_ar": e.learning_objective_ar,
        "proficiency": e.proficiency,
        "difficulty": e.difficulty,
        "prerequisites": json.loads(e.prerequisites_json or "[]"),
        "selection_reason": selection_reason,
        "selection_reason_ar": selection_reason_ar,
        "weight": weight,
    }


async def _deterministic_items(
    db: AsyncSession,
    *,
    skill_plan: dict[str, Any],
    independent: bool,
    age_band: str | None,
    placement: dict[str, Any],
    session_minutes: int,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """Build ordered curriculum items with comprehensive coverage + weakness extras."""
    gaps: list[dict[str, Any]] = []
    items: list[dict[str, Any]] = []
    seen_lessons: set[int] = set()
    mastered = set(placement.get("strength_ids") or [])
    meta = {
        "skill_distribution": {},
        "source": "deterministic",
        "session_minutes": session_minutes,
    }

    async def add_for_skill(skill_id: str, *, reason: str, reason_ar: str, weight: str, max_n: int) -> int:
        entries, g = await approved_mapped_lessons(
            db,
            skill_ids=[skill_id],
            independent_only=independent,
            age_band=age_band,
        )
        gaps.extend(g)
        # Prerequisite gate: if skill not unlocked, skip content (record gap)
        if not tax.prerequisites_satisfied(skill_id, mastered | set(skill_plan.get("comprehensive_skills") or []) | {skill_id}):
            # Soft gate: allow if prerequisites have *some* approved content already selected or mastered
            needed = tax.PREREQUISITES.get(skill_id, [])
            if needed and not all(
                (p in mastered)
                or any(it.get("skill_id") == p for it in items)
                or p in (skill_plan.get("comprehensive_skills") or [])
                for p in needed
            ):
                gaps.append({"code": "prerequisite_not_ready", "skill_id": skill_id, "requires": needed})
        added = 0
        for e in entries:
            if e.lesson_id in seen_lessons:
                continue
            lesson = await db.get(StudyLesson, e.lesson_id)
            items.append(
                _item_from_entry(
                    e,
                    lesson,
                    selection_reason=reason,
                    selection_reason_ar=reason_ar,
                    weight=weight,
                )
            )
            seen_lessons.add(e.lesson_id)
            added += 1
            meta["skill_distribution"][skill_id] = meta["skill_distribution"].get(skill_id, 0) + 1
            if added >= max_n:
                break
        return added

    # 1) Comprehensive pass — at least one lesson per available skill when content exists
    for skill_id in skill_plan["comprehensive_skills"]:
        await add_for_skill(
            skill_id,
            reason=f"comprehensive_age_band_coverage:{age_band}",
            reason_ar=f"تغطية شاملة لمهارات الفئة العمرية {age_band}",
            weight="core",
            max_n=2,
        )

    # 2) Reinforcement pass — additional lessons for weak skills (not exclusive)
    for skill_id in skill_plan["reinforcement_skills"]:
        await add_for_skill(
            skill_id,
            reason=f"placement_weakness_reinforcement:{skill_id}",
            reason_ar=f"تعزيز إضافي بناءً على نتيجة التعيين في مهارة {tax.skill_label(skill_id, 'ar')}",
            weight="reinforcement",
            max_n=3,
        )

    # 3) Diagnostic activities for unassessed (not failed) skills when content exists
    for skill_id in skill_plan["diagnostic_skills"]:
        await add_for_skill(
            skill_id,
            reason=f"diagnostic_unassessed_skill:{skill_id}",
            reason_ar=f"نشاط تشخيصي لمهارة لم تُختبر: {tax.skill_label(skill_id, 'ar')}",
            weight="diagnostic",
            max_n=1,
        )

    # 4) Goal emphasis — one extra if goal skill not already reinforced
    for skill_id in skill_plan.get("goal_skills") or []:
        if skill_id in (skill_plan.get("reinforcement_skills") or []):
            continue
        await add_for_skill(
            skill_id,
            reason=f"learning_goal_emphasis:{skill_id}",
            reason_ar=f"تركيز إضافي لهدف التعلم: {tax.skill_label(skill_id, 'ar')}",
            weight="goal",
            max_n=1,
        )

    # Sort: foundations first via sequence in items already roughly ordered; put reinforcement after matching core
    if not items:
        gaps.append(
            {
                "code": "no_suitable_approved_content",
                "message_en": "No approved mapped lessons available. Curriculum was not invented.",
                "message_ar": "لا توجد دروس معتمدة مناسبة. لم يُنشأ منهج اختلاقي.",
            }
        )

    return items, gaps, meta


async def generate_curriculum(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    goals: list[str] | None = None,
    focus_skills: list[str] | None = None,
    use_deepseek: bool = True,
    status_override: str | None = None,
    activate: bool = False,
) -> SelfStudyCurriculum:
    profile = _profile(learner)
    qn = profile.get("questionnaire") or {}
    if goals:
        qn = {**qn, "learning_goals": goals}
    placement = _placement_signals(profile)
    independent = qn.get("studies_independently") in ("yes", "mostly") or qn.get("adult_assistance_available") == "no"
    try:
        session_minutes = int(qn.get("session_minutes") or 20)
    except (TypeError, ValueError):
        session_minutes = 20

    skill_plan = build_skill_plan(age_band=learner.age_band, questionnaire=qn, placement=placement)
    if focus_skills:
        # Additive focus only — still keep comprehensive base
        for s in focus_skills:
            if s not in skill_plan["comprehensive_skills"]:
                skill_plan["comprehensive_skills"].append(s)
        skill_plan["comprehensive_skills"] = tax.topological_skills(skill_plan["comprehensive_skills"])

    # Seed placement signals into objective evidence (provisional — not blanket mastery)
    try:
        from app.modules.self_study import objective_evidence as oev

        await oev.seed_placement_into_objectives(db, learner, placement)
    except Exception as seed_exc:  # noqa: BLE001
        skill_plan["evidence_seed_error"] = str(seed_exc)[:200]

    # Objective-graph planner (D1–D3); fall back to legacy skill items if planner yields nothing usable
    from app.modules.self_study import curriculum_planner as planner

    items, gaps, meta = await planner.plan_curriculum_items(
        db,
        learner,
        skill_plan=skill_plan,
        placement=placement,
        independent=independent,
        session_minutes=session_minutes,
    )
    if not any(it.get("lesson_id") for it in items):
        legacy_items, legacy_gaps, legacy_meta = await _deterministic_items(
            db,
            skill_plan=skill_plan,
            independent=independent,
            age_band=learner.age_band,
            placement=placement,
            session_minutes=session_minutes,
        )
        if legacy_items:
            items = legacy_items
            gaps = gaps + legacy_gaps
            meta = {**meta, "legacy_fallback": True, "legacy_meta": legacy_meta}
        else:
            gaps = gaps + legacy_gaps

    source = "deterministic"
    coach_id = None
    if use_deepseek and items:
        try:
            from app.modules.self_study import ai_coach

            rec = await ai_coach.recommend(
                db,
                learner,
                trigger="curriculum_plan",
                use_deepseek=True,
                allowlist_lesson_ids=[it["lesson_id"] for it in items],
                skill_plan=skill_plan,
            )
            coach_id = rec.id
            payload = json.loads(rec.recommendation_json or "{}")
            ordered_ids = payload.get("lesson_ids") or []
            if ordered_ids and rec.provider == "deepseek":
                by_id = {it["lesson_id"]: it for it in items}
                reordered = []
                seen = set()
                for lid in ordered_ids:
                    lid = int(lid)
                    if lid in by_id and lid not in seen:
                        it = dict(by_id[lid])
                        it["selection_reason"] = it.get("selection_reason", "") + "|ai_sequence"
                        it["selection_reason_ar"] = (it.get("selection_reason_ar") or "") + "|ترتيب مقترح من المدرّب"
                        reordered.append(it)
                        seen.add(lid)
                # Keep any deterministic items AI omitted (coverage / prereqs)
                for it in items:
                    if it["lesson_id"] not in seen:
                        reordered.append(it)
                items = reordered
                source = "ai_coach"
                meta["coach_recommendation_id"] = coach_id
                meta["coach_status"] = rec.status
                meta["rejected_invented_ids"] = json.loads(rec.rejected_invented_ids_json or "[]")
            else:
                meta["coach_fallback"] = True
                meta["coach_recommendation_id"] = coach_id
        except Exception as exc:  # noqa: BLE001
            meta["coach_error"] = str(exc)[:400]
            source = "deterministic"

    meta["skill_plan"] = {
        "comprehensive_skills": skill_plan["comprehensive_skills"],
        "reinforcement_skills": skill_plan["reinforcement_skills"],
        "diagnostic_skills": skill_plan["diagnostic_skills"],
        "goals": skill_plan["goals"],
    }
    meta["placement_used"] = {
        "weak_ids": placement.get("weak_ids"),
        "strength_ids": placement.get("strength_ids"),
        "unassessed_ids": placement.get("unassessed_ids"),
        "starting_level": placement.get("starting_level"),
    }

    # Version bump. Never strand an entitled learner: keep existing active until
    # a new plan is explicitly activated (see curriculum_adapt / activate_curriculum).
    prev = (
        await db.execute(select(SelfStudyCurriculum).where(SelfStudyCurriculum.learner_id == learner.id))
    ).scalars().all()
    version = 1
    for p in prev:
        version = max(version, int(p.version or 1) + 1)

    if status_override:
        status = status_override
    elif activate and items:
        status = "active"
    elif items:
        status = "draft"
    else:
        status = "draft"

    if status == "active":
        for p in prev:
            if p.status == "active":
                p.status = "archived"
    elif status == "draft":
        # Replace older drafts only — leave active curriculum intact
        for p in prev:
            if p.status == "draft":
                p.status = "archived"

    cur = SelfStudyCurriculum(
        learner_id=learner.id,
        version=version,
        status=status,
        source=source,
        goals_json=json.dumps(skill_plan.get("goals") or qn.get("learning_goals") or [], ensure_ascii=False),
        coverage_gaps_json=json.dumps(gaps, ensure_ascii=False),
        items_json=json.dumps(items, ensure_ascii=False),
    )
    # Stash meta inside goals_json companion — use coverage gaps + items; also store on curriculum via goals merge
    # Prefer attaching plan_meta as first-class by encoding into goals_json object when needed.
    cur.goals_json = json.dumps(
        {
            "goals": skill_plan.get("goals"),
            "plan_meta": meta,
            "coach_recommendation_id": coach_id,
        },
        ensure_ascii=False,
    )
    db.add(cur)
    await db.flush()
    return cur


async def activate_curriculum(db: AsyncSession, learner_id: int) -> SelfStudyCurriculum | None:
    cur = (
        await db.execute(
            select(SelfStudyCurriculum)
            .where(SelfStudyCurriculum.learner_id == learner_id, SelfStudyCurriculum.status == "draft")
            .order_by(SelfStudyCurriculum.version.desc())
        )
    ).scalar_one_or_none()
    if cur is None:
        return None
    items = json.loads(cur.items_json or "[]")
    if not items:
        return cur
    # archive other actives
    actives = (
        await db.execute(
            select(SelfStudyCurriculum).where(
                SelfStudyCurriculum.learner_id == learner_id,
                SelfStudyCurriculum.status == "active",
            )
        )
    ).scalars().all()
    for a in actives:
        a.status = "archived"
    cur.status = "active"
    await db.flush()
    return cur


async def upsert_schedule(
    db: AsyncSession,
    learner_id: int,
    *,
    study_days: list[str],
    session_minutes: int,
    pace: str = "steady",
    timezone_name: str = "UTC",
) -> SelfStudySchedule:
    row = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
    ).scalar_one_or_none()
    if row is None:
        row = SelfStudySchedule(learner_id=learner_id)
        db.add(row)
    row.study_days_json = json.dumps(study_days)
    row.session_minutes = session_minutes
    row.pace = pace
    row.timezone = timezone_name
    await db.flush()
    return row


async def materialise_upcoming_sessions(
    db: AsyncSession,
    learner: SelfStudyLearner,
    curriculum: SelfStudyCurriculum,
    schedule: SelfStudySchedule,
    *,
    weeks: int = 4,
    start_on: date | None = None,
    lessons_only: bool = False,
) -> list[SelfStudySession]:
    items = json.loads(curriculum.items_json or "[]")
    if lessons_only:
        items = [i for i in items if i.get("lesson_id")]
    days = json.loads(schedule.study_days_json or "[]")
    weekday_set = {_DAY_MAP[d] for d in days if d in _DAY_MAP}
    if not weekday_set:
        return []
    if not items:
        # Do not create an empty schedule pretending success
        return []

    existing_future = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.status == "upcoming",
                SelfStudySession.scheduled_on >= date.today(),
            )
        )
    ).scalars().all()
    for s in existing_future:
        await db.delete(s)

    completed_learning = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.status == "completed",
                SelfStudySession.session_kind == "lesson",
            )
        )
    ).scalars().all()
    completed_lessons = len(completed_learning)

    # Pack multiple activities into one session until session_minutes budget
    budget = max(10, int(schedule.session_minutes or 20))
    packed: list[dict[str, Any]] = []
    bucket: list[dict[str, Any]] = []
    used = 0
    start_idx = completed_lessons  # continue from progress by counting completed lesson-sessions worth of items
    # Better: use continue position / count items referenced in completed sessions
    consumed_ids: set[int] = set()
    for s in completed_learning:
        if s.lesson_id:
            consumed_ids.add(int(s.lesson_id))
        try:
            obj = json.loads(s.objectives_json or "{}")
            for lid in obj.get("lesson_ids") or []:
                consumed_ids.add(int(lid))
        except json.JSONDecodeError:
            pass

    remaining = [it for it in items if it.get("lesson_id") not in consumed_ids]
    if not remaining:
        remaining = list(items)  # cycle for spaced revision when finished

    for it in remaining:
        mins = int(it.get("estimated_minutes") or 15)
        if bucket and used + mins > budget:
            packed.append({"kind": "lesson", "activities": bucket, "minutes": used})
            bucket = []
            used = 0
        bucket.append(it)
        used += mins
    if bucket:
        packed.append({"kind": "lesson", "activities": bucket, "minutes": used})

    created: list[SelfStudySession] = []
    cursor = max(date.today(), start_on) if start_on else date.today()
    cursor_start = cursor
    end = cursor + timedelta(days=weeks * 7)
    pack_idx = 0
    from app.modules.self_study import framework_policy as fpolicy

    policy = await fpolicy.arabic_policy(db)
    review_every = fpolicy.review_every_n(policy)
    # After every N completed learning sessions, the next slot is a cumulative review.
    lessons_since_review = (
        review_every
        if completed_lessons > 0 and completed_lessons % review_every == 0
        else (completed_lessons % review_every)
    )
    # Lessons covered in this materialisation window (for prospective executable reviews)
    scheduled_lesson_ids: set[int] = set(consumed_ids)
    recent_window_lesson_ids: list[int] = []
    seq = 0
    while cursor <= end and packed:
        if cursor.weekday() in weekday_set:
            if lessons_since_review >= review_every:
                from app.modules.self_study import curriculum_adapt as adapt
                from app.modules.self_study import curriculum_planner as planner

                review_source = set(scheduled_lesson_ids) | set(recent_window_lesson_ids[-12:])
                review_acts = planner.build_review_activities(
                    items, completed_lesson_ids=review_source, max_items=4
                )
                fp = "|".join(
                    str(a["lesson_id"]) for a in review_acts if a.get("lesson_id")
                )
                done_fps = await adapt.completed_review_lesson_fingerprint(db, learner.id)
                if fp and fp in done_fps:
                    # Same review set already completed — skip duplicate scheduling
                    lessons_since_review = 0
                    cursor += timedelta(days=1)
                    continue
                primary_review = review_acts[0]["lesson_id"] if review_acts else None
                sess = SelfStudySession(
                    learner_id=learner.id,
                    curriculum_id=curriculum.id,
                    scheduled_on=cursor,
                    session_kind="review",
                    status="upcoming",
                    lesson_id=primary_review,
                    objectives_json=json.dumps(
                        {
                            "type": "cumulative_review",
                            "executable": True,
                            "activities": review_acts,
                            "after_completed_learning_sessions": completed_lessons
                            + sum(1 for c in created if c.session_kind == "lesson"),
                            "gap": None
                            if review_acts
                            else {
                                "code": "missing_review_content",
                                "message_en": "No studied lessons available for cumulative review yet.",
                            },
                        },
                        ensure_ascii=False,
                    ),
                    sequence_index=seq,
                )
                db.add(sess)
                created.append(sess)
                lessons_since_review = 0
                recent_window_lesson_ids = []
                seq += 1
            else:
                pack = packed[pack_idx % len(packed)]
                acts = pack["activities"]
                primary = acts[0]
                for a in acts:
                    lid = a.get("lesson_id")
                    if lid:
                        scheduled_lesson_ids.add(int(lid))
                        recent_window_lesson_ids.append(int(lid))
                sess = SelfStudySession(
                    learner_id=learner.id,
                    curriculum_id=curriculum.id,
                    scheduled_on=cursor,
                    session_kind="lesson",
                    status="upcoming",
                    lesson_id=primary.get("lesson_id"),
                    objectives_json=json.dumps(
                        {
                            "lesson_ids": [a.get("lesson_id") for a in acts],
                            "titles": [a.get("title") for a in acts],
                            "skills": [a.get("skill_id") for a in acts],
                            "objective_ids": [a.get("objective_id") for a in acts if a.get("objective_id")],
                            "selection_reasons": [a.get("selection_reason") for a in acts],
                            "estimated_minutes": pack["minutes"],
                            "why": acts[0].get("selection_reason") if acts else None,
                            "why_ar": acts[0].get("selection_reason_ar") if acts else None,
                        },
                        ensure_ascii=False,
                    ),
                    sequence_index=seq,
                )
                db.add(sess)
                created.append(sess)
                pack_idx += 1
                lessons_since_review += 1
                seq += 1
        cursor += timedelta(days=1)

    # Monthly on a selected study day ~28 days out (not an arbitrary weekday)
    monthly_on = cursor_start + timedelta(days=28)
    for _ in range(7):
        if monthly_on.weekday() in weekday_set:
            break
        monthly_on += timedelta(days=1)
    from app.modules.self_study import curriculum_planner as planner

    studied_oids = {
        str(it.get("objective_id"))
        for it in items
        if it.get("objective_id")
        and it.get("lesson_id")
        and int(it["lesson_id"]) in scheduled_lesson_ids
    }
    # Prefer objectives actually scheduled in this plan window; fall back empty → gap reported
    monthly_acts = planner.build_monthly_activities(
        items, studied_objective_ids=studied_oids, max_items=6
    )
    monthly = SelfStudySession(
        learner_id=learner.id,
        curriculum_id=curriculum.id,
        scheduled_on=monthly_on,
        session_kind="monthly_assessment",
        status="upcoming",
        lesson_id=monthly_acts[0]["lesson_id"] if monthly_acts else None,
        objectives_json=json.dumps(
            {
                "type": "monthly_assessment",
                "executable": True,
                "studied_objectives_only": True,
                "activities": monthly_acts,
                "covers_objectives": sorted(studied_oids),
                "covers_skills": sorted(
                    {a.get("skill_id") for a in monthly_acts if a.get("skill_id")}
                ),
                "gap": None
                if monthly_acts or not consumed_ids
                else {
                    "code": "missing_monthly_studied_content",
                    "message_en": "No studied objectives available for monthly assessment.",
                },
            },
            ensure_ascii=False,
        ),
        sequence_index=seq,
    )
    db.add(monthly)
    created.append(monthly)
    await db.flush()
    return created


async def complete_session(
    db: AsyncSession,
    session: SelfStudySession,
    *,
    continue_position: dict[str, Any] | None = None,
    skill_scores: dict[str, Any] | None = None,
) -> SelfStudySession:
    if session.status == "completed":
        return session
    from app.models.self_study import SelfStudyLearner
    from app.modules.self_study import entitlements as ss_ent
    from app.services.billing import charge_started_hour, learner_owner_id

    learner_row = await db.get(SelfStudyLearner, session.learner_id)
    ent = await ss_ent.entitlement_summary_for_learner(db, session.learner_id)
    grandfathered = any(
        item.get("product_scope") in ("arabic", "complete") for item in (ent.get("subscriptions") or [])
    )
    if learner_row is not None and not grandfathered:
        owner = await learner_owner_id(db, session.learner_id)
        if owner is None:
            raise HTTPException(status_code=402, detail="Prepaid Arabic hours are required")
        schedule_minutes = 20
        from app.models.self_study_curriculum import SelfStudySchedule

        schedule = (
            await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == session.learner_id))
        ).scalar_one_or_none()
        if schedule is not None:
            schedule_minutes = int(schedule.session_minutes or 20)
        await charge_started_hour(
            db, owner_user_id=owner, learner_id=session.learner_id, kind="arabic", minutes=schedule_minutes
        )
    session.status = "completed"
    session.completed_at = datetime.now(timezone.utc)
    if continue_position is not None:
        session.continue_position_json = json.dumps(continue_position, ensure_ascii=False)
    await db.flush()

    learner = await db.get(SelfStudyLearner, session.learner_id)
    if learner and skill_scores:
        profile = _profile(learner)
        evidence = profile.get("skill_evidence") or {}
        for skill, payload in skill_scores.items():
            prev = evidence.get(skill) or {"correct": 0, "total": 0}
            prev["correct"] = int(prev.get("correct") or 0) + int(payload.get("correct") or 0)
            prev["total"] = int(prev.get("total") or 0) + int(payload.get("total") or 0)
            evidence[skill] = prev
        profile["skill_evidence"] = evidence
        learner.profile_json = json.dumps(profile, ensure_ascii=False)

    # Record objective evidence — server-validated only
    if learner is not None:
        from app.modules.self_study import objective_evidence as oev

        obj_payload = json.loads(session.objectives_json or "{}")
        acts = obj_payload.get("activities") or []
        runner_steps = obj_payload.get("runner_steps") or []
        planned_oids = {
            str(a.get("objective_id"))
            for a in acts
            if a.get("objective_id")
        } | {
            str(s.get("objective_id"))
            for s in runner_steps
            if s.get("objective_id")
        }
        if session.lesson_id and not planned_oids and obj_payload.get("objective_id"):
            planned_oids.add(str(obj_payload["objective_id"]))

        # Client-reported objective_results are NEVER verified academic performance
        obj_results = (skill_scores or {}).get("objective_results") if skill_scores else None
        if isinstance(obj_results, list):
            for r in obj_results:
                oid = r.get("objective_id")
                if not oid:
                    continue
                await oev.record_validated_attempt(
                    db,
                    learner.id,
                    str(oid),
                    correct=int(r.get("correct") or 0),
                    total=int(r.get("total") or 1),
                    provenance=oev.PROVENANCE_CLIENT_UNVERIFIED,
                    evidence_type="activity_score",
                    extra={"note": "client_reported_rejected_as_verified"},
                    allow_client_unverified=True,
                )

        # Practised-only for planned objectives on session complete (runner may have already scored)
        cont = {}
        try:
            cont = json.loads(session.continue_position_json or "{}")
        except json.JSONDecodeError:
            cont = {}
        already = set(cont.get("completed_step_keys") or [])
        for oid in planned_oids:
            # Skip if runner already recorded activity evidence this session
            if already and any(
                s.get("objective_id") == oid and s.get("key") in already for s in runner_steps
            ):
                continue
            await oev.record_validated_attempt(
                db,
                learner.id,
                oid,
                correct=0,
                total=1,
                provenance=session.session_kind or oev.PROVENANCE_ACTIVITY,
                evidence_type="practised_only",
                extra={"session_id": session.id, "practised_only": True},
            )

    # Adaptive execution after review / monthly
    if learner is not None and session.session_kind in ("monthly_assessment", "review"):
        from app.modules.self_study import curriculum_adapt as adapt

        await adapt.adapt_after_assessment(
            db,
            learner,
            trigger=session.session_kind,
            use_deepseek=True,
        )
    return session


async def reschedule_missed(db: AsyncSession, learner_id: int) -> int:
    today = date.today()
    missed = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner_id,
                SelfStudySession.status == "upcoming",
                SelfStudySession.scheduled_on < today,
            )
        )
    ).scalars().all()
    schedule = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
    ).scalar_one_or_none()
    days = json.loads(schedule.study_days_json if schedule else "[]")
    weekday_set = {_DAY_MAP[d] for d in days if d in _DAY_MAP} or {0, 1, 2, 3, 4}
    moved = 0
    cursor = today
    for sess in missed:
        sess.status = "missed"
        while cursor.weekday() not in weekday_set:
            cursor += timedelta(days=1)
        replacement = SelfStudySession(
            learner_id=learner_id,
            curriculum_id=sess.curriculum_id,
            scheduled_on=cursor,
            session_kind=sess.session_kind,
            status="upcoming",
            lesson_id=sess.lesson_id,
            objectives_json=sess.objectives_json,
            sequence_index=sess.sequence_index,
        )
        db.add(replacement)
        moved += 1
        cursor += timedelta(days=1)
    await db.flush()
    return moved


async def build_plan_preview(
    db: AsyncSession,
    *,
    questionnaire: dict[str, Any],
    placement_result: dict[str, Any],
    age_band: str | None,
    study_days: list[str] | None = None,
    session_minutes: int | None = None,
    lang: str = "en",
    start_on: date | None = None,
) -> dict[str, Any]:
    """Preview for anonymous assessment result — no learner row required."""
    preview_start = max(date.today(), start_on) if start_on else date.today()
    qn = dict(questionnaire or {})
    if study_days:
        qn["study_days"] = study_days
    if session_minutes:
        qn["session_minutes"] = session_minutes
    days = qn.get("study_days") or ["mon", "tue"]
    try:
        mins = int(qn.get("session_minutes") or 20)
    except (TypeError, ValueError):
        mins = 20

    fake = SelfStudyLearner(
        id=0,
        display_name="preview",
        learner_kind="child",
        age_band=age_band or "7-9",
        preferred_language=lang,
        profile_json=json.dumps({"questionnaire": qn, "placement_result": placement_result}, ensure_ascii=False),
        status="active",
    )
    placement = _placement_signals({"questionnaire": qn, "placement_result": placement_result})
    independent = qn.get("studies_independently") in ("yes", "mostly") or qn.get("adult_assistance_available") == "no"
    skill_plan = build_skill_plan(age_band=fake.age_band, questionnaire=qn, placement=placement)
    items, gaps, meta = await _deterministic_items(
        db,
        skill_plan=skill_plan,
        independent=independent,
        age_band=fake.age_band,
        placement=placement,
        session_minutes=mins,
    )

    # Simulate 4 weeks without writing sessions
    weekday_set = {_DAY_MAP[d] for d in days if d in _DAY_MAP}
    schedule_preview: list[dict[str, Any]] = []
    if items and weekday_set:
        budget = mins
        packed: list[list[dict[str, Any]]] = []
        bucket: list[dict[str, Any]] = []
        used = 0
        for it in items:
            m = int(it.get("estimated_minutes") or 15)
            if bucket and used + m > budget:
                packed.append(bucket)
                bucket, used = [], 0
            bucket.append(it)
            used += m
        if bucket:
            packed.append(bucket)
        cursor = preview_start
        end = cursor + timedelta(days=28)
        pack_idx = 0
        lessons_since_review = 0
        from app.modules.self_study import framework_policy as fpolicy

        preview_review_every = fpolicy.review_every_n(await fpolicy.arabic_policy(db))
        while cursor <= end and packed:
            if cursor.weekday() in weekday_set:
                if lessons_since_review >= preview_review_every:
                    schedule_preview.append(
                        {
                            "date": cursor.isoformat(),
                            "weekday": cursor.strftime("%A"),
                            "session_kind": "review",
                            "title_en": "Cumulative review",
                            "title_ar": "مراجعة تراكمية",
                        }
                    )
                    lessons_since_review = 0
                else:
                    acts = packed[pack_idx % len(packed)]
                    schedule_preview.append(
                        {
                            "date": cursor.isoformat(),
                            "weekday": cursor.strftime("%A"),
                            "session_kind": "lesson",
                            "lesson_ids": [a.get("lesson_id") for a in acts],
                            "titles": [a.get("title") for a in acts],
                            "skills": [a.get("skill_id") for a in acts],
                            "selection_reasons": [a.get("selection_reason") for a in acts],
                        }
                    )
                    pack_idx += 1
                    lessons_since_review += 1
            cursor += timedelta(days=1)
        schedule_preview.append(
            {
                "date": (preview_start + timedelta(days=28)).isoformat(),
                "session_kind": "monthly_assessment",
                "title_en": "Monthly assessment",
                "title_ar": "تقييم شهري شامل",
            }
        )

    limitation = None
    if not items:
        limitation = {
            "en": "A personalised plan will be available once educators approve Skills Map content for your child's level.",
            "ar": "ستتوفر الخطة الشخصية بعد اعتماد خريطة المهارات المناسبة لمستوى طفلك.",
        }

    return {
        "recommended_starting_point": placement.get("starting_level"),
        "skills_included": skill_plan["comprehensive_skills"],
        "skills_additional_attention": skill_plan["reinforcement_skills"],
        "diagnostic_skills": skill_plan["diagnostic_skills"],
        "learning_objectives_ar": [it.get("objectives_ar") for it in items if it.get("objectives_ar")][:12],
        "items": items,
        "item_count": len(items),
        "coverage_gaps": gaps,
        "study_days": [{"id": d, "label": day_label(d, lang)} for d in days if d in _DAY_MAP],
        "session_minutes": mins,
        "first_four_weeks": schedule_preview,
        "limitation": limitation,
        "plan_meta": meta,
        "sufficient_approved_content": bool(items),
    }
