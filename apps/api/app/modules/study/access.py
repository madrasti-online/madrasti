"""Feature-flag and allowlist guards for the Interactive Learning module."""

from __future__ import annotations

from fastapi import Depends, HTTPException

from app.core.config import settings
from app.core.deps import get_current_user
from app.models import User


def study_allowlist() -> set[str]:
    raw = (settings.study_test_account_emails or "").strip()
    if not raw:
        return set()
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def study_module_on() -> bool:
    return bool(settings.study_module_enabled)


def paid_generation_on() -> bool:
    return bool(settings.study_paid_generation_enabled)


def user_on_study_allowlist(user: User) -> bool:
    email = (user.email or "").strip().lower()
    if not email:
        return False
    return email in study_allowlist()


def require_study_access(user: User = Depends(get_current_user)) -> User:
    """Allow only when module flag is on AND email is explicitly allowlisted.

    Platform admin role alone is NOT enough — testers must be listed in
    STUDY_TEST_ACCOUNT_EMAILS.
    """
    if not study_module_on():
        raise HTTPException(status_code=403, detail="Interactive Learning is disabled")
    allow = study_allowlist()
    if not allow:
        raise HTTPException(
            status_code=403,
            detail="Interactive Learning allowlist is empty — set STUDY_TEST_ACCOUNT_EMAILS",
        )
    if user_on_study_allowlist(user):
        return user
    raise HTTPException(
        status_code=403,
        detail="Interactive Learning access is restricted to explicitly allowlisted test administrators",
    )


def require_study_admin(user: User = Depends(require_study_access)) -> User:
    """Studio / creation surfaces: allowlisted test administrators only."""
    return user


def require_paid_generation(user: User = Depends(require_study_admin)) -> User:
    if not paid_generation_on():
        raise HTTPException(
            status_code=403,
            detail="Paid AI generation is disabled until a test budget is approved",
        )
    return user


def school_surfaces_on() -> bool:
    return bool(settings.study_school_surfaces_enabled)
