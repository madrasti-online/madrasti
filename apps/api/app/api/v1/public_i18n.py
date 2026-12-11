"""Public website i18n download / upload / completeness APIs."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.i18n.public_locales import PUBLIC_LOCALES, PUBLIC_LOCALE_META, is_public_locale
from app.models import GlobalRole, User
from app.services.public_i18n import (
    get_effective_catalog,
    list_locales_status,
    reset_locale_override,
    save_locale_upload,
)

router = APIRouter(prefix="/i18n/public", tags=["i18n"])


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


@router.get("/locales")
async def public_locales_list() -> dict[str, Any]:
    """Public list of supported locales (no auth)."""
    return {
        "locales": [
            {
                "locale": loc,
                "nativeName": PUBLIC_LOCALE_META[loc]["nativeName"],
                "englishName": PUBLIC_LOCALE_META[loc]["englishName"],
                "dir": PUBLIC_LOCALE_META[loc]["dir"],
            }
            for loc in PUBLIC_LOCALES
        ]
    }


@router.get("/completeness")
async def completeness_report(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    rows = await list_locales_status(db)
    return {"locales": rows}


@router.get("/admin/locales")
async def admin_locales_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    rows = await list_locales_status(db)
    return {"locales": rows}


@router.get("/{locale}.json")
async def download_locale_catalog(locale: str, db: AsyncSession = Depends(get_db)) -> JSONResponse:
    if not is_public_locale(locale):
        raise HTTPException(status_code=404, detail="Unknown locale")
    catalog = await get_effective_catalog(db, locale)
    return JSONResponse(content=catalog)


@router.put("/{locale}.json")
async def upload_locale_catalog(
    locale: str,
    payload: dict[str, Any],
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    if not is_public_locale(locale):
        raise HTTPException(status_code=404, detail="Unknown locale")
    try:
        return await save_locale_upload(db, locale, payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{locale}/reset")
async def reset_locale(
    locale: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    if not is_public_locale(locale):
        raise HTTPException(status_code=404, detail="Unknown locale")
    return await reset_locale_override(db, locale)
