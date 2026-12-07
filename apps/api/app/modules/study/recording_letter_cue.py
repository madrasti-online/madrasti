"""Human recording cue filter: isolated letters / short syllables only.

Agreed ops rule:
- Full MSA tashkeel on educational text is fine.
- AI TTS must not record isolated letters with harakat (بَ / أَ / مُ / زِ)
  or short syllable demos (بَا / بَلْ), nor continuous scripts that embed those demos.
- Those items go to the human recording cue only.
- Complete words (بَابٌ / جَبَلٌ / بَاءٌ) and normal sentences stay OUT of this cue.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any

# Quoted demos inside a longer script: «بَ» «بَا» «بَلْ»
QUOTED_SYLLABLE = re.compile(
    r"[«\"']\s*"
    r"([\u0621-\u064A][\u064B-\u065F\u0670](?:[اوي]|[\u0621-\u064A]\u0652)?)"
    r"\s*[»\"']"
)

# Whole-job text is exactly one short syllable
ISOLATED_SYLLABLE = re.compile(
    r"^[\u0621-\u064A][\u064B-\u065F\u0670](?:[اوي]|[\u0621-\u064A]\u0652)?$"
)


def normalize_recording_text(text: str) -> str:
    """Canonical form for reuse/dedupe: NFC + collapse whitespace, keep harakat.

    Prevents same script appearing twice when stored with different Unicode
    compositions (e.g. shadda+fatha order) or newlines vs spaces.
    Does NOT strip diacritics — بَ and بُ stay distinct.
    """
    t = unicodedata.normalize("NFC", text or "")
    t = t.replace("\u0640", "")
    t = t.replace("\r\n", "\n").replace("\r", "\n")
    return re.sub(r"\s+", " ", t).strip()


def same_recording_text(a: str, b: str) -> bool:
    return normalize_recording_text(a) == normalize_recording_text(b)


# Grammar particles often quoted in lessons — NOT letter/syllable demos.
EXCLUDE_QUOTED_SYLLABLES = frozenset({"لَنْ", "لَمْ", "هَلْ", "مَنْ", "مَا", "لا", "لَا", "أَنْ", "إِنْ"})

# Bare letter token with no haraka (ة / ب / ه) — still human-cue only.
BARE_LETTER = re.compile(r"^[\u0621-\u064A]$")

LETTER_CUE_REASONS = frozenset(
    {
        "ops_force_human_letter_or_demo_cue",
        "content_detected_letter_demo_human_cue",
        "real_one_letter_or_syllable_demo",
        "letter_or_letter_segment_human_cue",
    }
)


def is_letter_or_letter_segment_text(text: str) -> bool:
    """True for isolated letter/syllable jobs or scripts embedding those demos.

    Includes bare letters without harakat (e.g. ة in lesson 35 التاء المربوطة).
    """
    t = (text or "").strip()
    if not t:
        return False
    # Only count quoted syllables that are real letter demos (not لن/لم grammar).
    has_real_quoted = False
    for m in QUOTED_SYLLABLE.finditer(t):
        tok = m.group(1)
        if tok not in EXCLUDE_QUOTED_SYLLABLES:
            has_real_quoted = True
            break
    if has_real_quoted:
        return True
    compact = re.sub(r"\s+", "", t)
    if ISOLATED_SYLLABLE.match(compact):
        return True
    # Bare single Arabic letter / ة / ى — content demos without haraka
    return bool(BARE_LETTER.match(compact))


def job_belongs_in_human_letter_cue(job: dict[str, Any]) -> bool:
    if not isinstance(job, dict):
        return False
    kind = str(job.get("human_letter_cue_kind") or "")
    if kind.startswith("isolated_") or "letter" in kind:
        return True
    if str(job.get("review_reason") or "") in LETTER_CUE_REASONS:
        text = str(job.get("text") or job.get("script_ar") or job.get("card_label_ar") or "")
        # Ops-forced continuous scripts still belong even without letter shape.
        if str(job.get("review_reason") or "") == "ops_force_human_letter_or_demo_cue":
            return bool(text.strip())
        return is_letter_or_letter_segment_text(text)
    text = str(job.get("text") or job.get("script_ar") or job.get("card_label_ar") or "")
    return is_letter_or_letter_segment_text(text)


def filter_human_letter_cue_jobs(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [j for j in jobs if isinstance(j, dict) and job_belongs_in_human_letter_cue(j)]


def recording_job_text(job: dict[str, Any]) -> str:
    return str(job.get("text") or job.get("script_ar") or job.get("card_label_ar") or "")


def dedupe_jobs_by_normalized_text(jobs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Keep first job per normalized text; drop later duplicates (same lesson reuse)."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for job in jobs:
        if not isinstance(job, dict):
            continue
        key = normalize_recording_text(recording_job_text(job))
        if not key:
            out.append(job)
            continue
        if key in seen:
            continue
        seen.add(key)
        out.append(job)
    return out


def should_create_letter_cue_job(*, candidate_text: str, existing_jobs: list[dict[str, Any]]) -> bool:
    """False if candidate is not letter-cue, or an equivalent job already exists."""
    if not is_letter_or_letter_segment_text(candidate_text):
        return False
    key = normalize_recording_text(candidate_text)
    if not key:
        return False
    for job in existing_jobs:
        if not isinstance(job, dict):
            continue
        if same_recording_text(recording_job_text(job), candidate_text):
            return False
    return True
