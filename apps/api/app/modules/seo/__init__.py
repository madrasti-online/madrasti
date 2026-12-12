from __future__ import annotations

import json
from datetime import datetime, timezone
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.i18n.public_locales import PUBLIC_LOCALES
from app.models import (
    ClassGroup,
    GlobalRole,
    Organisation,
    SeoApiUsage,
    SeoIndexNowSubmission,
    SeoSettings,
    SeoUrlStatus,
    TutorProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.indexnow import submit_urls
from app.services.seo_audit import run_technical_audit
from app.services.seo_integrations import (
    connection_status,
    mask_integrations,
    merge_integrations_update,
    parse_integrations_json,
)
from app.services.seo_locales import (
    default_locales_config,
    enabled_locales,
    locales_admin_payload,
    parse_locales_json,
)

_STATIC_PUBLIC_PATHS = [
    ("/", "1.0", "daily"),
    ("/schools", "0.9", "daily"),
    ("/tutors", "0.9", "daily"),
    ("/classes", "0.8", "daily"),
    ("/marketplace", "0.7", "daily"),
    ("/pricing", "0.7", "weekly"),
    ("/blog", "0.8", "daily"),
    ("/faq", "0.6", "weekly"),
    ("/contact", "0.5", "monthly"),
    ("/legal-policies", "0.5", "monthly"),
    ("/terms", "0.4", "monthly"),
    ("/privacy", "0.4", "monthly"),
    ("/cookies", "0.4", "monthly"),
    ("/refunds", "0.4", "monthly"),
    ("/safeguarding", "0.4", "monthly"),
    ("/verification", "0.4", "monthly"),
    ("/complaints", "0.4", "monthly"),
]


class SeoSettingsUpdate(BaseModel):
    site_name: str | None = None
    default_meta_title: str | None = None
    default_meta_description: str | None = None
    ga4_measurement_id: str | None = None
    meta_pixel_id: str | None = None
    tiktok_pixel_id: str | None = None
    gsc_verification: str | None = None
    bing_verification: str | None = None
    indexnow_key: str | None = None
    robots_txt: str | None = None
    default_og_image: str | None = None
    locales: dict | None = None
    integrations: dict | None = None
    schedule: dict | None = None


class IndexNowBody(BaseModel):
    urls: list[str] = Field(default_factory=list)
    include_sitemap_urls: bool = True
    trigger: str = "manual"


class UrlInspectBody(BaseModel):
    url: str


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


async def _get_or_create(db: AsyncSession) -> SeoSettings:
    row = (await db.execute(select(SeoSettings).limit(1))).scalar_one_or_none()
    if row is None:
        hub = settings.hub_public_url.rstrip("/")
        row = SeoSettings(
            site_name="Madrasti",
            default_meta_title="Madrasti — weekend & community schools",
            default_meta_description="Find Arabic, Quran and community schools across Europe, Canada, USA and Australia.",
            locales_json=json.dumps(default_locales_config()),
            robots_txt=(
                "User-agent: *\n"
                "Allow: /\n"
                "Disallow: /dashboard\n"
                "Disallow: /study\n"
                "Disallow: /auth\n"
                "Disallow: /*/auth\n"
                "Disallow: /*/register/\n"
                "Disallow: /api/\n"
                f"Sitemap: {hub}/sitemap.xml\n"
            ),
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


def _public_dict(row: SeoSettings) -> dict:
    cfg = parse_locales_json(row.locales_json)
    return {
        "site_name": row.site_name,
        "default_meta_title": row.default_meta_title,
        "default_meta_description": row.default_meta_description,
        "default_og_image": row.default_og_image,
        "ga4_measurement_id": row.ga4_measurement_id,
        "meta_pixel_id": row.meta_pixel_id,
        "tiktok_pixel_id": row.tiktok_pixel_id,
        "gsc_verification": row.gsc_verification,
        "bing_verification": row.bing_verification,
        "robots_txt": row.robots_txt,
        "hub_public_url": settings.hub_public_url.rstrip("/"),
        "enabled_locales": cfg["enabled"],
        "default_locale": cfg["default"],
        "x_default_locale": cfg["x_default"],
    }


def _admin_payload(row: SeoSettings) -> dict:
    data = _public_dict(row)
    data["indexnow_key"] = row.indexnow_key
    data["sitemap_url"] = f"{settings.hub_public_url.rstrip('/')}/sitemap.xml"
    data["robots_url"] = f"{settings.hub_public_url.rstrip('/')}/robots.txt"
    if row.indexnow_key:
        data["indexnow_key_file"] = f"{settings.hub_public_url.rstrip('/')}/{row.indexnow_key}.txt"
    data["locales"] = locales_admin_payload(row.locales_json)
    data["integrations"] = mask_integrations(parse_integrations_json(row.integrations_json))
    data["schedule"] = json.loads(row.schedule_json) if row.schedule_json else {
        "search_performance": "daily",
        "ranking_tracking": "daily",
        "keyword_research": "weekly",
        "technical_audit": "weekly",
        "competitor_analysis": "weekly",
        "sitemap_updates": "event_driven",
        "indexnow": "event_driven",
        "url_inspection": "quota_aware",
    }
    data["connections"] = connection_status(
        gsc_verification=row.gsc_verification,
        bing_verification=row.bing_verification,
        indexnow_key=row.indexnow_key,
        integrations_raw=row.integrations_json,
    )
    return data


async def _path_inventory(db: AsyncSession) -> list[tuple[str, str, str, str]]:
    """Return (path, changefreq, priority, lastmod) without locale prefix."""
    now = datetime.now(timezone.utc).date().isoformat()
    paths: list[tuple[str, str, str, str]] = [
        (path, changefreq, priority, now) for path, priority, changefreq in _STATIC_PUBLIC_PATHS
    ]
    school_stmt = select(Organisation).where(Organisation.is_listed.is_(True)).order_by(Organisation.name).limit(5000)
    if settings.environment == "production":
        school_stmt = school_stmt.where(~Organisation.slug.like("demo-%"))
    schools = (await db.execute(school_stmt)).scalars().all()
    for s in schools:
        lastmod = s.created_at.date().isoformat() if s.created_at else now
        paths.append((f"/schools/{s.slug}", "weekly", "0.8", lastmod))
    tutor_stmt = (
        select(TutorProfile).where(TutorProfile.is_listed.is_(True)).order_by(TutorProfile.display_name).limit(5000)
    )
    if settings.environment == "production":
        tutor_stmt = tutor_stmt.where(~TutorProfile.slug.like("demo-%"))
    tutors = (await db.execute(tutor_stmt)).scalars().all()
    for t in tutors:
        lastmod = t.created_at.date().isoformat() if getattr(t, "created_at", None) else now
        paths.append((f"/tutors/{t.slug}", "weekly", "0.7", lastmod))
    courses = (
        await db.execute(
            select(ClassGroup, Organisation)
            .join(Organisation, Organisation.id == ClassGroup.organisation_id)
            .where(Organisation.is_listed.is_(True), ClassGroup.status == "Active")
            .limit(2000)
        )
    ).all()
    for cg, org in courses:
        paths.append((f"/classes/{org.slug}", "weekly", "0.6", now))
        _ = cg
    return paths


async def _enabled_locale_list(db: AsyncSession) -> list[str]:
    row = await _get_or_create(db)
    return enabled_locales(row.locales_json)


async def sitemap_url_list(db: AsyncSession, locale: str | None = None) -> list[dict]:
    """Locale-prefixed public URLs. If locale is None, emit all enabled locales."""
    hub = settings.hub_public_url.rstrip("/")
    inventory = await _path_inventory(db)
    locales = [locale] if locale else await _enabled_locale_list(db)
    row = await _get_or_create(db)
    cfg = parse_locales_json(row.locales_json)
    enabled_all = await _enabled_locale_list(db)
    urls: list[dict] = []
    seen: set[str] = set()
    for loc in locales:
        for path, changefreq, priority, lastmod in inventory:
            loc_path = f"/{loc}" if path == "/" else f"/{loc}{path}"
            full = f"{hub}{loc_path}"
            if full in seen:
                continue
            seen.add(full)
            urls.append(
                {
                    "loc": full,
                    "changefreq": changefreq,
                    "priority": priority,
                    "lastmod": lastmod,
                    "path": path,
                    "locale": loc,
                    "x_default": cfg["x_default"],
                    "enabled_locales": enabled_all,
                }
            )
    # Blog posts are language-specific — only list under their own locale.
    try:
        from app.modules.blog import list_published_paths

        for blog_path, blog_locale, lastmod in await list_published_paths(db):
            if blog_locale not in enabled_all:
                continue
            if locale is not None and blog_locale != locale:
                continue
            loc_path = f"/{blog_locale}{blog_path}"
            full = f"{hub}{loc_path}"
            if full in seen:
                continue
            seen.add(full)
            urls.append(
                {
                    "loc": full,
                    "changefreq": "weekly",
                    "priority": "0.7",
                    "lastmod": lastmod,
                    "path": blog_path,
                    "locale": blog_locale,
                    "x_default": cfg["x_default"],
                    "enabled_locales": [blog_locale],
                    "hreflang_self_only": True,
                }
            )
    except Exception:  # noqa: BLE001
        pass
    return urls


def _sitemap_xml(entries: list[dict], enabled: list[str], x_default: str) -> str:
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ]
    hub = settings.hub_public_url.rstrip("/")
    for e in entries:
        parts.append("  <url>")
        parts.append(f"    <loc>{escape(e['loc'])}</loc>")
        if e.get("lastmod"):
            parts.append(f"    <lastmod>{escape(e['lastmod'])}</lastmod>")
        if e.get("changefreq"):
            parts.append(f"    <changefreq>{escape(e['changefreq'])}</changefreq>")
        if e.get("priority"):
            parts.append(f"    <priority>{escape(e['priority'])}</priority>")
        path = e.get("path") or "/"
        alts = e.get("enabled_locales") or enabled
        if e.get("hreflang_self_only"):
            alts = [e.get("locale") or x_default]
        for alt in alts:
            alt_path = f"/{alt}" if path == "/" else f"/{alt}{path}"
            parts.append(
                f'    <xhtml:link rel="alternate" hreflang="{alt}" href="{escape(hub + alt_path)}" />'
            )
        if not e.get("hreflang_self_only"):
            xd_path = f"/{x_default}" if path == "/" else f"/{x_default}{path}"
            parts.append(
                f'    <xhtml:link rel="alternate" hreflang="x-default" href="{escape(hub + xd_path)}" />'
            )
        parts.append("  </url>")
    parts.append("</urlset>")
    return "\n".join(parts)


def _sitemap_index_xml_for_locales(locales: list[str]) -> str:
    hub = settings.hub_public_url.rstrip("/")
    now = datetime.now(timezone.utc).date().isoformat()
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for locale in locales:
        parts.append("  <sitemap>")
        parts.append(f"    <loc>{escape(f'{hub}/sitemaps/{locale}.xml')}</loc>")
        parts.append(f"    <lastmod>{escape(now)}</lastmod>")
        parts.append("  </sitemap>")
    parts.append("</sitemapindex>")
    return "\n".join(parts)


async def _sitemap_index_xml(db: AsyncSession) -> str:
    return _sitemap_index_xml_for_locales(await _enabled_locale_list(db))


def register(router: APIRouter) -> None:
    @router.get("/public")
    async def public_seo(db: AsyncSession = Depends(get_db)) -> dict:
        row = await _get_or_create(db)
        return _public_dict(row)

    @router.get("/robots.txt", response_class=PlainTextResponse)
    async def robots_txt_module(db: AsyncSession = Depends(get_db)) -> str:
        row = await _get_or_create(db)
        return row.robots_txt or "User-agent: *\nAllow: /\n"

    @router.get("/sitemap.xml")
    async def sitemap_xml_module(db: AsyncSession = Depends(get_db)) -> Response:
        return Response(content=await _sitemap_index_xml(db), media_type="application/xml")

    @router.get("/sitemaps/{locale}.xml")
    async def sitemap_locale_xml(locale: str, db: AsyncSession = Depends(get_db)) -> Response:
        enabled = await _enabled_locale_list(db)
        if locale not in enabled:
            raise HTTPException(status_code=404, detail="Unknown or disabled locale")
        row = await _get_or_create(db)
        cfg = parse_locales_json(row.locales_json)
        entries = await sitemap_url_list(db, locale=locale)
        return Response(
            content=_sitemap_xml(entries, enabled=enabled, x_default=cfg["x_default"]),
            media_type="application/xml",
        )

    @router.get("/admin")
    async def admin_seo(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        return _admin_payload(row)

    @router.put("/admin")
    async def update_seo(
        payload: SeoSettingsUpdate,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        data = payload.model_dump(exclude_unset=True)
        locales = data.pop("locales", None)
        integrations = data.pop("integrations", None)
        schedule = data.pop("schedule", None)
        for key, value in data.items():
            setattr(row, key, value)
        if locales is not None:
            cfg = parse_locales_json(json.dumps(locales))
            row.locales_json = json.dumps(cfg)
        if integrations is not None:
            row.integrations_json = merge_integrations_update(row.integrations_json, integrations)
        if schedule is not None:
            row.schedule_json = json.dumps(schedule)
        await db.commit()
        await db.refresh(row)
        return _admin_payload(row)

    @router.get("/admin/overview")
    async def admin_overview(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        inventory = await _path_inventory(db)
        enabled = enabled_locales(row.locales_json)
        last_indexnow = (
            await db.execute(select(SeoIndexNowSubmission).order_by(desc(SeoIndexNowSubmission.id)).limit(1))
        ).scalar_one_or_none()
        usage_7d = (
            await db.execute(
                select(SeoApiUsage.provider, func.count(), func.sum(SeoApiUsage.cost_micros))
                .group_by(SeoApiUsage.provider)
            )
        ).all()
        connections = connection_status(
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            integrations_raw=row.integrations_json,
        )
        actions: list[dict] = []
        if connections["google_search_console"]["status"] != "connected":
            actions.append(
                {
                    "id": "connect_gsc",
                    "title": "Connect Google Search Console API",
                    "href_section": "integrations",
                }
            )
        if connections["indexnow"]["status"] != "connected":
            actions.append({"id": "indexnow_key", "title": "Set IndexNow key", "href_section": "live"})
        if not row.default_og_image:
            actions.append({"id": "og_image", "title": "Add default Open Graph image", "href_section": "pages"})
        return {
            "site_name": row.site_name,
            "hub_public_url": settings.hub_public_url.rstrip("/"),
            "enabled_locales": enabled,
            "static_and_listing_paths": len(inventory),
            "estimated_sitemap_urls": len(inventory) * len(enabled),
            "connections": connections,
            "last_indexnow": (
                {
                    "at": last_indexnow.created_at.isoformat() if last_indexnow and last_indexnow.created_at else None,
                    "ok": last_indexnow.ok if last_indexnow else None,
                    "url_count": last_indexnow.url_count if last_indexnow else 0,
                    "event": last_indexnow.event if last_indexnow else None,
                }
                if last_indexnow
                else None
            ),
            "api_usage_by_provider": [
                {"provider": p, "calls": int(c or 0), "cost_micros": int(cost or 0)} for p, c, cost in usage_7d
            ],
            "actions": actions,
            "search_performance": {
                "status": connections["google_search_console"]["status"],
                "label": "Not Connected" if connections["google_search_console"]["status"] != "connected" else "Connected",
                "note": "Clicks, impressions, CTR and position require Google Search Console API credentials.",
            },
            "disclaimer": "Indexed status is only reported with search-engine evidence. Submitting a URL does not guarantee indexing.",
        }

    @router.post("/admin/indexnow")
    async def admin_indexnow(
        payload: IndexNowBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        urls = list(payload.urls)
        if payload.include_sitemap_urls:
            urls.extend([u["loc"] for u in await sitemap_url_list(db)])
        return await submit_urls(db, urls, trigger=payload.trigger or "manual")

    @router.get("/admin/indexnow/history")
    async def indexnow_history(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
        limit: int = 50,
    ) -> dict:
        _require_admin(user)
        rows = (
            await db.execute(select(SeoIndexNowSubmission).order_by(desc(SeoIndexNowSubmission.id)).limit(min(limit, 200)))
        ).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "event": r.event,
                    "url_count": r.url_count,
                    "ok": r.ok,
                    "detail": r.detail,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                    "results": json.loads(r.results_json) if r.results_json else [],
                }
                for r in rows
            ]
        }

    @router.get("/admin/url-status")
    async def url_status_list(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
        limit: int = 100,
    ) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(SeoUrlStatus).order_by(desc(SeoUrlStatus.id)).limit(min(limit, 500)))).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "url": r.url,
                    "locale": r.locale,
                    "status": r.status,
                    "source": r.source,
                    "last_checked_at": r.last_checked_at.isoformat() if r.last_checked_at else None,
                }
                for r in rows
            ],
            "note": "Status values are evidence-based. 'indexed' appears only when a search engine API confirms it.",
        }

    @router.post("/admin/url-inspect")
    async def url_inspect(
        payload: UrlInspectBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        connections = connection_status(
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            integrations_raw=row.integrations_json,
        )
        if connections["google_search_console"]["status"] != "connected":
            return {
                "ok": False,
                "status": "not_connected",
                "url": payload.url,
                "detail": "Google Search Console API not connected. Use Search Console manually for inspection requests.",
                "gsc_manual_url": "https://search.google.com/search-console",
            }
        return {
            "ok": False,
            "status": "setup_required",
            "url": payload.url,
            "detail": "GSC credentials present but URL Inspection API client is not fully authorized yet.",
            "gsc_manual_url": "https://search.google.com/search-console",
        }

    @router.post("/admin/audit/run")
    async def run_audit(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        inventory = await _path_inventory(db)
        return await run_technical_audit(
            db,
            locales_json=row.locales_json,
            default_meta_title=row.default_meta_title,
            default_meta_description=row.default_meta_description,
            default_og_image=row.default_og_image,
            robots_txt=row.robots_txt,
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            path_count=len(inventory),
        )

    @router.get("/admin/performance")
    async def search_performance(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        connections = connection_status(
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            integrations_raw=row.integrations_json,
        )
        return {
            "status": connections["google_search_console"]["status"],
            "label": connections["google_search_console"]["label"],
            "source": None,
            "reporting_date": None,
            "last_sync_at": None,
            "rows": [],
            "note": "No mock data. Connect Google Search Console API to load clicks, impressions, CTR and position.",
            "api_limitations": "Search Analytics API has quota limits; country/device dimensions require property access.",
        }

    @router.get("/admin/keywords")
    async def keywords(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        connections = connection_status(
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            integrations_raw=row.integrations_json,
        )
        return {
            "status": connections["dataforseo"]["status"],
            "label": connections["dataforseo"]["label"],
            "rows": [],
            "priority_markets": parse_locales_json(row.locales_json)["priority"],
            "note": "No mock keyword volumes. Connect DataForSEO under Integrations & Settings.",
        }

    @router.get("/admin/competitors")
    async def competitors(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = await _get_or_create(db)
        integ = parse_integrations_json(row.integrations_json)
        connections = connection_status(
            gsc_verification=row.gsc_verification,
            bing_verification=row.bing_verification,
            indexnow_key=row.indexnow_key,
            integrations_raw=row.integrations_json,
        )
        return {
            "status": connections["dataforseo"]["status"],
            "label": connections["dataforseo"]["label"],
            "competitor_domains": integ.get("competitor_domains") or [],
            "target_countries": integ.get("target_countries")
            or ["GB", "DE", "FR", "NL", "SE", "NO", "DK", "ES", "IT", "TR"],
            "rows": [],
            "note": "No mock competitor data. Connect DataForSEO and set competitor domains.",
        }

    @router.get("/admin/recommendations")
    async def recommendations(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        return {
            "status": "setup_required",
            "items": [],
            "note": "AI recommendations are generated only from verified GSC/DataForSEO data and enter a review workflow. Nothing is auto-published.",
        }

    @router.get("/admin/activity")
    async def activity(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
        limit: int = 100,
    ) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(SeoApiUsage).order_by(desc(SeoApiUsage.id)).limit(min(limit, 500)))).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "provider": r.provider,
                    "action": r.action,
                    "ok": r.ok,
                    "units": r.units,
                    "cost_micros": r.cost_micros,
                    "detail": r.detail,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ]
        }

    @router.get("/admin/pages")
    async def pages_metadata(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        inventory = await _path_inventory(db)
        enabled = await _enabled_locale_list(db)
        return {
            "static_paths": [p[0] for p in _STATIC_PUBLIC_PATHS],
            "listing_paths_sample": [p[0] for p in inventory if p[0].count("/") > 1][:40],
            "enabled_locales": enabled,
            "note": "Page titles/descriptions for marketing chrome come from public i18n catalogs (System → Public translations). Listing entity meta uses school/tutor names when available on public routes.",
            "public_translations_path": "/dashboard/publicI18n",
        }


register_module(
    ModuleSpec(
        code="seo",
        name="SEO & Analytics",
        description="Meta defaults, sitemap, robots, GA4, pixels, IndexNow, GSC/Bing/DataForSEO",
        default_enabled=True,
        register=register,
    )
)

# silence unused import if tree-shaken analyzers complain
_ = PUBLIC_LOCALES
