from dataclasses import dataclass
from typing import Callable

from fastapi import APIRouter


@dataclass(frozen=True)
class ModuleSpec:
    code: str
    name: str
    description: str
    default_enabled: bool
    register: Callable[[APIRouter], None]


_REGISTRY: dict[str, ModuleSpec] = {}


def register_module(spec: ModuleSpec) -> None:
    if spec.code in _REGISTRY:
        raise ValueError(f"Module already registered: {spec.code}")
    _REGISTRY[spec.code] = spec


def get_registered_modules() -> list[ModuleSpec]:
    return list(_REGISTRY.values())


def mount_modules(api_router: APIRouter) -> None:
    for spec in _REGISTRY.values():
        module_router = APIRouter()
        spec.register(module_router)
        api_router.include_router(module_router, prefix=f"/modules/{spec.code}", tags=[spec.code])
