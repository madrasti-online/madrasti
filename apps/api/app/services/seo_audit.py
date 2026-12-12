"""Technical SEO audit checks against live inventory + settings (no fabricated scores)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.seo_locales import enabled_locales, parse_locales_json


async def run_technical_audit(
    db: AsyncSession,
    *,
    locales_json: str | None,
    default_meta_title: str | None,
    default_meta_description: str | None,
    default_og_image: str | None,
    robots_txt: str | None,
    gsc_verification: str | None,
    bing_verification: str | None,
    indexnow_key: str | None,
    path_count: int,
) -> dict[str, Any]:
    issues: list[dict[str, Any]] = []
    hub = settings.hub_public_url.rstrip("/")
    cfg = parse_locales_json(locales_json)
    enabled = enabled_locales(locales_json)

    def add(severity: str, code: str, message: str, fix: str | None = None) -> None:
        issues.append({"severity": severity, "code": code, "message": message, "fix": fix})

    if not (default_meta_title or "").strip():
        add("medium", "missing_default_title", "Default meta title is empty.", "Set it under Pages & Metadata.")
    if not (default_meta_description or "").strip():
        add("medium", "missing_default_description", "Default meta description is empty.", "Set it under Pages & Metadata.")
    if not (default_og_image or "").strip():
        add("low", "missing_og_image", "Default Open Graph image is not set.", "Add default_og_image under Pages & Metadata.")
    if not (gsc_verification or "").strip():
        add("low", "gsc_meta_missing", "Google site verification meta token not set.")
    if not (bing_verification or "").strip():
        add("low", "bing_meta_missing", "Bing site verification meta token not set.")
    if not (indexnow_key or "").strip():
        add("medium", "indexnow_key_missing", "IndexNow key not configured.", "Set key under Live Indexing / Integrations.")
    robots = robots_txt or ""
    if "Sitemap:" not in robots:
        add("high", "robots_missing_sitemap", "robots.txt has no Sitemap line.", f"Add: Sitemap: {hub}/sitemap.xml")
    for path in ("/dashboard", "/study", "/api/"):
        if f"Disallow: {path}" not in robots and f"Disallow: {path.rstrip('/')}" not in robots:
            add("medium", "robots_private_path", f"robots.txt should disallow {path} (not access control — use auth + noindex too).")
    if cfg["default"] not in enabled:
        add("high", "default_locale_disabled", "Default locale is not in the enabled list.")
    if cfg["x_default"] not in enabled:
        add("high", "x_default_disabled", "x-default locale is not in the enabled list.")
    if path_count == 0:
        add("high", "empty_sitemap", "Sitemap inventory returned zero URLs.")

    severity_rank = {"high": 0, "medium": 1, "low": 2}
    issues.sort(key=lambda i: severity_rank.get(i["severity"], 9))

    return {
        "ran_at": datetime.now(timezone.utc).isoformat(),
        "hub_public_url": hub,
        "enabled_locale_count": len(enabled),
        "sitemap_path_count_estimate": path_count * max(1, len(enabled)),
        "issue_count": len(issues),
        "issues": issues,
        "note": "Audit uses platform settings and sitemap inventory. Search Console coverage requires a connected GSC API.",
    }
