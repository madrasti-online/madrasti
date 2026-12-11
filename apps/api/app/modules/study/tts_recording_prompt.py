"""Build TTS / recording prompt text without changing student-facing lesson text.

Rules (ops):
- Lesson ``text`` / display stays exactly as authored.
- Only the recording/TTS prompt may expand isolated letters to names
  (أ → أَلِف) so the voice reads them correctly.
- Always run through ``canonical_arabic`` first so تشكيل، فواصل، مسافات
  are normalized (NFC, keep diacritics, keep punctuation, keep newlines).
"""

from __future__ import annotations

import re
from typing import Mapping

from app.modules.study.arabic_integrity import canonical_arabic

# Glyph → spoken letter NAME (with tashkeel). Display text must never be overwritten
# with these — they are for tts_input / recorder prompt only.
LETTER_NAME_FOR_TTS: dict[str, str] = {
    "ا": "أَلِف",
    "أ": "أَلِف",
    "إ": "أَلِف",
    "آ": "أَلِف",
    "ب": "بَاء",
    "ت": "تَاء",
    "ث": "ثَاء",
    "ج": "جِيم",
    "ح": "حَاء",
    "خ": "خَاء",
    "د": "دَال",
    "ذ": "ذَال",
    "ر": "رَاء",
    "ز": "زَيْن",
    "س": "سِين",
    "ش": "شِين",
    "ص": "صَاد",
    "ض": "ضَاد",
    "ط": "طَاء",
    "ظ": "ظَاء",
    "ع": "عَيْن",
    "غ": "غَيْن",
    "ف": "فَاء",
    "ق": "قَاف",
    "ك": "كَاف",
    "ل": "لَام",
    "م": "مِيم",
    "ن": "نُون",
    "ه": "هَاء",
    "هـ": "هَاء",
    "و": "وَاو",
    "ي": "يَاء",
    "ى": "أَلِف مَقْصُورَة",
    "ة": "تَاء مَرْبُوطَة",
    "ء": "هَمْزَة",
}

# Bare isolated letter only (أ، هـ). Letter+haraka (بَ) stays phonetic — not a name.
_ISOLATED_BARE_LETTER = re.compile(r"^(?:هـ|[\u0621-\u064A])$")

# Split while keeping separators (spaces, punctuation, newlines).
_TOKEN_OR_SEP = re.compile(
    r"(هـ|[\u0621-\u064A](?:[\u064B-\u0652\u0670\u0640]*[\u0621-\u064A])*"
    r"[\u064B-\u0652\u0670\u0640]*|[^\S\n]+|.)",
    re.DOTALL,
)


def is_isolated_letter_token(token: str) -> bool:
    """True for a bare letter glyph (أ / هـ), not بَ or باب."""
    t = (token or "").strip()
    if not t:
        return False
    return bool(_ISOLATED_BARE_LETTER.match(t))


def letter_name_for_tts(token: str, names: Mapping[str, str] | None = None) -> str | None:
    """Return spoken name for an isolated bare letter token, else None."""
    if not is_isolated_letter_token(token):
        return None
    table = names or LETTER_NAME_FOR_TTS
    return table.get(token.strip())


def prepare_tts_recording_input(
    display_or_script: str,
    *,
    names: Mapping[str, str] | None = None,
    expand_isolated_letters: bool = True,
) -> str:
    """Canonicalize + expand isolated letters to names for محمود / TTS only.

    - Preserves تشكيل on normal words and full sentences.
    - Preserves فواصل / newlines / spaces (NFC + horizontal whitespace tidy).
    - Expands isolated bare letters (أ، ب، هـ، …) to أَلِف، بَاء، …
    - Does **not** change letter+haraka (بَ) or multi-letter words (باب، النَّصُّ).
    - Does **not** mutate student-facing lesson ``text`` — callers store this as
      ``tts_input`` / recorder prompt only.
    """
    src = canonical_arabic(display_or_script or "")
    if not src:
        return ""
    if not expand_isolated_letters:
        return src

    table = names or LETTER_NAME_FOR_TTS
    out: list[str] = []
    for piece in _TOKEN_OR_SEP.findall(src):
        if not piece:
            continue
        name = letter_name_for_tts(piece, table)
        out.append(name if name else piece)
    text = "".join(out)
    text = "\n".join(re.sub(r"[^\S\n]+", " ", line).rstrip() for line in text.split("\n"))
    return text.strip("\n")
