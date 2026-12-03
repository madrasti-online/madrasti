"""DeepSeek + Recraft clients. Paid generation stays gated separately."""

from __future__ import annotations

import json
from typing import Any

import httpx

from app.core.config import settings


def _deepseek_headers() -> dict[str, str]:
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        raise ValueError("DeepSeek API key is not configured")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def _recraft_headers() -> dict[str, str]:
    key = (settings.study_recraft_api_key or "").strip()
    if not key:
        raise ValueError("Recraft API key is not configured")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


async def deepseek_test_connection() -> dict[str, Any]:
    """List models — verifies key without lesson generation spend."""
    base = settings.study_deepseek_base_url.rstrip("/")
    timeout = settings.study_deepseek_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.get(f"{base}/models", headers=_deepseek_headers())
        if res.status_code >= 400:
            return {"ok": False, "status": res.status_code, "detail": res.text[:500]}
        data = res.json()
        models = []
        for item in data.get("data") or []:
            mid = item.get("id")
            if mid:
                models.append(mid)
        return {"ok": True, "models": models, "configured_model": settings.study_deepseek_model}


async def deepseek_chat_json(
    *,
    system: str,
    user: str,
    model: str | None = None,
) -> dict[str, Any]:
    """Chat completion with JSON object response format. Caller must enforce paid gate."""
    base = settings.study_deepseek_base_url.rstrip("/")
    timeout = settings.study_deepseek_timeout_seconds
    payload = {
        "model": model or settings.study_deepseek_model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "response_format": {"type": "json_object"},
        "thinking": {"type": "disabled"},
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/chat/completions",
            headers=_deepseek_headers(),
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"DeepSeek error {res.status_code}: {res.text[:500]}")
        body = res.json()
        content = (((body.get("choices") or [{}])[0].get("message") or {}).get("content")) or ""
        usage = body.get("usage") or {}
        try:
            parsed = json.loads(content)
        except json.JSONDecodeError as e:
            raise RuntimeError(f"DeepSeek returned non-JSON content: {e}") from e
        return {
            "content": parsed,
            "raw": content,
            "usage": usage,
            "model": payload["model"],
        }


async def recraft_test_connection() -> dict[str, Any]:
    """
    Verify Recraft key with a lightweight authenticated request.
    Uses styles list when available; otherwise reports key present + base URL reachability.
    """
    base = settings.study_recraft_base_url.rstrip("/")
    timeout = settings.study_recraft_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        # Styles endpoint is a low-cost auth check when supported.
        res = await client.get(f"{base}/styles", headers=_recraft_headers())
        if res.status_code in (200, 404):
            # 404 still means auth may have passed depending on API; treat 401/403 as fail
            if res.status_code == 401 or res.status_code == 403:
                return {"ok": False, "status": res.status_code, "detail": res.text[:500]}
            return {
                "ok": True,
                "status": res.status_code,
                "configured_model": settings.study_recraft_model,
                "note": "Authenticated to Recraft API",
            }
        if res.status_code in (401, 403):
            return {"ok": False, "status": res.status_code, "detail": res.text[:500]}
        # Some accounts may not expose /styles — try users/me or accept key format check
        return {
            "ok": res.status_code < 500,
            "status": res.status_code,
            "detail": res.text[:300],
            "configured_model": settings.study_recraft_model,
        }


async def recraft_generate_image(
    *,
    prompt: str,
    model: str | None = None,
    size: str | None = None,
    n: int = 1,
    style_id: str | None = None,
    style_match: str | None = None,
    random_seed: int | None = None,
    image_format: str = "png",
) -> dict[str, Any]:
    """Generate image; caller downloads and persists bytes. Enforce paid gate outside."""
    base = settings.study_recraft_base_url.rstrip("/")
    timeout = settings.study_recraft_timeout_seconds
    payload: dict[str, Any] = {
        "prompt": prompt,
        "model": model or settings.study_recraft_model,
        "n": max(1, min(int(n or 1), 4)),
        "response_format": "url",
        "image_format": image_format,
    }
    if size:
        payload["size"] = size
    if style_id:
        payload["style_id"] = style_id
    if style_match:
        payload["style_match"] = style_match
    if random_seed is not None:
        payload["random_seed"] = int(random_seed)
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/images/generations",
            headers=_recraft_headers(),
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Recraft error {res.status_code}: {res.text[:500]}")
        data = res.json()
        return data


async def download_bytes(url: str) -> bytes:
    async with httpx.AsyncClient(timeout=120) as client:
        res = await client.get(url)
        res.raise_for_status()
        return res.content
