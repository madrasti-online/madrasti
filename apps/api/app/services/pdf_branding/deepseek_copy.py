"""DeepSeek rewrite: same meaning, different wording — structured worksheet JSON."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from app.core.config import settings
from app.services.pdf_branding.config import BrandingConfig

log = logging.getLogger("pdf_branding.deepseek")


def deterministic_worksheet(
    *,
    title_hint: str = "",
    raw_text: str = "",
    letters: list[str] | None = None,
    cfg: BrandingConfig | None = None,
) -> dict[str, Any]:
    """No-LLM structured worksheet content (same intent, clearer Madrasti wording)."""
    c = cfg or BrandingConfig()
    letters = letters or []
    letter_join = "، ".join(letters) if letters else "…"
    names_en = " and ".join(_letter_en(ch) for ch in letters) if letters else ""
    title_ar = f"الحروف المتشابهة: {letter_join}" if letters else "ورقة عمل عربية"
    title_en = f"Similar letters: {names_en}" if names_en else "Arabic letters worksheet"
    if title_hint and _arabic_ratio(title_hint) >= 0.4 and not letters:
        title_ar = title_hint[:120]

    # Paraphrased instructions (not a paste of the source)
    intro_ar = "تعرّف إلى الحرفين، ثم تتبّع أشكالهما بخط واضح."
    intro_en = "Meet the two letters, then trace their shapes carefully."
    if len(letters) == 1:
        intro_ar = "تعرّف إلى الحرف، ثم تتبّع شكله بخط واضح."
        intro_en = "Meet the letter, then trace its shape carefully."
    elif len(letters) > 2:
        intro_ar = "تعرّف إلى هذه الحروف، ثم تتبّع أشكالها بخط واضح."
        intro_en = "Meet these letters, then trace their shapes carefully."

    steps = [
        {"ar": intro_ar, "en": intro_en},
        {"ar": "تتبّع كل حرف على السطر.", "en": "Trace each letter on the line."},
        {"ar": "اكتب الحروف بالتناوب.", "en": "Write the letters in turn."},
        {"ar": "الآن اكتب الحروف بنفسك.", "en": "Now write the letters on your own."},
    ]
    think_ar = "فكّر ثم أجب: ما الذي يميّز أحد الحروف عن الآخر؟"
    think_en = "Think and answer: what makes one letter different from the other?"
    if len(letters) >= 2 and letters[1] in "ذزغةخجئ":
        think_ar = f"فكّر ثم أجب: أي الحرفين فوقه نقطة؟ ({letters[0]} أم {letters[1]})"
        think_en = f"Think and answer: which letter has a dot above it? ({_letter_en(letters[0])} or {_letter_en(letters[1])})"

    # Light paraphrase from OCR lines if present
    raw_lines = [ln.strip() for ln in (raw_text or "").splitlines() if ln.strip()]
    ar_lines = [ln for ln in raw_lines if _arabic_ratio(ln) >= 0.45 and len(ln) > 8][:6]
    if ar_lines and letters:
        # Keep meaning: first instructional-looking line becomes intro paraphrase seed
        pass

    return {
        "title_ar": title_ar,
        "title_en": title_en,
        "subject_ar": "ورقة عمل",
        "subject_en": "WORKSHEET",
        "letters": letters,
        "intro_ar": intro_ar,
        "intro_en": intro_en,
        "steps": steps,
        "think_ar": think_ar,
        "think_en": think_en,
        "footer_ar": f"{c.brand_name_ar} — نتعلّم، ننتمي، ننمو",
        "footer_en": f"{c.site_url} | {c.brand_name_ar}",
        "letter_notes": _letter_notes(letters),
    }


_LETTER_EN = {
    "ا": "Alif",
    "ب": "Ba",
    "ت": "Ta",
    "ث": "Tha",
    "ج": "Jeem",
    "ح": "Ha",
    "خ": "Kha",
    "د": "Dal",
    "ذ": "Dhal",
    "ر": "Ra",
    "ز": "Zay",
    "س": "Seen",
    "ش": "Sheen",
    "ص": "Sad",
    "ض": "Dad",
    "ط": "Taa",
    "ظ": "Zha",
    "ع": "Ayn",
    "غ": "Ghayn",
    "ف": "Fa",
    "ق": "Qaf",
    "ك": "Kaf",
    "ل": "Lam",
    "م": "Meem",
    "ن": "Noon",
    "ه": "Ha",
    "و": "Waw",
    "ي": "Ya",
}


def _letter_en(ch: str) -> str:
    return _LETTER_EN.get(ch, ch)


def _letter_notes(letters: list[str]) -> list[dict[str, str]]:
    notes = {
        "د": {"ar": "د: من دون نقطة", "en": "Dal: no dot"},
        "ذ": {"ar": "ذ: نقطة واحدة فوق الحرف", "en": "Dhal: one dot above"},
        "ر": {"ar": "ر: من دون نقطة", "en": "Ra: no dot"},
        "ز": {"ar": "ز: نقطة واحدة فوق الحرف", "en": "Zay: one dot above"},
    }
    out = []
    for ch in letters:
        if ch in notes:
            out.append({"letter": ch, **notes[ch]})
        else:
            out.append({"letter": ch, "ar": ch, "en": _letter_en(ch)})
    return out


async def build_worksheet_content(
    *,
    title_hint: str,
    raw_text: str,
    letters: list[str],
    use_deepseek: bool = True,
    cfg: BrandingConfig | None = None,
) -> dict[str, Any]:
    base = deterministic_worksheet(title_hint=title_hint, raw_text=raw_text, letters=letters, cfg=cfg)
    if not use_deepseek:
        return base
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        return base
    try:
        rewritten = await _call_deepseek_worksheet(
            title_hint=title_hint,
            raw_text=raw_text[:4000],
            letters=letters,
            seed=base,
        )
        merged = _merge_worksheet(base, rewritten)
        # Keep a readable bilingual title even if the model echoes the filename.
        if letters:
            merged["title_ar"] = base["title_ar"]
            merged["title_en"] = base["title_en"]
        return merged
    except Exception as exc:  # noqa: BLE001
        log.warning("DeepSeek worksheet rebuild failed, using fallback: %s", exc)
        return base


def _merge_worksheet(base: dict[str, Any], rewritten: dict[str, Any]) -> dict[str, Any]:
    out = dict(base)
    for k in (
        "title_ar",
        "title_en",
        "subject_ar",
        "subject_en",
        "intro_ar",
        "intro_en",
        "think_ar",
        "think_en",
        "footer_ar",
        "footer_en",
    ):
        val = rewritten.get(k)
        if isinstance(val, str) and val.strip():
            out[k] = val.strip()[:220]
    steps = rewritten.get("steps")
    if isinstance(steps, list) and steps:
        clean = []
        for s in steps[:6]:
            if not isinstance(s, dict):
                continue
            ar = str(s.get("ar") or "").strip()
            en = str(s.get("en") or "").strip()
            if ar or en:
                clean.append({"ar": ar[:180], "en": en[:180]})
        if clean:
            out["steps"] = clean
    letters = rewritten.get("letters")
    if isinstance(letters, list) and letters:
        out["letters"] = [str(x)[:2] for x in letters if str(x).strip()][:4] or out["letters"]
        out["letter_notes"] = _letter_notes(out["letters"])
    return out


async def _call_deepseek_worksheet(
    *,
    title_hint: str,
    raw_text: str,
    letters: list[str],
    seed: dict[str, Any],
) -> dict[str, Any]:
    base_url = settings.study_deepseek_base_url.rstrip("/")
    key = (settings.study_deepseek_api_key or "").strip()
    system = (
        "You rebuild Arabic children's worksheet copy for Madrasti.online. "
        "Keep the same educational meaning but rewrite instructions in clearer, friendlier wording. "
        "Do not invent unrelated topics. Return JSON only with keys: "
        "title_ar, title_en, subject_ar, subject_en, letters (array of Arabic letters), "
        "intro_ar, intro_en, steps (array of {ar,en}), think_ar, think_en, footer_ar, footer_en. "
        "Arabic must be correct MSA suitable for young learners."
    )
    user = json.dumps(
        {
            "title_hint": title_hint,
            "letters_guess": letters,
            "ocr_or_text": raw_text,
            "seed": seed,
            "rules": [
                "Same activities meaning (trace, write, think)",
                "Different wording than the source",
                "Bilingual Arabic + English",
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
        "max_tokens": 1200,
        "temperature": 0.45,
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


# Back-compat for older imports
def deterministic_copy(*, title_hint: str = "", extracted: dict[str, str] | None = None, cfg: BrandingConfig | None = None) -> dict[str, str]:
    extracted = extracted or {}
    raw = "\n".join(extracted.get(k) or "" for k in ("header", "instructions", "footer"))
    ws = deterministic_worksheet(title_hint=title_hint, raw_text=raw, cfg=cfg)
    return {
        "title_ar": ws["title_ar"],
        "title_en": ws["title_en"],
        "footer_ar": ws["footer_ar"],
        "footer_en": ws["footer_en"],
        "instructions_ar": ws["intro_ar"],
        "instructions_en": ws["intro_en"],
    }


async def rewrite_copy(
    *,
    extracted: dict[str, str],
    title_hint: str = "",
    use_deepseek: bool = True,
    cfg: BrandingConfig | None = None,
) -> dict[str, str]:
    raw = "\n".join(extracted.get(k) or "" for k in ("header", "instructions", "footer"))
    ws = await build_worksheet_content(
        title_hint=title_hint,
        raw_text=raw,
        letters=[],
        use_deepseek=use_deepseek,
        cfg=cfg,
    )
    return {
        "title_ar": ws["title_ar"],
        "title_en": ws["title_en"],
        "footer_ar": ws["footer_ar"],
        "footer_en": ws["footer_en"],
        "instructions_ar": ws["intro_ar"],
        "instructions_en": ws["intro_en"],
    }


def _arabic_ratio(text: str) -> float:
    if not text:
        return 0.0
    ar = sum(1 for ch in text if "\u0600" <= ch <= "\u06FF")
    return ar / max(len(text), 1)
