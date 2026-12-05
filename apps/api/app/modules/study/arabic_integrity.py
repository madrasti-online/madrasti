"""Arabic educational text integrity.

Canonical educational text is never mutated by search / scoring / alignment
normalization. Those helpers live in arabic.py / word_align.py and must only
operate on copies.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import Any

# Allowed Arabic / shared punctuation for educational MSA
ARABIC_PUNCT = "،؛؟.!:"
ALLOWED_PUNCT = set(ARABIC_PUNCT + "\"'«»()[]{}-–—…/\n\t ")
URDU_FULL_STOP = "\u06d4"  # ۔
METADATA_MARKERS = (
    "رسم كرتوني",
    "بلا أي نص أو حروف",
    "مسؤولية المراجع",
    "ليست اختبار تحديد مستوى",
    "بعد اعتماد التسجيل",
    "system prompt",
    "JSON only",
    "image_concept",
)

_MULTI_SPACE = re.compile(r"[^\S\n]+")
_INCOMPLETE_TAIL = re.compile(r"[\u0600-\u06FF]\s*$")


def canonical_arabic(text: str) -> str:
    """Preserve educational Arabic: NFC, keep diacritics/punctuation/newlines.

    Only normalizes: CRLF→LF, NBSP→space, Urdu full stop → Arabic full stop.
    Never strips diacritics, never collapses paragraph breaks.
    """
    if text is None:
        return ""
    s = unicodedata.normalize("NFC", str(text))
    s = s.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    s = s.replace(URDU_FULL_STOP, ".")
    # Collapse horizontal whitespace only (keep newlines / paragraphs)
    s = "\n".join(_MULTI_SPACE.sub(" ", line).rstrip() for line in s.split("\n"))
    return s.strip("\n")


def script_sha256(text: str) -> str:
    """Fingerprint of the exact approved recording script (NFC + integrity scrub)."""
    return hashlib.sha256(canonical_arabic(text).encode("utf-8")).hexdigest()


def preserve_for_display(text: str) -> str:
    """Student-facing display: same as canonical (no search normalization)."""
    return canonical_arabic(text)


def is_metadata_leak(text: str) -> bool:
    t = text or ""
    return any(m in t for m in METADATA_MARKERS)


def has_urdu_full_stop(text: str) -> bool:
    return URDU_FULL_STOP in (text or "")


def sentence_fragments(text: str) -> list[str]:
    """Split on sentence-ending punctuation only (. ؟ ! ?). Never on ، or :."""
    parts = re.split(r"(?<=[\.!\؟\?])\s+", canonical_arabic(text).replace("\n", " "))
    return [p.strip() for p in parts if p and p.strip()]


def strip_diacritics(text: str) -> str:
    """Search/compare helper only — never use for student-facing storage."""
    return "".join(c for c in unicodedata.normalize("NFD", text or "") if unicodedata.category(c) != "Mn")


def looks_like_paradigm_or_forms(text: str) -> bool:
    """Morphology/letter/comparison display rows — not prose sentences."""
    t = canonical_arabic(text)
    if not t:
        return False
    if "—" in t or "–" in t or t.count(" - ") >= 1:
        return True
    # Short vocalised forms list: بَ — بِ — بُ / كَتَبَ يَكْتُبُ
    words = t.replace("،", " ").split()
    if 1 <= len(words) <= 6 and all(len(strip_diacritics(w)) <= 8 for w in words):
        if ":" not in t:
            return True
    return False


def looks_incomplete_sentence(text: str) -> bool:
    """Heuristic: ends mid-word without stop, or tiny orphan clause."""
    t = canonical_arabic(text)
    if not t:
        return False
    if len(t) < 8:
        return False
    if t[-1] in ARABIC_PUNCT + "?":
        return False
    if looks_like_paradigm_or_forms(t):
        return False
    # dangling connector / truncated
    if t.endswith((" و", " ف", " ثم", "،", "؛", ":")):
        return True
    if _INCOMPLETE_TAIL.search(t) and len(t.split()) >= 4 and "،" not in t[-12:]:
        # long clause with no terminal punctuation
        return True
    return False


def duplicate_field_pairs(page: dict[str, Any]) -> list[tuple[str, str]]:
    """Detect duplicated educational fields on a visual-teaching page."""
    body = canonical_arabic(str(page.get("text") or ""))
    note = canonical_arabic(str(page.get("note") or ""))
    sentence = canonical_arabic(str(page.get("sentence") or ""))
    pairs: list[tuple[str, str]] = []
    if body and note and body == note:
        pairs.append(("text", "note"))
    if body and sentence and body == sentence and "\n" not in body:
        # sentence is intentionally first line of multi-line body — not a dup
        pass
    defs = page.get("definitions") or []
    seen: set[str] = set()
    if body:
        seen.add(body)
    for d in defs:
        if not isinstance(d, dict):
            continue
        t = canonical_arabic(str(d.get("text") or ""))
        lab = str(d.get("label") or "")
        if not t:
            continue
        if t in seen:
            pairs.append((lab or "definition", "duplicate"))
        seen.add(t)
    return pairs


def assert_not_search_normalize(original: str, stored: str) -> bool:
    """True if stored educational text still matches canonical original."""
    return canonical_arabic(original) == canonical_arabic(stored)


def scrub_internal_meta(text: str) -> str:
    """Remove leaked AI / studio meta lines; keep educational sentences."""
    out: list[str] = []
    for line in canonical_arabic(text).split("\n"):
        if is_metadata_leak(line):
            continue
        out.append(line)
    return "\n".join(out).strip()
