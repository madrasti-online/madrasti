"""Quran Foundation Content API v4 client (server-side only).

Auth follows:
https://api-docs.quran.foundation/docs/quickstart/manual-authentication/
https://api-docs.quran.foundation/docs/quickstart/first-api-call/
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urljoin

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.quran.crypto import redact_text
from app.modules.quran import settings_service as qsettings

log = logging.getLogger("quran.qf_client")

# New Backend/server apps use granular scopes. Do NOT request legacy scope=content
# (returns invalid_scope for apps that hold granular permissions).
CONTENT_SCOPES = (
    "content.quran.read content.audio.read content.metadata.read content.sync.read"
)
# Separate grant: a client without translation permission can still use the player.
TRANSLATION_SCOPE = "content.translations.read"

USER_AGENT = "Madrasti/1.0"

ENV_HOSTS = {
    "production": {
        "oauth": "https://oauth2.quran.foundation",
        "gateway": "https://apis.quran.foundation",
        "content_base": "https://apis.quran.foundation/content/api/v4",
        "content_prefix": "https://apis.quran.foundation/content",
    },
    "prelive": {
        "oauth": "https://prelive-oauth2.quran.foundation",
        "gateway": "https://apis-prelive.quran.foundation",
        "content_base": "https://apis-prelive.quran.foundation/content/api/v4",
        "content_prefix": "https://apis-prelive.quran.foundation/content",
    },
}


@dataclass
class TokenCache:
    access_token: str | None = None
    expires_at: float = 0.0
    granted_scope: str = ""
    token_type: str = ""


_token_cache: dict[tuple[str, str], TokenCache] = {}


class QFClientError(Exception):
    def __init__(
        self,
        message: str,
        *,
        http_status: int | None = None,
        error_type: str | None = None,
        retryable: bool = False,
    ):
        super().__init__(redact_text(message))
        self.http_status = http_status
        self.error_type = error_type
        self.retryable = retryable


def hosts_for(environment: str) -> dict[str, str]:
    env = (environment or "production").strip().lower()
    if env not in ENV_HOSTS:
        raise QFClientError(f"Unknown Quran API environment: {environment}")
    return ENV_HOSTS[env]


def _default_headers(*, extra: dict[str, str] | None = None) -> dict[str, str]:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if extra:
        headers.update(extra)
    return headers


async def _load_creds(db: AsyncSession) -> tuple[str, str, str]:
    cfg = await qsettings.get_config(db)
    env = cfg["environment"]
    client_id = (cfg.get("client_id") or "").strip()
    secret = (cfg.get("client_secret") or "").strip()
    if not client_id or not secret:
        raise QFClientError("Quran Foundation Client ID/Secret not configured", http_status=400)
    return env, client_id, secret


def token_meta(environment: str | None = None) -> dict[str, Any]:
    """Safe token metadata for diagnostics — never includes the access token."""
    if environment:
        cache = _token_cache.get((environment, CONTENT_SCOPES))
        if not cache or not cache.access_token:
            return {"cached": False}
        return {
            "cached": True,
            "granted_scope": cache.granted_scope,
            "token_type": cache.token_type,
            "expires_in_approx": max(0, int(cache.expires_at - time.time())),
        }
    return {
        env: token_meta(env)
        for env, scopes in list(_token_cache) if scopes == CONTENT_SCOPES
    }


async def fetch_access_token(
    db: AsyncSession,
    *,
    force: bool = False,
    scopes: str = CONTENT_SCOPES,
) -> str:
    """OAuth2 Client Credentials — HTTP Basic only, granular Content scopes."""
    env, client_id, secret = await _load_creds(db)
    cache = _token_cache.setdefault((env, scopes), TokenCache())
    now = time.time()
    if not force and cache.access_token and cache.expires_at - 60 > now:
        return cache.access_token

    hosts = hosts_for(env)
    url = f"{hosts['oauth']}/oauth2/token"

    async with httpx.AsyncClient(timeout=30.0, headers=_default_headers()) as client:
        # Documented flow: HTTP Basic + form body grant_type + scope
        res = await client.post(
            url,
            data={"grant_type": "client_credentials", "scope": scopes},
            auth=(client_id, secret),
            headers=_default_headers(
                extra={"Content-Type": "application/x-www-form-urlencoded"}
            ),
        )

    if res.status_code >= 400:
        body = redact_text(res.text[:400])
        hint = ""
        if res.status_code in (400, 401):
            hint = (
                " Check: (1) full Production Client Secret pasted (not truncated), "
                "(2) Backend/server app with Client Credentials grant, "
                f"(3) environment matches credentials (currently {env}), "
                "(4) request only granular Content scopes — never legacy scope=content."
            )
        raise QFClientError(
            f"OAuth token request failed: HTTP {res.status_code}: {body}.{hint}",
            http_status=res.status_code,
            error_type="auth_failed",
        )

    data = res.json()
    token = data.get("access_token")
    if not token:
        raise QFClientError("OAuth response missing access_token", http_status=res.status_code)
    expires_in = int(data.get("expires_in") or 3600)
    granted = str(data.get("scope") or "").strip()
    cache.access_token = token
    cache.expires_at = now + expires_in
    cache.granted_scope = granted
    cache.token_type = str(data.get("token_type") or "bearer")
    # Never log token or secret
    log.info(
        "Quran Foundation access token obtained (env=%s expires_in=%s granted_scope=%s)",
        env,
        expires_in,
        granted or "(empty)",
    )
    return token


async def request(
    db: AsyncSession,
    method: str,
    path: str,
    *,
    params: dict[str, Any] | None = None,
    absolute_url: str | None = None,
    timeout: float = 30.0,
    max_retries: int = 3,
    scopes: str = CONTENT_SCOPES,
) -> tuple[int, Any]:
    """Authenticated Content API request. path is relative to /content/api/v4 or absolute under content prefix."""
    env, client_id, _secret = await _load_creds(db)
    hosts = hosts_for(env)

    if absolute_url:
        url = absolute_url
    elif path.startswith("http://") or path.startswith("https://"):
        url = path
    elif path.startswith("/api/v4/") or path.startswith("/content/"):
        if path.startswith("/content/"):
            url = urljoin(hosts["gateway"] + "/", path.lstrip("/"))
        else:
            url = hosts["content_prefix"] + path
    else:
        url = hosts["content_base"].rstrip("/") + "/" + path.lstrip("/")

    attempt = 0
    last_exc: Exception | None = None
    while attempt < max_retries:
        attempt += 1
        token = await fetch_access_token(db, scopes=scopes, force=(attempt > 1 and isinstance(last_exc, QFClientError)))
        headers = _default_headers(
            extra={
                "x-auth-token": token,
                "x-client-id": client_id,
            }
        )
        try:
            async with httpx.AsyncClient(timeout=timeout, headers={"User-Agent": USER_AGENT}) as client:
                res = await client.request(method, url, params=params, headers=headers)
        except httpx.TimeoutException:
            last_exc = QFClientError("Request timed out", http_status=504, error_type="timeout", retryable=True)
            await asyncio.sleep(min(2 ** attempt, 8) + (0.1 * attempt))
            continue
        except httpx.HTTPError as exc:
            last_exc = QFClientError(redact_text(str(exc)), error_type="network", retryable=True)
            await asyncio.sleep(min(2 ** attempt, 8))
            continue

        if res.status_code == 401 and attempt < max_retries:
            _token_cache.pop((env, scopes), None)
            last_exc = QFClientError("Unauthorized — renewing token", http_status=401, retryable=True)
            continue

        if res.status_code == 429:
            retry_after = float(res.headers.get("Retry-After") or min(2 ** attempt, 30))
            last_exc = QFClientError(
                "Rate limit exceeded",
                http_status=429,
                error_type="rate_limit_exceeded",
                retryable=True,
            )
            await asyncio.sleep(retry_after)
            continue

        if res.status_code >= 500 and attempt < max_retries:
            last_exc = QFClientError(
                f"Upstream error HTTP {res.status_code}",
                http_status=res.status_code,
                retryable=True,
            )
            await asyncio.sleep(min(2 ** attempt, 8))
            continue

        if res.status_code >= 400:
            raise QFClientError(
                redact_text(res.text[:400]),
                http_status=res.status_code,
                error_type="api_error",
            )

        if not res.content:
            return res.status_code, None
        try:
            return res.status_code, res.json()
        except Exception:
            return res.status_code, {"raw": redact_text(res.text[:200])}

    if last_exc:
        raise last_exc
    raise QFClientError("Request failed after retries")


async def get_json(db: AsyncSession, path: str, **kwargs: Any) -> Any:
    _status, data = await request(db, "GET", path, **kwargs)
    return data


def clear_token_cache(environment: str | None = None) -> None:
    if environment:
        for key in list(_token_cache):
            if key[0] == environment:
                _token_cache.pop(key)
    else:
        _token_cache.clear()
