"""Versioned proficiency mapping (Owner decision D1).

Framework bands ↔ placement codes ↔ library L1–L6.
Age and proficiency remain independent.
Thresholds are provisional until educator approval — never treat as accredited.
"""

from __future__ import annotations

from typing import Any

MAPPING_VERSION = "madrasti-proficiency-map-v1-provisional"

# Framework internal bands (Arabic Educational Framework §3)
FRAMEWORK_BANDS: dict[str, dict[str, str]] = {
    "foundation_1": {"en": "Foundation 1", "ar": "تأسيس ١", "order": "1"},
    "foundation_2": {"en": "Foundation 2", "ar": "تأسيس ٢", "order": "2"},
    "beginner_1": {"en": "Beginner 1", "ar": "مبتدئ ١", "order": "3"},
    "beginner_2": {"en": "Beginner 2", "ar": "مبتدئ ٢", "order": "4"},
    "intermediate_1": {"en": "Intermediate 1", "ar": "متوسط ١", "order": "5"},
    "intermediate_2": {"en": "Intermediate 2", "ar": "متوسط ٢", "order": "6"},
}

# Placement recommended_starting_level.code → framework band (provisional)
PLACEMENT_CODE_TO_BAND: dict[str, str] = {
    "provisional_insufficient": "foundation_1",
    "foundations": "foundation_1",
    "early_reading": "foundation_2",
    "developing": "beginner_1",
    "confident": "beginner_2",
    "unavailable_adult": "foundation_1",
    # legacy / map proficiency strings
    "foundation": "foundation_1",
    "beginner": "beginner_1",
    "intermediate": "intermediate_1",
}

# Library level_id → framework band (provisional — NOT automatic equivalence claim)
LEVEL_TO_BAND: dict[str, str] = {
    "L1": "foundation_1",
    "L2": "foundation_2",
    "L3": "beginner_1",
    "L4": "beginner_2",
    "L5": "intermediate_1",
    "L6": "intermediate_2",
}

BAND_ORDER = [
    "foundation_1",
    "foundation_2",
    "beginner_1",
    "beginner_2",
    "intermediate_1",
    "intermediate_2",
]

# Skills Map / curriculum proficiency strings → band
PROFICIENCY_STRING_TO_BAND: dict[str, str] = {
    "foundations": "foundation_1",
    "foundation": "foundation_1",
    "early_reading": "foundation_2",
    "developing": "beginner_1",
    "confident": "beginner_2",
    "intermediate": "intermediate_1",
    "advanced": "intermediate_2",
}


def band_rank(band: str | None) -> int:
    if not band or band not in BAND_ORDER:
        return 0
    return BAND_ORDER.index(band)


def resolve_band(
    *,
    placement_code: str | None = None,
    level_id: str | None = None,
    proficiency: str | None = None,
) -> str:
    if placement_code and placement_code in PLACEMENT_CODE_TO_BAND:
        return PLACEMENT_CODE_TO_BAND[placement_code]
    if level_id and level_id in LEVEL_TO_BAND:
        return LEVEL_TO_BAND[level_id]
    if proficiency and proficiency in PROFICIENCY_STRING_TO_BAND:
        return PROFICIENCY_STRING_TO_BAND[proficiency]
    if proficiency and proficiency in FRAMEWORK_BANDS:
        return proficiency
    return "foundation_1"


def bands_at_or_below(band: str) -> list[str]:
    r = band_rank(band)
    return BAND_ORDER[: r + 1]


def bands_suitable_for_learner(starting_band: str, *, include_one_above: bool = True) -> list[str]:
    """Content filter: learner starting band and below; optionally one step above for stretch."""
    allowed = set(bands_at_or_below(starting_band))
    if include_one_above:
        r = band_rank(starting_band)
        if r + 1 < len(BAND_ORDER):
            allowed.add(BAND_ORDER[r + 1])
    return [b for b in BAND_ORDER if b in allowed]


def mapping_document() -> dict[str, Any]:
    return {
        "version": MAPPING_VERSION,
        "status": "provisional_pending_educator_approval",
        "note_en": "Mappings are design bridges, not CEFR/ACTFL accreditation or automatic equivalence.",
        "framework_bands": FRAMEWORK_BANDS,
        "placement_code_to_band": PLACEMENT_CODE_TO_BAND,
        "level_to_band": LEVEL_TO_BAND,
        "proficiency_string_to_band": PROFICIENCY_STRING_TO_BAND,
        "band_order": BAND_ORDER,
    }
