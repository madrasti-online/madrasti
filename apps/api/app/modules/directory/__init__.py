import json
import re
import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import hash_password
from app.db.session import get_db
from app.models import (
    Announcement,
    ClaimRequest,
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    SchoolEnrolRequest,
    TeachingCatalogOption,
    TutorApplication,
    TutorProfile,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.account_photo import account_photo
from app.services.school_location import school_company, school_is_trusted, school_postcode
from app.services.email_catalog import send_template

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads"
_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
_DOC_KINDS = frozenset({"id", "dbs", "cert", "security", "other"})


def _school_gallery(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except Exception:
        return []
    if not isinstance(data, list):
        return []
    return [str(item).strip() for item in data if str(item).strip()]
TEACHING_CATEGORIES = ("language", "age_group", "level", "subject", "teaching_type")

_optional_bearer = HTTPBearer(auto_error=False)


async def get_current_user_optional(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    if credentials is None:
        return None
    try:
        return await get_current_user(credentials, db)
    except HTTPException:
        return None


def _detail_text(raw: str | None, keys: tuple[str, ...]) -> str | None:
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    for key in keys:
        value = data.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def _whatsapp_number(raw: str | None) -> str | None:
    return _detail_text(raw, ("whatsapp", "whats_app", "wa", "whatsapp_phone"))


def _tutor_contacts(raw: str | None, user_phone: str | None, user_email: str | None) -> dict:
    phone = _detail_text(raw, ("phone", "mobile", "tel")) or ((user_phone or "").strip() or None)
    email = _detail_text(raw, ("email", "contact_email")) or ((user_email or "").strip() or None)
    return {"phone": phone, "whatsapp": _whatsapp_number(raw), "email": email}


def _slugify(value: str) -> str:
    s = value.lower().strip()
    s = re.sub(r"[^a-z0-9\u0600-\u06ff]+", "-", s)
    return s.strip("-")[:180] or "listing"


def _require_admin_in_prod(user: User | None) -> None:
    if user is None or user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Admin only")


class ClaimBody(BaseModel):
    listing_type: Literal["school", "tutor"]
    listing_id: int
    requester_email: EmailStr
    requester_name: str = Field(min_length=1, max_length=200)
    message: str | None = None


class SchoolEnrolBody(BaseModel):
    requester_name: str = Field(min_length=2, max_length=200)
    requester_email: EmailStr
    requester_mobile: str = Field(min_length=6, max_length=64)
    preferred_contact: Literal["whatsapp", "email", "call"] = "whatsapp"
    note: str | None = Field(default=None, max_length=2000)


class ReviewBody(BaseModel):
    admin_note: str | None = Field(default=None, max_length=2000)
    send_invite: bool = True
    notify_applicant: bool = True


class TutorApplyBody(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)
    subjects: str | None = Field(default=None, max_length=500)
    city: str | None = Field(default=None, max_length=120)
    country_code: str | None = Field(default=None, max_length=2)
    bio: str | None = None
    phone: str | None = Field(default=None, max_length=64)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    form_data: dict | None = None
    documents: list[dict] | None = None


def register(router: APIRouter) -> None:
    from app.modules.directory.guest_public import router as guest_public_router

    router.include_router(guest_public_router)

    @router.get("/schools")
    async def list_schools(
        q: str | None = None,
        country: str | None = None,
        city: str | None = None,
        featured: bool | None = None,
        subject: str | None = None,
        language: str | None = None,
        lang: str = Query("en", description="en | ar — visitor language"),
        limit: int = Query(48, ge=1, le=200),
        offset: int = Query(0, ge=0),
        channel: str | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> list[dict]:
        from app.services.school_modules import teaching_from_details
        from app.services.teaching_catalog import (
            catalog_by_code,
            display_lang,
            language_match,
            school_hidden_from_discovery,
            school_languages,
            school_matches_subject,
            visible_subject_rows,
        )

        stmt = select(Organisation).where(Organisation.is_listed.is_(True))
        if settings.environment == "production":
            # Hide local seed/demo listings from the public directory
            stmt = stmt.where(~Organisation.slug.like("demo-%"))
        if country:
            stmt = stmt.where(Organisation.country_code == country.upper())
        if city:
            stmt = stmt.where(Organisation.city.ilike(f"%{city}%"))
        if featured is True:
            stmt = stmt.where(Organisation.is_featured.is_(True))
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(
                    Organisation.name.ilike(like),
                    Organisation.name_ar.ilike(like),
                    Organisation.city.ilike(like),
                    Organisation.description.ilike(like),
                )
            )
        result = await db.execute(stmt.order_by(Organisation.is_featured.desc(), Organisation.name))
        schools = list(result.scalars().all())
        if (channel or "").strip().lower() == "mobile":
            from app.services.school_modules import school_module_open

            visible = []
            for school in schools:
                if await school_module_open(db, school, "mobile_app"):
                    visible.append(school)
            schools = visible
        subject_catalog = await catalog_by_code(db, "subject")
        language_catalog = list((await catalog_by_code(db, "language")).values())
        filtered = []
        for school in schools:
            teaching_rows = teaching_from_details(getattr(school, "details_json", None))
            if school_hidden_from_discovery(teaching_rows, subject_catalog):
                continue
            if not school_matches_subject(
                teaching_rows=teaching_rows,
                catalog=subject_catalog,
                query=subject,
                name=school.name,
                description=school.description,
            ):
                continue
            langs = school_languages(getattr(school, "details_json", None), school.country_code)
            if not language_match(langs, language, language_catalog):
                continue
            filtered.append((school, teaching_rows, langs))
        page = filtered[offset : offset + limit]
        out = []
        for s, teaching_rows, langs in page:
            ui = display_lang(ui_lang=lang, country_code=s.country_code, languages=langs)
            out.append(
                {
                    "id": s.id,
                    "name": s.name,
                    "name_ar": s.name_ar,
                    "slug": s.slug,
                    "city": s.city,
                    "country_code": s.country_code,
                    "address": s.address,
                    "postcode": school_postcode(getattr(s, "details_json", None)),
                    "description": s.description,
                    "is_verified": s.is_verified,
                    "is_trusted": school_is_trusted(getattr(s, "approval_status", None), getattr(s, "details_json", None)),
                    "is_claimed": s.is_claimed,
                    "is_featured": bool(getattr(s, "is_featured", False)),
                    "latitude": float(s.latitude) if s.latitude is not None else None,
                    "longitude": float(s.longitude) if s.longitude is not None else None,
                    "place_id": getattr(s, "place_id", None),
                    "logo_url": getattr(s, "logo_url", None),
                    "cover_image_url": getattr(s, "cover_image_url", None),
                    "phone": getattr(s, "phone", None),
                    "whatsapp": _whatsapp_number(getattr(s, "details_json", None)),
                    "email": getattr(s, "email", None),
                    "website": getattr(s, "website", None),
                    "teaching": visible_subject_rows(teaching_rows, subject_catalog),
                    "languages": langs,
                    "display_lang": ui,
                }
            )
        return out

    async def _school_public_payload(db: AsyncSession, s: Organisation, lang: str = "en") -> dict:
        import json

        from app.models import ClassGroup
        from app.services.school_modules import public_teaching
        from app.services.teaching_catalog import display_lang, school_languages

        gallery = _school_gallery(getattr(s, "gallery_json", None))

        class_rows = (
            await db.execute(
                select(ClassGroup)
                .where(ClassGroup.organisation_id == s.id, ClassGroup.status == "Active")
                .order_by(ClassGroup.name)
            )
        ).scalars().all()
        classes_out: list[dict] = []
        for cg in class_rows:
            classes_out.append(
                {
                    "id": cg.id,
                    "name": cg.name,
                    "year_label": cg.year_label,
                    "description": getattr(cg, "description", None),
                }
            )

        announcement_rows = (
            await db.execute(
                select(Announcement)
                .where(
                    Announcement.organisation_id == s.id,
                    Announcement.status == "Published",
                )
                .order_by(Announcement.created_at.desc())
                .limit(1)
            )
        ).scalars().all()
        announcements_out = [
            {
                "id": a.id,
                "title": a.title,
                "body": a.body,
                "author_name": a.author_name,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in announcement_rows
        ]

        return {
            "id": s.id,
            "name": s.name,
            "name_ar": s.name_ar,
            "slug": s.slug,
            "city": s.city,
            "country_code": s.country_code,
            "address": s.address,
            "postcode": school_postcode(getattr(s, "details_json", None)),
            "description": s.description,
            "description_ar": s.description_ar,
            "phone": getattr(s, "phone", None),
            "whatsapp": _whatsapp_number(getattr(s, "details_json", None)),
            "email": getattr(s, "email", None),
            "website": getattr(s, "website", None),
            "logo_url": getattr(s, "logo_url", None),
            "cover_image_url": getattr(s, "cover_image_url", None),
            "gallery": gallery,
            "classes": classes_out,
            "announcements": announcements_out,
            "teaching": await public_teaching(db, getattr(s, "details_json", None)),
            "languages": school_languages(getattr(s, "details_json", None), s.country_code),
            "display_lang": display_lang(
                ui_lang=lang,
                country_code=s.country_code,
                languages=school_languages(getattr(s, "details_json", None), s.country_code),
            ),
            "join_code": s.join_code if s.is_claimed else None,
            "is_verified": s.is_verified,
            "is_trusted": school_is_trusted(getattr(s, "approval_status", None), getattr(s, "details_json", None)),
            "ico_number": school_company(getattr(s, "details_json", None)).get("ico_number"),
            "is_claimed": s.is_claimed,
            "is_featured": bool(getattr(s, "is_featured", False)),
            "is_listed": bool(s.is_listed),
            "approval_status": getattr(s, "approval_status", None),
            "latitude": float(s.latitude) if s.latitude is not None else None,
            "longitude": float(s.longitude) if s.longitude is not None else None,
            "place_id": getattr(s, "place_id", None),
        }

    @router.get("/schools/{slug}")
    async def get_school(
        slug: str,
        channel: str | None = None,
        lang: str = Query("en"),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        result = await db.execute(select(Organisation).where(Organisation.slug == slug))
        s = result.scalar_one_or_none()
        if s is None or not s.is_listed:
            raise HTTPException(status_code=404, detail="School not found")
        if (channel or "").strip().lower() == "mobile":
            from app.services.school_modules import school_module_open

            if not await school_module_open(db, s, "mobile_app"):
                raise HTTPException(status_code=404, detail="School not found")
        return await _school_public_payload(db, s, lang=lang)

    @router.post("/schools/{slug}/enrol", status_code=201)
    async def enrol_interest(slug: str, payload: SchoolEnrolBody, db: AsyncSession = Depends(get_db)) -> dict:
        result = await db.execute(select(Organisation).where(Organisation.slug == slug))
        org = result.scalar_one_or_none()
        if org is None or not org.is_listed:
            raise HTTPException(status_code=404, detail="School not found")
        if not org.is_claimed:
            raise HTTPException(status_code=400, detail="This school is not open for enrol interest yet")

        mobile = payload.requester_mobile.strip()
        email = str(payload.requester_email).lower().strip()
        existing = (
            await db.execute(
                select(SchoolEnrolRequest).where(
                    SchoolEnrolRequest.organisation_id == org.id,
                    SchoolEnrolRequest.requester_email == email,
                    SchoolEnrolRequest.status == "new",
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return {
                "id": existing.id,
                "status": existing.status,
                "message": "Thanks — we already have your request. The school will contact you.",
            }

        row = SchoolEnrolRequest(
            organisation_id=org.id,
            requester_name=payload.requester_name.strip(),
            requester_email=email,
            requester_mobile=mobile,
            preferred_contact=payload.preferred_contact,
            note=(payload.note or "").strip() or None,
            status="new",
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)

        contact_label = {"whatsapp": "WhatsApp", "email": "Email", "call": "Phone call"}.get(
            payload.preferred_contact, payload.preferred_contact
        )
        send_template(
            "enrol_interest",
            org.email,
            reply_to=row.requester_email,
            school_name=org.name,
            requester_name=row.requester_name,
            requester_email=row.requester_email,
            requester_mobile=row.requester_mobile,
            preferred_contact=contact_label,
            note=row.note or "",
            dashboard_url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
        )

        return {
            "id": row.id,
            "status": row.status,
            "message": "Thanks — your message was sent. The school will contact you.",
        }

    @router.get("/tutors")
    async def list_tutors(
        response: Response,
        q: str | None = None,
        country: str | None = None,
        city: str | None = None,
        featured: bool | None = None,
        subject: str | None = None,
        language: str | None = None,
        lang: str = Query("en"),
        limit: int = Query(48, ge=1, le=200),
        offset: int = Query(0, ge=0),
        db: AsyncSession = Depends(get_db),
    ) -> list[dict]:
        from app.services.teaching_catalog import (
            catalog_by_code,
            display_lang,
            language_match,
            tutor_hidden_from_discovery,
            tutor_languages,
            tutor_matches_subject,
            visible_tutor_subjects,
        )

        response.headers["Cache-Control"] = "no-cache"
        stmt = select(TutorProfile, User.avatar_url, User.phone, User.email).outerjoin(
            User, User.id == TutorProfile.user_id
        ).where(TutorProfile.is_listed.is_(True))
        if settings.environment == "production":
            stmt = stmt.where(~TutorProfile.slug.like("demo-%"))
        if country:
            stmt = stmt.where(TutorProfile.country_code == country.upper())
        if city:
            stmt = stmt.where(TutorProfile.city.ilike(f"%{city}%"))
        if featured is True:
            stmt = stmt.where(TutorProfile.is_featured.is_(True))
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(
                    TutorProfile.display_name.ilike(like),
                    TutorProfile.subjects.ilike(like),
                    TutorProfile.city.ilike(like),
                )
            )
        result = await db.execute(stmt.order_by(TutorProfile.is_featured.desc(), TutorProfile.display_name))
        from app.services.currency import normalize_currency

        subject_catalog = await catalog_by_code(db, "subject")
        language_catalog = list((await catalog_by_code(db, "language")).values())
        filtered = []
        for t, avatar, user_phone, user_email in result.all():
            if tutor_hidden_from_discovery(t.subjects, subject_catalog):
                continue
            if not tutor_matches_subject(t.subjects, subject_catalog, subject):
                continue
            langs = tutor_languages(getattr(t, "details_json", None), t.country_code, t.subjects)
            if not language_match(langs, language, language_catalog):
                continue
            filtered.append((t, avatar, user_phone, user_email, langs))
        out = []
        for t, avatar, user_phone, user_email, langs in filtered[offset : offset + limit]:
            ui = display_lang(ui_lang=lang, country_code=t.country_code, languages=langs)
            visible = visible_tutor_subjects(t.subjects, subject_catalog, ui)
            out.append(
                {
                    "id": t.id,
                    "display_name": t.display_name,
                    "display_name_ar": t.display_name_ar,
                    "slug": t.slug,
                    "city": t.city,
                    "country_code": t.country_code,
                    "subjects": ", ".join(visible),
                    "languages": langs,
                    "display_lang": ui,
                    "bio": t.bio,
                    "is_verified": t.is_verified,
                    "is_featured": bool(getattr(t, "is_featured", False)),
                    "currency": normalize_currency(getattr(t, "currency", None) or "gbp"),
                    "rate_from_gbp": float(t.rate_from_gbp) if getattr(t, "rate_from_gbp", None) is not None else None,
                    "photo_url": account_photo(avatar, t.photo_url),
                    **_tutor_contacts(getattr(t, "details_json", None), user_phone, user_email),
                }
            )
        return out

    @router.get("/tutors/{slug}")
    async def get_tutor(
        slug: str,
        response: Response,
        lang: str = Query("en"),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        from app.services.currency import format_money, normalize_currency
        from app.services.teaching_catalog import (
            catalog_by_code,
            display_lang,
            tutor_languages,
            visible_tutor_subjects,
        )

        response.headers["Cache-Control"] = "no-cache"
        row = (await db.execute(select(TutorProfile, User.avatar_url, User.phone, User.email)
            .outerjoin(User, User.id == TutorProfile.user_id)
            .where(TutorProfile.slug == slug, TutorProfile.is_listed.is_(True)))).one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Tutor not found")
        t, avatar, user_phone, user_email = row
        cur = normalize_currency(getattr(t, "currency", None) or "gbp")
        rate = float(t.rate_from_gbp) if getattr(t, "rate_from_gbp", None) is not None else None
        langs = tutor_languages(getattr(t, "details_json", None), t.country_code, t.subjects)
        ui = display_lang(ui_lang=lang, country_code=t.country_code, languages=langs)
        subject_catalog = await catalog_by_code(db, "subject")
        visible = visible_tutor_subjects(t.subjects, subject_catalog, ui)
        return {
            "id": t.id,
            "display_name": t.display_name,
            "display_name_ar": t.display_name_ar,
            "slug": t.slug,
            "city": t.city,
            "country_code": t.country_code,
            "subjects": ", ".join(visible),
            "languages": langs,
            "display_lang": ui,
            "bio": t.bio,
            "is_verified": t.is_verified,
            "is_featured": bool(getattr(t, "is_featured", False)),
            "currency": cur,
            "rate_from_gbp": rate,
            "rate_label": format_money(rate, cur) if rate is not None else None,
            "photo_url": account_photo(avatar, t.photo_url),
            **_tutor_contacts(getattr(t, "details_json", None), user_phone, user_email),
        }

    @router.get("/courses")
    async def list_public_courses(
        q: str | None = None,
        subject: str | None = None,
        language: str | None = None,
        lang: str = Query("en"),
        limit: int = Query(48, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
    ) -> list[dict]:
        """Discoverable school classes as public courses (Phase 4)."""
        from app.models import ClassGroup, Enrollment
        from sqlalchemy import func
        from app.services.school_modules import teaching_from_details
        from app.services.teaching_catalog import (
            catalog_by_code,
            display_lang,
            language_match,
            school_hidden_from_discovery,
            school_languages,
            school_matches_subject,
        )

        stmt = (
            select(ClassGroup, Organisation)
            .join(Organisation, Organisation.id == ClassGroup.organisation_id)
            .where(Organisation.is_listed.is_(True), ClassGroup.status == "Active")
        )
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(
                    ClassGroup.name.ilike(like),
                    ClassGroup.year_label.ilike(like),
                    Organisation.name.ilike(like),
                )
            )
        rows = (await db.execute(stmt.order_by(Organisation.is_featured.desc(), ClassGroup.name))).all()
        subject_catalog = await catalog_by_code(db, "subject")
        language_catalog = list((await catalog_by_code(db, "language")).values())
        matched = []
        for cg, org in rows:
            teaching_rows = teaching_from_details(getattr(org, "details_json", None))
            if school_hidden_from_discovery(teaching_rows, subject_catalog):
                continue
            if subject and not school_matches_subject(
                teaching_rows=teaching_rows,
                catalog=subject_catalog,
                query=subject,
                name=f"{cg.name} {org.name}",
                description=org.description,
            ):
                blob = f"{cg.name or ''} {cg.year_label or ''}".lower()
                if (subject or "").strip().lower() not in blob:
                    continue
            langs = school_languages(getattr(org, "details_json", None), org.country_code)
            if not language_match(langs, language, language_catalog):
                continue
            matched.append((cg, org, langs))
        out = []
        for cg, org, langs in matched[:limit]:
            count = (
                await db.execute(
                    select(func.count()).select_from(Enrollment).where(
                        Enrollment.class_group_id == cg.id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalar_one()
            out.append(
                {
                    "id": cg.id,
                    "name": cg.name,
                    "year_label": cg.year_label,
                    "teacher_name": cg.teacher_name,
                    "student_count": int(count or 0),
                    "capacity": cg.capacity,
                    "school": {
                        "id": org.id,
                        "name": org.name,
                        "slug": org.slug,
                        "city": org.city,
                        "country_code": org.country_code,
                        "is_featured": bool(org.is_featured),
                        "display_lang": display_lang(ui_lang=lang, country_code=org.country_code, languages=langs),
                    },
                }
            )
        return out

    @router.post("/feature/{listing_type}/{listing_id}")
    async def set_featured(
        listing_type: Literal["school", "tutor"],
        listing_id: int,
        featured: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        if listing_type == "school":
            row = (
                await db.execute(select(Organisation).where(Organisation.id == listing_id))
            ).scalar_one_or_none()
        else:
            row = (
                await db.execute(select(TutorProfile).where(TutorProfile.id == listing_id))
            ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Listing not found")
        row.is_featured = featured
        await db.commit()
        return {"id": listing_id, "listing_type": listing_type, "is_featured": featured}

    async def _listing_name(db: AsyncSession, listing_type: str, listing_id: int) -> str | None:
        if listing_type == "school":
            org = (
                await db.execute(select(Organisation).where(Organisation.id == listing_id))
            ).scalar_one_or_none()
            return org.name if org else None
        tutor = (
            await db.execute(select(TutorProfile).where(TutorProfile.id == listing_id))
        ).scalar_one_or_none()
        return tutor.display_name if tutor else None

    def _claim_out(c: ClaimRequest, listing_name: str | None = None) -> dict:
        return {
            "id": c.id,
            "kind": "claim",
            "listing_type": c.listing_type,
            "listing_id": c.listing_id,
            "listing_name": listing_name,
            "requester_email": c.requester_email,
            "requester_name": c.requester_name,
            "message": c.message,
            "status": c.status,
            "admin_note": c.admin_note,
            "invite_id": c.invite_id,
            "resolved": c.resolved,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
        }

    def _parse_app_json(raw: str | None, fallback):
        if not raw:
            return fallback
        try:
            return json.loads(raw)
        except Exception:
            return fallback

    def _app_out(a: TutorApplication) -> dict:
        form_data = _parse_app_json(a.form_json, {})
        documents = _parse_app_json(a.documents_json, [])
        if not isinstance(form_data, dict):
            form_data = {}
        if not isinstance(documents, list):
            documents = []
        return {
            "id": a.id,
            "kind": "tutor_application",
            "email": a.email,
            "full_name": a.full_name,
            "subjects": a.subjects,
            "city": a.city,
            "country_code": a.country_code,
            "bio": a.bio,
            "phone": a.phone,
            "form_data": form_data,
            "documents": documents,
            "status": a.status,
            "admin_note": a.admin_note,
            "tutor_profile_id": a.tutor_profile_id,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "resolved_at": a.resolved_at.isoformat() if a.resolved_at else None,
        }

    @router.post("/claim", status_code=201)
    async def claim_listing(payload: ClaimBody, db: AsyncSession = Depends(get_db)) -> dict:
        if payload.listing_type == "school":
            row = (
                await db.execute(select(Organisation).where(Organisation.id == payload.listing_id))
            ).scalar_one_or_none()
        else:
            row = (
                await db.execute(select(TutorProfile).where(TutorProfile.id == payload.listing_id))
            ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Listing not found")

        if getattr(row, "is_claimed", False):
            raise HTTPException(status_code=409, detail="This listing is already claimed")

        existing = (
            await db.execute(
                select(ClaimRequest).where(
                    ClaimRequest.listing_type == payload.listing_type,
                    ClaimRequest.listing_id == payload.listing_id,
                    ClaimRequest.requester_email == payload.requester_email.lower(),
                    ClaimRequest.status == "pending",
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return {
                "id": existing.id,
                "status": existing.status,
                "message": "Claim already pending for this email",
            }

        claim = ClaimRequest(
            listing_type=payload.listing_type,
            listing_id=payload.listing_id,
            requester_email=payload.requester_email.lower(),
            requester_name=payload.requester_name,
            message=payload.message,
            status="pending",
        )
        db.add(claim)
        await db.commit()
        await db.refresh(claim)
        return {"id": claim.id, "status": claim.status, "message": "Claim submitted for admin review"}

    @router.get("/claims")
    async def list_claims(
        status_filter: str | None = Query(None, alias="status"),
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin_in_prod(user)
        stmt = select(ClaimRequest).order_by(ClaimRequest.created_at.desc()).limit(limit)
        if status_filter:
            stmt = select(ClaimRequest).where(ClaimRequest.status == status_filter).order_by(
                ClaimRequest.created_at.desc()
            ).limit(limit)
        rows = (await db.execute(stmt)).scalars().all()
        out: list[dict] = []
        for c in rows:
            name = await _listing_name(db, c.listing_type, c.listing_id)
            out.append(_claim_out(c, name))
        return out

    @router.post("/claims/{claim_id}/approve")
    async def approve_claim(
        claim_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        claim = (
            await db.execute(select(ClaimRequest).where(ClaimRequest.id == claim_id))
        ).scalar_one_or_none()
        if claim is None:
            raise HTTPException(status_code=404, detail="Claim not found")
        if claim.status != "pending":
            raise HTTPException(status_code=409, detail=f"Claim is already {claim.status}")

        listing_name = await _listing_name(db, claim.listing_type, claim.listing_id)
        invite_url = None

        if claim.listing_type == "school":
            org = (
                await db.execute(select(Organisation).where(Organisation.id == claim.listing_id))
            ).scalar_one_or_none()
            if org is None:
                raise HTTPException(status_code=404, detail="School listing not found")
            if org.is_claimed:
                raise HTTPException(status_code=409, detail="Listing already claimed")

            if payload.send_invite:
                from app.modules.onboarding import _create_invite, _invite_url

                invite = await _create_invite(
                    db,
                    email=claim.requester_email,
                    school_name_hint=org.name,
                    contact_name=claim.requester_name,
                    contact_phone=None,
                    message=claim.message or "Your claim was approved — finish setup with this invite.",
                    purpose="claim",
                    listing_id=org.id,
                    invited_by=(user.email if user else "admin"),
                    expires_days=14,
                    template_key="claim_v1",
                    send=True,
                )
                claim.invite_id = invite.id
                invite_url = _invite_url(invite)
        else:
            tutor = (
                await db.execute(select(TutorProfile).where(TutorProfile.id == claim.listing_id))
            ).scalar_one_or_none()
            if tutor is None:
                raise HTTPException(status_code=404, detail="Tutor listing not found")
            tutor.is_verified = True
            tutor.can_publish_paid = True
            if payload.notify_applicant:
                send_template(
                    "listing_verified",
                    claim.requester_email,
                    name=claim.requester_name,
                    listing_name=listing_name or "",
                    login_url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
                )

        now = datetime.now(timezone.utc)
        claim.status = "approved"
        claim.resolved = True
        claim.resolved_at = now
        claim.admin_note = payload.admin_note

        # Auto-reject other pending claims for the same listing
        others = (
            await db.execute(
                select(ClaimRequest).where(
                    ClaimRequest.listing_type == claim.listing_type,
                    ClaimRequest.listing_id == claim.listing_id,
                    ClaimRequest.status == "pending",
                    ClaimRequest.id != claim.id,
                )
            )
        ).scalars().all()
        for other in others:
            other.status = "rejected"
            other.resolved = True
            other.resolved_at = now
            other.admin_note = "Auto-rejected: another claim was approved"

        await db.commit()
        await db.refresh(claim)
        return {
            **_claim_out(claim, listing_name),
            "invite_url": invite_url,
            "message": "Claim approved"
            + (" — invite emailed/logged" if invite_url else ""),
        }

    @router.post("/claims/{claim_id}/reject")
    async def reject_claim(
        claim_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        claim = (
            await db.execute(select(ClaimRequest).where(ClaimRequest.id == claim_id))
        ).scalar_one_or_none()
        if claim is None:
            raise HTTPException(status_code=404, detail="Claim not found")
        if claim.status != "pending":
            raise HTTPException(status_code=409, detail=f"Claim is already {claim.status}")

        claim.status = "rejected"
        claim.resolved = True
        claim.resolved_at = datetime.now(timezone.utc)
        claim.admin_note = payload.admin_note or "Rejected by admin"
        await db.commit()
        await db.refresh(claim)
        name = await _listing_name(db, claim.listing_type, claim.listing_id)
        if payload.notify_applicant:
            send_template(
                "listing_claim_rejected",
                claim.requester_email,
                name=claim.requester_name,
                listing_name=name or "",
                note=(payload.admin_note or "").strip(),
            )
        return {**_claim_out(claim, name), "message": "Claim rejected"}

    @router.post("/tutor-applications", status_code=201)
    async def apply_as_tutor(payload: TutorApplyBody, db: AsyncSession = Depends(get_db)) -> dict:
        email = payload.email.lower()
        pending = (
            await db.execute(
                select(TutorApplication).where(
                    TutorApplication.email == email,
                    TutorApplication.status == "pending",
                )
            )
        ).scalar_one_or_none()
        if pending is not None:
            return {
                "id": pending.id,
                "status": pending.status,
                "message": "Application already pending for this email",
            }

        existing_user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if existing_user is not None:
            existing_tutor = (
                await db.execute(select(TutorProfile).where(TutorProfile.user_id == existing_user.id))
            ).scalar_one_or_none()
            if existing_tutor is not None:
                raise HTTPException(status_code=409, detail="Tutor profile already exists for this email")
            from app.models import Membership, MembershipRole

            school_teacher = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == existing_user.id,
                        Membership.role == MembershipRole.teacher,
                    )
                )
            ).scalars().first()
            if school_teacher is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is a school teacher — use a different email for private tutoring",
                )

        form_blob = payload.form_data if isinstance(payload.form_data, dict) else {}
        # Keep top-level fields mirrored into form_data for admin review
        form_blob = {
            **form_blob,
            "email": email,
            "full_name": payload.full_name.strip(),
            "subjects": payload.subjects,
            "city": payload.city,
            "country_code": (payload.country_code or "").upper() or None,
            "bio": payload.bio,
            "phone": payload.phone,
        }
        docs = payload.documents if isinstance(payload.documents, list) else []
        app = TutorApplication(
            email=email,
            full_name=payload.full_name.strip(),
            subjects=payload.subjects,
            city=payload.city,
            country_code=(payload.country_code or "").upper() or None,
            bio=payload.bio,
            phone=payload.phone,
            form_json=json.dumps(form_blob),
            documents_json=json.dumps(docs),
            status="pending",
        )
        db.add(app)
        await db.commit()
        await db.refresh(app)
        send_template("tutor_application_received", app.email, name=app.full_name, email=app.email)
        return {
            "id": app.id,
            "status": app.status,
            "message": "Tutor application submitted for admin review",
        }

    @router.get("/tutor-applications")
    async def list_tutor_applications(
        status_filter: str | None = Query(None, alias="status"),
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> list[dict]:
        _require_admin_in_prod(user)
        stmt = select(TutorApplication).order_by(TutorApplication.created_at.desc()).limit(limit)
        if status_filter:
            stmt = select(TutorApplication).where(TutorApplication.status == status_filter).order_by(
                TutorApplication.created_at.desc()
            ).limit(limit)
        rows = (await db.execute(stmt)).scalars().all()
        return [_app_out(a) for a in rows]

    @router.post("/tutor-applications/{app_id}/approve")
    async def approve_tutor_application(
        app_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        app = (
            await db.execute(select(TutorApplication).where(TutorApplication.id == app_id))
        ).scalar_one_or_none()
        if app is None:
            raise HTTPException(status_code=404, detail="Application not found")
        if app.status != "pending":
            raise HTTPException(status_code=409, detail=f"Application is already {app.status}")

        tutor_user = (await db.execute(select(User).where(User.email == app.email))).scalar_one_or_none()
        temp_password = None
        if tutor_user is None:
            temp_password = secrets.token_urlsafe(10)
            tutor_user = User(
                email=app.email,
                password_hash=hash_password(temp_password),
                full_name=app.full_name,
                preferred_language="en",
                global_role=GlobalRole.user,
            )
            db.add(tutor_user)
            await db.flush()
        else:
            # No dual accounts: school teacher cannot become private tutor on same email.
            from app.models import Membership, MembershipRole

            school_teacher = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == tutor_user.id,
                        Membership.role == MembershipRole.teacher,
                    )
                )
            ).scalars().first()
            if school_teacher is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is already a school teacher — approve only with a different email for private tutoring",
                )

        tutor = (
            await db.execute(select(TutorProfile).where(TutorProfile.user_id == tutor_user.id))
        ).scalar_one_or_none()
        if tutor is None:
            base_slug = _slugify(app.full_name)
            slug = base_slug
            n = 2
            while (
                await db.execute(select(TutorProfile).where(TutorProfile.slug == slug))
            ).scalar_one_or_none() is not None:
                slug = f"{base_slug}-{n}"
                n += 1
            tutor = TutorProfile(
                user_id=tutor_user.id,
                display_name=app.full_name,
                slug=slug,
                subjects=app.subjects,
                city=app.city,
                country_code=app.country_code,
                bio=app.bio,
                is_listed=True,
                is_verified=True,
                can_publish_paid=True,
            )
            db.add(tutor)
            await db.flush()
        else:
            tutor.is_verified = True
            tutor.can_publish_paid = True
            if app.subjects:
                tutor.subjects = app.subjects
            if app.city:
                tutor.city = app.city
            if app.bio:
                tutor.bio = app.bio

        try:
            app_docs = json.loads(app.documents_json or "[]")
        except (TypeError, ValueError):
            app_docs = []
        try:
            profile_docs = json.loads(tutor.cert_docs_json or "[]")
        except (TypeError, ValueError):
            profile_docs = []
        if not isinstance(profile_docs, list):
            profile_docs = []
        known = {d.get("url") for d in profile_docs if isinstance(d, dict)}
        for d in app_docs if isinstance(app_docs, list) else []:
            if not isinstance(d, dict) or not d.get("url") or d["url"] in known:
                continue
            if d.get("kind") == "photo":
                if not tutor.photo_url:
                    tutor.photo_url = d["url"]
                continue
            profile_docs.append(
                {"url": d["url"], "name": d.get("name") or "Document", "kind": d.get("kind") or "other", "description": d.get("description") or ""}
            )
            known.add(d["url"])
        tutor.cert_docs_json = json.dumps(profile_docs)
        if app.form_json and not tutor.details_json:
            tutor.details_json = app.form_json

        app.status = "approved"
        app.resolved_at = datetime.now(timezone.utc)
        app.admin_note = payload.admin_note
        app.tutor_profile_id = tutor.id

        await db.commit()
        await db.refresh(app)
        try:
            from app.services.seo_notify import notify_public_paths

            await notify_public_paths(
                db,
                [f"/tutors/{tutor.slug}", "/tutors"],
                trigger="publish",
            )
        except Exception:  # noqa: BLE001
            pass
        from app.services.password_reset import SETUP_MINUTES, reset_url

        setup_url = reset_url(tutor_user, SETUP_MINUTES) if temp_password else None
        sent = send_template(
            "tutor_approved",
            app.email,
            name=app.full_name,
            email=app.email,
            action_url=setup_url or f"{settings.hub_public_url.rstrip('/')}/auth",
        )
        return {
            **_app_out(app),
            "setup_url": setup_url,
            "emailed": bool(sent.get("ok")),
            "message": "Tutor application approved"
            + (" — account created, set-password link emailed" if setup_url else ""),
        }

    @router.post("/tutor-applications/{app_id}/reject")
    async def reject_tutor_application(
        app_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        app = (
            await db.execute(select(TutorApplication).where(TutorApplication.id == app_id))
        ).scalar_one_or_none()
        if app is None:
            raise HTTPException(status_code=404, detail="Application not found")
        if app.status != "pending":
            raise HTTPException(status_code=409, detail=f"Application is already {app.status}")

        app.status = "rejected"
        app.resolved_at = datetime.now(timezone.utc)
        app.admin_note = payload.admin_note or "Rejected by admin"
        await db.commit()
        await db.refresh(app)
        if payload.notify_applicant:
            send_template(
                "tutor_application_rejected",
                app.email,
                name=app.full_name,
                note=(payload.admin_note or "").strip(),
            )
        return {**_app_out(app), "message": "Tutor application rejected"}

    @router.get("/approvals")
    async def list_approvals_queue(
        status_filter: str = Query("pending", alias="status"),
        limit: int = Query(100, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        """Combined admin queue: claims + tutor applications + school applications."""
        _require_admin_in_prod(user)
        claims_stmt = select(ClaimRequest).order_by(ClaimRequest.created_at.desc()).limit(limit)
        apps_stmt = select(TutorApplication).order_by(TutorApplication.created_at.desc()).limit(limit)
        school_stmt = (
            select(Organisation)
            .where(
                or_(
                    Organisation.approval_status == "pending",
                    Organisation.submitted_at.is_not(None),
                )
            )
            .order_by(Organisation.submitted_at.desc(), Organisation.id.desc())
            .limit(limit)
        )
        if status_filter and status_filter != "all":
            claims_stmt = select(ClaimRequest).where(ClaimRequest.status == status_filter).order_by(
                ClaimRequest.created_at.desc()
            ).limit(limit)
            apps_stmt = select(TutorApplication).where(TutorApplication.status == status_filter).order_by(
                TutorApplication.created_at.desc()
            ).limit(limit)
            school_stmt = (
                select(Organisation)
                .where(Organisation.approval_status == status_filter, Organisation.submitted_at.is_not(None))
                .order_by(Organisation.submitted_at.desc(), Organisation.id.desc())
                .limit(limit)
            )
            if status_filter == "pending":
                school_stmt = (
                    select(Organisation)
                    .where(Organisation.approval_status == "pending")
                    .order_by(Organisation.submitted_at.desc(), Organisation.id.desc())
                    .limit(limit)
                )

        claims = (await db.execute(claims_stmt)).scalars().all()
        apps = (await db.execute(apps_stmt)).scalars().all()
        schools = (await db.execute(school_stmt)).scalars().all()
        claim_rows = []
        for c in claims:
            name = await _listing_name(db, c.listing_type, c.listing_id)
            claim_rows.append(_claim_out(c, name))
        school_rows = []
        for org in schools:
            school_rows.append(
                {
                    "id": org.id,
                    "kind": "school_application",
                    "name": org.name,
                    "name_ar": org.name_ar,
                    "slug": org.slug,
                    "city": org.city,
                    "country_code": org.country_code,
                    "address": org.address,
                    "postcode": school_postcode(getattr(org, "details_json", None)),
                    "email": org.email,
                    "phone": org.phone,
                    "website": org.website,
                    "description": org.description,
                    "description_ar": org.description_ar,
                    **school_company(getattr(org, "details_json", None)),
                    "is_trusted": school_is_trusted(org.approval_status, getattr(org, "details_json", None)),
                    "logo_url": org.logo_url,
                    "cover_image_url": org.cover_image_url,
                    "gallery": _school_gallery(getattr(org, "gallery_json", None)),
                    "latitude": float(org.latitude) if org.latitude is not None else None,
                    "longitude": float(org.longitude) if org.longitude is not None else None,
                    "status": org.approval_status or "approved",
                    "admin_note": org.approval_note,
                    "is_listed": bool(org.is_listed),
                    "submitted_at": org.submitted_at.isoformat() if org.submitted_at else None,
                    "created_at": org.created_at.isoformat() if org.created_at else None,
                }
            )
        return {
            "claims": claim_rows,
            "tutor_applications": [_app_out(a) for a in apps],
            "school_applications": school_rows,
            "pending_count": len([c for c in claims if c.status == "pending"])
            + len([a for a in apps if a.status == "pending"])
            + len([s for s in school_rows if s["status"] == "pending"]),
        }

    @router.get("/school-applications/{org_id}/preview")
    async def preview_school_application(
        org_id: int,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        """Admin preview of a school page, including schools that are not published yet."""
        _require_admin_in_prod(user)
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="School not found")
        return await _school_public_payload(db, org)

    @router.post("/school-applications/{org_id}/approve")
    async def approve_school_application(
        org_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="School not found")
        if (org.approval_status or "") != "pending":
            raise HTTPException(status_code=409, detail=f"School application is {org.approval_status or 'not pending'}")
        org.approval_status = "approved"
        org.is_verified = True
        org.is_listed = False
        org.approval_note = (payload.admin_note or "").strip() or None
        admin_row = (
            await db.execute(
                select(User)
                .join(Membership, Membership.user_id == User.id)
                .where(
                    Membership.organisation_id == org.id,
                    Membership.role == MembershipRole.school_admin,
                )
            )
        ).scalars().first()
        await db.commit()
        to_email = (admin_row.email if admin_row else None) or org.email
        send_template(
            "school_approved",
            to_email,
            name=(admin_row.full_name if admin_row else "") or org.name,
            email=to_email or "",
            school_name=org.name,
            action_url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
        )
        return {
            "ok": True,
            "id": org.id,
            "approval_status": org.approval_status,
            "is_listed": False,
            "message": "School approved. The school can add classes, then publish.",
        }

    @router.post("/school-applications/{org_id}/reject")
    async def reject_school_application(
        org_id: int,
        payload: ReviewBody | None = None,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_admin_in_prod(user)
        payload = payload or ReviewBody()
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="School not found")
        if (org.approval_status or "") != "pending":
            raise HTTPException(status_code=409, detail=f"School application is {org.approval_status or 'not pending'}")
        org.approval_status = "rejected"
        org.is_verified = False
        org.is_listed = False
        org.approval_note = (payload.admin_note or "").strip() or "Rejected by admin"
        await db.commit()
        return {
            "ok": True,
            "id": org.id,
            "approval_status": org.approval_status,
            "is_listed": False,
            "message": "School application rejected",
        }

    def _catalog_out(row: TeachingCatalogOption) -> dict:
        return {
            "id": row.id,
            "category": row.category,
            "label": row.label,
            "label_ar": row.label_ar,
            "description": row.description,
            "description_ar": row.description_ar,
            "code": row.code,
            "is_active": bool(row.is_active),
            "sort_order": row.sort_order,
        }

    def _display_label(row: TeachingCatalogOption, lang: str) -> str:
        if lang == "ar" and (row.label_ar or "").strip():
            return row.label_ar.strip()
        return row.label

    @router.get("/teaching-options")
    async def list_teaching_options(
        category: str | None = None,
        lang: str = Query("en", description="en | ar — preferred label language"),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        """Public active teaching catalog for tutor registration forms."""
        preferred = (lang or "en").strip().lower()
        if preferred not in ("en", "ar"):
            preferred = "en"
        stmt = (
            select(TeachingCatalogOption)
            .where(TeachingCatalogOption.is_active.is_(True))
            .order_by(TeachingCatalogOption.sort_order, TeachingCatalogOption.label)
        )
        if category:
            cat = category.strip().lower()
            if cat not in TEACHING_CATEGORIES:
                raise HTTPException(status_code=400, detail="Invalid category")
            stmt = stmt.where(TeachingCatalogOption.category == cat)
        rows = (await db.execute(stmt)).scalars().all()
        grouped: dict[str, list[dict]] = {c: [] for c in TEACHING_CATEGORIES}
        for r in rows:
            if r.category in grouped:
                grouped[r.category].append(_catalog_out(r))

        def labels_for(cat: str) -> list[str]:
            return [_display_label(r, preferred) for r in rows if r.category == cat]

        def labels_ar_for(cat: str) -> list[str]:
            return [(r.label_ar or r.label) for r in rows if r.category == cat]

        return {
            "categories": [
                {"code": "language", "label": "Teaching languages"},
                {"code": "age_group", "label": "Age groups taught"},
                {"code": "level", "label": "Student levels taught"},
                {"code": "subject", "label": "Subjects taught"},
                {"code": "teaching_type", "label": "Teaching type"},
            ],
            "options": grouped,
            "lang": preferred,
            "labels": {
                "language": labels_for("language"),
                "age_group": labels_for("age_group"),
                "level": labels_for("level"),
                "subject": labels_for("subject"),
                "teaching_type": labels_for("teaching_type"),
            },
            "labels_en": {
                "language": [r.label for r in rows if r.category == "language"],
                "age_group": [r.label for r in rows if r.category == "age_group"],
                "level": [r.label for r in rows if r.category == "level"],
                "subject": [r.label for r in rows if r.category == "subject"],
                "teaching_type": [r.label for r in rows if r.category == "teaching_type"],
            },
            "labels_ar": {
                "language": labels_ar_for("language"),
                "age_group": labels_ar_for("age_group"),
                "level": labels_ar_for("level"),
                "subject": labels_ar_for("subject"),
                "teaching_type": labels_ar_for("teaching_type"),
            },
        }

    @router.post("/tutor-application-uploads")
    async def upload_tutor_application_file(
        kind: str = Query("doc", description="photo | doc"),
        doc_kind: str = Query("other", description="id | dbs | cert | security | other"),
        doc_name: str | None = Query(None),
        description: str | None = Query(None),
        file: UploadFile = File(...),
    ) -> dict:
        """Anonymous upload for tutor registration documents (before approval)."""
        kind_l = (kind or "doc").strip().lower()
        if kind_l not in ("photo", "doc"):
            raise HTTPException(status_code=400, detail="kind must be photo or doc")
        raw_name = file.filename or "upload.bin"
        ext = Path(raw_name).suffix.lower() or (".jpg" if kind_l == "photo" else ".pdf")
        allowed = _IMAGE_EXTS | {".pdf"}
        if ext not in allowed:
            raise HTTPException(status_code=400, detail="Only images or PDF allowed")
        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail="Empty file")
        if len(content) > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="File too large (max 10MB)")
        dest_dir = _UPLOAD_ROOT / "tutor-applications" / "pending"
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{kind_l}-{uuid.uuid4().hex[:16]}{ext}"
        (dest_dir / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/tutor-applications/pending/{fname}"
        dk = (doc_kind or "other").strip().lower()
        if dk not in _DOC_KINDS:
            dk = "other"
        label_map = {
            "id": "ID document",
            "dbs": "DBS / background check",
            "cert": "Teaching certificate",
            "security": "Security / clearance",
            "other": "Other document",
        }
        return {
            "url": url,
            "name": (doc_name or "").strip() or Path(raw_name).name or label_map[dk],
            "kind": "photo" if kind_l == "photo" else dk,
            "description": (description or "").strip()
            or {
                "id": "Government photo ID (passport / driving licence).",
                "dbs": "DBS or equivalent safeguarding background check.",
                "cert": "Teaching or subject qualification certificate.",
                "security": "Security clearance or school safeguarding document.",
                "other": "Supporting verification document.",
                "photo": "Profile photo.",
            }.get("photo" if kind_l == "photo" else dk, ""),
        }


register_module(
    ModuleSpec(
        code="directory",
        name="Public Directory",
        description="Free school and tutor listings + admin approvals",
        default_enabled=True,
        register=register,
    )
)
