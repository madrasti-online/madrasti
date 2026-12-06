"""Correct genuine Skills Map mis-mappings for foundation vowel/decoding objectives.

Does not change approved lesson content. Adds/updates fixture skill-map rows only.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study_curriculum import SelfStudySkillMapEntry
from app.models.study import StudyLesson

# Audited live library (MAD-AR):
# - MAD-AR-0004 / lesson 20 «الحركات القصيرة» teaches short-vowel marks AND
#   letter+vowel syllables (بَ / بِ / بُ) — covers OBJ-VOW-SHORT-F1 + OBJ-VOW-BLEND-F2.
# - MAD-AR-0007 / lesson 23 «تركيب كلمات من الحروف» letter_order word building —
#   covers OBJ-DEC-WORD-F2.
# Prior map rows incorrectly used skill_id letters/letter_sounds.

REPAIRS: list[dict[str, Any]] = [
    {
        "external_id": "MAD-AR-0004",
        "skill_id": "vowels",
        "objective_ids": ["OBJ-VOW-SHORT-F1", "OBJ-VOW-BLEND-F2"],
        "learning_objective_ar": "يميّز الفتحة والضمة والكسرة ويقرأ الحرف مع حركته القصيرة (مقاطع).",
        "learning_objective_en": "Identify short vowels and blend letter+vowel into syllables.",
        "proficiency": "foundation",
        "difficulty": 1,
        "sequence_hint": 20,
        "independent_study_suitable": True,
        "has_visual_explanation": True,
    },
    {
        "external_id": "MAD-AR-0007",
        "skill_id": "word_decoding",
        "objective_ids": ["OBJ-DEC-WORD-F2"],
        "learning_objective_ar": "يرتب الحروف لتكوين كلمات مألوفة مشكولة ويقرأها.",
        "learning_objective_en": "Decode familiar vowelled words by ordering letters.",
        "proficiency": "foundation",
        "difficulty": 2,
        "sequence_hint": 23,
        "independent_study_suitable": True,
        "has_visual_explanation": True,
    },
]

# Educational specifications for content that is still missing after remaps.
# Empty when remaps close the gaps. Kept for audit transparency.
MISSING_CONTENT_SPECS: list[dict[str, Any]] = []


async def apply_foundation_mapping_repairs(
    db: AsyncSession,
    *,
    admin_user_id: int | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Upsert fixture map rows for vowels / word_decoding without touching lesson bodies."""
    changes: list[dict[str, Any]] = []
    now = datetime.now(timezone.utc)
    for spec in REPAIRS:
        lesson = (
            await db.execute(
                select(StudyLesson).where(StudyLesson.external_id == spec["external_id"])
            )
        ).scalar_one_or_none()
        if lesson is None:
            changes.append(
                {
                    "external_id": spec["external_id"],
                    "status": "lesson_missing",
                    "skill_id": spec["skill_id"],
                }
            )
            continue
        existing = (
            await db.execute(
                select(SelfStudySkillMapEntry).where(
                    SelfStudySkillMapEntry.lesson_id == lesson.id,
                    SelfStudySkillMapEntry.skill_id == spec["skill_id"],
                )
            )
        ).scalar_one_or_none()
        payload = {
            "lesson_id": lesson.id,
            "external_id": lesson.external_id,
            "title": lesson.title,
            "skill_id": spec["skill_id"],
            "objective_ids": spec["objective_ids"],
            "action": "create" if existing is None else "update",
        }
        if dry_run:
            changes.append({**payload, "dry_run": True})
            continue
        if existing is None:
            existing = SelfStudySkillMapEntry(
                lesson_id=lesson.id,
                skill_id=spec["skill_id"],
            )
            db.add(existing)
        existing.learning_objective_ar = spec["learning_objective_ar"]
        # Store objective IDs in instruction_language provenance slot (VARCHAR 16) is too small —
        # keep readable objective list prefixed in AR objective text and proficiency metadata.
        existing.proficiency = spec.get("proficiency")
        existing.difficulty = spec.get("difficulty")
        existing.sequence_hint = int(spec.get("sequence_hint") or 0)
        existing.independent_study_suitable = bool(spec.get("independent_study_suitable"))
        existing.has_visual_explanation = bool(spec.get("has_visual_explanation"))
        existing.approval_status = "fixture"
        existing.approved_by_user_id = admin_user_id
        existing.approved_at = now
        import json

        # Encode objective coverage for planners/audits (no lesson body edits)
        existing.prerequisites_json = json.dumps(
            {
                "covers_objectives": spec["objective_ids"],
                "mapping_repair": "foundation_vow_dec_2026-04",
            },
            ensure_ascii=False,
        )
        changes.append({**payload, "entry_id": existing.id if existing.id else None})
    if not dry_run:
        await db.flush()
        for c in changes:
            if c.get("action") in ("create", "update") and c.get("external_id"):
                lesson = (
                    await db.execute(
                        select(StudyLesson).where(StudyLesson.external_id == c["external_id"])
                    )
                ).scalar_one_or_none()
                if lesson:
                    row = (
                        await db.execute(
                            select(SelfStudySkillMapEntry).where(
                                SelfStudySkillMapEntry.lesson_id == lesson.id,
                                SelfStudySkillMapEntry.skill_id == c["skill_id"],
                            )
                        )
                    ).scalar_one_or_none()
                    if row:
                        c["entry_id"] = row.id
    return {
        "dry_run": dry_run,
        "repairs": changes,
        "missing_content_specs": MISSING_CONTENT_SPECS,
        "note": "Lesson content unchanged. Fixture map skill_id corrected to vowels/word_decoding.",
    }


def educational_spec_report() -> dict[str, Any]:
    return {
        "resolved_by_remap": [
            {
                "objective_id": "OBJ-VOW-SHORT-F1",
                "lesson_external_id": "MAD-AR-0004",
                "rationale": "Lesson title and activities identify fatha/kasra/damma marks.",
            },
            {
                "objective_id": "OBJ-VOW-BLEND-F2",
                "lesson_external_id": "MAD-AR-0004",
                "rationale": "Activities require selecting open/closed/kasra letter forms (بَ/بُ/بِ) — letter+vowel blending.",
            },
            {
                "objective_id": "OBJ-DEC-WORD-F2",
                "lesson_external_id": "MAD-AR-0007",
                "rationale": "Five letter_order activities build familiar words from letters.",
            },
        ],
        "still_missing": MISSING_CONTENT_SPECS,
    }
