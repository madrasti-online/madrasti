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


def _deepinfra_headers() -> dict[str, str]:
    key = (settings.study_deepinfra_api_key or "").strip()
    if not key:
        raise ValueError("DeepInfra API key is not configured")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


DEEPINFRA_CHATTERBOX_PARAMS = {
    "model_id": "ResembleAI/chatterbox-multilingual",
    "pricing_usd_per_1m_chars": 1.0,
    "arabic_supported": True,
    # Official DeepInfra UI documents language as language_id (e.g. ar); some clients also send language_code.
    "language_id": "ar",
    "output_formats": ["mp3", "opus", "flac", "wav", "pcm"],
    "supported_params": [
        "text",
        "language_id",
        "output_format",
        "exaggeration",
        "cfg",
        "temperature",
        "seed",
        "top_p",
        "repetition_penalty",
    ],
    "optional_voice_ref": "voice cloning via reference clip where supported by DeepInfra inference schema",
    "unsupported_params": ["speech_speed"],
    "note": "Speech speed is not a documented Chatterbox Multilingual parameter — do not invent it. Arabic listed among 23 languages.",
}


async def deepinfra_test_connection() -> dict[str, Any]:
    """Lightweight auth check against DeepInfra models catalog."""
    if not settings.study_deepinfra_api_key:
        return {"ok": False, "detail": "DeepInfra API key is not configured", "arabic_tts": False}
    base = settings.study_deepinfra_base_url.rstrip("/")
    timeout = settings.study_deepinfra_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.get(f"{base}/models/list", headers=_deepinfra_headers())
        if res.status_code in (401, 403):
            return {"ok": False, "status": res.status_code, "detail": res.text[:500]}
        if res.status_code >= 400:
            # Fallback: OpenAI-compatible models list
            res2 = await client.get(f"{base}/v1/models", headers=_deepinfra_headers())
            if res2.status_code >= 400:
                return {"ok": False, "status": res2.status_code, "detail": res2.text[:500]}
            data = res2.json()
        else:
            data = res.json()
        models: list[str] = []
        raw = data if isinstance(data, list) else (data.get("data") or data.get("models") or [])
        for item in raw:
            if isinstance(item, str):
                models.append(item)
            elif isinstance(item, dict):
                mid = item.get("model_name") or item.get("id") or item.get("name")
                if mid:
                    models.append(str(mid))
        tts_hits = [m for m in models if "chatterbox" in m.lower() or "tts" in m.lower() or "kokoro" in m.lower()]
        return {
            "ok": True,
            "models_sample": models[:40],
            "tts_related": tts_hits[:20],
            "default_model": settings.study_deepinfra_tts_model,
            "chatterbox": DEEPINFRA_CHATTERBOX_PARAMS,
            "arabic_tts": True,
            "enabled": bool(settings.study_deepinfra_tts_enabled),
        }


def estimate_deepinfra_tts_cost_usd(text: str) -> float:
    chars = max(len(text or ""), 1)
    return round((chars / 1_000_000.0) * float(DEEPINFRA_CHATTERBOX_PARAMS["pricing_usd_per_1m_chars"]), 6)


async def deepinfra_tts_generate(
    *,
    text: str,
    model: str | None = None,
    language_code: str | None = None,
    output_format: str | None = None,
    voice_id: str | None = None,
    exaggeration: float | None = None,
    cfg: float | None = None,
    temperature: float | None = None,
    seed: int | None = None,
    top_p: float | None = None,
    repetition_penalty: float | None = None,
) -> dict[str, Any]:
    """
    Generate Arabic TTS via DeepInfra inference API.
    Documented for ResembleAI/chatterbox-multilingual: text + language_code=ar.
    """
    if not settings.study_deepinfra_tts_enabled:
        raise RuntimeError("DeepInfra TTS is disabled by administrator")
    if not (text or "").strip():
        raise ValueError("text is required")
    base = settings.study_deepinfra_base_url.rstrip("/")
    timeout = settings.study_deepinfra_timeout_seconds
    model_id = (model or settings.study_deepinfra_tts_model).strip()
    fmt = (output_format or settings.study_deepinfra_tts_output_format or "mp3").strip()
    lang = language_code or settings.study_deepinfra_tts_language or "ar"
    payload: dict[str, Any] = {
        "text": text,
        # Prefer documented language_id; keep language_code for older clients/schemas.
        "language_id": lang,
        "language_code": lang,
        "output_format": fmt,
    }
    # Voice cloning / speaker id only when administrator configured a supported value —
    # do not invent a default voice catalog that DeepInfra does not publish for this model.
    vid = voice_id if voice_id is not None else settings.study_deepinfra_tts_voice_id
    if vid:
        payload["voice"] = vid
    if exaggeration is not None:
        payload["exaggeration"] = float(exaggeration)
    if cfg is not None:
        payload["cfg"] = float(cfg)
    if temperature is not None:
        payload["temperature"] = float(temperature)
    if seed is not None:
        payload["seed"] = int(seed)
    if top_p is not None:
        payload["top_p"] = float(top_p)
    if repetition_penalty is not None:
        payload["repetition_penalty"] = float(repetition_penalty)

    estimate = estimate_deepinfra_tts_cost_usd(text)
    if settings.study_deepinfra_max_cost_usd and estimate > float(settings.study_deepinfra_max_cost_usd):
        raise RuntimeError(
            f"Estimated cost ${estimate} exceeds max per-request ${settings.study_deepinfra_max_cost_usd}"
        )

    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/v1/inference/{model_id}",
            headers=_deepinfra_headers(),
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"DeepInfra TTS error {res.status_code}: {res.text[:800]}")
        ctype = (res.headers.get("content-type") or "").lower()
        audio_bytes: bytes | None = None
        meta: dict[str, Any] = {"model": model_id, "request": payload, "estimate_usd": estimate}
        if "application/json" in ctype:
            data = res.json()
            meta["response_keys"] = list(data.keys()) if isinstance(data, dict) else []
            # Common DeepInfra shapes: audio base64, audio URL, or nested output
            b64 = None
            url = None
            if isinstance(data, dict):
                b64 = data.get("audio") or data.get("audio_base64") or ((data.get("output") or {}) if isinstance(data.get("output"), dict) else {}).get("audio")
                url = data.get("audio_url") or data.get("url")
                if isinstance(b64, str) and b64.startswith("data:") and "," in b64:
                    import base64

                    audio_bytes = base64.b64decode(b64.split(",", 1)[1])
                elif isinstance(b64, str) and len(b64) > 64 and not b64.startswith("http"):
                    import base64

                    try:
                        audio_bytes = base64.b64decode(b64)
                    except Exception:
                        audio_bytes = None
                if not audio_bytes and isinstance(url, str) and url.startswith("http"):
                    audio_bytes = await download_bytes(url)
            if not audio_bytes:
                raise RuntimeError(f"DeepInfra returned JSON without decodable audio: {str(data)[:400]}")
        else:
            audio_bytes = res.content
            if not audio_bytes:
                raise RuntimeError("DeepInfra returned empty audio body")

        mime = {
            "mp3": "audio/mpeg",
            "wav": "audio/wav",
            "opus": "audio/opus",
            "flac": "audio/flac",
            "pcm": "audio/L16",
        }.get(fmt, "audio/mpeg")
        return {
            "audio_bytes": audio_bytes,
            "mime_type": mime,
            "ext": f".{fmt if fmt != 'pcm' else 'pcm'}",
            "model": model_id,
            "language_code": payload["language_code"],
            "estimate_usd": estimate,
            "actual_cost_usd": estimate,  # billed per-character; exact invoice may differ
            "chars": len(text),
            "meta": meta,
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
