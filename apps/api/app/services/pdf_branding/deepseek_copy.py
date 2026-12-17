"""Optional DeepSeek rewrite of worksheet instructional / footer copy."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from app.core.config import settings
from app.services.pdf_branding.config import BrandingConfig

log = logging.getLogger("pdf_branding.deepseek")

_FALLBACK = {
    "title_ar": "",
    "title_en": "",
    "footer_ar": "مدرستي — نتعلّم، ننتمي، ننمو",
    "footer_en": "madrasti.online · Learning. Belonging. Growing.",
    "instructions_ar": "اقرأ التعليمات، ثم أكمل التمارين بهدوء.",
    "instructions_en": "Read the instructions, then complete the exercises carefully.",
}


def deterministic_copy(
    *,
    title_hint: str = "",
    extracted: dict[str, str] | None = None,
    cfg: BrandingConfig | None = None,
) -> dict[str, str]:
    """No-LLM fallback that keeps structure and uses fixed Madrasti lines."""
    c = cfg or BrandingConfig()
    extracted = extracted or {}
    out = dict(_FALLBACK)
    out["footer_ar"] = f"{c.brand_name_ar} — نتعلّم، ننتمي، ننمو"
    out["footer_en"] = f"{c.site_url} · Learning. Belonging. Growing."

    header = (extracted.get("header") or title_hint or "").strip()
    if header:
        lines = [ln.strip() for ln in header.splitlines() if ln.strip()]
        # Heuristic: Arabic-heavy first line, Latin second
        ar_lines = [ln for ln in lines if _arabic_ratio(ln) >= 0.4]
        en_lines = [ln for ln in lines if _arabic_ratio(ln) < 0.4 and re.search(r"[A-Za-z]", ln)]
        if ar_lines:
            out["title_ar"] = ar_lines[0][:120]
        if en_lines:
            out["title_en"] = en_lines[0][:120]
        elif lines and not out["title_ar"]:
            out["title_ar"] = lines[0][:120]

    instr = (extracted.get("instructions") or "").strip()
    if instr:
        # Keep meaning, lightly normalize whitespace for stamp slots
        out["instructions_ar"] = instr.split("\n")[0][:180]
    return out


async def rewrite_copy(
    *,
    extracted: dict[str, str],
    title_hint: str = "",
    use_deepseek: bool = True,
    cfg: BrandingConfig | None = None,
) -> dict[str, str]:
    base = deterministic_copy(title_hint=title_hint, extracted=extracted, cfg=cfg)
    if not use_deepseek:
        return base
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        return base
    try:
        rewritten = await _call_deepseek(extracted=extracted, seed=base)
        for k in ("title_ar", "title_en", "footer_ar", "footer_en", "instructions_ar", "instructions_en"):
            val = (rewritten.get(k) or "").strip()
            if val:
                base[k] = val[:200]
        return base
    except Exception as exc:  # noqa: BLE001
        log.warning("DeepSeek rewrite failed, using fallback: %s", exc)
        return base


async def _call_deepseek(*, extracted: dict[str, str], seed: dict[str, str]) -> dict[str, Any]:
    base_url = settings.study_deepseek_base_url.rstrip("/")
    key = (settings.study_deepseek_api_key or "").strip()
    system = (
        "You rewrite Arabic worksheet header/footer instructional copy for Madrasti.online. "
        "Keep the same meaning with different wording. Do not invent unrelated branding or claims. "
        "Preserve bilingual Arabic + English. Return JSON only with keys: "
        "title_ar, title_en, footer_ar, footer_en, instructions_ar, instructions_en."
    )
    user = json.dumps(
        {
            "extracted": extracted,
            "seed": seed,
            "rules": [
                "Rewrite instructional how-to lines differently but keep meaning",
                "Keep worksheet educational purpose",
                "Footer may mention madrasti.online and مدرستي",
            ],
        },
        ensure_ascii=False,
    )
    payload = {
        "model": settings.study_deepseek_model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "response_format": {"type": "json_object"},
        "thinking": {"type": "disabled"},
        "max_tokens": 600,
        "temperature": 0.4,
    }
    timeout = getattr(settings, "study_deepseek_timeout_seconds", 120)
    async with httpx.AsyncClient(timeout=timeout) as client:
        res = await client.post(
            f"{base_url}/chat/completions",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=payload,
        )
    if res.status_code >= 400:
        raise RuntimeError(f"DeepSeek error {res.status_code}: {res.text[:300]}")
    body = res.json()
    content = (((body.get("choices") or [{}])[0].get("message") or {}).get("content")) or "{}"
    return json.loads(content)


def _arabic_ratio(text: str) -> float:
    if not text:
        return 0.0
    ar = sum(1 for ch in text if "\u0600" <= ch <= "\u06FF")
    return ar / max(len(text), 1)
