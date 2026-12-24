from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.deps import get_current_user
from app.core.security import create_token, decode_token, hash_password, verify_password
from app.db.session import get_db
from app.models import GlobalRole, Membership, User
from app.services.account_photo import account_photo
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    OnboardingRequest,
    KidsLoginRequest,
    ParentPinRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)
class ForgotPasswordRequest(BaseModel):
    email: EmailStr

router = APIRouter(prefix="/auth", tags=["auth"])


def _teacher_kind(user: User) -> tuple[str | None, bool]:
    """School staff and private freelancer must not share one login.

    School membership wins for UI kind. Leftover tutor rows set account_conflict
    but must not route the app into private-tutor screens.
    """
    roles = {m.role.value for m in (user.memberships or [])}
    school_staff = roles & {
        "teacher",
        "assistant",
        "school_admin",
        "school_manager",
        "accountant",
    }
    has_tutor = user.tutor_profile is not None
    if school_staff:
        return "school", bool(has_tutor)
    if has_tutor:
        return "private", False
    return None, False


def _user_out(user: User) -> UserOut:
    teacher_kind, account_conflict = _teacher_kind(user)
    memberships = [
        {
            "organisation_id": m.organisation_id,
            "org_id": m.organisation_id,
            "role": m.role.value,
            "organisation_name": getattr(getattr(m, "organisation", None), "name", None),
            "status": "active",
        }
        for m in (user.memberships or [])
    ]
    from app.services.family import is_child_login

    if is_child_login(user) and not any(m["role"] == "student" for m in memberships):
        memberships.append(
            {
                "organisation_id": 0,
                "org_id": 0,
                "role": "student",
                "organisation_name": "Family",
                "status": "active",
            }
        )
    return UserOut(
        id=user.id,
        email=user.email,
        username=getattr(user, "username", None),
        full_name=user.full_name,
        preferred_language=user.preferred_language,
        phone=getattr(user, "phone", None),
        country_code=getattr(user, "country_code", None),
        avatar_url=account_photo(user.avatar_url, getattr(user.tutor_profile, "photo_url", None)),
        global_role=user.global_role.value,
        memberships=memberships,
        tutor_profile=(
            {
                "id": user.tutor_profile.id,
                "slug": user.tutor_profile.slug,
                "is_verified": user.tutor_profile.is_verified,
                "status": "verified" if user.tutor_profile.is_verified else "pending",
                "specialties": getattr(user.tutor_profile, "specialties", None),
            }
            if user.tutor_profile
            else None
        ),
        teacher_kind=teacher_kind,
        account_conflict=account_conflict,
        account_kind=getattr(user, "account_kind", None),
        active_journeys=[],
        entitlements={},
        has_parent_pin=bool(getattr(user, "parent_pin_hash", None)),
    )


def _tokens_for(user: User) -> TokenResponse:
    extra = {"role": user.global_role.value, "lang": user.preferred_language}
    return TokenResponse(
        access_token=create_token(subject=str(user.id), token_type="access", extra=extra),
        refresh_token=create_token(subject=str(user.id), token_type="refresh", extra=extra),
    )


@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    existing = await db.execute(select(User).where(User.email == payload.email.lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=400,
            detail="This email already has a profile. Use a different email for another account.",
        )

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        preferred_language=payload.preferred_language or "en",
        global_role=GlobalRole.user,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return _tokens_for(user)


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    ident = payload.email.strip().lower()
    lookup = User.email == ident if "@" in ident else func.lower(User.username) == ident
    result = await db.execute(
        select(User)
        .where(lookup)
        .options(
            selectinload(User.memberships).selectinload(Membership.organisation),
            selectinload(User.tutor_profile),
        )
    )
    user = result.scalar_one_or_none()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled")
    return _tokens_for(user)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(payload: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    try:
        data = decode_token(payload.refresh_token)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Invalid refresh token") from exc
    if data.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token type")

    result = await db.execute(select(User).where(User.id == int(data["sub"])))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found")
    return _tokens_for(user)


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> UserOut:
    from app.services.account_identity import ensure_user_identity, entitlement_payload, parse_journeys
    from app.services.assistant_access import assistant_permissions_for

    await ensure_user_identity(db, user)
    out = _user_out(user)
    out.active_journeys = parse_journeys(getattr(user, "active_journeys_json", None))
    out.entitlements = await entitlement_payload(db, user)
    memberships = []
    for row in out.memberships:
        item = dict(row)
        if item.get("role") == "assistant" and item.get("organisation_id"):
            item["assistant_permissions"] = await assistant_permissions_for(db, user, int(item["organisation_id"]))
        memberships.append(item)
    out.memberships = memberships
    return out


@router.post("/onboarding", response_model=UserOut)
async def save_onboarding(
    payload: OnboardingRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    from app.services.account_identity import ACCOUNT_KINDS, dump_journeys, parse_journeys
    from app.services.family import is_child_login

    if is_child_login(user):
        raise HTTPException(status_code=403, detail="A child login cannot change account kind")
    roles = {m.role.value for m in (user.memberships or [])}
    school_staff = roles & {"school_admin", "school_manager", "accountant", "teacher", "assistant"}
    if school_staff or user.tutor_profile is not None:
        raise HTTPException(
            status_code=400,
            detail="This email already has a profile. Use a different email for a parent or learner account.",
        )
    if payload.account_kind not in ACCOUNT_KINDS or payload.account_kind == "child":
        raise HTTPException(status_code=400, detail="Choose parent or adult learner")
    journeys = parse_journeys(None)
    if payload.active_journeys:
        journeys = [j for j in payload.active_journeys if j]
    elif payload.starting_journey:
        journeys = [payload.starting_journey]
    user.account_kind = payload.account_kind
    user.active_journeys_json = dump_journeys(journeys)
    await db.commit()
    await db.refresh(user)
    return await me(user, db)


_pin_attempts: dict[int, list[float]] = {}


def _pin_rate_limited(user_id: int) -> bool:
    import time

    now = time.monotonic()
    recent = [t for t in _pin_attempts.get(user_id, []) if now - t < 900]
    limited = len(recent) >= 5
    _pin_attempts[user_id] = recent
    return limited


@router.post("/parent-pin")
async def set_parent_pin(
    payload: ParentPinRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.family import is_child_login

    if is_child_login(user):
        raise HTTPException(status_code=403, detail="A child login cannot set a parent PIN")
    if not payload.pin.isdigit():
        raise HTTPException(status_code=400, detail="PIN must be 4 digits")
    user.parent_pin_hash = hash_password(payload.pin)
    if not user.account_kind:
        user.account_kind = "parent"
    await db.commit()
    return {"ok": True, "has_parent_pin": True}


@router.post("/parent-pin/verify")
async def verify_parent_pin(
    payload: ParentPinRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if _pin_rate_limited(user.id):
        raise HTTPException(status_code=429, detail="Too many PIN attempts. Try again later.")
    if not user.parent_pin_hash or not payload.pin.isdigit() or not verify_password(payload.pin, user.parent_pin_hash):
        import time

        attempts = _pin_attempts.setdefault(user.id, [])
        attempts.append(time.monotonic())
        raise HTTPException(status_code=403, detail="Incorrect PIN")
    _pin_attempts[user.id] = []
    return {"ok": True}


@router.post("/kids-login")
async def kids_login(payload: KidsLoginRequest, db: AsyncSession = Depends(get_db)) -> dict:
    from app.services.family import is_child_login
    from app.services.kids_mode import match_child_pin, start_kids_request

    email = payload.parent_email.strip().lower()
    parent = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if parent is None or not parent.is_active or is_child_login(parent):
        raise HTTPException(status_code=401, detail="Incorrect PIN")
    child = await match_child_pin(db, parent, payload.pin)
    row, poll_token = await start_kids_request(
        db, parent=parent, child=child, device_label=payload.device_label
    )
    return {
        "request_id": row.id,
        "poll_token": poll_token,
        "status": row.status,
        "child_name": child.full_name,
    }


@router.get("/kids-login/{request_id}")
async def kids_login_status(
    request_id: int,
    poll_token: str = Query(min_length=8, max_length=200),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models import FamilyChild
    from app.services.kids_mode import load_poll_request

    row = await load_poll_request(db, request_id, poll_token)
    if row.status != "approved":
        return {"status": row.status}
    child = await db.get(FamilyChild, row.family_child_id)
    login = await db.get(User, child.user_id) if child and child.user_id else None
    if login is None or not login.is_active:
        raise HTTPException(status_code=403, detail="This child login is turned off")
    tokens = _tokens_for(login)
    return {
        "status": "approved",
        "access_token": tokens.access_token,
        "refresh_token": tokens.refresh_token,
        "token_type": "bearer",
        "child_name": child.full_name if child else "",
    }


@router.get("/kids-requests")
async def list_kids_requests(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    from app.models import FamilyChild, KidsModeRequest
    from app.services.family import is_child_login

    if is_child_login(user):
        raise HTTPException(status_code=403, detail="A child login cannot approve kids mode")
    rows = (
        await db.execute(
            select(KidsModeRequest)
            .where(KidsModeRequest.parent_user_id == user.id, KidsModeRequest.status == "pending")
            .order_by(KidsModeRequest.id.desc())
        )
    ).scalars().all()
    out = []
    for row in rows:
        child = await db.get(FamilyChild, row.family_child_id)
        out.append(
            {
                "id": row.id,
                "child_name": child.full_name if child else "",
                "device_label": row.device_label,
                "status": row.status,
            }
        )
    return out


@router.post("/kids-requests/{request_id}/approve")
async def approve_kids_request(
    request_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from datetime import datetime, timezone

    from app.models import KidsModeRequest
    from app.services.family import is_child_login

    if is_child_login(user):
        raise HTTPException(status_code=403, detail="A child login cannot approve kids mode")
    row = await db.get(KidsModeRequest, request_id)
    if row is None or row.parent_user_id != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    if row.status != "pending":
        raise HTTPException(status_code=409, detail="This request is no longer waiting")
    row.status = "approved"
    row.decided_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True, "status": "approved"}


@router.post("/kids-requests/{request_id}/deny")
async def deny_kids_request(
    request_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from datetime import datetime, timezone

    from app.models import KidsModeRequest
    from app.services.family import is_child_login

    if is_child_login(user):
        raise HTTPException(status_code=403, detail="A child login cannot approve kids mode")
    row = await db.get(KidsModeRequest, request_id)
    if row is None or row.parent_user_id != user.id:
        raise HTTPException(status_code=404, detail="Request not found")
    if row.status != "pending":
        raise HTTPException(status_code=409, detail="This request is no longer waiting")
    row.status = "denied"
    row.decided_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True, "status": "denied"}


_reset_requests: dict[str, list[float]] = {}


def _reset_rate_limited(email: str) -> bool:
    import time

    now = time.monotonic()
    recent = [t for t in _reset_requests.get(email, []) if now - t < 3600]
    limited = len(recent) >= 5
    if not limited:
        recent.append(now)
    _reset_requests[email] = recent
    return limited


@router.post("/forgot-password")
async def forgot_password(payload: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Email a one-time reset link (60 min). The password is not changed until the link is used.
    Always returns ok so the endpoint cannot be used to discover accounts."""
    from app.services.email_catalog import send_template
    from app.services.password_reset import RESET_MINUTES, reset_url

    email = payload.email.lower()
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user and user.is_active and not _reset_rate_limited(email):
        send_template(
            "password_reset",
            user.email,
            name=user.full_name or "",
            email=user.email,
            reset_url=reset_url(user, RESET_MINUTES),
            minutes=str(RESET_MINUTES),
        )
    return {"ok": True, "detail": "If that email exists, a reset link was sent."}


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=2000)
    password: str = Field(min_length=8, max_length=128)


@router.post("/reset-password/check")
async def reset_password_check(payload: dict, db: AsyncSession = Depends(get_db)) -> dict:
    from app.services.password_reset import read_reset_token, token_matches

    try:
        user_id, fp = read_reset_token(str(payload.get("token") or ""))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    user = await db.get(User, user_id)
    if user is None or not user.is_active or not token_matches(user, fp):
        raise HTTPException(status_code=400, detail="This link is invalid or has already been used")
    local, _, domain = user.email.partition("@")
    return {"ok": True, "email_hint": f"{local[:2]}•••@{domain}", "name": user.full_name}


@router.post("/reset-password")
async def reset_password(payload: ResetPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict:
    from app.services.email_catalog import send_template
    from app.services.password_reset import read_reset_token, token_matches

    try:
        user_id, fp = read_reset_token(payload.token)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    user = await db.get(User, user_id)
    if user is None or not user.is_active or not token_matches(user, fp):
        raise HTTPException(status_code=400, detail="This link is invalid or has already been used")
    user.password_hash = hash_password(payload.password)
    await db.commit()
    send_template("password_changed", user.email, name=user.full_name or "", email=user.email)
    return {"ok": True, "email": user.email, "detail": "Password updated — you can sign in now."}
