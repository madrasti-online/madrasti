"""Feature flags and access guards for Self Study."""

from __future__ import annotations

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.self_study import SelfStudyLearner, SelfStudyParentLink


def self_study_allowlist() -> set[str]:
    raw = (settings.self_study_test_account_emails or "").strip()
    if not raw:
        return set()
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def module_enabled() -> bool:
    return bool(settings.self_study_module_enabled)


def public_assessment_enabled() -> bool:
    return bool(settings.self_study_public_assessment_enabled)


def paid_checkout_enabled() -> bool:
    return bool(settings.self_study_paid_checkout_enabled)


def quran_product_enabled() -> bool:
    return bool(settings.self_study_quran_enabled)


def mobile_iap_enabled() -> bool:
    return bool(settings.self_study_mobile_iap_enabled)


def user_on_allowlist(user: User) -> bool:
    email = (user.email or "").strip().lower()
    return bool(email) and email in self_study_allowlist()


def flag_snapshot() -> dict:
    return {
        "module_enabled": module_enabled(),
        "public_assessment_enabled": public_assessment_enabled(),
        "paid_checkout_enabled": paid_checkout_enabled(),
        "quran_product_enabled": quran_product_enabled(),
        "mobile_iap_enabled": mobile_iap_enabled(),
        "allowlist_configured": bool(self_study_allowlist()),
    }


def require_module_enabled() -> None:
    if not module_enabled():
        raise HTTPException(status_code=403, detail="Self Study is disabled")


def require_self_study_access(user: User = Depends(get_current_user)) -> User:
    """Authenticated Self Study surfaces: module on; allowlist when configured."""
    require_module_enabled()
    allow = self_study_allowlist()
    if allow and not user_on_allowlist(user) and user.global_role != GlobalRole.platform_admin:
        raise HTTPException(
            status_code=403,
            detail="Self Study access is restricted to allowlisted test accounts",
        )
    return user


def require_self_study_admin(user: User = Depends(get_current_user)) -> User:
    require_module_enabled()
    if user.global_role == GlobalRole.platform_admin:
        return user
    if user_on_allowlist(user):
        return user
    raise HTTPException(status_code=403, detail="Self Study admin only")


def assert_assessment_owner(sess, user: User) -> None:
    """Placement sessions belong to the account that started them (login required)."""
    if user.global_role == GlobalRole.platform_admin:
        return
    if sess.user_id is None or sess.user_id != user.id:
        raise HTTPException(status_code=403, detail="This assessment belongs to another account")


async def get_active_parent_link(
    db: AsyncSession,
    *,
    parent_user_id: int,
    learner_id: int,
) -> SelfStudyParentLink | None:
    return (
        await db.execute(
            select(SelfStudyParentLink).where(
                SelfStudyParentLink.parent_user_id == parent_user_id,
                SelfStudyParentLink.learner_id == learner_id,
                SelfStudyParentLink.status == "active",
            )
        )
    ).scalar_one_or_none()


async def require_learner_access(
    db: AsyncSession,
    user: User,
    learner_id: int,
    *,
    need_manage_subscription: bool = False,
    need_edit_schedule: bool = False,
    need_view_progress: bool = False,
    need_confirm_memorisation: bool = False,
) -> SelfStudyLearner:
    """Learner themselves, linked parent with permissions, or platform admin."""
    learner = await db.get(SelfStudyLearner, learner_id)
    if learner is None or learner.status == "archived":
        raise HTTPException(status_code=404, detail="Learner not found")

    if user.global_role == GlobalRole.platform_admin:
        return learner

    if learner.user_id == user.id:
        return learner

    link = await get_active_parent_link(db, parent_user_id=user.id, learner_id=learner_id)
    if link is None:
        raise HTTPException(status_code=403, detail="Not authorised for this learner")

    if need_manage_subscription and not link.can_manage_subscription:
        raise HTTPException(status_code=403, detail="Subscription management not permitted")
    if need_edit_schedule and not link.can_edit_schedule:
        raise HTTPException(status_code=403, detail="Schedule editing not permitted")
    if need_view_progress and not link.can_view_progress:
        raise HTTPException(status_code=403, detail="Progress viewing not permitted")
    if need_confirm_memorisation and not link.can_confirm_memorisation:
        raise HTTPException(status_code=403, detail="Memorisation confirmation not permitted")
    return learner


async def learner_for_user(db: AsyncSession, user_id: int) -> SelfStudyLearner | None:
    return (
        await db.execute(
            select(SelfStudyLearner).where(
                SelfStudyLearner.user_id == user_id,
                SelfStudyLearner.status != "archived",
            )
        )
    ).scalar_one_or_none()
