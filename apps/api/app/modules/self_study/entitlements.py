"""Learner-scoped Self Study entitlements and learning-context helpers."""

from __future__ import annotations

from datetime import date

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Organisation, User
from app.models.self_study import SelfStudyLearner, SelfStudyParentLink, SelfStudyPlan, SelfStudySubscription
from app.modules.self_study import access as ss_access
from app.services.geo import free_quran_countries

ACTIVE_SUB_STATUSES = {"active"}
PRODUCT_SCOPES = ("arabic", "quran", "complete")


def _subscription_current(sub: SelfStudySubscription, today: date | None = None) -> bool:
    today = today or date.today()
    if sub.status not in ACTIVE_SUB_STATUSES:
        return False
    if sub.renews_on is not None and sub.renews_on < today:
        return False
    if sub.starts_on is not None and sub.starts_on > today:
        return False
    return True


def scope_includes_arabic(scope: str) -> bool:
    return scope in ("arabic", "complete")


def scope_includes_quran(scope: str) -> bool:
    return scope in ("quran", "complete")


async def active_subscriptions_for_learner(
    db: AsyncSession,
    learner_id: int,
    *,
    today: date | None = None,
) -> list[SelfStudySubscription]:
    rows = (
        await db.execute(
            select(SelfStudySubscription).where(SelfStudySubscription.learner_id == learner_id)
        )
    ).scalars().all()
    return [s for s in rows if _subscription_current(s, today)]


async def entitlement_summary_for_learner(
    db: AsyncSession,
    learner_id: int,
    *,
    today: date | None = None,
) -> dict:
    subs = await active_subscriptions_for_learner(db, learner_id, today=today)
    scopes = {s.product_scope for s in subs}
    has_arabic = any(scope_includes_arabic(s) for s in scopes)
    has_quran = any(scope_includes_quran(s) for s in scopes)
    # Free Quran: the learner's country is on the admin's free list (no subscription needed).
    free_quran = False
    if not has_quran:
        learner = await db.get(SelfStudyLearner, learner_id)
        country = ((learner.country_code if learner else None) or "").strip().upper()
        if country and country in await free_quran_countries(db):
            has_quran = True
            free_quran = True
    # Quran product also requires Self Study quran flag (external stack may still be gated)
    if has_quran and not ss_access.quran_product_enabled():
        has_quran = False
        free_quran = False
    return {
        "learner_id": learner_id,
        "has_active_subscription": bool(subs),
        "scopes": sorted(scopes),
        "arabic_access": has_arabic,
        "quran_access": has_quran,
        "free_quran": free_quran,
        "subscriptions": [
            {
                "id": s.id,
                "plan_id": s.plan_id,
                "product_scope": s.product_scope,
                "status": s.status,
                "starts_on": s.starts_on.isoformat() if s.starts_on else None,
                "renews_on": s.renews_on.isoformat() if s.renews_on else None,
                "family_group_id": s.family_group_id,
            }
            for s in subs
        ],
    }


async def list_learning_contexts(db: AsyncSession, user: User) -> list[dict]:
    """School memberships + Self Study learner / parent-linked children.

    Does not create organisations. Separates school vs self_study contexts.
    """
    contexts: list[dict] = []

    # School / tutor memberships
    for m in user.memberships or []:
        org = await db.get(Organisation, m.organisation_id)
        if org is None:
            continue
        role = m.role.value if hasattr(m.role, "value") else str(m.role)
        contexts.append(
            {
                "kind": "school",
                "context_id": f"school:{org.id}:{role}",
                "organisation_id": org.id,
                "organisation_name": org.name,
                "organisation_slug": org.slug,
                "role": role,
                "learner_id": None,
            }
        )

    # Own Self Study learner profile
    own = await ss_access.learner_for_user(db, user.id)
    if own is not None:
        ent = await entitlement_summary_for_learner(db, own.id)
        contexts.append(
            {
                "kind": "self_study",
                "context_id": f"self_study:learner:{own.id}",
                "organisation_id": None,
                "organisation_name": None,
                "organisation_slug": None,
                "role": "learner",
                "learner_id": own.id,
                "display_name": own.display_name,
                "learner_kind": own.learner_kind,
                "entitlements": ent,
            }
        )

    # Parent-linked learners
    links = (
        await db.execute(
            select(SelfStudyParentLink).where(
                SelfStudyParentLink.parent_user_id == user.id,
                SelfStudyParentLink.status == "active",
            )
        )
    ).scalars().all()
    for link in links:
        child = await db.get(SelfStudyLearner, link.learner_id)
        if child is None or child.status == "archived":
            continue
        # Skip if already listed as own learner
        if own is not None and child.id == own.id:
            continue
        ent = await entitlement_summary_for_learner(db, child.id)
        contexts.append(
            {
                "kind": "self_study",
                "context_id": f"self_study:parent:{child.id}",
                "organisation_id": None,
                "organisation_name": None,
                "organisation_slug": None,
                "role": "parent",
                "learner_id": child.id,
                "display_name": child.display_name,
                "learner_kind": child.learner_kind,
                "entitlements": ent,
                "permissions": {
                    "can_manage_subscription": link.can_manage_subscription,
                    "can_edit_schedule": link.can_edit_schedule,
                    "can_view_progress": link.can_view_progress,
                    "can_confirm_memorisation": link.can_confirm_memorisation,
                },
            }
        )

    return contexts


async def ensure_default_plans(db: AsyncSession) -> list[SelfStudyPlan]:
    """Seed inactive default annual plans if missing (admin activates + sets prices)."""
    defaults = [
        {
            "code": "arabic",
            "name_en": "Arabic Self Study",
            "name_ar": "دراسة العربية الذاتية",
            "product_scope": "arabic",
            "includes_arabic": True,
            "includes_quran": False,
            "sort_order": 1,
        },
        {
            "code": "quran",
            "name_en": "Quran Self Study",
            "name_ar": "دراسة القرآن الذاتية",
            "product_scope": "quran",
            "includes_arabic": False,
            "includes_quran": True,
            "sort_order": 2,
        },
        {
            "code": "complete",
            "name_en": "Arabic and Quran Complete",
            "name_ar": "العربية والقرآن الكامل",
            "product_scope": "complete",
            "includes_arabic": True,
            "includes_quran": True,
            "sort_order": 3,
        },
    ]
    out: list[SelfStudyPlan] = []
    for d in defaults:
        existing = (
            await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.code == d["code"]))
        ).scalar_one_or_none()
        if existing:
            out.append(existing)
            continue
        plan = SelfStudyPlan(
            code=d["code"],
            name_en=d["name_en"],
            name_ar=d["name_ar"],
            product_scope=d["product_scope"],
            includes_arabic=d["includes_arabic"],
            includes_quran=d["includes_quran"],
            is_active=False,
            sort_order=d["sort_order"],
        )
        db.add(plan)
        out.append(plan)
    await db.flush()
    return out


def age_band_for_years(age: int | None, *, learner_kind: str) -> str | None:
    if learner_kind == "adult":
        return "adult"
    if age is None:
        return None
    if 4 <= age <= 6:
        return "4-6"
    if 7 <= age <= 9:
        return "7-9"
    if 10 <= age <= 12:
        return "10-12"
    if 13 <= age <= 16:
        return "13-16"
    if age > 16:
        return "adult"
    return None
