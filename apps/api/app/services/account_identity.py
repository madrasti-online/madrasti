"""Persisted account kind, journeys, and /auth/me identity helpers."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import FamilyChild, MembershipRole, StudentProfile, User
from app.models.self_study import SelfStudyLearner
from app.services.family import is_child_login

ACCOUNT_KINDS = {"parent", "adult_learner", "child"}
JOURNEYS = {"school", "self_study", "quran", "tutor_student"}


def parse_journeys(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if not isinstance(data, list):
        return []
    out: list[str] = []
    for item in data:
        value = str(item).strip()
        if value in JOURNEYS and value not in out:
            out.append(value)
    return out


def dump_journeys(values: list[str] | None) -> str:
    clean: list[str] = []
    for item in values or []:
        value = str(item).strip()
        if value in JOURNEYS and value not in clean:
            clean.append(value)
    return json.dumps(clean)


async def infer_account_kind(db: AsyncSession, user: User) -> str:
    if is_child_login(user):
        return "child"
    roles = {m.role for m in (user.memberships or [])}
    if MembershipRole.parent in roles:
        return "parent"
    owned = (
        await db.execute(select(FamilyChild.id).where(FamilyChild.parent_user_id == user.id).limit(1))
    ).scalar_one_or_none()
    if owned is not None:
        return "parent"
    student = (
        await db.execute(
            select(StudentProfile.id).where(StudentProfile.parent_user_id == user.id).limit(1)
        )
    ).scalar_one_or_none()
    if student is not None:
        return "parent"
    learner = (
        await db.execute(select(SelfStudyLearner).where(SelfStudyLearner.user_id == user.id).limit(1))
    ).scalar_one_or_none()
    if learner is not None and (learner.learner_kind or "").lower() == "adult":
        return "adult_learner"
    if learner is not None and learner.user_id == user.id and not roles:
        return "adult_learner"
    return "parent"


async def infer_journeys(db: AsyncSession, user: User, kind: str) -> list[str]:
    journeys: list[str] = []
    roles = {m.role for m in (user.memberships or [])}
    if roles & {
        MembershipRole.parent,
        MembershipRole.student,
        MembershipRole.teacher,
        MembershipRole.assistant,
        MembershipRole.school_admin,
        MembershipRole.school_manager,
        MembershipRole.accountant,
    }:
        journeys.append("school")
    learner = (
        await db.execute(select(SelfStudyLearner.id).where(SelfStudyLearner.user_id == user.id).limit(1))
    ).scalar_one_or_none()
    child_learner = None
    if kind == "parent":
        child_learner = (
            await db.execute(
                select(SelfStudyLearner.id)
                .join(FamilyChild, FamilyChild.id == SelfStudyLearner.family_child_id)
                .where(FamilyChild.parent_user_id == user.id)
                .limit(1)
            )
        ).scalar_one_or_none()
    if learner is not None or child_learner is not None:
        journeys.append("self_study")
    if user.tutor_profile is not None:
        journeys.append("tutor_student")
    return journeys


async def ensure_user_identity(db: AsyncSession, user: User) -> None:
    changed = False
    kind = (user.account_kind or "").strip()
    if kind not in ACCOUNT_KINDS:
        user.account_kind = await infer_account_kind(db, user)
        changed = True
        kind = user.account_kind or "parent"
    journeys = parse_journeys(user.active_journeys_json)
    if not journeys:
        inferred = await infer_journeys(db, user, kind)
        if inferred:
            user.active_journeys_json = json.dumps(inferred)
            changed = True
    if changed:
        await db.commit()


async def entitlement_payload(db: AsyncSession, user: User) -> dict[str, Any]:
    from app.core.entitlements import list_active_module_codes
    from app.modules.self_study import access as ss_access
    from app.modules.self_study.entitlements import entitlement_summary_for_learner

    schools: dict[str, list[str]] = {}
    for membership in user.memberships or []:
        oid = membership.organisation_id
        if str(oid) not in schools:
            schools[str(oid)] = await list_active_module_codes(db, organisation_id=oid)
    self_study = None
    try:
        learner = await ss_access.learner_for_user(db, user.id)
        if learner is not None:
            self_study = await entitlement_summary_for_learner(db, learner.id)
    except Exception:
        self_study = None
    tutor_modules = None
    if user.tutor_profile is not None:
        tutor_modules = await list_active_module_codes(db, tutor_profile_id=user.tutor_profile.id)
    return {
        "schools": schools,
        "self_study": self_study,
        "tutor_modules": tutor_modules,
        "quran_personal": True,
    }
