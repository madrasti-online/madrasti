import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.deps import get_current_user
from app.core.security import create_token, decode_token, hash_password, verify_password
from app.db.session import get_db
from app.models import GlobalRole, Membership, User
from app.schemas.auth import (
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
)
from app.services.email import send_email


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
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        preferred_language=user.preferred_language,
        phone=getattr(user, "phone", None),
        country_code=getattr(user, "country_code", None),
        avatar_url=getattr(user, "avatar_url", None),
        global_role=user.global_role.value,
        memberships=[
            {
                "organisation_id": m.organisation_id,
                "role": m.role.value,
                "organisation_name": getattr(getattr(m, "organisation", None), "name", None),
                "status": "active",
            }
            for m in (user.memberships or [])
        ],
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
    result = await db.execute(
        select(User)
        .where(User.email == payload.email.lower())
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


@router.post("/forgot-password")
async def forgot_password(payload: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict:
    """Issue a temporary password and email it (soft-launch). Always returns ok to avoid email probing."""
    result = await db.execute(select(User).where(User.email == payload.email.lower()))
    user = result.scalar_one_or_none()
    if user and user.is_active:
        temp = f"Reset-{secrets.token_urlsafe(6)}"
        user.password_hash = hash_password(temp)
        await db.commit()
        send_email(
            to=user.email,
            subject="Madrasti password reset",
            body=(
                f"Assalamu alaikum {user.full_name},\n\n"
                f"Your temporary password is:\n\n{temp}\n\n"
                "Sign in and change it from your account settings when you can.\n\n"
                "— Madrasti"
            ),
        )
    return {"ok": True, "detail": "If that email exists, a reset message was sent."}
