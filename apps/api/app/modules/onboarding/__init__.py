import io
import re
import secrets
import string
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, UploadFile
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from openpyxl import load_workbook
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import create_token, hash_password
from app.db.session import get_db
from app.models import GlobalRole, Membership, MembershipRole, Organisation, OrgType, User
from app.models.invite import SchoolInvite
from app.modules.registry import ModuleSpec, register_module
from app.models.email_template import EmailTemplate
from app.services.email import send_email
from app.services.mailboxes import list_mailboxes, mailbox_ids, resolve_from_address, smtp_config_for_mailbox
from app.services.templates import TEMPLATE_VARIABLES, render_template, resolve_template_for_purpose

_ALLOWED_PURPOSES = {
    "register",
    "claim",
    "any",
    "join",
    "welcome",
    "reminder",
    "billing",
    "learning",
    "attendance",
    "auth",
    "support",
}

HUB_BASE = settings.hub_public_url.rstrip("/")
_optional_bearer = HTTPBearer(auto_error=False)
_CODE_ALPHABET = string.ascii_uppercase + string.digits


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


def _slugify(value: str) -> str:
    s = value.lower().strip()
    s = re.sub(r"[^a-z0-9\u0600-\u06ff]+", "-", s)
    return s.strip("-")[:180] or "school"


def _require_admin_in_prod(user: User | None) -> None:
    if settings.environment != "development":
        if user is None or user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Admin only")


def _require_platform_admin(user: User | None) -> None:
    if user is None or user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Admin only")


async def _unique_short_code(db: AsyncSession) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
        exists = (await db.execute(select(SchoolInvite).where(SchoolInvite.short_code == code))).scalar_one_or_none()
        if exists is None:
            return code
    raise HTTPException(status_code=500, detail="Could not allocate invite code")


def _invite_url(invite: SchoolInvite) -> str:
    if invite.short_code:
        return f"{HUB_BASE}/invite/school?code={invite.short_code}"
    return f"{HUB_BASE}/invite/school?token={invite.token}"


async def _render_invite_email(
    db: AsyncSession, invite: SchoolInvite, expires_days: int
) -> tuple[str, str, EmailTemplate]:
    tpl = await resolve_template_for_purpose(db, invite.purpose, invite.template_key)
    vars_ = {
        "contact_name": invite.contact_name or "there",
        "school_name": invite.school_name_hint or "your school",
        "invite_url": _invite_url(invite),
        "short_code": invite.short_code or "",
        "school_code": invite.short_code or "",
        "expires_days": str(expires_days),
        "message": invite.message or "",
        "email": invite.email,
    }
    return render_template(tpl.subject, vars_), render_template(tpl.body, vars_), tpl


async def _create_invite(
    db: AsyncSession,
    *,
    email: str,
    school_name_hint: str | None,
    contact_name: str | None,
    contact_phone: str | None,
    message: str | None,
    purpose: str,
    listing_id: int | None,
    invited_by: str,
    expires_days: int,
    template_key: str | None,
    send: bool,
) -> SchoolInvite:
    if purpose not in ("register", "claim"):
        raise HTTPException(status_code=400, detail="purpose must be register or claim")
    if purpose == "claim" and listing_id is not None:
        org = (await db.execute(select(Organisation).where(Organisation.id == listing_id))).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail=f"Listing {listing_id} not found")
        if org.is_claimed:
            raise HTTPException(status_code=409, detail=f"Listing {listing_id} already claimed")
        school_name_hint = school_name_hint or org.name

    invite = SchoolInvite(
        email=email.lower().strip(),
        token=secrets.token_urlsafe(24),
        short_code=await _unique_short_code(db),
        purpose=purpose,
        listing_id=listing_id,
        school_name_hint=school_name_hint,
        contact_name=contact_name,
        contact_phone=contact_phone,
        message=message,
        template_key=template_key or ("claim_v1" if purpose == "claim" else "register_v1"),
        status="pending",
        invited_by=invited_by,
        expires_at=datetime.now(timezone.utc) + timedelta(days=expires_days),
    )
    db.add(invite)
    await db.flush()
    if send:
        subject, body, tpl = await _render_invite_email(db, invite, expires_days)
        mailbox = getattr(tpl, "from_mailbox", None) or "hello"
        send_email(
            to=invite.email,
            subject=subject,
            body=body,
            from_addr=await resolve_from_address(db, mailbox),
            smtp=await smtp_config_for_mailbox(db, mailbox),
            mailbox=mailbox,
            template_key=f"invite:{tpl.key}",
            wait=False,
        )
    return invite


def _invite_out(invite: SchoolInvite) -> dict:
    return {
        "id": invite.id,
        "email": invite.email,
        "short_code": invite.short_code,
        "token": invite.token,
        "purpose": invite.purpose,
        "listing_id": invite.listing_id,
        "school_name_hint": invite.school_name_hint,
        "contact_name": invite.contact_name,
        "contact_phone": invite.contact_phone,
        "status": invite.status,
        "template_key": invite.template_key,
        "invite_url": _invite_url(invite),
        "created_at": invite.created_at.isoformat() if invite.created_at else None,
        "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
    }


class CreateSchoolInviteBody(BaseModel):
    email: EmailStr
    school_name_hint: str | None = Field(default=None, max_length=200)
    contact_name: str | None = Field(default=None, max_length=200)
    contact_phone: str | None = Field(default=None, max_length=64)
    message: str | None = None
    purpose: str = Field(default="register")  # register | claim
    listing_id: int | None = None
    listing_slug: str | None = None
    template_key: str | None = None
    expires_days: int = Field(default=14, ge=1, le=90)
    send_email: bool = True


class AcceptSchoolInviteBody(BaseModel):
    token: str | None = Field(default=None, max_length=64)
    code: str | None = Field(default=None, max_length=16)
    full_name: str = Field(min_length=2, max_length=200)
    # Required for new accounts; ignored when linking an existing login.
    password: str | None = Field(default=None, max_length=128)
    school_name: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, max_length=120)
    country_code: str | None = Field(default=None, max_length=2)
    currency: str | None = Field(default=None, max_length=3)
    dsl_full_name: str | None = Field(default=None, max_length=200)
    dsl_position: str | None = Field(default=None, max_length=120)
    dsl_email: EmailStr | None = None
    dsl_phone: str | None = Field(default=None, max_length=64)
    dsl_confirmed: bool = False
    deputy_full_name: str | None = Field(default=None, max_length=200)
    deputy_position: str | None = Field(default=None, max_length=120)
    deputy_email: EmailStr | None = None
    deputy_phone: str | None = Field(default=None, max_length=64)


class RegisterSchoolBody(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    school_name: str = Field(min_length=2, max_length=200)
    city: str | None = Field(default=None, max_length=120)
    country_code: str | None = Field(default=None, max_length=2)
    currency: str | None = Field(default=None, max_length=3)
    dsl_full_name: str | None = Field(default=None, max_length=200)
    dsl_position: str | None = Field(default=None, max_length=120)
    dsl_email: EmailStr | None = None
    dsl_phone: str | None = Field(default=None, max_length=64)
    dsl_confirmed: bool = False
    deputy_full_name: str | None = Field(default=None, max_length=200)
    deputy_position: str | None = Field(default=None, max_length=120)
    deputy_email: EmailStr | None = None
    deputy_phone: str | None = Field(default=None, max_length=64)
    company_registered_name: str | None = Field(default=None, max_length=200)
    company_number: str | None = Field(default=None, max_length=40)
    ico_number: str | None = Field(default=None, max_length=40)
    terms_accepted: bool = False


_school_register_hits: dict[str, list[float]] = {}


def _school_register_rate_limited(email: str) -> bool:
    import time

    now = time.monotonic()
    key = email.lower().strip()
    recent = [t for t in _school_register_hits.get(key, []) if now - t < 3600]
    limited = len(recent) >= 5
    if not limited:
        recent.append(now)
    _school_register_hits[key] = recent
    return limited


async def _unique_org_slug(db: AsyncSession, school_name: str) -> str:
    base_slug = _slugify(school_name)
    slug = base_slug
    n = 2
    while (await db.execute(select(Organisation).where(Organisation.slug == slug))).scalar_one_or_none() is not None:
        slug = f"{base_slug}-{n}"
        n += 1
    return slug


async def _create_new_school_org(
    db: AsyncSession,
    *,
    school_name: str,
    city: str | None,
    country_code: str | None,
    currency: str,
    email: str | None = None,
) -> Organisation:
    org = Organisation(
        name=school_name.strip(),
        slug=await _unique_org_slug(db, school_name),
        org_type=OrgType.school,
        city=city,
        country_code=(country_code or "").upper() or None,
        currency=currency,
        email=(email or "").strip().lower() or None,
        is_listed=False,
        is_verified=False,
        is_claimed=True,
        approval_status="draft",
    )
    db.add(org)
    await db.flush()
    return org


async def _ensure_school_admin(db: AsyncSession, user: User, org: Organisation) -> None:
    already = (
        await db.execute(
            select(Membership).where(
                Membership.user_id == user.id,
                Membership.organisation_id == org.id,
                Membership.role == MembershipRole.school_admin,
            )
        )
    ).scalar_one_or_none()
    if already is None:
        db.add(
            Membership(
                user_id=user.id,
                organisation_id=org.id,
                role=MembershipRole.school_admin,
            )
        )


def _add_safeguarding_officers(db: AsyncSession, org: Organisation, user: User, payload: AcceptSchoolInviteBody | RegisterSchoolBody) -> None:
    from app.models.ops import SafeguardingOfficer

    db.add(
        SafeguardingOfficer(
            scope="school",
            organisation_id=org.id,
            user_id=user.id,
            role="dsl",
            full_name=payload.dsl_full_name.strip(),
            position=payload.dsl_position.strip(),
            email=str(payload.dsl_email).strip(),
            phone=payload.dsl_phone.strip(),
            confirmed=True,
            is_active=True,
            updated_by_user_id=user.id,
        )
    )
    if payload.deputy_full_name and payload.deputy_email:
        db.add(
            SafeguardingOfficer(
                scope="school",
                organisation_id=org.id,
                user_id=None,
                role="deputy",
                full_name=payload.deputy_full_name.strip(),
                position=(payload.deputy_position or "").strip() or None,
                email=str(payload.deputy_email).strip(),
                phone=(payload.deputy_phone or "").strip() or None,
                confirmed=True,
                is_active=True,
                updated_by_user_id=user.id,
            )
        )


def _school_auth_response(user: User, org: Organisation, purpose: str | None = None) -> dict:
    extra = {"role": user.global_role.value, "lang": user.preferred_language}
    out = {
        "access_token": create_token(subject=str(user.id), token_type="access", extra=extra),
        "refresh_token": create_token(subject=str(user.id), token_type="refresh", extra=extra),
        "token_type": "bearer",
        "organisation": {"id": org.id, "name": org.name, "slug": org.slug},
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name},
    }
    if purpose:
        out["purpose"] = purpose
    return out


def register(router: APIRouter) -> None:
    @router.post("/schools/register", status_code=201)
    async def register_school(payload: RegisterSchoolBody, db: AsyncSession = Depends(get_db)) -> dict:
        from app.services.currency import resolve_allowed

        if not payload.terms_accepted:
            raise HTTPException(status_code=400, detail="Accept the Terms & Conditions to register")
        email = str(payload.email).strip().lower()
        if _school_register_rate_limited(email):
            raise HTTPException(status_code=429, detail="Too many registration attempts. Try again later.")
        existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if existing is not None:
            raise HTTPException(
                status_code=400,
                detail="This email already has a profile. Use a different email for another account.",
            )
        currency = await resolve_allowed(db, payload.currency)
        user = User(
            email=email,
            password_hash=hash_password(payload.password.strip()),
            full_name=payload.full_name.strip(),
            preferred_language="en",
            global_role=GlobalRole.user,
            account_kind="school",
        )
        db.add(user)
        await db.flush()
        org = await _create_new_school_org(
            db,
            school_name=payload.school_name,
            city=payload.city,
            country_code=payload.country_code,
            currency=currency,
            email=email,
        )
        await _ensure_school_admin(db, user, org)
        import json

        from app.services.school_location import apply_company_details, details_dict

        details = details_dict(getattr(org, "details_json", None))
        apply_company_details(
            details,
            {
                "company_registered_name": payload.company_registered_name,
                "company_number": payload.company_number,
                "ico_number": payload.ico_number,
            },
        )
        details["terms_accepted"] = True
        details["terms_accepted_at"] = datetime.now(timezone.utc).isoformat()
        org.details_json = json.dumps(details)
        await db.commit()
        from app.services.email_catalog import send_template

        send_template(
            "school_welcome",
            user.email,
            name=user.full_name or "",
            email=user.email,
            school_name=org.name,
            action_url=f"{HUB_BASE}/dashboard/settings",
        )
        from app.services.billing import maybe_start_school_trial

        trial = await maybe_start_school_trial(db, org)
        out = _school_auth_response(user, org, purpose="register")
        if trial:
            out["trial"] = trial
        return out

    @router.post("/school-invites", status_code=201)
    async def create_school_invite(
        payload: CreateSchoolInviteBody,
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_platform_admin(user)
        listing_id = payload.listing_id
        if listing_id is None and payload.listing_slug:
            org = (
                await db.execute(select(Organisation).where(Organisation.slug == payload.listing_slug))
            ).scalar_one_or_none()
            if org is None:
                raise HTTPException(status_code=404, detail="listing_slug not found")
            listing_id = org.id
        purpose = payload.purpose
        if listing_id is not None and purpose == "register":
            purpose = "claim"

        invite = await _create_invite(
            db,
            email=str(payload.email),
            school_name_hint=payload.school_name_hint,
            contact_name=payload.contact_name,
            contact_phone=payload.contact_phone,
            message=payload.message,
            purpose=purpose,
            listing_id=listing_id,
            invited_by=user.email if user else "local-dev",
            expires_days=payload.expires_days,
            template_key=payload.template_key,
            send=payload.send_email,
        )
        await db.commit()
        await db.refresh(invite)
        out = _invite_out(invite)
        out["message"] = "Invite created" + (" — email logged locally" if payload.send_email else "")
        return out

    @router.post("/school-invites/bulk")
    async def bulk_school_invites(
        file: UploadFile = File(...),
        purpose: str = Query("claim"),
        send_email_flag: bool = Query(True, alias="send_email"),
        expires_days: int = Query(14, ge=1, le=90),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        """
        Excel columns (header row, case-insensitive):
        email (required), name|contact_name, school_name|school, phone|contact,
        listing_id, slug|listing_slug
        """
        _require_platform_admin(user)
        if purpose not in ("register", "claim"):
            raise HTTPException(status_code=400, detail="purpose must be register or claim")
        raw = await file.read()
        if not raw:
            raise HTTPException(status_code=400, detail="Empty file")
        try:
            wb = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Invalid Excel: {exc}") from exc
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            raise HTTPException(status_code=400, detail="Sheet is empty")
        headers = [str(h or "").strip().lower() for h in rows[0]]

        def col(*names: str) -> int | None:
            for n in names:
                if n in headers:
                    return headers.index(n)
            return None

        i_email = col("email", "e-mail", "mail")
        if i_email is None:
            raise HTTPException(status_code=400, detail="Excel needs an email column")
        i_name = col("name", "contact_name", "contact", "full_name")
        i_school = col("school_name", "school", "organisation", "organization")
        i_phone = col("phone", "mobile", "contact_phone", "tel")
        i_listing = col("listing_id", "org_id", "organisation_id")
        i_slug = col("slug", "listing_slug", "school_slug")

        created: list[dict] = []
        errors: list[dict] = []
        for idx, row in enumerate(rows[1:], start=2):
            if not row or all(c is None or str(c).strip() == "" for c in row):
                continue
            email = str(row[i_email] or "").strip()
            if not email or "@" not in email:
                errors.append({"row": idx, "error": "missing/invalid email"})
                continue
            contact_name = str(row[i_name]).strip() if i_name is not None and row[i_name] else None
            school_name = str(row[i_school]).strip() if i_school is not None and row[i_school] else None
            phone = str(row[i_phone]).strip() if i_phone is not None and row[i_phone] else None
            listing_id = None
            if i_listing is not None and row[i_listing] not in (None, ""):
                try:
                    listing_id = int(row[i_listing])
                except (TypeError, ValueError):
                    errors.append({"row": idx, "email": email, "error": "bad listing_id"})
                    continue
            if listing_id is None and i_slug is not None and row[i_slug]:
                slug = str(row[i_slug]).strip()
                org = (await db.execute(select(Organisation).where(Organisation.slug == slug))).scalar_one_or_none()
                if org is None and school_name:
                    org = (
                        await db.execute(
                            select(Organisation).where(Organisation.name.ilike(school_name)).limit(1)
                        )
                    ).scalar_one_or_none()
                if org:
                    listing_id = org.id
                    school_name = school_name or org.name
            row_purpose = purpose
            if listing_id is not None:
                row_purpose = "claim"
            try:
                invite = await _create_invite(
                    db,
                    email=email,
                    school_name_hint=school_name,
                    contact_name=contact_name,
                    contact_phone=phone,
                    message=None,
                    purpose=row_purpose,
                    listing_id=listing_id,
                    invited_by=user.email if user else "local-dev",
                    expires_days=expires_days,
                    template_key=None,
                    send=send_email_flag,
                )
                created.append(_invite_out(invite))
            except HTTPException as exc:
                errors.append({"row": idx, "email": email, "error": exc.detail})
            except Exception as exc:  # noqa: BLE001
                errors.append({"row": idx, "email": email, "error": str(exc)})

        await db.commit()
        return {
            "created": len(created),
            "failed": len(errors),
            "invites": created[:50],
            "errors": errors[:50],
            "message": "Bulk invites processed — emails logged locally until SMTP/templates are set",
        }

    async def _load_invite(db: AsyncSession, *, token: str | None, code: str | None) -> SchoolInvite:
        if not token and not code:
            raise HTTPException(status_code=400, detail="token or code required")
        q = select(SchoolInvite)
        if code:
            invite = (await db.execute(q.where(SchoolInvite.short_code == code.upper()))).scalar_one_or_none()
        else:
            invite = (await db.execute(q.where(SchoolInvite.token == token))).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=410, detail=f"Invite is {invite.status}")
        if invite.expires_at:
            exp = invite.expires_at if invite.expires_at.tzinfo else invite.expires_at.replace(tzinfo=timezone.utc)
            if exp < datetime.now(timezone.utc):
                invite.status = "expired"
                await db.commit()
                raise HTTPException(status_code=410, detail="Invite expired")
        return invite

    @router.get("/school-invites/lookup")
    async def lookup_school_invite(
        token: str | None = None,
        code: str | None = None,
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        invite = await _load_invite(db, token=token, code=code)
        listing = None
        if invite.listing_id:
            org = (
                await db.execute(select(Organisation).where(Organisation.id == invite.listing_id))
            ).scalar_one_or_none()
            if org:
                listing = {"id": org.id, "name": org.name, "slug": org.slug, "city": org.city}
        return {
            "email": invite.email,
            "short_code": invite.short_code,
            "purpose": invite.purpose,
            "school_name_hint": invite.school_name_hint,
            "contact_name": invite.contact_name,
            "status": invite.status,
            "listing": listing,
            "expires_at": invite.expires_at.isoformat() if invite.expires_at else None,
            "account_exists": (
                await db.execute(select(User.id).where(User.email == invite.email))
            ).scalar_one_or_none()
            is not None,
        }

    # Keep old path for compatibility
    @router.get("/school-invites/by-token/{token}")
    async def get_school_invite(token: str, db: AsyncSession = Depends(get_db)) -> dict:
        return await lookup_school_invite(token=token, code=None, db=db)

    @router.post("/school-invites/accept", status_code=201)
    async def accept_school_invite(payload: AcceptSchoolInviteBody, db: AsyncSession = Depends(get_db)) -> dict:
        from app.services.currency import resolve_allowed

        invite = await _load_invite(db, token=payload.token, code=payload.code)
        existing = (
            await db.execute(
                select(User)
                .where(User.email == invite.email)
                .options(selectinload(User.memberships), selectinload(User.tutor_profile))
            )
        ).scalar_one_or_none()
        currency = await resolve_allowed(db, payload.currency)

        if existing is not None:
            roles = {m.role for m in (existing.memberships or [])}
            other_profile = (
                MembershipRole.parent in roles
                or MembershipRole.student in roles
                or existing.tutor_profile is not None
                or (existing.account_kind or "") in {"parent", "adult_learner", "child", "tutor"}
            )
            school_staff = roles & {
                MembershipRole.school_admin,
                MembershipRole.school_manager,
                MembershipRole.accountant,
                MembershipRole.teacher,
                MembershipRole.assistant,
            }
            if other_profile and not school_staff:
                raise HTTPException(
                    status_code=400,
                    detail="This email already has a profile. Use a different email for the school account.",
                )
            if payload.full_name.strip():
                existing.full_name = payload.full_name.strip()
            user = existing
        else:
            pwd = (payload.password or "").strip()
            if len(pwd) < 8:
                raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
            user = User(
                email=invite.email,
                password_hash=hash_password(pwd),
                full_name=payload.full_name.strip(),
                preferred_language="en",
                global_role=GlobalRole.user,
                account_kind="school",
            )
            db.add(user)
            await db.flush()

        if invite.purpose == "claim" and invite.listing_id:
            org = (
                await db.execute(select(Organisation).where(Organisation.id == invite.listing_id))
            ).scalar_one_or_none()
            if org is None:
                raise HTTPException(status_code=404, detail="Listing no longer exists")
            if org.is_claimed:
                raise HTTPException(status_code=409, detail="Listing already claimed")
            org.is_claimed = True
            if payload.school_name:
                org.name = payload.school_name.strip()
            if payload.city:
                org.city = payload.city
            if payload.country_code:
                org.country_code = payload.country_code.upper()
            org.currency = currency
        else:
            school_name = (payload.school_name or invite.school_name_hint or "New School").strip()
            org = await _create_new_school_org(
                db,
                school_name=school_name,
                city=payload.city,
                country_code=payload.country_code,
                currency=currency,
                email=invite.email,
            )

        await _ensure_school_admin(db, user, org)
        invite.status = "accepted"
        invite.accepted_at = datetime.now(timezone.utc)
        invite.organisation_id = org.id
        await db.commit()
        if invite.purpose != "claim":
            from app.services.email_catalog import send_template

            send_template(
                "school_welcome",
                user.email,
                name=user.full_name or "",
                email=user.email,
                school_name=org.name,
                action_url=f"{HUB_BASE}/dashboard/settings",
            )
            from app.services.billing import maybe_start_school_trial

            trial = await maybe_start_school_trial(db, org)
            out = _school_auth_response(user, org, purpose=invite.purpose)
            if trial:
                out["trial"] = trial
            return out
        return _school_auth_response(user, org, purpose=invite.purpose)

    @router.get("/school-invites")
    async def list_school_invites(
        limit: int = Query(50, ge=1, le=200),
        status: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_platform_admin(user)
        stmt = select(SchoolInvite).order_by(SchoolInvite.created_at.desc()).limit(limit)
        if status:
            stmt = select(SchoolInvite).where(SchoolInvite.status == status).order_by(
                SchoolInvite.created_at.desc()
            ).limit(limit)
        rows = (await db.execute(stmt)).scalars().all()
        return [_invite_out(r) for r in rows]

    @router.post("/school-invites/{invite_id}/resend")
    async def resend_school_invite(
        invite_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_platform_admin(user)
        invite = (
            await db.execute(select(SchoolInvite).where(SchoolInvite.id == invite_id))
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot resend — invite is {invite.status}")
        invite.expires_at = datetime.now(timezone.utc) + timedelta(days=14)
        subject, body, tpl = await _render_invite_email(db, invite, 14)
        mailbox = getattr(tpl, "from_mailbox", None) or "hello"
        send_email(
            to=invite.email,
            subject=subject,
            body=body,
            from_addr=await resolve_from_address(db, mailbox),
            smtp=await smtp_config_for_mailbox(db, mailbox),
            mailbox=mailbox,
            template_key=f"invite:{tpl.key}",
            wait=False,
        )
        await db.commit()
        out = _invite_out(invite)
        out["ok"] = True
        return out

    @router.post("/school-invites/{invite_id}/revoke")
    async def revoke_school_invite(
        invite_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_platform_admin(user)
        invite = (
            await db.execute(select(SchoolInvite).where(SchoolInvite.id == invite_id))
        ).scalar_one_or_none()
        if invite is None:
            raise HTTPException(status_code=404, detail="Invite not found")
        if invite.status != "pending":
            raise HTTPException(status_code=400, detail=f"Cannot revoke — invite is {invite.status}")
        invite.status = "revoked"
        await db.commit()
        return {"ok": True, "id": invite.id, "status": invite.status}

    class TemplateBody(BaseModel):
        name: str = Field(min_length=1, max_length=120)
        purpose: str = Field(default="register")
        from_mailbox: str | None = None
        subject: str = Field(min_length=1, max_length=255)
        body: str = Field(min_length=1)

    class TemplatePreviewBody(BaseModel):
        key: str | None = None
        subject: str | None = None
        body: str | None = None
        contact_name: str = "Khadija"
        school_name: str = "Al-Noor Academy"
        school_code: str = "JOIN01"
        invite_url: str = f"{HUB_BASE}/invite/school?code=ABC123"
        join_url: str = f"{HUB_BASE}/join?code=JOIN01"
        join_code: str = "JOIN01"
        link_password: str = "LinkKids1!"
        short_code: str = "ABC123"
        expires_days: str = "14"
        message: str = "We would love to have you on Madrasti."
        email: str = "school@example.com"
        dashboard_url: str = f"{HUB_BASE}/dashboard"
        app_url: str = "https://madrasti.online/app"
        login_url: str = f"{HUB_BASE}/login"
        class_name: str = "Year 5 Quran"
        class_url: str = f"{HUB_BASE}/dashboard/classes"
        session_time: str = "Tue 4:00 PM"
        session_location: str = "Room 2 / Zoom"
        session_date: str = "2026-04-01"
        invoice_no: str = "INV-1042"
        invoice_status: str = "due"
        amount: str = "45.00"
        due_on: str = "2026-04-10"
        student_name: str = "Amina Hassan"
        payment_url: str = f"{HUB_BASE}/dashboard/payments"
        task_title: str = "Surah Al-Fatiha practice"
        task_instructions: str = "Read with tajweed and record audio."
        task_url: str = f"{HUB_BASE}/dashboard"
        attendance_status: str = "absent"
        temp_password: str = "TempPass123!"
        support_subject: str = "Help with fees"
        support_url: str = f"{HUB_BASE}/dashboard"
        ticket_id: str = "SUP-204"

    class TemplateTestBody(BaseModel):
        key: str | None = None
        to_email: EmailStr
        subject: str | None = None
        body: str | None = None
        from_mailbox: str | None = None
        school_name: str = "Al-Noor Academy"
        school_code: str = "JOIN01"
        contact_name: str = "Test Parent"

    def _tpl_out(t: EmailTemplate) -> dict:
        return {
            "id": t.id,
            "key": t.key,
            "name": t.name,
            "purpose": t.purpose,
            "from_mailbox": getattr(t, "from_mailbox", None) or "noreply",
            "subject": t.subject,
            "body": t.body,
            "updated_at": t.updated_at.isoformat() if t.updated_at else None,
            "variables": list(TEMPLATE_VARIABLES),
        }

    def _preview_vars(payload: TemplatePreviewBody | TemplateTestBody) -> dict[str, str]:
        base = {
            "contact_name": getattr(payload, "contact_name", "Khadija"),
            "school_name": getattr(payload, "school_name", "Al-Noor Academy"),
            "school_code": getattr(payload, "school_code", "JOIN01"),
            "invite_url": f"{HUB_BASE}/invite/school?code=ABC123",
            "join_url": f"{HUB_BASE}/join?code=JOIN01",
            "join_code": getattr(payload, "school_code", "JOIN01") or "JOIN01",
            "link_password": "LinkKids1!",
            "short_code": "ABC123",
            "expires_days": "14",
            "message": "We would love to have you on Madrasti.",
            "email": "school@example.com",
            "dashboard_url": f"{HUB_BASE}/dashboard",
            "app_url": "https://madrasti.online/app",
            "login_url": f"{HUB_BASE}/login",
            "class_name": "Year 5 Quran",
            "class_url": f"{HUB_BASE}/dashboard/classes",
            "session_time": "Tue 4:00 PM",
            "session_location": "Room 2 / Zoom",
            "session_date": "2026-04-01",
            "invoice_no": "INV-1042",
            "invoice_status": "due",
            "amount": "45.00",
            "due_on": "2026-04-10",
            "student_name": "Amina Hassan",
            "payment_url": f"{HUB_BASE}/dashboard/payments",
            "task_title": "Surah Al-Fatiha practice",
            "task_instructions": "Read with tajweed and record audio.",
            "task_url": f"{HUB_BASE}/dashboard",
            "attendance_status": "absent",
            "temp_password": "TempPass123!",
            "support_subject": "Help with fees",
            "support_url": f"{HUB_BASE}/dashboard",
            "ticket_id": "SUP-204",
        }
        for k in TEMPLATE_VARIABLES:
            val = getattr(payload, k, None)
            if val is not None:
                base[k] = str(val)
        if "join_code" not in getattr(payload, "__dict__", {}):
            base["join_code"] = base.get("school_code") or base["join_code"]
        return base

    @router.get("/email-templates")
    async def list_email_templates(
        db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> list[dict]:
        _require_platform_admin(user)
        rows = (await db.execute(select(EmailTemplate).order_by(EmailTemplate.purpose, EmailTemplate.key))).scalars().all()
        return [_tpl_out(t) for t in rows]

    @router.get("/email-mailboxes")
    async def list_email_mailboxes(
        db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> list[dict]:
        _require_platform_admin(user)
        return await list_mailboxes(db)

    @router.get("/currencies")
    async def list_currencies(db: AsyncSession = Depends(get_db)) -> dict:
        from app.services.currency import default_currency, enabled_currencies

        return {
            "enabled": await enabled_currencies(db),
            "default": await default_currency(db),
        }

    @router.get("/email-templates/{key}")
    async def get_email_template(
        key: str, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        _require_platform_admin(user)
        t = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == key))).scalar_one_or_none()
        if t is None:
            raise HTTPException(status_code=404, detail="Template not found")
        return _tpl_out(t)

    @router.put("/email-templates/{key}")
    async def update_email_template(
        key: str,
        payload: TemplateBody = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_platform_admin(user)
        t = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == key))).scalar_one_or_none()
        if t is None:
            raise HTTPException(status_code=404, detail="Template not found")
        t.name = payload.name
        if payload.purpose in _ALLOWED_PURPOSES:
            t.purpose = payload.purpose
        if payload.from_mailbox:
            ids = await mailbox_ids(db)
            mailbox = payload.from_mailbox.strip().lower()
            t.from_mailbox = mailbox if mailbox in ids else "noreply"
        t.subject = payload.subject
        t.body = payload.body
        await db.commit()
        await db.refresh(t)
        return _tpl_out(t)

    @router.post("/email-templates", status_code=201)
    async def create_email_template(
        key: str = Query(..., min_length=2, max_length=64),
        payload: TemplateBody = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_platform_admin(user)
        if not re.fullmatch(r"[a-z0-9_]+", key):
            raise HTTPException(status_code=400, detail="key must be lowercase letters, numbers, underscore")
        exists = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == key))).scalar_one_or_none()
        if exists:
            raise HTTPException(status_code=409, detail="Template key already exists")
        purpose = payload.purpose if payload.purpose in _ALLOWED_PURPOSES else "register"
        ids = await mailbox_ids(db)
        mailbox = (payload.from_mailbox or "noreply").strip().lower()
        t = EmailTemplate(
            key=key,
            name=payload.name,
            purpose=purpose,
            from_mailbox=mailbox if mailbox in ids else "noreply",
            subject=payload.subject,
            body=payload.body,
        )
        db.add(t)
        await db.commit()
        await db.refresh(t)
        return _tpl_out(t)

    @router.post("/email-templates/preview")
    async def preview_email_template(
        payload: TemplatePreviewBody = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_platform_admin(user)
        subject = payload.subject
        body = payload.body
        if payload.key and (subject is None or body is None):
            t = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == payload.key))).scalar_one_or_none()
            if t is None:
                raise HTTPException(status_code=404, detail="Template not found")
            subject = subject if subject is not None else t.subject
            body = body if body is not None else t.body
        if subject is None or body is None:
            raise HTTPException(status_code=400, detail="subject/body or key required")
        from app.services.email_layout import LAYOUT_MARKER, wrap_html_fragment, wrap_plain_text

        vars_ = _preview_vars(payload)
        rendered_subject = render_template(subject, vars_)
        rendered_body = render_template(body, vars_)
        if LAYOUT_MARKER in rendered_body or "madrasti-logo.png" in rendered_body:
            html = rendered_body
        elif "<" in rendered_body:
            html = wrap_html_fragment(rendered_subject, rendered_body)
        else:
            html = wrap_plain_text(rendered_subject, rendered_body)[0]
        return {
            "subject": rendered_subject,
            "body": rendered_body,
            "html": html,
            "variables": vars_,
        }

    @router.post("/email-templates/test-send")
    async def test_send_email_template(
        payload: TemplateTestBody = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        _require_platform_admin(user)
        subject = payload.subject
        body = payload.body
        mailbox = payload.from_mailbox
        if payload.key:
            t = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == payload.key))).scalar_one_or_none()
            if t is None:
                raise HTTPException(status_code=404, detail="Template not found")
            subject = subject if subject is not None else t.subject
            body = body if body is not None else t.body
            mailbox = mailbox or t.from_mailbox or "noreply"
        if not subject or not body:
            raise HTTPException(status_code=400, detail="subject/body or key required")
        vars_ = _preview_vars(payload)
        rendered_subject = render_template(subject, vars_)
        rendered_body = render_template(body, vars_)
        from_addr = await resolve_from_address(db, mailbox or "noreply")
        smtp = await smtp_config_for_mailbox(db, mailbox or "noreply")
        result = send_email(
            to=str(payload.to_email),
            subject=f"[TEST] {rendered_subject}",
            body=rendered_body,
            from_addr=from_addr,
            smtp=smtp,
            mailbox=mailbox or "noreply",
            template_key=f"invite:{payload.key or 'custom'}",
        )
        return {**result, "from": from_addr, "mailbox": mailbox or "noreply"}


register_module(
    ModuleSpec(
        code="onboarding",
        name="School Onboarding",
        description="School invite emails, short codes, bulk Excel, claim/register",
        default_enabled=True,
        register=register,
    )
)
