import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.router import api_router
from app.core.config import settings
from app.db.session import get_db

_UPLOADS_DIR = Path(__file__).resolve().parents[1] / "uploads"
_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Ensure module packages are imported for registry side effects
    import app.modules  # noqa: F401
    from app.db.base import Base
    from app.db.session import engine
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        from app.db.migrate_lite import (
            ensure_account_identity,
            ensure_engagement_kb_columns,
            ensure_family_links,
            ensure_invite_columns,
            ensure_safeguarding_tables,
            ensure_school_subscription_billing,
            ensure_quran_track_packs,
            ensure_self_study_boundary,
        )

        await ensure_invite_columns(conn)
        await ensure_family_links(conn)
        await ensure_account_identity(conn)
        await ensure_safeguarding_tables(conn)
        await ensure_engagement_kb_columns(conn)
        await ensure_school_subscription_billing(conn)
        await ensure_self_study_boundary(conn)
        await ensure_quran_track_packs(conn)

    from app.db.session import AsyncSessionLocal
    from app.services.templates import ensure_default_templates

    async with AsyncSessionLocal() as session:
        await ensure_default_templates(session)
        from app.services.school_packages import ensure_school_packages

        await ensure_school_packages(session)
        from app.services.school_modules import ensure_school_module_offers

        await ensure_school_module_offers(session)
        from app.services.billing import ensure_billing_rates, issue_previous_month_invoices

        await ensure_billing_rates(session)
        await issue_previous_month_invoices(session)
        from app.services.self_study_progression import seed_free_sample_lessons

        await seed_free_sample_lessons(session)
        from app.services.teaching_catalog import ensure_teaching_catalog

        await ensure_teaching_catalog(session)

    from app.services.email import refresh_email_runtime

    try:
        await refresh_email_runtime()
    except Exception:  # noqa: BLE001
        import logging

        logging.getLogger("madrasti.email").exception("Could not load email settings at startup")

    from app.services.tutor_connections import observer
    from app.services.billing import trial_reminder_loop

    watcher = asyncio.create_task(observer(AsyncSessionLocal)) if settings.livekit_enabled else None
    reminder_task = asyncio.create_task(trial_reminder_loop(AsyncSessionLocal))
    try:
        yield
    finally:
        reminder_task.cancel()
        with suppress(asyncio.CancelledError):
            await reminder_task
        if watcher:
            watcher.cancel()
            with suppress(asyncio.CancelledError):
                await watcher


app = FastAPI(
    title="Madrasti API",
    version="0.1.0",
    description="Modular FastAPI backend for Madrasti.online (MariaDB).",
    lifespan=lifespan,
)

from app.services.audit import AdminAuditMiddleware

app.add_middleware(AdminAuditMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_PRIVATE_UPLOAD_PREFIXES = (
    "/uploads/tutor-applications/",
    "/uploads/staff/",
    "/uploads/students/",
    "/uploads/homework/",
)
_PRIVATE_DOC_KINDS = ("id-", "dbs-", "cert-", "security-", "other-", "reg-", "charity-")


@app.middleware("http")
async def _staff_organisation_query(request, call_next):
    from app.services.staff_org import reset_request_organisation_id, set_request_organisation_id

    raw = request.query_params.get("organisation_id")
    organisation_id = None
    if raw:
        try:
            organisation_id = int(raw)
        except ValueError:
            organisation_id = None
    token = set_request_organisation_id(organisation_id)
    try:
        return await call_next(request)
    finally:
        reset_request_organisation_id(token)


@app.middleware("http")
async def _private_upload_headers(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/uploads/"):
        name = path.rsplit("/", 1)[-1]
        if path.startswith(_PRIVATE_UPLOAD_PREFIXES) or (
            path.startswith(("/uploads/tutors/", "/uploads/schools/")) and name.startswith(_PRIVATE_DOC_KINDS)
        ):
            response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
            response.headers["Cache-Control"] = "private, no-store"
    return response


app.include_router(api_router, prefix="/api/v1")
app.mount("/uploads", StaticFiles(directory=str(_UPLOADS_DIR)), name="uploads")


@app.get("/")
def root() -> dict[str, str]:
    return {
        "service": "madrasti-api",
        "docs": "/docs",
        "health": "/api/v1/health",
        "openapi": "/openapi.json",
        "openapi_mobile": "/openapi-mobile.json",
    }


_MOBILE_OPENAPI_PREFIXES = (
    "/api/v1/health",
    "/api/v1/auth",
    "/api/v1/pricing",
    "/api/v1/modules/academic",
    "/api/v1/modules/announcements/mine",
    "/api/v1/modules/classroom",
    "/api/v1/modules/directory",
    "/api/v1/modules/family_tools/parent",
    "/api/v1/modules/fees",
    "/api/v1/modules/learning",
    "/api/v1/modules/marketplace",
    "/api/v1/modules/ops/account",
    "/api/v1/modules/ops/billing/hours",
    "/api/v1/modules/ops/me",
    "/api/v1/modules/ops/meetings",
    "/api/v1/modules/ops/messages",
    "/api/v1/modules/ops/parent",
    "/api/v1/modules/ops/public",
    "/api/v1/modules/ops/tutor",
    "/api/v1/modules/ops/tutor-packs",
    "/api/v1/modules/quran/me",
    "/api/v1/modules/quran/muhaffiz",
    "/api/v1/modules/quran/parent",
    "/api/v1/modules/quran/recitations",
    "/api/v1/modules/quran/school",
    "/api/v1/modules/quran/student",
    "/api/v1/modules/quran/translations",
    "/api/v1/modules/school_tools/parent",
    "/api/v1/modules/self_study",
    "/api/v1/modules/study/lessons",
    "/api/v1/modules/study/progress",
    "/api/v1/modules/study/school/homework",
    "/api/v1/modules/tutor_tools",
)


def _path_allowed_for_mobile(path: str) -> bool:
    return any(path == prefix or path.startswith(prefix + "/") for prefix in _MOBILE_OPENAPI_PREFIXES)


@app.get("/openapi-mobile.json", include_in_schema=False)
def openapi_mobile() -> dict:
    """Scoped OpenAPI for the Expo / Lovable mobile app. Omits admin studio routes."""
    schema = app.openapi()
    paths = {path: item for path, item in schema.get("paths", {}).items() if _path_allowed_for_mobile(path)}
    mobile = dict(schema)
    mobile["info"] = {
        **schema.get("info", {}),
        "title": "Madrasti Mobile API",
        "description": (
            "Account-scoped REST API used by the Madrasti Expo app. "
            "Sign in with POST /api/v1/auth/login, then send Authorization: Bearer <access_token>. "
            "Each user only receives their own family, classes, and learning data."
        ),
    }
    mobile["servers"] = [
        {"url": "https://api.madrasti.online", "description": "Production"},
        {"url": settings.api_public_url.rstrip("/"), "description": "This server"},
    ]
    mobile["paths"] = paths
    return mobile


@app.get("/robots.txt", response_class=PlainTextResponse)
async def robots_txt(db: AsyncSession = Depends(get_db)) -> str:
    from app.modules.seo import _get_or_create

    row = await _get_or_create(db)
    text = row.robots_txt or "User-agent: *\nAllow: /\n"
    # Ensure sitemap points at hub (crawler-facing host)
    if "Sitemap:" not in text:
        text = text.rstrip() + f"\nSitemap: {settings.hub_public_url.rstrip('/')}/sitemap.xml\n"
    return text


@app.get("/sitemap.xml")
async def sitemap_xml(db: AsyncSession = Depends(get_db)) -> Response:
    from app.modules.seo import _sitemap_index_xml

    return Response(content=await _sitemap_index_xml(db), media_type="application/xml")


@app.get("/sitemaps/{locale}.xml")
async def sitemap_locale(locale: str, db: AsyncSession = Depends(get_db)) -> Response:
    from app.modules.seo import _get_or_create, _sitemap_xml, sitemap_url_list
    from app.services.seo_locales import enabled_locales, parse_locales_json
    from fastapi import HTTPException

    row = await _get_or_create(db)
    enabled = enabled_locales(row.locales_json)
    if locale not in enabled:
        raise HTTPException(status_code=404, detail="Unknown or disabled locale")
    cfg = parse_locales_json(row.locales_json)
    entries = await sitemap_url_list(db, locale=locale)
    return Response(
        content=_sitemap_xml(entries, enabled=enabled, x_default=cfg["x_default"]),
        media_type="application/xml",
    )


@app.get("/{key}.txt", response_class=PlainTextResponse)
async def indexnow_key_file(key: str, db: AsyncSession = Depends(get_db)) -> PlainTextResponse:
    """IndexNow key verification file (also proxy this path on the public hub host)."""
    from fastapi import HTTPException

    from app.modules.seo import _get_or_create

    row = await _get_or_create(db)
    expected = (row.indexnow_key or "").strip()
    if not expected or key != expected:
        raise HTTPException(status_code=404, detail="Not found")
    return PlainTextResponse(expected)
