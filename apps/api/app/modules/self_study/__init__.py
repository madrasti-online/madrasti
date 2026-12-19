"""Self Study module — independent learners, entitlements, learning contexts."""

from __future__ import annotations

import json
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner, SelfStudyParentLink, SelfStudyPlan
from app.modules.registry import ModuleSpec, register_module
from app.modules.self_study import access as ss_access
from app.modules.self_study import entitlements as ss_ent
from app.services import geo

_optional_bearer = HTTPBearer(auto_error=False)


async def get_current_user_optional(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    if credentials is None:
        return None
    try:
        return await get_current_user(credentials, db)
    except HTTPException:
        return None


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------


class LearnerCreateBody(BaseModel):
    user_id: int | None = None  # default: current user (adult self) or required for child
    display_name: str = Field(min_length=1, max_length=200)
    learner_kind: str = Field(default="child", pattern="^(child|adult)$")
    date_of_birth: date | None = None
    age_years: int | None = Field(default=None, ge=0, le=120)
    country_code: str | None = Field(default=None, max_length=2)
    preferred_language: str = Field(default="ar", max_length=8)
    parental_consent: bool = False


class LearnerPatchBody(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=200)
    date_of_birth: date | None = None
    age_years: int | None = Field(default=None, ge=0, le=120)
    country_code: str | None = Field(default=None, max_length=2)
    preferred_language: str | None = Field(default=None, max_length=8)
    status: str | None = Field(default=None, pattern="^(active|suspended|archived)$")


class ParentLinkCreateBody(BaseModel):
    learner_id: int
    relationship_label: str | None = Field(default=None, max_length=64)
    can_manage_subscription: bool = True
    can_edit_schedule: bool = True
    can_view_progress: bool = True
    can_confirm_memorisation: bool = True


class ChildLearnerCreateBody(BaseModel):
    """Parent creates a child learner bound to an existing child user account."""

    child_user_id: int
    display_name: str = Field(min_length=1, max_length=200)
    date_of_birth: date | None = None
    age_years: int | None = Field(default=None, ge=0, le=120)
    country_code: str | None = Field(default=None, max_length=2)
    preferred_language: str = Field(default="ar", max_length=8)
    relationship_label: str | None = Field(default=None, max_length=64)
    parental_consent: bool = True


# ---------------------------------------------------------------------------
# Serialisers
# ---------------------------------------------------------------------------


def _learner_out(learner: SelfStudyLearner) -> dict:
    return {
        "id": learner.id,
        "user_id": learner.user_id,
        "family_child_id": learner.family_child_id,
        "display_name": learner.display_name,
        "learner_kind": learner.learner_kind,
        "date_of_birth": learner.date_of_birth.isoformat() if learner.date_of_birth else None,
        "age_years": learner.age_years,
        "age_band": learner.age_band,
        "country_code": learner.country_code,
        "preferred_language": learner.preferred_language,
        "parental_consent_at": learner.parental_consent_at.isoformat() if learner.parental_consent_at else None,
        "status": learner.status,
        "level_override": getattr(learner, "level_override", None),
        "created_at": learner.created_at.isoformat() if learner.created_at else None,
    }


def _link_out(link: SelfStudyParentLink) -> dict:
    return {
        "id": link.id,
        "parent_user_id": link.parent_user_id,
        "learner_id": link.learner_id,
        "relationship_label": link.relationship_label,
        "can_manage_subscription": link.can_manage_subscription,
        "can_edit_schedule": link.can_edit_schedule,
        "can_view_progress": link.can_view_progress,
        "can_confirm_memorisation": link.can_confirm_memorisation,
        "status": link.status,
    }


def _plan_out(plan: SelfStudyPlan) -> dict:
    return {
        "id": plan.id,
        "code": plan.code,
        "name_en": plan.name_en,
        "name_ar": plan.name_ar,
        "description_en": plan.description_en,
        "description_ar": plan.description_ar,
        "product_scope": plan.product_scope,
        "price_amount": float(plan.price_amount) if plan.price_amount is not None else 0.0,
        "currency": plan.currency,
        "billing_period": plan.billing_period,
        "includes_arabic": plan.includes_arabic,
        "includes_quran": plan.includes_quran,
        "is_active": plan.is_active,
        "sort_order": plan.sort_order,
    }


def _years_from_dob(dob: date | None) -> int | None:
    if dob is None:
        return None
    today = date.today()
    years = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    return max(0, years)


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


def register(router: APIRouter) -> None:
    from app.modules.self_study.arabic_plan import register_arabic_plan_routes
    from app.modules.self_study.assessment import register_assessment_routes
    from app.modules.self_study.claim_billing_routes import register_claim_billing_routes
    from app.modules.self_study.curriculum_routes import register_curriculum_routes
    from app.modules.self_study.followup import register_followup_routes
    from app.modules.self_study.hardening_routes import register_hardening_routes

    register_assessment_routes(router)
    register_claim_billing_routes(router)
    register_followup_routes(router)
    register_curriculum_routes(router)
    register_arabic_plan_routes(router)
    register_hardening_routes(router)

    @router.get("/status")
    async def status(
        user: User | None = Depends(get_current_user_optional),
    ):
        """Public status. When module disabled, still returns flags (no secrets)."""
        flags = ss_access.flag_snapshot()
        quran_module_present = False
        try:
            import app.modules.quran  # noqa: F401

            quran_module_present = True
        except Exception:  # noqa: BLE001
            quran_module_present = False
        payload: dict = {
            "module": "self_study",
            "flags": flags,
            "authenticated": user is not None,
            "quran_foundation_module_present": quran_module_present,
            "quran_product_note": (
                "Quran playback/memorisation reuses /modules/quran when enabled and healthy; "
                "Self Study quran product flag is separate."
            ),
        }
        if user is not None and ss_access.module_enabled():
            allow = ss_access.self_study_allowlist()
            payload["access"] = {
                "on_allowlist": ss_access.user_on_allowlist(user) if allow else True,
                "is_platform_admin": user.global_role == GlobalRole.platform_admin,
            }
        return payload

    @router.get("/quran/questionnaire")
    async def quran_questionnaire_screens(
        user: User = Depends(ss_access.require_self_study_access),
    ):
        if not ss_access.quran_product_enabled():
            raise HTTPException(
                status_code=403,
                detail="Quran Self Study product is disabled until credentials/rights and flag approval",
            )
        from app.modules.self_study import quran_questionnaire as qq

        return {
            "version": qq.QURAN_QUESTIONNAIRE_VERSION,
            "screens": qq.visible_screens({}),
            "reuses_module": "/modules/quran",
        }

    @router.get("/menu-access")
    async def menu_access(
        request: Request,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        """Which student menu groups to show (no module/allowlist gate: it only reports visibility).

        - Self-study subscriber (Arabic and/or Quran, or Complete) -> Self-study learning menu.
        - School-linked student (student membership) -> School homework.
        - Both -> both. A student with neither school nor subscription still sees Self-study
          (locked screens that explain how to subscribe) so the account is never empty.
        - Accounts in settings.self_study_menu_both_emails always see both (testing accounts).
        """
        from app.core.config import settings
        from app.models import Membership, MembershipRole

        email = (user.email or "").strip().lower()
        both = {
            e.strip().lower()
            for e in (settings.self_study_menu_both_emails or "").split(",")
            if e.strip()
        }
        test_account = bool(email) and email in both

        memberships = (
            await db.execute(select(Membership).where(Membership.user_id == user.id))
        ).scalars().all()
        school_linked = any(m.role == MembershipRole.student for m in memberships)

        learner = await ss_access.learner_for_user(db, user.id)
        # Where the student is, from the IP address. Saved on the learner so the Quran
        # pages (which read the learner's country) agree with this menu.
        ip_country = geo.country_for_request(request)
        if learner is not None and ip_country and (learner.country_code or "").upper() != ip_country:
            learner.country_code = ip_country
            await db.commit()
        # Address not readable (private network, blocked lookup): keep the country saved from an earlier readable address.
        country = ip_country or ((learner.country_code if learner else None) or "").strip().upper()
        free_quran = bool(
            country
            and country in await geo.free_quran_countries(db)
            and ss_access.quran_product_enabled()
        )
        scopes: list[str] = []
        if learner is not None:
            subs = await ss_ent.active_subscriptions_for_learner(db, learner.id)
            scopes = sorted({s.product_scope for s in subs})
        sub_arabic = any(ss_ent.scope_includes_arabic(s) for s in scopes)
        sub_quran = any(ss_ent.scope_includes_quran(s) for s in scopes)

        arabic = test_account or sub_arabic
        quran = test_account or sub_quran or free_quran
        subscribed = sub_arabic or sub_quran
        show_school = school_linked or test_account
        # Hide self-study only for school-linked students who did not subscribe (and have no free Quran).
        show_self_study = test_account or subscribed or free_quran or not school_linked
        return {
            "show_self_study": show_self_study,
            "show_school": show_school,
            "arabic_access": arabic,
            "quran_access": quran,
            "subscribed": subscribed,
            "school_linked": school_linked,
            "test_account": test_account,
            "scopes": scopes,
            "learner_id": learner.id if learner else None,
            "free_quran": free_quran,
            "country_code": country or None,
        }

    @router.get("/contexts")
    async def learning_contexts(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        contexts = await ss_ent.list_learning_contexts(db, user)
        return {"contexts": contexts, "count": len(contexts)}

    @router.get("/plans")
    async def list_plans(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_ent.ensure_default_plans(db)
        await db.commit()
        rows = (
            await db.execute(select(SelfStudyPlan).order_by(SelfStudyPlan.sort_order, SelfStudyPlan.id))
        ).scalars().all()
        # Non-admin callers only see active plans
        if user.global_role != GlobalRole.platform_admin and not ss_access.user_on_allowlist(user):
            rows = [p for p in rows if p.is_active]
        elif user.global_role != GlobalRole.platform_admin:
            # Allowlisted testers see all for QA
            pass
        return {"plans": [_plan_out(p) for p in rows]}

    @router.post("/learners")
    async def create_learner(
        body: LearnerCreateBody,
        request: Request,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        target_user_id = body.user_id or user.id
        if target_user_id != user.id and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(
                status_code=403,
                detail="Use /learners/child to create a child learner under parental link",
            )

        existing = await ss_access.learner_for_user(db, target_user_id)
        if existing is not None:
            raise HTTPException(status_code=409, detail="Self Study learner already exists for this user")

        if body.learner_kind == "child" and not body.parental_consent and target_user_id == user.id:
            # Adult creating own profile as child is invalid; require adult kind or consent via parent flow
            raise HTTPException(
                status_code=400,
                detail="Child learners require parental consent via /learners/child",
            )

        age_years = body.age_years
        if body.date_of_birth is not None:
            age_years = _years_from_dob(body.date_of_birth)
        age_band = ss_ent.age_band_for_years(age_years, learner_kind=body.learner_kind)

        learner = SelfStudyLearner(
            user_id=target_user_id,
            display_name=body.display_name.strip(),
            learner_kind=body.learner_kind,
            date_of_birth=body.date_of_birth,
            age_years=age_years,
            age_band=age_band,
            country_code=geo.country_for_request(request),  # IP only; typed country is ignored
            preferred_language=body.preferred_language,
            parental_consent_at=(
                datetime.now(timezone.utc) if body.parental_consent else None
            ),
            status="active",
        )
        db.add(learner)
        await db.commit()
        await db.refresh(learner)
        return _learner_out(learner)

    @router.post("/learners/child")
    async def create_child_learner(
        body: ChildLearnerCreateBody,
        request: Request,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        if body.child_user_id == user.id:
            raise HTTPException(status_code=400, detail="Child user must be a separate account")
        if not body.parental_consent:
            raise HTTPException(status_code=400, detail="Parental consent is required")

        child_user = await db.get(User, body.child_user_id)
        if child_user is None or not child_user.is_active:
            raise HTTPException(status_code=404, detail="Child user not found")
        from app.services.family import parent_owns_child_user

        family_child = await parent_owns_child_user(db, user, body.child_user_id)
        if family_child is None:
            raise HTTPException(status_code=403, detail="This child is not linked to your parent account")

        existing = await ss_access.learner_for_user(db, body.child_user_id)
        if existing is not None:
            # Ensure parent link exists
            link = await ss_access.get_active_parent_link(
                db, parent_user_id=user.id, learner_id=existing.id
            )
            if link is None:
                link = SelfStudyParentLink(
                    parent_user_id=user.id,
                    learner_id=existing.id,
                    relationship_label=body.relationship_label,
                    status="active",
                )
                db.add(link)
                await db.commit()
            return {
                "learner": _learner_out(existing),
                "parent_link": _link_out(link) if link else None,
                "created": False,
            }

        age_years = body.age_years
        if body.date_of_birth is not None:
            age_years = _years_from_dob(body.date_of_birth)
        age_band = ss_ent.age_band_for_years(age_years, learner_kind="child")

        learner = SelfStudyLearner(
            user_id=body.child_user_id,
            family_child_id=family_child.id,
            display_name=body.display_name.strip(),
            learner_kind="child",
            date_of_birth=body.date_of_birth,
            age_years=age_years,
            age_band=age_band,
            country_code=geo.country_for_request(request),  # IP only; typed country is ignored
            preferred_language=body.preferred_language,
            parental_consent_at=datetime.now(timezone.utc),
            status="active",
        )
        db.add(learner)
        await db.flush()

        link = SelfStudyParentLink(
            parent_user_id=user.id,
            learner_id=learner.id,
            relationship_label=body.relationship_label,
            status="active",
        )
        db.add(link)
        await db.commit()
        await db.refresh(learner)
        await db.refresh(link)
        return {"learner": _learner_out(learner), "parent_link": _link_out(link), "created": True}

    @router.get("/learners/me")
    async def my_learner(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.learner_for_user(db, user.id)
        if learner is None:
            return {"learner": None, "entitlements": None}
        ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
        return {"learner": _learner_out(learner), "entitlements": ent}

    @router.get("/learners/{learner_id}")
    async def get_learner(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(
            db, user, learner_id, need_view_progress=True
        )
        ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
        return {"learner": _learner_out(learner), "entitlements": ent}

    @router.patch("/learners/{learner_id}")
    async def patch_learner(
        learner_id: int,
        body: LearnerPatchBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        learner = await ss_access.require_learner_access(db, user, learner_id)
        if body.display_name is not None:
            learner.display_name = body.display_name.strip()
        if body.date_of_birth is not None:
            learner.date_of_birth = body.date_of_birth
            learner.age_years = _years_from_dob(body.date_of_birth)
        elif body.age_years is not None:
            learner.age_years = body.age_years
        # Country is never edited by hand: it comes from the visitor's IP address only (see menu-access).
        if body.preferred_language is not None:
            learner.preferred_language = body.preferred_language
        if body.status is not None:
            if user.global_role != GlobalRole.platform_admin and learner.user_id != user.id:
                # Parents may suspend via link but not archive permanently without being the learner
                link = await ss_access.get_active_parent_link(
                    db, parent_user_id=user.id, learner_id=learner_id
                )
                if link is None and user.global_role != GlobalRole.platform_admin:
                    raise HTTPException(status_code=403, detail="Cannot change status")
            learner.status = body.status
        learner.age_band = ss_ent.age_band_for_years(
            learner.age_years, learner_kind=learner.learner_kind
        )
        await db.commit()
        await db.refresh(learner)
        return _learner_out(learner)

    @router.get("/learners/{learner_id}/entitlements")
    async def learner_entitlements(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        return await ss_ent.entitlement_summary_for_learner(db, learner_id)

    @router.post("/parent-links")
    async def create_parent_link(
        body: ParentLinkCreateBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Create/reactivate parent link. Preferred path for parents: POST /learners/child.

        Platform admin may create a link as themselves. Parents use /learners/child.
        """
        learner = await db.get(SelfStudyLearner, body.learner_id)
        if learner is None or learner.status == "archived":
            raise HTTPException(status_code=404, detail="Learner not found")
        if learner.user_id == user.id:
            raise HTTPException(status_code=400, detail="Cannot parent-link to yourself")

        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(
                status_code=403,
                detail="Parents should use POST /learners/child; admin may create links here",
            )

        parent_user_id = user.id
        existing = (
            await db.execute(
                select(SelfStudyParentLink).where(
                    SelfStudyParentLink.parent_user_id == parent_user_id,
                    SelfStudyParentLink.learner_id == body.learner_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            existing.status = "active"
            existing.relationship_label = body.relationship_label
            existing.can_manage_subscription = body.can_manage_subscription
            existing.can_edit_schedule = body.can_edit_schedule
            existing.can_view_progress = body.can_view_progress
            existing.can_confirm_memorisation = body.can_confirm_memorisation
            await db.commit()
            await db.refresh(existing)
            return _link_out(existing)

        link = SelfStudyParentLink(
            parent_user_id=parent_user_id,
            learner_id=body.learner_id,
            relationship_label=body.relationship_label,
            can_manage_subscription=body.can_manage_subscription,
            can_edit_schedule=body.can_edit_schedule,
            can_view_progress=body.can_view_progress,
            can_confirm_memorisation=body.can_confirm_memorisation,
            status="active",
        )
        db.add(link)
        await db.commit()
        await db.refresh(link)
        return _link_out(link)

    @router.get("/parent/children")
    async def parent_children(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        links = (
            await db.execute(
                select(SelfStudyParentLink).where(
                    SelfStudyParentLink.parent_user_id == user.id,
                    SelfStudyParentLink.status == "active",
                )
            )
        ).scalars().all()
        children = []
        for link in links:
            learner = await db.get(SelfStudyLearner, link.learner_id)
            if learner is None or learner.status == "archived":
                continue
            ent = await ss_ent.entitlement_summary_for_learner(db, learner.id)
            children.append(
                {
                    "learner": _learner_out(learner),
                    "parent_link": _link_out(link),
                    "entitlements": ent,
                }
            )
        return {"children": children, "count": len(children)}

    @router.get("/parent/children/{learner_id}/guide")
    async def parent_child_guide(
        learner_id: int,
        lang: str = Query(default="en"),
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        """Phase 3: personalised parent guidance + this-week evidence for one linked child."""
        from datetime import date

        from app.modules.self_study import parent_guide as pguide
        from app.models.self_study_curriculum import SelfStudySchedule, SelfStudySession

        learner = await ss_access.require_learner_access(
            db, user, learner_id, need_view_progress=True
        )
        # Build today payload inline (same shape as /learners/{id}/today)
        today = date.today()
        rows = (
            await db.execute(
                select(SelfStudySession)
                .where(
                    SelfStudySession.learner_id == learner_id,
                    SelfStudySession.scheduled_on == today,
                    SelfStudySession.status.in_(["upcoming", "in_progress"]),
                )
                .order_by(SelfStudySession.sequence_index, SelfStudySession.id)
            )
        ).scalars().all()
        sched = (
            await db.execute(select(SelfStudySchedule).where(SelfStudySchedule.learner_id == learner_id))
        ).scalar_one_or_none()
        next_upcoming = (
            await db.execute(
                select(SelfStudySession)
                .where(
                    SelfStudySession.learner_id == learner_id,
                    SelfStudySession.status.in_(["upcoming", "in_progress"]),
                    SelfStudySession.scheduled_on > today,
                )
                .order_by(SelfStudySession.scheduled_on, SelfStudySession.id)
                .limit(1)
            )
        ).scalar_one_or_none()

        def _ser(s: SelfStudySession) -> dict:
            obj = json.loads(s.objectives_json or "{}")
            return {
                "id": s.id,
                "scheduled_on": s.scheduled_on.isoformat(),
                "session_kind": s.session_kind,
                "status": s.status,
                "lesson_id": s.lesson_id,
                "estimated_minutes": obj.get("estimated_minutes")
                or (sched.session_minutes if sched else 20),
                "why": obj.get("why") or obj.get("type"),
                "why_ar": obj.get("why_ar"),
                "activities": obj.get("activities")
                or [{"lesson_id": lid} for lid in (obj.get("lesson_ids") or [])],
            }

        today_payload = {
            "date": today.isoformat(),
            "is_study_day": bool(rows),
            "primary": _ser(rows[0]) if rows else None,
            "next_session": _ser(next_upcoming) if next_upcoming and not rows else None,
            "session_minutes": sched.session_minutes if sched else None,
        }
        overview = await pguide.parent_child_overview(
            db, learner, today_payload=today_payload, lang=lang if lang in ("ar", "en") else "en"
        )
        # Independent Quran report when entitled
        try:
            from app.modules.self_study import entitlements as ss_ent
            from app.modules.self_study import quran_self_study as qss
            from app.modules.self_study import notifications as ss_notify

            ent = await ss_ent.entitlement_summary_for_learner(db, learner_id)
            if ent.get("quran_access"):
                overview["quran_weekly"] = await qss.build_quran_weekly_report(db, learner)
                overview["quran_guidance"] = await qss.quran_parent_guidance(
                    db, learner, lang=lang if lang in ("ar", "en") else "en"
                )
            else:
                overview["quran_weekly"] = None
                overview["quran_guidance"] = []
            overview["arabic_weekly"] = overview.get("this_week")
            # Attempt weekly notification delivery (respects prefs / quiet hours)
            try:
                overview["notification"] = await ss_notify.dispatch_notification(
                    db,
                    user=user,
                    kind="weekly_parent_report",
                    dry_run=False,
                    extra_body=f"Learner {learner_id} weekly Self Study report is ready.",
                )
            except Exception:  # noqa: BLE001
                overview["notification_error"] = "weekly_report_send_skipped"
        except Exception:  # noqa: BLE001
            overview["quran_weekly"] = None
        return overview

    @router.get("/parent/children/{learner_id}/weekly-report")
    async def parent_weekly_report(
        learner_id: int,
        lang: str = Query(default="en"),
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        from app.modules.self_study import parent_guide as pguide
        from app.modules.self_study import entitlements as ss_ent
        from app.modules.self_study import quran_self_study as qss

        learner = await ss_access.require_learner_access(
            db, user, learner_id, need_view_progress=True
        )
        arabic = await pguide.build_weekly_report(
            db, learner, lang=lang if lang in ("ar", "en") else "en"
        )
        ent = await ss_ent.entitlement_summary_for_learner(db, learner_id)
        quran = None
        if ent.get("quran_access"):
            try:
                quran = await qss.build_quran_weekly_report(db, learner)
            except Exception:  # noqa: BLE001
                quran = {"error": "quran_report_unavailable", "fabricated": False}
        return {"arabic": arabic, "quran": quran, "fabricated": False}

    @router.delete("/parent-links/{link_id}")
    async def revoke_parent_link(
        link_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        link = await db.get(SelfStudyParentLink, link_id)
        if link is None:
            raise HTTPException(status_code=404, detail="Parent link not found")
        learner = await db.get(SelfStudyLearner, link.learner_id)
        if user.global_role != GlobalRole.platform_admin:
            if link.parent_user_id != user.id and (learner is None or learner.user_id != user.id):
                raise HTTPException(status_code=403, detail="Not authorised to revoke this link")
        link.status = "revoked"
        await db.commit()
        return {"ok": True, "id": link_id, "status": "revoked"}

    @router.get("/progression-policy")
    async def progression_policy() -> dict:
        from app.services.self_study_progression import policy

        return policy()

    @router.get("/learners/{learner_id}/mistakes")
    async def learner_mistakes(
        learner_id: int,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        await ss_access.require_learner_access(db, user, learner_id, need_view_progress=True)
        from app.services.self_study_progression import mistake_queue

        return {"items": await mistake_queue(db, learner_id)}

    @router.post("/parent/children/{learner_id}/level")
    async def parent_override_level(
        learner_id: int,
        payload: dict,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        learner = await ss_access.require_learner_access(db, user, learner_id)
        level = str((payload or {}).get("level") or "").strip()
        if not level:
            raise HTTPException(status_code=400, detail="Choose a level")
        learner.level_override = level[:64]
        await db.commit()
        return {"learner_id": learner.id, "level_override": learner.level_override}


register_module(
    ModuleSpec(
        code="self_study",
        name="Self Study",
        description="Independent Self Study learners, entitlements and learning contexts",
        default_enabled=True,
        register=register,
    )
)
