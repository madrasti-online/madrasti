"""School admin tools: setup checklist, student/parent/class linking, fees, shared inbox, timetable, gradebook."""

from fastapi import APIRouter

from app.modules.registry import ModuleSpec, register_module
from app.modules.school_tools import models  # noqa: F401  (registers tables)
from app.modules.school_tools.classes import register_classes
from app.modules.school_tools.inbox import register_inbox
from app.modules.school_tools.money import register_money
from app.modules.school_tools.people import register_people


def register(router: APIRouter) -> None:
    register_people(router)
    register_money(router)
    register_inbox(router)
    register_classes(router)


register_module(
    ModuleSpec(
        code="school_tools",
        name="School tools",
        description="Setup checklist, linking students to parents and classes, fees, school inbox, timetable and gradebook",
        default_enabled=True,
        register=register,
    )
)
