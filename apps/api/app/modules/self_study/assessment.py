"""Anonymous placement assessment sessions — rate-limited, claimable after registration."""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.models.self_study import PlacementBank, PlacementQuestion, PlacementSession, SelfStudyLearner
from app.modules.self_study import access as ss_access
from app.modules.self_study import adaptive_engine as engine
from app.modules.self_study import questionnaire as qn
from app.modules.self_study.placement_bank_import import import_placement_bank


class StartBody(BaseModel):
    subject: str = Field(default="arabic", pattern="^(arabic|quran|both)$")


class QuestionnaireAnswerBody(BaseModel):
    session_token: str
    screen_id: str
    answers: dict[str, Any]


class AssessmentAnswerBody(BaseModel):
    session_token: str
    question_id: str
    selected_option_id: str | None = None


def _hash_ip(ip: str | None) -> str | None:
    if not ip:
        return None
    return hashlib.sha256(ip.encode("utf-8")).hexdigest()


def _hash_ua(ua: str | None) -> str | None:
    if not ua:
        return None
    return hashlib.sha256(ua.encode("utf-8")).hexdigest()


_REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def make_reference_code() -> str:
    """Short human reference shown on the result page (e.g. MS-7K2P)."""
    body = "".join(secrets.choice(_REF_ALPHABET) for _ in range(4))
    return f"MS-{body}"


async def _unique_reference_code(db: AsyncSession) -> str:
    for _ in range(12):
        code = make_reference_code()
        exists = (
            await db.execute(select(PlacementSession.id).where(PlacementSession.reference_code == code))
        ).scalar_one_or_none()
        if exists is None:
            return code
    return f"MS-{secrets.token_hex(3).upper()}"


async def _attach_plan_preview(
    db: AsyncSession, answers: dict[str, Any], result: dict[str, Any]
) -> dict[str, Any]:
    try:
        from app.modules.self_study import curriculum_engine as cur_eng

        age_band = qn.age_band_from_answers(answers)
        preview = await cur_eng.build_plan_preview(
            db,
            questionnaire=answers,
            placement_result=result,
            age_band=age_band,
            lang=str(answers.get("preferred_language") or "ar"),
        )
        result["plan_preview"] = {
            "recommended_starting_point": preview.get("recommended_starting_point"),
            "skills_included": preview.get("skills_included"),
            "skills_additional_attention": preview.get("skills_additional_attention"),
            "learning_objectives_ar": preview.get("learning_objectives_ar"),
            "study_days": preview.get("study_days"),
            "session_minutes": preview.get("session_minutes"),
            "first_four_weeks": preview.get("first_four_weeks"),
            "item_count": preview.get("item_count"),
            "items_public": [
                {
                    "lesson_id": it.get("lesson_id"),
                    "external_id": it.get("external_id"),
                    "title": it.get("title"),
                    "skill_id": it.get("skill_id"),
                    "selection_reason": it.get("selection_reason"),
                    "weight": it.get("weight"),
                }
                for it in (preview.get("items") or [])
            ],
            "limitation": preview.get("limitation"),
            "sufficient_approved_content": preview.get("sufficient_approved_content"),
        }
    except Exception as preview_exc:  # noqa: BLE001
        result["plan_preview"] = {
            "sufficient_approved_content": False,
            "limitation": {
                "en": "Learning plan preview unavailable until Skills Map content is approved.",
                "ar": "معاينة خطة التعلم غير متاحة حتى اعتماد خريطة المهارات.",
            },
            "preview_error": str(preview_exc)[:200],
        }
    return result


async def _ensure_reference_code(db: AsyncSession, sess: PlacementSession) -> str:
    if sess.reference_code:
        return sess.reference_code
    sess.reference_code = await _unique_reference_code(db)
    await db.flush()
    return sess.reference_code


def _public_session(sess: PlacementSession, *, include_result: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "session_token": sess.session_token,
        "subject": sess.subject,
        "status": sess.status,
        "expires_at": sess.expires_at.isoformat() if sess.expires_at else None,
        "questionnaire_step": sess.questionnaire_step,
        "reference_code": sess.reference_code,
    }
    if include_result and sess.result_json:
        out["result"] = json.loads(sess.result_json)
        out["claim_token"] = sess.claim_token  # needed after completion to save later
    return out


async def _get_session(db: AsyncSession, token: str) -> PlacementSession:
    sess = (
        await db.execute(select(PlacementSession).where(PlacementSession.session_token == token))
    ).scalar_one_or_none()
    if sess is None:
        raise HTTPException(status_code=404, detail="Assessment session not found")
    now = datetime.now(timezone.utc)
    exp = sess.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now or sess.status == "expired":
        sess.status = "expired"
        await db.commit()
        raise HTTPException(status_code=410, detail="Assessment session expired")
    return sess


async def _rate_limit(db: AsyncSession, ip_hash: str | None) -> None:
    if not ip_hash:
        return
    limit = int(settings.self_study_assessment_rate_limit_per_hour or 20)
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    count = (
        await db.execute(
            select(func.count())
            .select_from(PlacementSession)
            .where(PlacementSession.ip_hash == ip_hash, PlacementSession.created_at >= since)
        )
    ).scalar_one()
    if int(count or 0) >= limit:
        raise HTTPException(status_code=429, detail="Too many assessment sessions — try later")


async def _link_to_account(db: AsyncSession, sess: PlacementSession) -> None:
    """Attach a completed assessment to the logged-in adult's own Self Study learner.

    Child assessments (a parent assessing a child) stay on the parent's account without creating
    a learner for the parent; the parent links the child profile separately.
    """
    if not sess.user_id or sess.status != "completed":
        return
    answers = json.loads(sess.questionnaire_json or "{}")
    if answers.get("learner_kind") != "adult":
        return
    user = await db.get(User, sess.user_id)
    if user is None:
        return
    result = json.loads(sess.result_json or "{}")
    learner = await ss_access.learner_for_user(db, user.id)
    if learner is None:
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name=(user.full_name or "Learner").strip() or "Learner",
            learner_kind="adult",
            age_band="adult",
            preferred_language=answers.get("preferred_language") or user.preferred_language or "ar",
            profile_json=json.dumps({}, ensure_ascii=False),
            status="active",
        )
        db.add(learner)
        await db.flush()
    profile = {}
    if learner.profile_json:
        try:
            profile = json.loads(learner.profile_json)
        except json.JSONDecodeError:
            profile = {}
    profile["placement_result"] = result
    profile["placement_session_id"] = sess.id
    profile["questionnaire"] = answers
    learner.profile_json = json.dumps(profile, ensure_ascii=False)
    sess.status = "claimed"
    sess.claimed_by_user_id = user.id
    sess.claimed_learner_id = learner.id
    sess.claimed_at = datetime.now(timezone.utc)


def register_assessment_routes(router: APIRouter) -> None:
    @router.get("/assessment/mine")
    async def my_assessment(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        """The signed-in user's latest assessment (a finished one is preferred)."""
        rows = (
            await db.execute(
                select(PlacementSession)
                .where(PlacementSession.user_id == user.id)
                .order_by(PlacementSession.id.desc())
                .limit(20)
            )
        ).scalars().all()
        if not rows:
            return {"session": None}
        pick = next((r for r in rows if r.status in ("completed", "claimed")), rows[0])
        return {
            "session": {
                "session_token": pick.session_token,
                "status": pick.status,
                "subject": pick.subject,
                "reference_code": pick.reference_code,
                "has_result": bool(pick.result_json),
                "learner_id": pick.claimed_learner_id,
                "created_at": pick.created_at.isoformat() if pick.created_at else None,
            }
        }

    @router.get("/assessment/public-status")
    async def public_assessment_status():
        return {
            "module_enabled": ss_access.module_enabled(),
            "public_assessment_enabled": ss_access.public_assessment_enabled(),
            "questionnaire": qn.public_questionnaire_meta(),
            "note_en": "Sign in to take the assessment. The result is saved to your account.",
            "note_ar": "سجّل الدخول لإجراء التقييم. تُحفظ النتيجة في حسابك.",
        }

    @router.post("/assessment/start")
    async def start_assessment(
        body: StartBody,
        request: Request,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")
        if body.subject in ("quran", "both") and not ss_access.quran_product_enabled():
            raise HTTPException(
                status_code=403,
                detail="Quran assessment is disabled until Quran Self Study is enabled",
            )

        ip = request.client.host if request.client else None
        ip_hash = _hash_ip(ip)
        await _rate_limit(db, ip_hash)

        ttl_h = int(settings.self_study_assessment_session_ttl_hours or 48)
        now = datetime.now(timezone.utc)
        sess = PlacementSession(
            user_id=user.id,
            session_token=secrets.token_urlsafe(32),
            claim_token=secrets.token_urlsafe(32),
            reference_code=await _unique_reference_code(db),
            subject=body.subject,
            status="questionnaire",
            ip_hash=ip_hash,
            user_agent_hash=_hash_ua(request.headers.get("user-agent")),
            expires_at=now + timedelta(hours=ttl_h),
            questionnaire_json=json.dumps({}, ensure_ascii=False),
            questionnaire_step=None,
            answers_json=json.dumps([], ensure_ascii=False),
            selected_question_ids_json=json.dumps([], ensure_ascii=False),
            engine_state_json=None,
            result_json=None,
        )
        db.add(sess)
        await db.flush()
        try:
            from app.modules.self_study import analytics as ss_analytics

            await ss_analytics.track_event(
                db,
                event_name="assessment_started",
                session_token=sess.session_token,
                props={"subject": body.subject},
            )
        except Exception:  # noqa: BLE001
            pass
        await db.commit()
        await db.refresh(sess)

        first = qn.next_screen({}, None)
        return {
            **_public_session(sess),
            "screen": first,
            "progress": {"phase": "questionnaire", "screens_total_estimate": len(qn.SCREENS)},
        }

    @router.get("/assessment/questionnaire/next")
    async def questionnaire_next(
        session_token: str,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")
        sess = await _get_session(db, session_token)
        ss_access.assert_assessment_owner(sess, user)
        answers = json.loads(sess.questionnaire_json or "{}")
        screen = qn.next_screen(answers, sess.questionnaire_step)
        complete = screen is None and bool(answers)
        return {
            "session_token": sess.session_token,
            "status": sess.status,
            "screen": screen,
            "complete": complete,
            "answers_keys": sorted(answers.keys()),
        }

    @router.post("/assessment/questionnaire/answer")
    async def questionnaire_answer(
        body: QuestionnaireAnswerBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")
        sess = await _get_session(db, body.session_token)
        ss_access.assert_assessment_owner(sess, user)
        if sess.status not in ("questionnaire",):
            raise HTTPException(status_code=409, detail="Questionnaire already completed")

        answers = json.loads(sess.questionnaire_json or "{}")
        screens = {s["id"]: s for s in qn.visible_screens(answers)}
        # Allow answering the upcoming screen even if not yet in visible set with partial answers
        upcoming = qn.next_screen(answers, sess.questionnaire_step)
        if upcoming is None or upcoming["id"] != body.screen_id:
            # Also allow re-submit of current step id
            if body.screen_id not in screens and (upcoming is None or upcoming["id"] != body.screen_id):
                raise HTTPException(status_code=400, detail="Unexpected questionnaire screen")
            screen = upcoming if upcoming and upcoming["id"] == body.screen_id else screens.get(body.screen_id)
        else:
            screen = upcoming
        if screen is None:
            raise HTTPException(status_code=400, detail="Unknown screen")

        try:
            cleaned = qn.validate_screen_answers(screen, body.answers)
        except qn.FieldValidationError as exc:
            raise HTTPException(status_code=400, detail=exc.as_detail()) from exc
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        # Adult stop
        if cleaned.get("adult_acknowledged") == "no":
            sess.status = "expired"
            await db.commit()
            raise HTTPException(status_code=409, detail="Assessment stopped at user request")

        answers.update(cleaned)
        sess.questionnaire_json = json.dumps(answers, ensure_ascii=False)
        sess.questionnaire_step = body.screen_id

        nxt = qn.next_screen(answers, body.screen_id)
        if nxt is None:
            # Start assessment phase
            if answers.get("learner_kind") == "adult":
                # Continue but engine will report limitation if no adult items
                pass
            state = engine.init_engine_state(answers)
            sess.engine_state_json = json.dumps(state, ensure_ascii=False)
            sess.status = "assessing"
            await db.commit()
            q, state2, gaps = await engine.select_next_question(db, state)
            sess.engine_state_json = json.dumps(state2, ensure_ascii=False)
            if gaps:
                sess.coverage_gaps_json = json.dumps(gaps, ensure_ascii=False)
            if q is None:
                # Complete immediately with limitation result
                result = engine.build_result(answers, [], state2, gaps)
                result["assessment_date"] = datetime.now(timezone.utc).isoformat()
                result = await _attach_plan_preview(db, answers, result)
                sess.result_json = json.dumps(result, ensure_ascii=False)
                sess.status = "completed"
                try:
                    from app.modules.self_study import analytics as ss_analytics

                    await ss_analytics.track_event(
                        db,
                        event_name="assessment_completed",
                        session_token=sess.session_token,
                        props={"early": True, "subject": sess.subject},
                    )
                except Exception:  # noqa: BLE001
                    pass
                await _ensure_reference_code(db, sess)
                await _link_to_account(db, sess)
                try:
                    from app.modules.tutor_tools import on_assessment_completed

                    await on_assessment_completed(db, sess)
                except Exception:  # noqa: BLE001 - never block the student result
                    pass
                await db.commit()
                return {
                    **_public_session(sess, include_result=True),
                    "phase": "completed",
                    "question": None,
                    "result": result,
                }
            await db.commit()
            return {
                **_public_session(sess),
                "phase": "assessing",
                "screen": None,
                "question": q,
            }

        await db.commit()
        return {
            **_public_session(sess),
            "phase": "questionnaire",
            "screen": nxt,
            "question": None,
        }

    @router.post("/assessment/answer")
    async def assessment_answer(
        body: AssessmentAnswerBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")
        sess = await _get_session(db, body.session_token)
        ss_access.assert_assessment_owner(sess, user)
        if sess.status != "assessing":
            raise HTTPException(status_code=409, detail="Assessment not in progress")

        answers_q = json.loads(sess.questionnaire_json or "{}")
        state = json.loads(sess.engine_state_json or "{}")
        records = json.loads(sess.answers_json or "[]")
        gaps = json.loads(sess.coverage_gaps_json or "[]")

        try:
            record, state = await engine.apply_answer(
                db,
                state,
                question_id=body.question_id,
                selected_option_id=body.selected_option_id,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        # Strip correctness from client-facing echo
        client_record = {
            "question_id": record["question_id"],
            "selected_option_id": record["selected_option_id"],
            "no_answer": record["no_answer"],
        }
        records.append(record)
        sess.answers_json = json.dumps(records, ensure_ascii=False)
        sess.selected_question_ids_json = json.dumps(
            [r["question_id"] for r in records], ensure_ascii=False
        )
        sess.engine_state_json = json.dumps(state, ensure_ascii=False)

        nxt, state2, new_gaps = await engine.select_next_question(db, state)
        sess.engine_state_json = json.dumps(state2, ensure_ascii=False)
        if new_gaps:
            gaps = gaps + [g for g in new_gaps if g not in gaps]
            sess.coverage_gaps_json = json.dumps(gaps, ensure_ascii=False)

        if nxt is None:
            result = engine.build_result(answers_q, records, state2, gaps)
            result["assessment_date"] = datetime.now(timezone.utc).isoformat()
            result = await _attach_plan_preview(db, answers_q, result)
            sess.result_json = json.dumps(result, ensure_ascii=False)
            sess.status = "completed"
            try:
                from app.modules.self_study import analytics as ss_analytics

                await ss_analytics.track_event(
                    db,
                    event_name="assessment_completed",
                    session_token=sess.session_token,
                    props={"subject": sess.subject, "answers": len(records)},
                )
            except Exception:  # noqa: BLE001
                pass
            await _ensure_reference_code(db, sess)
            await _link_to_account(db, sess)
            try:
                from app.modules.tutor_tools import on_assessment_completed

                await on_assessment_completed(db, sess)
            except Exception:  # noqa: BLE001 - never block the student result
                pass
            await db.commit()
            return {
                **_public_session(sess, include_result=True),
                "phase": "completed",
                "recorded": client_record,
                "question": None,
                "result": result,
            }

        await db.commit()
        return {
            **_public_session(sess),
            "phase": "assessing",
            "recorded": client_record,
            "question": nxt,
            "result": None,
        }

    @router.get("/assessment/result")
    async def assessment_result(
        session_token: str,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")
        sess = await _get_session(db, session_token)
        ss_access.assert_assessment_owner(sess, user)
        if sess.status not in ("completed", "claimed"):
            raise HTTPException(status_code=409, detail="Assessment not completed yet")
        await _ensure_reference_code(db, sess)
        await db.commit()
        result = json.loads(sess.result_json or "{}")
        # Never expose per-question correctness keys or answer keys
        return {
            **_public_session(sess, include_result=True),
            "result": result,
            "cta": {
                "en": "Save your result and start the personalised learning journey",
                "ar": "احفظ النتيجة وابدأ رحلة التعلم الشخصية",
                "requires_registration": True,
            },
        }

    @router.post("/admin/placement-bank/import")
    async def admin_import_bank(
        dry_run: bool = True,
        user=Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        result = await import_placement_bank(db, dry_run=dry_run)
        if result.get("ok") and not dry_run:
            await db.commit()
        return result

    @router.get("/admin/placement-bank/coverage")
    async def admin_bank_coverage(
        user=Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        bank = (
            await db.execute(
                select(PlacementBank).where(PlacementBank.bank_id == engine.DEFAULT_BANK_ID)
            )
        ).scalar_one_or_none()
        count = (
            await db.execute(
                select(func.count())
                .select_from(PlacementQuestion)
                .where(PlacementQuestion.bank_id == engine.DEFAULT_BANK_ID)
            )
        ).scalar_one()
        listening_blocked = (
            await db.execute(
                select(func.count())
                .select_from(PlacementQuestion)
                .where(
                    PlacementQuestion.bank_id == engine.DEFAULT_BANK_ID,
                    PlacementQuestion.question_type == "audio_single_choice",
                )
            )
        ).scalar_one()
        return {
            "bank": None
            if bank is None
            else {
                "bank_id": bank.bank_id,
                "status": bank.status,
                "educational_approved": bank.educational_approved,
                "calibration_status": bank.calibration_status,
                "counts": json.loads(bank.counts_json or "{}"),
            },
            "question_rows": int(count or 0),
            "listening_blocked_rows": int(listening_blocked or 0),
        }
