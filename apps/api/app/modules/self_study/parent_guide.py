"""Arabic Self Study parent guidance + weekly reports (Phase 3).

Uses real session/evidence data only. Does not invent scores or time.
Guidance adapts to parent Arabic ability and adult assistance availability.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import (
    SelfStudyCurriculum,
    SelfStudySchedule,
    SelfStudySession,
)
from app.modules.self_study import objective_evidence as oev


def _profile(learner: SelfStudyLearner) -> dict[str, Any]:
    try:
        return json.loads(learner.profile_json or "{}")
    except json.JSONDecodeError:
        return {}


def _parent_ability(questionnaire: dict[str, Any]) -> str:
    """Classify guidance tone from questionnaire — no invented educational claims."""
    mother = str(questionnaire.get("mother_arabic") or questionnaire.get("parent_arabic") or "").lower()
    father = str(questionnaire.get("father_arabic") or "").lower()
    assist = str(questionnaire.get("adult_assistance_available") or "").lower()
    independent = str(questionnaire.get("studies_independently") or "").lower()
    if assist in ("no", "rarely") or independent in ("yes", "mostly"):
        return "limited_assistance"
    if mother in ("yes", "fluent", "native") or father in ("yes", "fluent", "native"):
        return "arabic_capable"
    if mother in ("some", "somewhat") or father in ("some", "somewhat"):
        return "partial_arabic"
    return "non_arabic"


def build_guidance_cards(
    *,
    learner: SelfStudyLearner,
    today_payload: dict[str, Any] | None,
    ability: str,
    lang: str = "en",
) -> list[dict[str, str]]:
    cards: list[dict[str, str]] = []
    primary = (today_payload or {}).get("primary")
    if primary:
        acts = primary.get("activities") or []
        act_titles = ", ".join(
            str(a.get("title") or a.get("lesson_id") or "") for a in acts[:4] if a
        ) or (str(primary.get("lesson_id")) if primary.get("lesson_id") else "")
        if lang == "ar":
            cards.append(
                {
                    "id": "today_focus",
                    "title": "جلسة اليوم",
                    "body": (
                        f"خصّص حوالي {primary.get('estimated_minutes') or 20} دقيقة. "
                        f"الأنشطة: {act_titles or 'انظر خطة اليوم'}. "
                        f"السبب: {primary.get('why_ar') or primary.get('why') or 'خطة المنهج الشخصي'}. "
                        "افتح ابدأ/متابعة واتبع الترتيب دون تخطّي المتطلبات."
                    ),
                }
            )
        else:
            cards.append(
                {
                    "id": "today_focus",
                    "title": "Today's focus",
                    "body": (
                        f"Set aside about {primary.get('estimated_minutes') or 20} minutes. "
                        f"Assigned activities: {act_titles or 'see Today plan'}. "
                        f"Reason: {primary.get('why') or 'personal curriculum plan'}. "
                        "Open Start/Continue and follow the ordered steps without skipping prerequisites."
                    ),
                }
            )
    else:
        nxt = (today_payload or {}).get("next_session")
        if nxt:
            cards.append(
                {
                    "id": "non_study_day",
                    "title": "يوم راحة مجدول" if lang == "ar" else "Scheduled rest day",
                    "body": (
                        f"اليوم ليس يوم دراسة. الجلسة القادمة: {nxt.get('scheduled_on')}."
                        if lang == "ar"
                        else f"Today is not a study day. Next session: {nxt.get('scheduled_on')}."
                    ),
                }
            )

    if ability == "non_arabic":
        cards.append(
            {
                "id": "non_arabic_support",
                "title": "دعم بلا عربية" if lang == "ar" else "Support without Arabic",
                "body": (
                    "شجّع طفلك على الضغط على ابدأ/متابعة والاستماع للنطق داخل الدرس. لا حاجة لشرح القواعد بنفسك."
                    if lang == "ar"
                    else "Encourage your child to press Start/Continue and use in-lesson audio. You do not need to explain grammar yourself."
                ),
            }
        )
    elif ability == "limited_assistance":
        cards.append(
            {
                "id": "independent_study",
                "title": "تعلّم مستقل" if lang == "ar" else "Independent study",
                "body": (
                    "الخطة تفضّل أنشطة مناسبة للتعلّم المستقل. راقب الإكمال دون إعادة تدريس المحتوى."
                    if lang == "ar"
                    else "The plan prefers independent-suitable activities. Monitor completion without reteaching content."
                ),
            }
        )
    elif ability == "partial_arabic":
        cards.append(
            {
                "id": "partial_help",
                "title": "مساعدة جزئية" if lang == "ar" else "Light Arabic help",
                "body": (
                    "يمكنك الجلوس بجانب طفلك أثناء الأنشطة القصيرة وطرح أسئلة مثل: ماذا سمعت؟ دون إعطاء الإجابات."
                    if lang == "ar"
                    else "Sit nearby during short activities and ask what they heard — without giving answers."
                ),
            }
        )
    else:
        cards.append(
            {
                "id": "arabic_capable",
                "title": "مرافقة بالعربية" if lang == "ar" else "Arabic-capable support",
                "body": (
                    "ناقش هدف الدرس بجملة واحدة واستمع لتلاوة قصيرة إن وُجدت، مع الإبقاء على الطالب منفّذًا للنشاط."
                    if lang == "ar"
                    else "Discuss the lesson objective in one sentence and listen briefly if oral practice appears, while the learner still completes the activity."
                ),
            }
        )

    cards.append(
        {
            "id": "evidence_honesty",
            "title": "أدلة حقيقية فقط" if lang == "ar" else "Real evidence only",
            "body": (
                "التقارير تعرض الجلسات المكتملة وأدلة الأهداف المسجّلة فقط — دون اختراع درجات أو أوقات."
                if lang == "ar"
                else "Reports show completed sessions and recorded objective evidence only — never invented scores or study time."
            ),
        }
    )
    return cards


async def build_weekly_report(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    weeks_back: int = 1,
    lang: str = "en",
) -> dict[str, Any]:
    today = date.today()
    start = today - timedelta(days=7 * max(1, weeks_back))
    schedule = (
        await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner.id))
    ).scalar_one_or_none()
    study_days = json.loads(schedule.study_days_json) if schedule and schedule.study_days_json else []
    sessions = (
        await db.execute(
            select(SelfStudySession)
            .where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.scheduled_on >= start,
                SelfStudySession.scheduled_on <= today,
            )
            .order_by(SelfStudySession.scheduled_on, SelfStudySession.id)
        )
    ).scalars().all()

    expected = [s for s in sessions if s.session_kind == "lesson"]
    completed = [s for s in sessions if s.status == "completed"]
    missed = [s for s in sessions if s.status == "missed"]
    upcoming = [s for s in sessions if s.status in ("upcoming", "in_progress")]

    practised: list[dict[str, Any]] = []
    for s in completed:
        obj = json.loads(s.objectives_json or "{}")
        for oid in obj.get("objective_ids") or []:
            practised.append({"objective_id": oid, "session_id": s.id, "on": s.scheduled_on.isoformat()})
        for act in obj.get("activities") or []:
            if act.get("objective_id"):
                practised.append(
                    {
                        "objective_id": act["objective_id"],
                        "lesson_id": act.get("lesson_id"),
                        "session_id": s.id,
                        "on": s.scheduled_on.isoformat(),
                    }
                )

    evidence = await oev.load_evidence_map(db, learner.id)
    mastered = [
        {"objective_id": oid, "status": r.status, "correct": r.correct, "total": r.total, "occasions": r.occasions}
        for oid, r in evidence.items()
        if r.status == "mastered"
    ]
    developing = [
        {"objective_id": oid, "status": r.status, "correct": r.correct, "total": r.total}
        for oid, r in evidence.items()
        if r.status in ("developing", "limited")
    ]

    next_review = (
        await db.execute(
            select(SelfStudySession)
            .where(
                SelfStudySession.learner_id == learner.id,
                SelfStudySession.session_kind.in_(["review", "monthly_assessment"]),
                SelfStudySession.status.in_(["upcoming", "in_progress"]),
                SelfStudySession.scheduled_on >= today,
            )
            .order_by(SelfStudySession.scheduled_on)
            .limit(1)
        )
    ).scalar_one_or_none()

    actions: list[str] = []
    if missed:
        actions.append(
            "أعد جدولة الجلسات الفائتة من لوحة المتعلم."
            if lang == "ar"
            else "Reschedule missed sessions from the learner home."
        )
    if developing:
        actions.append(
            "ركّز على أهداف قيد التطوير الظاهرة في التقرير — لا تتخطَّ المتطلبات."
            if lang == "ar"
            else "Focus on developing objectives listed below — do not skip prerequisites."
        )
    if next_review:
        actions.append(
            f"المراجعة/التقييم القادم في {next_review.scheduled_on.isoformat()}."
            if lang == "ar"
            else f"Upcoming review/assessment on {next_review.scheduled_on.isoformat()}."
        )
    if not actions:
        actions.append(
            "حافظ على أيام الدراسة المجدولة دون زيادة حمل غير مخطط."
            if lang == "ar"
            else "Keep the scheduled study days without adding unplanned load."
        )

    cur = (
        await db.execute(
            select(SelfStudyCurriculum)
            .where(
                SelfStudyCurriculum.learner_id == learner.id,
                SelfStudyCurriculum.status.in_(["active", "draft"]),
            )
            .order_by(SelfStudyCurriculum.version.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    return {
        "learner_id": learner.id,
        "display_name": learner.display_name,
        "period": {"from": start.isoformat(), "to": today.isoformat()},
        "schedule": {
            "study_days": study_days,
            "session_minutes": schedule.session_minutes if schedule else None,
        },
        "attendance": {
            "lesson_sessions_in_period": len(expected),
            "completed": len(completed),
            "missed": len(missed),
            "upcoming_remaining": len(upcoming),
        },
        "active_minutes_measured": None,  # omit rather than invent
        "practised_objectives": practised[:40],
        "mastered_objectives": mastered,
        "developing_objectives": developing[:20],
        "upcoming_review": {
            "id": next_review.id,
            "scheduled_on": next_review.scheduled_on.isoformat(),
            "session_kind": next_review.session_kind,
        }
        if next_review
        else None,
        "curriculum_version": cur.version if cur else None,
        "limitations": [
            "No measured active study minutes are available yet.",
            "Mastery listed only when objective evidence meets criteria.",
        ],
        "actions": actions[:3],
        "fabricated": False,
    }


async def parent_child_overview(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    today_payload: dict[str, Any] | None,
    lang: str = "en",
) -> dict[str, Any]:
    profile = _profile(learner)
    qn = profile.get("questionnaire") or {}
    ability = _parent_ability(qn)
    report = await build_weekly_report(db, learner, lang=lang)
    cards = build_guidance_cards(
        learner=learner, today_payload=today_payload, ability=ability, lang=lang
    )
    return {
        "learner_id": learner.id,
        "display_name": learner.display_name,
        "parent_ability_profile": ability,
        "guidance_cards": cards,
        "this_week": report,
        "today": today_payload,
    }
