from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.services.legal_content import get_legal_bundle, reset_legal_bundle, save_legal_bundle

router = APIRouter(prefix="/legal", tags=["legal"])


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


class LegalBundleUpdate(BaseModel):
    company: dict[str, Any] = Field(default_factory=dict)
    docs: list[dict[str, Any]] = Field(default_factory=list)


@router.get("/public")
async def public_legal(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    bundle = await get_legal_bundle(db)
    return {
        "company": bundle["company"],
        "docs": bundle["docs"],
        "source": bundle.get("source"),
        "updated_at": bundle.get("updated_at"),
    }


@router.get("/admin")
async def admin_legal_get(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    return await get_legal_bundle(db)


@router.put("/admin")
async def admin_legal_put(
    payload: LegalBundleUpdate,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    return await save_legal_bundle(db, payload.model_dump())


@router.post("/admin/reset")
async def admin_legal_reset(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    return await reset_legal_bundle(db)
