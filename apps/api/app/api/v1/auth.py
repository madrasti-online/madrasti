from fastapi import APIRouter, Depends, HTTPException, status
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
            }
            if user.tutor_profile
            else None
        ),
        teacher_kind=teacher_kind,
        account_conflict=account_conflict,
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
        raise HTTPException(status_code=400, detail="Email already registered")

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
async def me(user: User = Depends(get_current_user)) -> UserOut:
    return _user_out(user)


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
