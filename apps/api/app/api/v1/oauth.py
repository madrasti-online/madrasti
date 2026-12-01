"""Google / Facebook / Apple OAuth login → hub JWT redirect."""

from __future__ import annotations

import secrets
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.security import create_token, hash_password
from app.db.session import get_db
from app.models import GlobalRole, OAuthIdentity, User
from app.services.platform_settings import get_bool, get_raw, public_oauth_providers

router = APIRouter(prefix="/auth/oauth", tags=["oauth"])


def _hub() -> str:
    return settings.hub_public_url.rstrip("/")


def _api() -> str:
    return settings.api_public_url.rstrip("/")


def _tokens_redirect(user: User) -> RedirectResponse:
    extra = {"role": user.global_role.value, "lang": user.preferred_language}
    access = create_token(subject=str(user.id), token_type="access", extra=extra)
    refresh = create_token(subject=str(user.id), token_type="refresh", extra=extra)
    qs = urlencode({"access_token": access, "refresh_token": refresh})
    return RedirectResponse(f"{_hub()}/auth/callback?{qs}", status_code=302)


async def _upsert_oauth_user(
    db: AsyncSession,
    *,
    provider: str,
    subject: str,
    email: str | None,
    full_name: str,
) -> User:
    ident = (
        await db.execute(
            select(OAuthIdentity).where(
                OAuthIdentity.provider == provider,
                OAuthIdentity.subject == subject,
            )
        )
    ).scalar_one_or_none()
    if ident is not None:
        user = (
            await db.execute(
                select(User)
                .where(User.id == ident.user_id)
                .options(selectinload(User.memberships), selectinload(User.tutor_profile))
            )
        ).scalar_one()
        return user

    user = None
    if email:
        user = (
            await db.execute(
                select(User)
                .where(User.email == email.lower())
                .options(selectinload(User.memberships), selectinload(User.tutor_profile))
            )
        ).scalar_one_or_none()

    if user is None:
        placeholder_email = email.lower() if email else f"{provider}_{subject[:24]}@oauth.madrasti.local"
        user = User(
            email=placeholder_email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            full_name=full_name or (email.split("@")[0] if email else provider.title()),
            preferred_language="en",
            global_role=GlobalRole.user,
        )
        db.add(user)
        await db.flush()

    db.add(
        OAuthIdentity(
            user_id=user.id,
            provider=provider,
            subject=subject,
            email=email.lower() if email else None,
        )
    )
    await db.commit()
    result = await db.execute(
        select(User)
        .where(User.id == user.id)
        .options(selectinload(User.memberships), selectinload(User.tutor_profile))
    )
    return result.scalar_one()


@router.get("/providers")
async def oauth_providers(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    return {"providers": await public_oauth_providers(db)}


@router.get("/{provider}/start")
async def oauth_start(provider: str, db: AsyncSession = Depends(get_db)) -> RedirectResponse:
    provider = provider.lower()
    if provider == "google":
        if not await get_bool(db, "google_oauth_enabled"):
            raise HTTPException(status_code=503, detail="Google login disabled")
        client_id = await get_raw(db, "google_client_id")
        if not client_id:
            raise HTTPException(status_code=503, detail="Google not configured")
        params = {
            "client_id": client_id,
            "redirect_uri": f"{_api()}/api/v1/auth/oauth/google/callback",
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "online",
            "prompt": "select_account",
            "state": secrets.token_urlsafe(16),
        }
        return RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}")

    if provider == "facebook":
        if not await get_bool(db, "facebook_oauth_enabled"):
            raise HTTPException(status_code=503, detail="Facebook login disabled")
        app_id = await get_raw(db, "facebook_app_id")
        if not app_id:
            raise HTTPException(status_code=503, detail="Facebook not configured")
        params = {
            "client_id": app_id,
            "redirect_uri": f"{_api()}/api/v1/auth/oauth/facebook/callback",
            "scope": "email,public_profile",
            "state": secrets.token_urlsafe(16),
        }
        return RedirectResponse(f"https://www.facebook.com/v19.0/dialog/oauth?{urlencode(params)}")

    if provider == "apple":
        if not await get_bool(db, "apple_oauth_enabled"):
            raise HTTPException(status_code=503, detail="Apple login disabled")
        client_id = await get_raw(db, "apple_client_id")
        if not client_id:
            raise HTTPException(status_code=503, detail="Apple not configured")
        params = {
            "client_id": client_id,
            "redirect_uri": f"{_api()}/api/v1/auth/oauth/apple/callback",
            "response_type": "code",
            "response_mode": "form_post",
            "scope": "name email",
            "state": secrets.token_urlsafe(16),
        }
        return RedirectResponse(f"https://appleid.apple.com/auth/authorize?{urlencode(params)}")

    raise HTTPException(status_code=404, detail="Unknown provider")


@router.get("/google/callback")
async def google_callback(
    code: str | None = None,
    error: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    if error or not code:
        return RedirectResponse(f"{_hub()}/auth?oauth_error={error or 'missing_code'}")
    client_id = await get_raw(db, "google_client_id")
    client_secret = await get_raw(db, "google_client_secret")
    async with httpx.AsyncClient(timeout=30) as client:
        token_res = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": f"{_api()}/api/v1/auth/oauth/google/callback",
                "grant_type": "authorization_code",
            },
        )
        if token_res.status_code >= 400:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=google_token")
        tokens = token_res.json()
        access = tokens.get("access_token")
        info_res = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {access}"},
        )
        if info_res.status_code >= 400:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=google_profile")
        info = info_res.json()
    user = await _upsert_oauth_user(
        db,
        provider="google",
        subject=str(info["sub"]),
        email=info.get("email"),
        full_name=info.get("name") or info.get("email") or "Google User",
    )
    return _tokens_redirect(user)


@router.get("/facebook/callback")
async def facebook_callback(
    code: str | None = None,
    error: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> RedirectResponse:
    if error or not code:
        return RedirectResponse(f"{_hub()}/auth?oauth_error={error or 'missing_code'}")
    app_id = await get_raw(db, "facebook_app_id")
    app_secret = await get_raw(db, "facebook_app_secret")
    redirect_uri = f"{_api()}/api/v1/auth/oauth/facebook/callback"
    async with httpx.AsyncClient(timeout=30) as client:
        token_res = await client.get(
            "https://graph.facebook.com/v19.0/oauth/access_token",
            params={
                "client_id": app_id,
                "client_secret": app_secret,
                "redirect_uri": redirect_uri,
                "code": code,
            },
        )
        if token_res.status_code >= 400:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=facebook_token")
        access = token_res.json().get("access_token")
        me_res = await client.get(
            "https://graph.facebook.com/me",
            params={"fields": "id,name,email", "access_token": access},
        )
        if me_res.status_code >= 400:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=facebook_profile")
        me = me_res.json()
    user = await _upsert_oauth_user(
        db,
        provider="facebook",
        subject=str(me["id"]),
        email=me.get("email"),
        full_name=me.get("name") or "Facebook User",
    )
    return _tokens_redirect(user)


@router.post("/apple/callback")
async def apple_callback(request: Request, db: AsyncSession = Depends(get_db)) -> RedirectResponse:
    form = await request.form()
    code = form.get("code")
    if not code:
        return RedirectResponse(f"{_hub()}/auth?oauth_error=apple_missing_code")
    client_id = await get_raw(db, "apple_client_id")
    team_id = await get_raw(db, "apple_team_id")
    key_id = await get_raw(db, "apple_key_id")
    private_key = await get_raw(db, "apple_private_key")
    if not all([client_id, team_id, key_id, private_key]):
        return RedirectResponse(f"{_hub()}/auth?oauth_error=apple_not_configured")

    import time

    from jose import jwt as jose_jwt

    now = int(time.time())
    client_secret = jose_jwt.encode(
        {
            "iss": team_id,
            "iat": now,
            "exp": now + 86000,
            "aud": "https://appleid.apple.com",
            "sub": client_id,
        },
        private_key,
        algorithm="ES256",
        headers={"kid": key_id},
    )
    async with httpx.AsyncClient(timeout=30) as client:
        token_res = await client.post(
            "https://appleid.apple.com/auth/token",
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": str(code),
                "grant_type": "authorization_code",
                "redirect_uri": f"{_api()}/api/v1/auth/oauth/apple/callback",
            },
        )
        if token_res.status_code >= 400:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=apple_token")
        tokens = token_res.json()
        id_token = tokens.get("id_token")
        if not id_token:
            return RedirectResponse(f"{_hub()}/auth?oauth_error=apple_id_token")
        # Decode without verify for subject/email (Apple keys rotation — production should verify)
        claims = jose_jwt.get_unverified_claims(id_token)

    user = await _upsert_oauth_user(
        db,
        provider="apple",
        subject=str(claims.get("sub")),
        email=claims.get("email"),
        full_name=str(claims.get("email") or "Apple User").split("@")[0],
    )
    return _tokens_redirect(user)


@router.get("/apple/callback")
async def apple_callback_get(
    code: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> RedirectResponse:
    # Apple usually POSTs; GET is a fallback error path
    return RedirectResponse(f"{_hub()}/auth?oauth_error={error or 'apple_use_post'}")
