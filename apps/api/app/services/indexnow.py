"""IndexNow URL submission for Bing / Yandex / compatible engines."""

from __future__ import annotations

import logging
from typing import Any
from urllib.parse import urlparse

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import SeoSettings

logger = logging.getLogger("madrasti.indexnow")


async def _load_key(db: AsyncSession) -> str | None:
    row = (await db.execute(select(SeoSettings).limit(1))).scalar_one_or_none()
    if row is None:
        return None
    key = (row.indexnow_key or "").strip()
    return key or None


def site_host() -> str:
    return urlparse(settings.hub_public_url).hostname or "madrasti.online"


def key_location(key: str) -> str:
    # Key file is served by the API root in local/dev; production nginx should map it on the hub host.
    return f"{settings.hub_public_url.rstrip('/')}/{key}.txt"


async def submit_urls(db: AsyncSession, urls: list[str]) -> dict[str, Any]:
    key = await _load_key(db)
    if not key:
        return {"ok": False, "detail": "IndexNow key not set in SEO settings"}
    clean = [u for u in urls if u.startswith("http")]
    if not clean:
        return {"ok": False, "detail": "No URLs to submit"}
    payload = {
        "host": site_host(),
        "key": key,
        "keyLocation": key_location(key),
        "urlList": clean[:10000],
    }
    endpoints = [
        "https://api.indexnow.org/indexnow",
        "https://www.bing.com/indexnow",
        "https://yandex.com/indexnow",
    ]
    results: list[dict] = []
    async with httpx.AsyncClient(timeout=25) as client:
        for url in endpoints:
            try:
                res = await client.post(url, json=payload)
                results.append({"endpoint": url, "status": res.status_code, "ok": res.status_code < 400})
            except Exception as exc:  # noqa: BLE001
                logger.warning("IndexNow %s failed: %s", url, exc)
                results.append({"endpoint": url, "status": 0, "ok": False, "detail": str(exc)})
    ok_any = any(r.get("ok") for r in results)
    return {
        "ok": ok_any,
        "detail": "Submitted" if ok_any else "All IndexNow endpoints failed (check key file is publicly reachable)",
        "host": payload["host"],
        "key_location": payload["keyLocation"],
        "url_count": len(clean),
        "results": results,
    }
