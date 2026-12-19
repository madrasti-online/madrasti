"""Assistant permission flags stored on SchoolStaffProfile.assistant_tasks_json."""

from __future__ import annotations

import json
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import MembershipRole, User
from app.models.academic import SchoolStaffProfile

SCOPE_KEYS = (
    "attendance",
    "homework",
    "students",
    "announcements",
    "parent_messages",
    "fees_finance",
)

_ALIASES = {
    "homework_check": "homework",
    "homework": "homework",
    "attendance": "attendance",
    "students": "students",
    "announcements": "announcements",
    "parent_messages": "parent_messages",
    "fees_finance": "fees_finance",
    "fees": "fees_finance",
}


def parse_assistant_permissions(raw: str | None) -> dict[str, bool]:
    flags = {key: False for key in SCOPE_KEYS}
    if not raw:
        flags["attendance"] = True
        flags["homework"] = True
        return flags
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        flags["attendance"] = True
        flags["homework"] = True
        return flags
    if isinstance(data, list):
        for item in data:
            key = _ALIASES.get(str(item).strip())
            if key:
                flags[key] = True
        return flags
    if isinstance(data, dict):
        nested = data.get("permissions") if isinstance(data.get("permissions"), dict) else data
        for key in SCOPE_KEYS:
            if key in nested:
                flags[key] = bool(nested[key])
        if nested.get("homework_check"):
            flags["homework"] = True
        return flags
    return flags


def parse_allowed_class_ids(raw: str | None) -> list[int] | None:
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if data is None:
        return None
    if not isinstance(data, list):
        return None
    out: list[int] = []
    for item in data:
        try:
            out.append(int(item))
        except (TypeError, ValueError):
            continue
    return out


def dump_permissions(flags: dict[str, Any]) -> str:
    clean = {key: bool(flags.get(key)) for key in SCOPE_KEYS}
    return json.dumps(clean)


def is_assistant_only(user: User, organisation_id: int) -> bool:
    roles = {m.role for m in (user.memberships or []) if m.organisation_id == organisation_id}
    return MembershipRole.assistant in roles and not (
        roles
        & {
            MembershipRole.teacher,
            MembershipRole.school_admin,
            MembershipRole.school_manager,
            MembershipRole.accountant,
        }
    )


async def load_assistant_profile(
    db: AsyncSession, user: User, organisation_id: int
) -> SchoolStaffProfile | None:
    return (
        await db.execute(
            select(SchoolStaffProfile).where(
                SchoolStaffProfile.organisation_id == organisation_id,
                SchoolStaffProfile.user_id == user.id,
            )
        )
    ).scalar_one_or_none()


async def assistant_permissions_for(
    db: AsyncSession, user: User, organisation_id: int
) -> dict[str, Any] | None:
    if not is_assistant_only(user, organisation_id) and MembershipRole.assistant not in {
        m.role for m in (user.memberships or []) if m.organisation_id == organisation_id
    }:
        return None
    profile = await load_assistant_profile(db, user, organisation_id)
    return {
        "permissions": parse_assistant_permissions(getattr(profile, "assistant_tasks_json", None) if profile else None),
        "allowed_class_ids": parse_allowed_class_ids(
            getattr(profile, "assistant_class_ids_json", None) if profile else None
        ),
    }


async def require_assistant_scope(
    db: AsyncSession,
    user: User,
    organisation_id: int,
    scope: str,
    *,
    class_id: int | None = None,
) -> None:
    if not is_assistant_only(user, organisation_id):
        return
    profile = await load_assistant_profile(db, user, organisation_id)
    flags = parse_assistant_permissions(getattr(profile, "assistant_tasks_json", None) if profile else None)
    if not flags.get(scope):
        raise HTTPException(status_code=403, detail=f"Assistant is not allowed to manage {scope}")
    allowed = parse_allowed_class_ids(getattr(profile, "assistant_class_ids_json", None) if profile else None)
    if allowed is not None and class_id is not None and class_id not in allowed:
        raise HTTPException(status_code=403, detail="This class is not assigned to you")
