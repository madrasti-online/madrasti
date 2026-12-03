"""Arabic text normalisation and fingerprinting for duplicate detection."""

from __future__ import annotations

import hashlib
import re
import unicodedata


_TASHKEEL = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED]")
_TATWEEL = "\u0640"
_ALEF_VARIANTS = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا"})
_YA_VARIANTS = str.maketrans({"ى": "ي", "ئ": "ي"})
_TA_MARBUTA = str.maketrans({"ة": "ه"})
_WHITESPACE = re.compile(r"\s+")


def normalize_arabic(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFKC", text)
    s = _TASHKEEL.sub("", s)
    s = s.replace(_TATWEEL, "")
    s = s.translate(_ALEF_VARIANTS)
    s = s.translate(_YA_VARIANTS)
    s = s.translate(_TA_MARBUTA)
    s = _WHITESPACE.sub(" ", s).strip().lower()
    return s


def fingerprint_text(text: str) -> str:
    norm = normalize_arabic(text)
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()
