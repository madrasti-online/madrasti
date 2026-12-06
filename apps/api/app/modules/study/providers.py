"""DeepSeek + Grok (xAI) + Recraft + Deepgram + DeepInfra + ElevenLabs clients. Paid generation stays gated separately."""

from __future__ import annotations

import base64
import json
import os
from typing import Any

import httpx

from app.core.config import settings


def _deepseek_headers() -> dict[str, str]:
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        raise ValueError("DeepSeek API key is not configured")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def xai_api_key() -> str:
    """Prefer STUDY_XAI_API_KEY, then process XAI_API_KEY (xAI console default)."""
    return (
        getattr(settings, "study_xai_api_key", None)
        or os.environ.get("STUDY_XAI_API_KEY")
        or os.environ.get("XAI_API_KEY")
        or ""
    ).strip()


def _xai_headers() -> dict[str, str]:
    key = xai_api_key()
    if not key:
        raise ValueError("xAI / Grok API key is not configured (STUDY_XAI_API_KEY or XAI_API_KEY)")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def _recraft_headers() -> dict[str, str]:
    key = (settings.study_recraft_api_key or "").strip()
    if not key:
        raise ValueError("Recraft API key is not configured")
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


def active_image_provider() -> str:
    pref = (getattr(settings, "study_image_provider", None) or "grok").strip().lower()
    has_grok = bool(xai_api_key())
    has_recraft = bool((settings.study_recraft_api_key or "").strip())
    if pref == "grok" and has_grok:
        return "grok"
    if pref == "recraft" and has_recraft:
        return "recraft"
    if has_grok:
        return "grok"
    if has_recraft:
        return "recraft"
    return pref or "grok"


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


async def grok_test_connection() -> dict[str, Any]:
    """Lightweight auth check against xAI API."""
    if not xai_api_key():
        return {
            "ok": False,
            "detail": "STUDY_XAI_API_KEY / XAI_API_KEY not configured",
            "provider": "grok",
        }
    base = str(getattr(settings, "study_xai_base_url", None) or "https://api.x.ai/v1").rstrip("/")
    timeout = int(getattr(settings, "study_xai_timeout_seconds", None) or 120)
    model = getattr(settings, "study_xai_image_model", None) or "grok-imagine-image-2.0"
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.get(f"{base}/models", headers=_xai_headers())
        if res.status_code in (401, 403):
            return {"ok": False, "status": res.status_code, "detail": res.text[:500], "provider": "grok"}
        if res.status_code >= 400:
            return {
                "ok": False,
                "status": res.status_code,
                "detail": res.text[:500],
                "provider": "grok",
                "configured_model": model,
            }
        return {
            "ok": True,
            "status": res.status_code,
            "provider": "grok",
            "configured_model": model,
            "note": "Authenticated to xAI API (Grok images)",
        }


async def grok_generate_image(
    *,
    prompt: str,
    model: str | None = None,
    n: int = 1,
    response_format: str = "b64_json",
    aspect_ratio: str | None = None,
    quality: str | None = None,
) -> dict[str, Any]:
    """xAI Grok image generations. Returns OpenAI-compatible {data:[{url|b64_json}]}."""
    base = str(getattr(settings, "study_xai_base_url", None) or "https://api.x.ai/v1").rstrip("/")
    timeout = int(getattr(settings, "study_xai_timeout_seconds", None) or 120)
    default_model = getattr(settings, "study_xai_image_model", None) or "grok-imagine-image-2.0"
    payload: dict[str, Any] = {
        "model": model or default_model,
        "prompt": prompt,
        "n": max(1, min(int(n or 1), 10)),
        "response_format": response_format if response_format in ("url", "b64_json") else "b64_json",
    }
    if aspect_ratio:
        payload["aspect_ratio"] = aspect_ratio
    q = (quality or getattr(settings, "study_xai_image_quality", None) or "").strip()
    if q in ("low", "medium", "auto"):
        payload["quality"] = q
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/images/generations",
            headers=_xai_headers(),
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"Grok/xAI image error {res.status_code}: {res.text[:500]}")
        return res.json()


def educational_illustration_prompt(brief_ar: str, *, aspect_ratio: str = "4:3") -> str:
    """Wrap Arabic briefs into English educational illustration prompts (no on-image text)."""
    brief = (brief_ar or "").strip()
    return (
        "Children's educational illustration for an Arabic primary school lesson. "
        "Clean, colorful, friendly storybook style. Soft lighting. Single clear subject. "
        "Neutral background. No text, letters, numbers, watermarks, logos, or captions in the image. "
        f"Aspect composition {aspect_ratio}. Scene brief (Arabic): {brief}"
    )


async def generate_study_image(
    *,
    prompt: str,
    n: int = 1,
    provider: str | None = None,
    aspect_ratio: str | None = None,
) -> dict[str, Any]:
    """Preferred image entrypoint: Grok first (default), Recraft fallback if chosen/configured."""
    use = (provider or active_image_provider()).strip().lower()
    if use == "grok":
        data = await grok_generate_image(
            prompt=prompt,
            n=n,
            response_format="b64_json",
            aspect_ratio=aspect_ratio,
        )
        data["_provider"] = "grok"
        data["_model"] = getattr(settings, "study_xai_image_model", None) or "grok-imagine-image-2.0"
        return data
    if use == "recraft":
        data = await recraft_generate_image(prompt=prompt, n=n)
        data["_provider"] = "recraft"
        data["_model"] = settings.study_recraft_model
        return data
    raise ValueError(f"Unknown image provider: {use}")


async def extract_image_bytes(data: dict[str, Any]) -> bytes:
    """Pull first image bytes from Grok/Recraft-style response."""
    items = data.get("data") or data.get("images") or []
    if not items:
        raise RuntimeError("Image provider returned no images")
    first = items[0] if isinstance(items[0], dict) else {}
    if first.get("b64_json"):
        return base64.b64decode(first["b64_json"])
    url = first.get("url")
    if url:
        return await download_bytes(str(url))
    raise RuntimeError("Image missing url/b64_json")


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
    # Request word-level timestamps for narration highlighting (not phonetic scoring).
    params = {
        "model": m,
        "language": lang,
        "punctuate": "true",
        "smart_format": "true",
        "utterances": "false",
    }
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
        # Duration from metadata when available
        duration = ((data.get("metadata") or {}).get("duration"))
        return {
            "transcript": transcript,
            "confidence": confidence,
            "words": words,
            "duration": duration,
            "model": m,
            "language": lang,
            "raw": data,
            "assessment_note": "word_match_only — not phonetic pronunciation scoring",
        }


# --- ElevenLabs TTS ------------------------------------------------------------

ELEVENLABS_MODELS = {
    "eleven_multilingual_v2": {
        "label": "Multilingual v2 (recommended Arabic)",
        "price_usd_per_1k_chars": 0.08,
        "arabic": True,
    },
    "eleven_v3": {
        "label": "Eleven v3",
        "price_usd_per_1k_chars": 0.08,
        "arabic": True,
    },
    "eleven_turbo_v2_5": {
        "label": "Turbo v2.5 (faster / half credit)",
        "price_usd_per_1k_chars": 0.04,
        "arabic": True,
    },
    "eleven_flash_v2_5": {
        "label": "Flash v2.5 (fastest / half credit)",
        "price_usd_per_1k_chars": 0.04,
        "arabic": True,
    },
}

ELEVENLABS_PREVIEW_TEXT_AR = "مَرْحَبًا، هَذَا اخْتِبَارٌ لِصَوْتِ مُعَلِّمِ مَدْرَسَتِي بِاللُّغَةِ الْعَرَبِيَّةِ الْفُصْحَى."


def _elevenlabs_headers() -> dict[str, str]:
    key = (settings.study_elevenlabs_api_key or "").strip()
    if not key:
        raise ValueError("ElevenLabs API key is not configured")
    return {"xi-api-key": key, "Content-Type": "application/json", "Accept": "application/json"}


def estimate_elevenlabs_tts_cost_usd(text: str, model: str | None = None) -> float:
    mid = (model or settings.study_elevenlabs_tts_model or "eleven_multilingual_v2").strip()
    rate = float((ELEVENLABS_MODELS.get(mid) or {}).get("price_usd_per_1k_chars") or 0.08)
    chars = max(len(text or ""), 0)
    return round((chars / 1000.0) * rate, 6)


async def elevenlabs_test_connection() -> dict[str, Any]:
    """Auth check via /v1/voices (works with TTS-scoped keys). /v1/user is optional."""
    if not settings.study_elevenlabs_api_key:
        return {"ok": False, "detail": "ElevenLabs API key is not configured", "arabic_tts": False}
    base = settings.study_elevenlabs_base_url.rstrip("/")
    timeout = settings.study_elevenlabs_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        # Prefer voices — API keys often lack user_read but can still list voices / do TTS.
        res = await client.get(f"{base}/v1/voices", headers=_elevenlabs_headers())
        if res.status_code >= 400:
            detail = res.text[:500]
            try:
                payload = res.json()
                msg = (((payload.get("detail") or {}) if isinstance(payload, dict) else {}) or {})
                if isinstance(msg, dict) and msg.get("message"):
                    detail = str(msg.get("message"))
            except Exception:
                pass
            return {"ok": False, "status": res.status_code, "detail": detail}

        data = res.json() if res.content else {}
        raw = data.get("voices") if isinstance(data, dict) else None
        voice_count = len(raw) if isinstance(raw, list) else 0

        tier = character_count = character_limit = None
        user_read_ok = False
        user_res = await client.get(f"{base}/v1/user", headers=_elevenlabs_headers())
        if user_res.status_code < 400:
            user_read_ok = True
            udata = user_res.json() if user_res.content else {}
            sub = udata.get("subscription") if isinstance(udata, dict) else {}
            if isinstance(sub, dict):
                tier = sub.get("tier")
                character_count = sub.get("character_count")
                character_limit = sub.get("character_limit")

        voice_id = (settings.study_elevenlabs_tts_voice_id or "").strip()
        voice_ok = bool(voice_id) and voice_id != "admin@madrasti.online" and "@" not in voice_id
        return {
            "ok": True,
            "voices_reachable": True,
            "voice_count": voice_count,
            "user_read_ok": user_read_ok,
            "tier": tier,
            "character_count": character_count,
            "character_limit": character_limit,
            "default_model": settings.study_elevenlabs_tts_model,
            "voice_id": settings.study_elevenlabs_tts_voice_id,
            "voice_id_looks_valid": voice_ok,
            "voice_hint": None
            if voice_ok
            else "اختر Voice ID من قائمة الأصوات (ليس البريد الإلكتروني).",
            "enabled": bool(settings.study_elevenlabs_tts_enabled),
            "arabic_tts": True,
            "models": ELEVENLABS_MODELS,
        }


async def elevenlabs_resolve_voice(voice_id: str) -> dict[str, Any] | None:
    """Resolve voice name for an ID from account voices, then shared library. No guessing."""
    vid = (voice_id or "").strip()
    if not vid:
        return None
    if not settings.study_elevenlabs_api_key:
        raise ValueError("ElevenLabs API key is not configured")
    base = settings.study_elevenlabs_base_url.rstrip("/")
    timeout = settings.study_elevenlabs_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        # 1) Account library
        res = await client.get(f"{base}/v1/voices/{vid}", headers=_elevenlabs_headers())
        if res.status_code < 400:
            data = res.json() if res.content else {}
            if isinstance(data, dict) and data.get("voice_id"):
                labels = data.get("labels") if isinstance(data.get("labels"), dict) else {}
                return {
                    "voice_id": data.get("voice_id"),
                    "name": data.get("name"),
                    "category": data.get("category"),
                    "description": data.get("description"),
                    "preview_url": data.get("preview_url"),
                    "labels": labels,
                    "language": labels.get("language") or labels.get("accent"),
                    "accent": labels.get("accent"),
                    "source": "account",
                }
        # 2) Shared voice library search by exact voice_id
        shared = await client.get(
            f"{base}/v1/shared-voices",
            headers=_elevenlabs_headers(),
            params={"search": vid, "page_size": 20},
        )
        if shared.status_code < 400:
            payload = shared.json() if shared.content else {}
            rows = payload.get("voices") if isinstance(payload, dict) else None
            if isinstance(rows, list):
                for v in rows:
                    if not isinstance(v, dict):
                        continue
                    if str(v.get("voice_id") or "") == vid:
                        return {
                            "voice_id": v.get("voice_id"),
                            "name": v.get("name"),
                            "category": v.get("category"),
                            "description": v.get("description"),
                            "preview_url": v.get("preview_url"),
                            "labels": {
                                "language": v.get("language"),
                                "accent": v.get("accent"),
                                "gender": v.get("gender"),
                            },
                            "language": v.get("language"),
                            "accent": v.get("accent"),
                            "public_owner_id": v.get("public_owner_id"),
                            "source": "shared",
                        }
    return None


async def elevenlabs_list_voices() -> dict[str, Any]:
    """List voices available to this API key (premade + library where plan allows)."""
    if not settings.study_elevenlabs_api_key:
        raise ValueError("ElevenLabs API key is not configured")
    base = settings.study_elevenlabs_base_url.rstrip("/")
    timeout = settings.study_elevenlabs_timeout_seconds
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.get(f"{base}/v1/voices", headers=_elevenlabs_headers())
        if res.status_code >= 400:
            raise RuntimeError(f"ElevenLabs voices error {res.status_code}: {res.text[:500]}")
        data = res.json() if res.content else {}
        raw = data.get("voices") if isinstance(data, dict) else None
        if not isinstance(raw, list):
            raw = []
        voices: list[dict[str, Any]] = []
        for v in raw:
            if not isinstance(v, dict):
                continue
            labels = v.get("labels") if isinstance(v.get("labels"), dict) else {}
            voices.append(
                {
                    "voice_id": v.get("voice_id"),
                    "name": v.get("name"),
                    "category": v.get("category"),
                    "description": v.get("description"),
                    "preview_url": v.get("preview_url"),
                    "labels": labels,
                    "language": labels.get("language") or labels.get("accent"),
                    "accent": labels.get("accent"),
                    "gender": labels.get("gender"),
                    "age": labels.get("age"),
                    "use_case": labels.get("use case") or labels.get("use_case"),
                }
            )
        # Prefer Arabic-labelled voices first for the admin picker
        def _ar_rank(item: dict[str, Any]) -> tuple[int, str]:
            blob = " ".join(
                str(item.get(k) or "") for k in ("language", "accent", "description", "name", "labels")
            ).lower()
            is_ar = 0 if ("arab" in blob or "arabic" in blob or "سعود" in blob or "خليج" in blob) else 1
            return (is_ar, str(item.get("name") or "").lower())

        voices.sort(key=_ar_rank)

        selected_id = (settings.study_elevenlabs_tts_voice_id or "").strip()
        selected_name = (settings.study_elevenlabs_tts_voice_name or "").strip() or None
        if selected_id:
            in_list = next((v for v in voices if str(v.get("voice_id")) == selected_id), None)
            if in_list and in_list.get("name"):
                selected_name = str(in_list.get("name"))
            else:
                resolved = await elevenlabs_resolve_voice(selected_id)
                if resolved:
                    selected_name = str(resolved.get("name") or selected_name or selected_id)
                    if not in_list:
                        voices.insert(
                            0,
                            {
                                "voice_id": resolved.get("voice_id"),
                                "name": resolved.get("name"),
                                "category": resolved.get("category") or "selected",
                                "description": resolved.get("description"),
                                "preview_url": resolved.get("preview_url"),
                                "labels": resolved.get("labels") or {},
                                "language": resolved.get("language"),
                                "accent": resolved.get("accent"),
                                "source": resolved.get("source"),
                            },
                        )

        tier: str | None = None
        user_res = await client.get(f"{base}/v1/user", headers=_elevenlabs_headers())
        if user_res.status_code < 400:
            udata = user_res.json() if user_res.content else {}
            sub = udata.get("subscription") if isinstance(udata, dict) else {}
            if isinstance(sub, dict):
                tier = str(sub.get("tier") or "") or None
        # Only warn on confirmed free tier — never assume free when tier is unknown/paid.
        tier_l = (tier or "").strip().lower()
        note = None
        if tier_l in {"free", "free_tier"}:
            note = "خطة ElevenLabs المجانية قد تمنع أصوات Voice Library عبر الـ API."

        return {
            "ok": True,
            "count": len(voices),
            "voices": voices,
            "selected_voice_id": selected_id or None,
            "selected_voice_name": selected_name,
            "tier": tier,
            "note": note,
        }


async def elevenlabs_tts_generate(
    *,
    text: str,
    voice_id: str | None = None,
    model: str | None = None,
    output_format: str | None = None,
    require_enabled: bool = True,
) -> dict[str, Any]:
    """Generate speech via ElevenLabs TTS. Admin preview may set require_enabled=False."""
    if require_enabled and not settings.study_elevenlabs_tts_enabled:
        raise RuntimeError("ElevenLabs TTS is disabled by administrator")
    if not (text or "").strip():
        raise ValueError("text is required")
    vid = (voice_id or settings.study_elevenlabs_tts_voice_id or "").strip()
    if not vid:
        raise ValueError("ElevenLabs voice_id is required — select a voice in admin settings")
    model_id = (model or settings.study_elevenlabs_tts_model or "eleven_multilingual_v2").strip()
    fmt = (output_format or settings.study_elevenlabs_tts_output_format or "mp3_44100_128").strip()
    base = settings.study_elevenlabs_base_url.rstrip("/")
    timeout = settings.study_elevenlabs_timeout_seconds
    estimate = estimate_elevenlabs_tts_cost_usd(text, model_id)
    payload = {
        "text": text.strip(),
        "model_id": model_id,
    }
    headers = {
        **_elevenlabs_headers(),
        "Accept": "audio/mpeg",
    }
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/v1/text-to-speech/{vid}",
            headers=headers,
            params={"output_format": fmt},
            json=payload,
        )
        if res.status_code >= 400:
            raise RuntimeError(f"ElevenLabs TTS error {res.status_code}: {res.text[:800]}")
        audio_bytes = res.content
        if not audio_bytes:
            raise RuntimeError("ElevenLabs returned empty audio body")
        char_cost = res.headers.get("character-cost") or res.headers.get("x-character-count")
        request_id = res.headers.get("request-id") or res.headers.get("x-request-id")
        return {
            "audio_bytes": audio_bytes,
            "mime_type": "audio/mpeg",
            "ext": ".mp3",
            "model": model_id,
            "voice_id": vid,
            "estimate_usd": estimate,
            "actual_cost_usd": estimate,
            "chars": len(text.strip()),
            "character_cost_header": char_cost,
            "request_id": request_id,
            "output_format": fmt,
        }


async def elevenlabs_tts_preview(
    *,
    text: str | None = None,
    voice_id: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Admin-only short preview — returns base64 audio; does not require TTS enabled toggle."""
    sample = (text or "").strip() or ELEVENLABS_PREVIEW_TEXT_AR
    if len(sample) > 500:
        sample = sample[:500]
    result = await elevenlabs_tts_generate(
        text=sample,
        voice_id=voice_id,
        model=model,
        require_enabled=False,
    )
    return {
        "ok": True,
        "mime_type": result["mime_type"],
        "audio_base64": base64.b64encode(result["audio_bytes"]).decode("ascii"),
        "chars": result["chars"],
        "estimate_usd": result["estimate_usd"],
        "model": result["model"],
        "voice_id": result["voice_id"],
        "character_cost_header": result.get("character_cost_header"),
        "text": sample,
    }
