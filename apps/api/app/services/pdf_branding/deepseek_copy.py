"""DeepSeek rewrite: keep each page's worksheet concept, redesign the activity plan."""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from app.core.config import settings
from app.services.pdf_branding.config import BrandingConfig

log = logging.getLogger("pdf_branding.deepseek")

_ACTIVITY_TYPES = {"meet", "trace", "write", "think", "prompt", "circle", "match", "read"}


def deterministic_worksheet(
    *,
    title_hint: str = "",
    raw_text: str = "",
    letters: list[str] | None = None,
    cfg: BrandingConfig | None = None,
    source_name: str = "",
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

    intro_ar = "تعرّف إلى الحرفين، ثم تتبّع أشكالهما."
    intro_en = "Meet the two letters, then trace their shapes."
    if len(letters) == 1:
        intro_ar = "تعرّف إلى الحرف، ثم تتبّع شكله."
        intro_en = "Meet the letter, then trace its shape."
    elif len(letters) > 2:
        intro_ar = "تعرّف إلى هذه الحروف، ثم تتبّع أشكالها."
        intro_en = "Meet these letters, then trace their shapes."
    elif not letters:
        intro_ar = "اقرأ التعليمات، ثم اكتب إجابتك على الأسطر."
        intro_en = "Read the instructions, then write your answer on the lines."

    think_ar = "فكّر ثم أجب: ما الذي يميّز أحد الحروف عن الآخر؟"
    think_en = "Think and answer: what makes one letter different from the other?"
    if len(letters) >= 2 and letters[1] in "ذزغةخجئ":
        think_ar = f"فكّر ثم أجب: أي الحرفين فوقه نقطة؟ ({letters[0]} أم {letters[1]})"
        think_en = (
            f"Think and answer: which letter has a dot above it? "
            f"({_letter_en(letters[0])} or {_letter_en(letters[1])})"
        )
    elif not letters:
        think_ar = "فكّر ثم أجب بجملة قصيرة."
        think_en = "Think, then answer in a short sentence."

    concept = "similar_letters" if len(letters) >= 2 else ("letter_practice" if letters else "practice")
    return {
        "title_ar": title_ar,
        "title_en": title_en,
        "subject_ar": "ورقة عمل",
        "subject_en": "WORKSHEET",
        "letters": letters,
        "intro_ar": intro_ar,
        "intro_en": intro_en,
        "think_ar": think_ar,
        "think_en": think_en,
        "footer_ar": f"{c.brand_name_ar} — نتعلّم، ننتمي، ننمو",
        "footer_en": f"{c.site_url} | {c.brand_name_ar}",
        "letter_notes": _letter_notes(letters),
        "concept": concept,
        "source_name": source_name,
        "activities": _fallback_activities(letters, intro_ar, intro_en, think_ar, think_en),
    }


def _fallback_activities(
    letters: list[str],
    intro_ar: str,
    intro_en: str,
    think_ar: str,
    think_en: str,
) -> list[dict[str, Any]]:
    """Keep the original similar-letters idea: meet, trace+line, write, write alone, think."""
    acts: list[dict[str, Any]] = []
    if letters:
        acts.append(
            {
                "n": "",
                "type": "meet",
                "ar": intro_ar,
                "en": intro_en,
                "letters": letters,
                "lines": 0,
                "show_dots": False,
            }
        )
        acts.append(
            {
                "n": "1",
                "type": "trace",
                "ar": "تتبّع الحرف.",
                "en": "Trace each letter.",
                "letters": letters[:3],
                "lines": 1,
                "show_dots": True,
            }
        )
        pair = " ".join((letters[::-1] * 4)[:6]) if len(letters) >= 2 else (letters[0] + " ") * 6
        acts.append(
            {
                "n": "2",
                "type": "write",
                "ar": "اكتب الحرفين بالتناوب." if len(letters) >= 2 else "اكتب الحرف على الأسطر.",
                "en": "Write the letters in turn." if len(letters) >= 2 else "Write the letter on the lines.",
                "letters": letters,
                "lines": 2,
                "show_dots": False,
                "starter": pair.strip(),
            }
        )
        acts.append(
            {
                "n": "3",
                "type": "write",
                "ar": "الآن اكتب الحرفين بنفسك." if len(letters) >= 2 else "الآن اكتب الحرف بنفسك.",
                "en": "Now write the letters on your own." if len(letters) >= 2 else "Now write the letter on your own.",
                "letters": letters,
                "lines": 3,
                "show_dots": False,
            }
        )
    else:
        acts.append(
            {
                "n": "1",
                "type": "prompt",
                "ar": intro_ar,
                "en": intro_en,
                "lines": 4,
                "show_dots": False,
            }
        )
    acts.append(
        {
            "n": "4" if letters else "2",
            "type": "think",
            "ar": think_ar,
            "en": think_en,
            "lines": 1,
            "show_dots": False,
        }
    )
    return acts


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

_LETTER_NOTES = {
    "د": {"ar": "دال — بلا نقطة", "en": "Dal — no dot"},
    "ذ": {"ar": "ذال — نقطة فوق الحرف", "en": "Dhal — one dot above"},
    "ر": {"ar": "راء — بلا نقطة", "en": "Ra — no dot"},
    "ز": {"ar": "زاي — نقطة فوق الحرف", "en": "Zay — one dot above"},
}


def _letter_en(ch: str) -> str:
    return _LETTER_EN.get(ch, ch)


def _letter_notes(letters: list[str]) -> list[dict[str, str]]:
    out = []
    for ch in letters:
        if ch in _LETTER_NOTES:
            out.append({"letter": ch, **_LETTER_NOTES[ch]})
        else:
            out.append({"letter": ch, "ar": f"{ch} — {_letter_en(ch)}", "en": _letter_en(ch)})
    return out


def _looks_like_filename(text: str) -> bool:
    t = text.strip().lower()
    return t.startswith("madrasti") or "_" in t or t.endswith(".pdf")


async def build_worksheet_content(
    *,
    title_hint: str,
    raw_text: str,
    letters: list[str],
    use_deepseek: bool = True,
    cfg: BrandingConfig | None = None,
    source_name: str = "",
) -> dict[str, Any]:
    base = deterministic_worksheet(
        title_hint=title_hint,
        raw_text=raw_text,
        letters=letters,
        cfg=cfg,
        source_name=source_name,
    )
    if not use_deepseek:
        return base
    key = (settings.study_deepseek_api_key or "").strip()
    if not key:
        return base
    try:
        rewritten = await _call_deepseek_worksheet(
            title_hint=title_hint,
            raw_text=(raw_text or "")[:4000],
            letters=letters,
            seed=base,
            source_name=source_name,
        )
        merged = _merge_worksheet(base, rewritten)
        if not str(merged.get("title_ar") or "").strip() or _looks_like_filename(str(merged.get("title_ar") or "")):
            merged["title_ar"] = base["title_ar"]
        if not str(merged.get("title_en") or "").strip() or _looks_like_filename(str(merged.get("title_en") or "")):
            merged["title_en"] = base["title_en"]
        if not merged.get("activities"):
            merged["activities"] = base.get("activities") or []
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
        "concept",
    ):
        val = rewritten.get(k)
        if isinstance(val, str) and val.strip():
            out[k] = val.strip()[:220]
    letters = rewritten.get("letters")
    if isinstance(letters, list) and letters:
        out["letters"] = [str(x)[:2] for x in letters if str(x).strip()][:4] or out["letters"]
        out["letter_notes"] = _letter_notes(out["letters"])
    notes = rewritten.get("letter_notes")
    if isinstance(notes, list) and notes:
        clean_notes = []
        for n in notes[:4]:
            if not isinstance(n, dict):
                continue
            letter = str(n.get("letter") or "").strip()[:2]
            if not letter:
                continue
            clean_notes.append(
                {
                    "letter": letter,
                    "ar": str(n.get("ar") or letter).strip()[:80],
                    "en": str(n.get("en") or "").strip()[:80],
                }
            )
        if clean_notes:
            out["letter_notes"] = clean_notes
    acts = rewritten.get("activities")
    if isinstance(acts, list) and acts:
        clean_acts = []
        for a in acts[:8]:
            if not isinstance(a, dict):
                continue
            kind = str(a.get("type") or "prompt").strip().lower()
            if kind not in _ACTIVITY_TYPES:
                kind = "prompt"
            default_lines = 0 if kind == "meet" else (1 if kind in {"trace", "think"} else 3)
            try:
                lines = int(a.get("lines") if a.get("lines") is not None else default_lines)
            except (TypeError, ValueError):
                lines = default_lines
            item: dict[str, Any] = {
                "n": str(a.get("n") or "").strip()[:4],
                "type": kind,
                "ar": str(a.get("ar") or "").strip()[:220],
                "en": str(a.get("en") or "").strip()[:220],
                "lines": max(0, min(lines, 5)),
                "show_dots": bool(a.get("show_dots", kind == "trace")),
                "starter": str(a.get("starter") or "").strip()[:80],
            }
            lets = a.get("letters")
            if isinstance(lets, list):
                item["letters"] = [str(x)[:2] for x in lets if str(x).strip()][:4]
            if item["ar"] or item["en"] or item.get("letters"):
                clean_acts.append(item)
        if clean_acts:
            out["activities"] = clean_acts
    return out


async def _call_deepseek_worksheet(
    *,
    title_hint: str,
    raw_text: str,
    letters: list[str],
    seed: dict[str, Any],
    source_name: str = "",
) -> dict[str, Any]:
    base_url = settings.study_deepseek_base_url.rstrip("/")
    key = (settings.study_deepseek_api_key or "").strip()
    system = (
        "You are a children's Arabic worksheet designer for Madrasti.online. "
        "Each source page has its OWN concept. Read the OCR/text and filename, then design "
        "that page — do not force a generic letter drill onto reading, matching, coloring, "
        "or writing sheets. Keep the original learning goal and activity order. "
        "Rewrite instructions in playful, clear kids Arabic + English. "
        "Every practice step must leave real blank ruled lines for the child to write. "
        "Trace steps: dotted letters on a line, then one blank write line. "
        "Write steps: empty lines only — never fill write areas with dotted letters. "
        "Think steps: a short question and one answer line. "
        "Return JSON only with keys: concept, title_ar, title_en, subject_ar, subject_en, "
        "letters, letter_notes, intro_ar, intro_en, activities, think_ar, think_en. "
        "activities is an array of {n, type, ar, en, letters, lines, show_dots, starter}. "
        "type is one of: meet, trace, write, think, prompt, circle, match, read. "
        "n is a short step number like ١. Titles must be short, big, and kid-friendly. "
        "Arabic must be correct MSA. Keep 4 to 6 activities so the page stays uncluttered."
    )
    user = json.dumps(
        {
            "source_name": source_name,
            "title_hint": title_hint,
            "letters_guess": letters,
            "ocr_or_text": raw_text,
            "seed": {
                "concept": seed.get("concept"),
                "title_ar": seed.get("title_ar"),
                "activities": seed.get("activities"),
            },
            "rules": [
                "Keep this page's concept and steps",
                "Different wording, same learning goal",
                "Bilingual Arabic + English, Arabic first",
                "Leave generous writing lines",
                "If OCR is empty, use the filename and seed concept",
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
        "max_tokens": 2200,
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
