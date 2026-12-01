from datetime import datetime, timezone
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import ClassGroup, GlobalRole, Organisation, SeoSettings, TutorProfile, User
from app.modules.registry import ModuleSpec, register_module
from app.services.indexnow import submit_urls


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


class IndexNowBody(BaseModel):
    urls: list[str] = Field(default_factory=list)
    include_sitemap_urls: bool = True


async def _get_or_create(db: AsyncSession) -> SeoSettings:
    row = (await db.execute(select(SeoSettings).limit(1))).scalar_one_or_none()
    if row is None:
        hub = settings.hub_public_url.rstrip("/")
        row = SeoSettings(
            site_name="Madrasti",
            default_meta_title="Madrasti — weekend & community schools",
            default_meta_description="Find Arabic, Quran and community schools across Europe, Canada, USA and Australia.",
            robots_txt=(
                "User-agent: *\n"
                "Allow: /\n"
                "Disallow: /dashboard\n"
                "Disallow: /auth\n"
                "Disallow: /api/\n"
                f"Sitemap: {hub}/sitemap.xml\n"
            ),
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


def _public_dict(row: SeoSettings) -> dict:
    return {
        "site_name": row.site_name,
        "default_meta_title": row.default_meta_title,
        "default_meta_description": row.default_meta_description,
        "ga4_measurement_id": row.ga4_measurement_id,
        "meta_pixel_id": row.meta_pixel_id,
        "tiktok_pixel_id": row.tiktok_pixel_id,
        "gsc_verification": row.gsc_verification,
        "bing_verification": row.bing_verification,
        "robots_txt": row.robots_txt,
        "hub_public_url": settings.hub_public_url.rstrip("/"),
    }


async def sitemap_url_list(db: AsyncSession) -> list[dict]:
    hub = settings.hub_public_url.rstrip("/")
    now = datetime.now(timezone.utc).date().isoformat()
    urls: list[dict] = [
        {"loc": f"{hub}/", "changefreq": "daily", "priority": "1.0", "lastmod": now},
        {"loc": f"{hub}/schools", "changefreq": "daily", "priority": "0.9", "lastmod": now},
        {"loc": f"{hub}/tutors", "changefreq": "daily", "priority": "0.9", "lastmod": now},
        {"loc": f"{hub}/classes", "changefreq": "daily", "priority": "0.8", "lastmod": now},
        {"loc": f"{hub}/marketplace", "changefreq": "daily", "priority": "0.7", "lastmod": now},
    ]
    school_stmt = select(Organisation).where(Organisation.is_listed.is_(True)).order_by(Organisation.name).limit(5000)
    if settings.environment == "production":
        school_stmt = school_stmt.where(~Organisation.slug.like("demo-%"))
    schools = (await db.execute(school_stmt)).scalars().all()
    for s in schools:
        urls.append(
            {
                "loc": f"{hub}/schools/{s.slug}",
                "changefreq": "weekly",
                "priority": "0.8",
                "lastmod": (s.created_at.date().isoformat() if s.created_at else now),
            }
        )
    tutor_stmt = (
        select(TutorProfile).where(TutorProfile.is_listed.is_(True)).order_by(TutorProfile.display_name).limit(5000)
    )
    if settings.environment == "production":
        tutor_stmt = tutor_stmt.where(~TutorProfile.slug.like("demo-%"))
    tutors = (await db.execute(tutor_stmt)).scalars().all()
    for t in tutors:
        urls.append(
            {
                "loc": f"{hub}/tutors/{t.slug}",
                "changefreq": "weekly",
                "priority": "0.7",
                "lastmod": (t.created_at.date().isoformat() if getattr(t, "created_at", None) else now),
            }
        )
    courses = (
        await db.execute(
            select(ClassGroup, Organisation)
            .join(Organisation, Organisation.id == ClassGroup.organisation_id)
            .where(Organisation.is_listed.is_(True), ClassGroup.status == "Active")
            .limit(2000)
        )
    ).all()
    for cg, org in courses:
        # Public course pages use school slug context on /classes; include school pages already.
        # Add a stable class deep-link style path used by hub when available.
        urls.append(
            {
                "loc": f"{hub}/classes/{org.slug}",
                "changefreq": "weekly",
                "priority": "0.6",
                "lastmod": now,
            }
        )
        _ = cg  # reserved for per-class slugs later
    # de-dupe
    seen: set[str] = set()
    unique: list[dict] = []
    for u in urls:
        if u["loc"] in seen:
            continue
        seen.add(u["loc"])
        unique.append(u)
    return unique


def _sitemap_xml(entries: list[dict]) -> str:
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for e in entries:
        parts.append("  <url>")
        parts.append(f"    <loc>{escape(e['loc'])}</loc>")
        if e.get("lastmod"):
            parts.append(f"    <lastmod>{escape(e['lastmod'])}</lastmod>")
        if e.get("changefreq"):
            parts.append(f"    <changefreq>{escape(e['changefreq'])}</changefreq>")
        if e.get("priority"):
            parts.append(f"    <priority>{escape(e['priority'])}</priority>")
        parts.append("  </url>")
    parts.append("</urlset>")
    return "\n".join(parts)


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
        entries = await sitemap_url_list(db)
        xml = _sitemap_xml(entries)
        return Response(content=xml, media_type="application/xml")

    @router.get("/admin")
    async def admin_seo(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Platform admin only")
        row = await _get_or_create(db)
        data = _public_dict(row)
        data["indexnow_key"] = row.indexnow_key
        data["sitemap_url"] = f"{settings.hub_public_url.rstrip('/')}/sitemap.xml"
        data["robots_url"] = f"{settings.hub_public_url.rstrip('/')}/robots.txt"
        if row.indexnow_key:
            data["indexnow_key_file"] = f"{settings.hub_public_url.rstrip('/')}/{row.indexnow_key}.txt"
        return data

    @router.put("/admin")
    async def update_seo(
        payload: SeoSettingsUpdate,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Platform admin only")
        row = await _get_or_create(db)
        for key, value in payload.model_dump(exclude_unset=True).items():
            setattr(row, key, value)
        await db.commit()
        await db.refresh(row)
        data = _public_dict(row)
        data["indexnow_key"] = row.indexnow_key
        return data

    @router.post("/admin/indexnow")
    async def admin_indexnow(
        payload: IndexNowBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Platform admin only")
        urls = list(payload.urls)
        if payload.include_sitemap_urls:
            urls.extend([u["loc"] for u in await sitemap_url_list(db)])
        # unique preserve order
        seen: set[str] = set()
        ordered: list[str] = []
        for u in urls:
            if u not in seen:
                seen.add(u)
                ordered.append(u)
        return await submit_urls(db, ordered)


register_module(
    ModuleSpec(
        code="seo",
        name="SEO & Analytics",
        description="Meta defaults, sitemap, robots, GA4, pixels, IndexNow",
        default_enabled=True,
        register=register,
    )
)
