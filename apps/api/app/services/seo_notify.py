"""Event-driven IndexNow helpers for listing / public content changes."""

from __future__ import annotations

import logging
from typing import Iterable

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.indexnow import submit_urls
from app.services.seo_locales import enabled_locales
from app.models import SeoSettings
from sqlalchemy import select

logger = logging.getLogger("madrasti.seo_notify")


async def _locales(db: AsyncSession) -> list[str]:
    row = (await db.execute(select(SeoSettings).limit(1))).scalar_one_or_none()
    return enabled_locales(row.locales_json if row else None)


def absolute_public_urls(path: str, locales: Iterable[str]) -> list[str]:
    hub = settings.hub_public_url.rstrip("/")
    clean = path if path.startswith("/") else f"/{path}"
    if clean == "/":
        return [f"{hub}/{loc}" for loc in locales]
    return [f"{hub}/{loc}{clean}" for loc in locales]


async def notify_public_paths(
    db: AsyncSession,
    paths: list[str],
    *,
    trigger: str = "update",
    locales: list[str] | None = None,
) -> dict | None:
    """Submit locale-expanded public URLs to IndexNow. Safe no-op if key missing.

    Pass ``locales`` to limit expansion (e.g. a single blog-post language).
    """
    if not paths:
        return None
    locs = list(locales) if locales is not None else await _locales(db)
    if not locs:
        return None
    urls: list[str] = []
    for path in paths:
        urls.extend(absolute_public_urls(path, locs))
    try:
        return await submit_urls(db, urls, trigger=trigger)
    except Exception:  # noqa: BLE001
        logger.exception("IndexNow notify failed for %s", paths)
        return None
