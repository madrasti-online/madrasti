"""Safe worksheet filenames from OCR / text titles."""

from __future__ import annotations

import re
import unicodedata

_AR_TO_LATIN = {
    "ا": "a",
    "أ": "a",
    "إ": "i",
    "آ": "a",
    "ب": "b",
    "ت": "t",
    "ث": "th",
    "ج": "j",
    "ح": "h",
    "خ": "kh",
    "د": "d",
    "ذ": "dh",
    "ر": "r",
    "ز": "z",
    "س": "s",
    "ش": "sh",
    "ص": "s",
    "ض": "d",
    "ط": "t",
    "ظ": "z",
    "ع": "a",
    "غ": "gh",
    "ف": "f",
    "ق": "q",
    "ك": "k",
    "ل": "l",
    "م": "m",
    "ن": "n",
    "ه": "h",
    "و": "w",
    "ي": "y",
    "ى": "a",
    "ة": "h",
    "ء": "",
    "ؤ": "w",
    "ئ": "y",
    "ﻻ": "la",
}


def _strip_diacritics(text: str) -> str:
    out = []
    for ch in text:
        # Arabic diacritics
        if "\u064b" <= ch <= "\u065f" or ch in "\u0670\u0640":
            continue
        out.append(ch)
    return "".join(out)


def title_from_text(raw: str | None, *, fallback: str) -> str:
    """Pick a short title from OCR / text layer content."""
    text = (raw or "").strip()
    if not text:
        return fallback
    lines = [ln.strip() for ln in text.replace("\r", "\n").split("\n") if ln.strip()]
    # Prefer a bilingual-looking first heading (skip badge-only lines)
    skip = {"worksheet", "ورقة عمل", "ورقة", "عمل", "name", "الاسم", "date", "التاريخ"}
    for ln in lines[:8]:
        low = ln.lower()
        if low in skip or len(ln) < 3:
            continue
        if "worksheet" in low and len(ln) < 24:
            continue
        return ln[:120]
    return (lines[0] if lines else fallback)[:120]


def sanitize_filename(title: str, *, fallback: str = "worksheet") -> str:
    """ASCII-ish filename safe for zip / Windows."""
    t = _strip_diacritics((title or "").strip())
    mapped = []
    for ch in t:
        if ch in _AR_TO_LATIN:
            mapped.append(_AR_TO_LATIN[ch])
        else:
            mapped.append(ch)
    s = "".join(mapped)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    s = re.sub(r"-{2,}", "-", s)
    if not s or s == "-":
        s = fallback
    return s[:80]


def unique_name(base: str, used: set[str], *, ext: str = ".pdf") -> str:
    name = f"{base}{ext}"
    if name not in used:
        used.add(name)
        return name
    i = 2
    while True:
        cand = f"{base}-{i}{ext}"
        if cand not in used:
            used.add(cand)
            return cand
        i += 1
