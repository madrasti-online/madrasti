"""Pull worksheet text (OCR if needed) for rebuild."""

from __future__ import annotations

import re
from pathlib import Path

import pymupdf

from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.ocr import extract_full_page_text


_AR_LETTER = re.compile(r"[\u0621-\u064A]")


def extract_page_content(page: pymupdf.Page, cfg: BrandingConfig, *, source_name: str = "") -> dict:
    raw = extract_full_page_text(page)
    letters = _guess_letters(raw, source_name)
    return {
        "raw_text": raw,
        "source_name": source_name,
        "letters": letters,
        "has_text": bool(raw.strip()),
    }


def _guess_letters(raw: str, source_name: str) -> list[str]:
    found: list[str] = []
    # Prefer filename tokens (reliable for packs named …dal_dhal…)
    name = Path(source_name or "").stem.lower().replace("-", "_").replace(" ", "_")
    mapping = [
        ("dhal", "ذ"),
        ("thal", "ذ"),
        ("dal", "د"),
        ("zay", "ز"),
        ("za", "ز"),
        ("ra", "ر"),
        ("ba", "ب"),
        ("tha", "ث"),
        ("ta", "ت"),
        ("jeem", "ج"),
        ("kha", "خ"),
        ("sheen", "ش"),
        ("seen", "س"),
        ("dad", "ض"),
        ("sad", "ص"),
        ("ghain", "غ"),
        ("ain", "ع"),
        ("qaf", "ق"),
        ("kaf", "ك"),
        ("lam", "ل"),
        ("meem", "م"),
        ("noon", "ن"),
        ("waw", "و"),
        ("ya", "ي"),
        ("ha", "ح"),
        ("alif", "ا"),
    ]
    # Preserve filename token order (dal_dhal → د then ذ)
    padded = f"_{name}_"
    hits: list[tuple[int, str]] = []
    for key, letter in mapping:
        token = f"_{key}_"
        pos = padded.find(token)
        if pos >= 0 and letter not in {h[1] for h in hits}:
            hits.append((pos, letter))
    hits.sort(key=lambda x: x[0])
    found = [letter for _, letter in hits]
    if found:
        return found[:4]

    counts: dict[str, int] = {}
    for ch in raw or "":
        if _AR_LETTER.fullmatch(ch):
            counts[ch] = counts.get(ch, 0) + 1
    for ch, n in sorted(counts.items(), key=lambda x: -x[1]):
        if n >= 8 and ch not in found and ch not in "اويةلا":
            found.append(ch)
        if len(found) >= 2:
            break
    return found[:4]
