"""Resolve which school a staff member is acting for."""

from __future__ import annotations

from contextvars import ContextVar

from fastapi import HTTPException

from app.models import MembershipRole, User

_request_organisation_id: ContextVar[int | None] = ContextVar("staff_request_organisation_id", default=None)


def set_request_organisation_id(organisation_id: int | None):
    return _request_organisation_id.set(organisation_id)


def reset_request_organisation_id(token) -> None:
    _request_organisation_id.reset(token)


def request_organisation_id() -> int | None:
    return _request_organisation_id.get()


def staff_organisation_ids(user: User, roles: set[MembershipRole] | tuple[MembershipRole, ...] | list[MembershipRole]) -> list[int]:
    allowed = set(roles)
    seen: list[int] = []
    for membership in user.memberships or []:
        if membership.role in allowed and membership.organisation_id not in seen:
            seen.append(membership.organisation_id)
    return seen


def resolve_staff_organisation_id(
    user: User,
    organisation_id: int | None,
    roles: set[MembershipRole] | tuple[MembershipRole, ...] | list[MembershipRole],
) -> int:
    if organisation_id is None:
        organisation_id = request_organisation_id()
    ids = staff_organisation_ids(user, roles)
    if not ids:
        raise HTTPException(status_code=403, detail="School staff only")
    if organisation_id is not None:
        if organisation_id not in ids:
            raise HTTPException(status_code=403, detail="Not a member of this organisation")
        return organisation_id
    if len(ids) > 1:
        raise HTTPException(status_code=400, detail="organisation_id required")
    return ids[0]
