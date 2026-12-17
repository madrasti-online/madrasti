"""Import feature modules so they register themselves."""

from fastapi import APIRouter

from app.modules import (  # noqa: F401
    academic,
    announcements,
    blog,
    classroom,
    directory,
    engagement,
    family_tools,
    fees,
    hr_finance,
    learning,
    marketplace,
    onboarding,
    ops,
    quran,
    school_tools,
    seo,
    self_study,
    study,
    tutor_tools,
    worksheets,
)
from app.modules.registry import mount_modules


def mount_via_registry(api_router: APIRouter) -> None:
    mount_modules(api_router)
