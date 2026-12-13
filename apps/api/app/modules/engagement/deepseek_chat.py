"""Multi-turn DeepSeek chat for engagement. Does not alter study JSON client."""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import settings

RATE_USD_PER_1M = {"input": 0.28, "output": 0.42}


async def chat(
    *,
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None = None,
    model: str | None = None,
    max_tokens: int = 700,
    temperature: float = 0.3,
) -> dict[str, Any]:
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        raise RuntimeError("DeepSeek API key is not configured")
    base = settings.study_deepseek_base_url.rstrip("/")
    payload: dict[str, Any] = {
        "model": model or settings.study_deepseek_model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "thinking": {"type": "disabled"},
    }
    if tools:
        payload["tools"] = tools
        payload["tool_choice"] = "auto"
    timeout = getattr(settings, "study_deepseek_timeout_seconds", 120)
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base}/chat/completions",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=payload,
        )
    if res.status_code >= 400:
        raise RuntimeError(f"DeepSeek error {res.status_code}: {res.text[:400]}")
    body = res.json()
    choice = (body.get("choices") or [{}])[0]
    message = choice.get("message") or {}
    usage = body.get("usage") or {}
    pin = int(usage.get("prompt_tokens") or 0)
    pout = int(usage.get("completion_tokens") or 0)
    cost = (pin / 1_000_000) * RATE_USD_PER_1M["input"] + (pout / 1_000_000) * RATE_USD_PER_1M["output"]
    return {
        "content": message.get("content") or "",
        "tool_calls": message.get("tool_calls") or [],
        "model": body.get("model") or payload["model"],
        "prompt_tokens": pin,
        "completion_tokens": pout,
        "estimated_usd": round(cost, 6),
    }
