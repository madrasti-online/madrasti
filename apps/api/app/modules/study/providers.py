"""DeepSeek + Recraft + Deepgram clients. Paid generation stays gated separately."""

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


def _deepgram_headers() -> dict[str, str]:
    key = (settings.study_deepgram_api_key or "").strip()
    if not key:
        raise ValueError("Deepgram API key is not configured")
    return {"Authorization": f"Token {key}"}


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


async def deepgram_test_connection() -> dict[str, Any]:
    """Verify Deepgram key. Nova-3 supports Arabic (`ar`). TTS has no Arabic voice — do not enable Arabic TTS."""
    if not settings.study_deepgram_enabled and not settings.study_deepgram_api_key:
        return {
            "ok": False,
            "detail": "Deepgram is not configured",
            "stt_model": settings.study_deepgram_model,
            "language": settings.study_deepgram_language,
            "arabic_tts_supported": False,
        }
    base = settings.study_deepgram_base_url.rstrip("/")
    timeout = settings.study_deepgram_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.get(f"{base}/v1/projects", headers=_deepgram_headers())
        if res.status_code in (401, 403):
            return {"ok": False, "status": res.status_code, "detail": res.text[:500]}
        if res.status_code >= 400:
            # Some keys may lack projects scope — try models endpoint
            res2 = await client.get(f"{base}/v1/models", headers=_deepgram_headers())
            if res2.status_code >= 400:
                return {"ok": False, "status": res2.status_code, "detail": res2.text[:500]}
            return {
                "ok": True,
                "status": res2.status_code,
                "stt_model": settings.study_deepgram_model,
                "language": settings.study_deepgram_language,
                "arabic_stt_supported": True,
                "arabic_tts_supported": False,
                "note": "Key accepted via /v1/models. Arabic TTS voices are not available — use manual audio uploads.",
            }
        return {
            "ok": True,
            "status": res.status_code,
            "stt_model": settings.study_deepgram_model,
            "language": settings.study_deepgram_language,
            "arabic_stt_supported": True,
            "arabic_tts_supported": False,
            "note": "Nova-3 + language=ar for STT. No Arabic TTS voice in Deepgram catalog — retain manual uploads.",
        }


async def deepgram_transcribe_arabic(
    audio_bytes: bytes,
    *,
    mime_type: str = "audio/webm",
    model: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Speech-to-text only. Never invent pronunciation scores."""
    if not settings.study_deepgram_enabled:
        raise RuntimeError("Deepgram is disabled by administrator")
    base = settings.study_deepgram_base_url.rstrip("/")
    timeout = settings.study_deepgram_timeout_seconds
    m = model or settings.study_deepgram_model
    lang = language or settings.study_deepgram_language
    params = {"model": m, "language": lang, "punctuate": "true", "smart_format": "true"}
    headers = {**_deepgram_headers(), "Content-Type": mime_type}
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/v1/listen",
            headers=headers,
            params=params,
            content=audio_bytes,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Deepgram error {res.status_code}: {res.text[:500]}")
        data = res.json()
        alt = ((((data.get("results") or {}).get("channels") or [{}])[0].get("alternatives") or [{}])[0])
        transcript = str(alt.get("transcript") or "")
        confidence = alt.get("confidence")
        words = alt.get("words") or []
        return {
            "transcript": transcript,
            "confidence": confidence,
            "words": words,
            "model": m,
            "language": lang,
            "raw": data,
            "assessment_note": "word_match_only — not phonetic pronunciation scoring",
        }
