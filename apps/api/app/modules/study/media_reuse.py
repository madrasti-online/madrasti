"""Search approved educational assets before generating new media."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyEducationalAsset, StudyMediaAsset


def _tokens(text: str) -> list[str]:
    return [t for t in re.split(r"[\s,،؛;/|]+", (text or "").strip()) if t]


async def find_reusable_images(
    db: AsyncSession,
    *,
    query: str | None = None,
    category: str | None = None,
    tags: list[str] | None = None,
    concept: str | None = None,
    limit: int = 12,
) -> list[dict[str, Any]]:
    """Rank active library illustrations for reuse (no generation)."""
    stmt = select(StudyEducationalAsset).where(
        StudyEducationalAsset.status == "active",
        StudyEducationalAsset.kind.in_(("illustration", "icon", "character_pose", "reward")),
    )
    if category:
        stmt = stmt.where(StudyEducationalAsset.category == category)
    rows = (await db.execute(stmt.order_by(StudyEducationalAsset.usage_count.desc()).limit(200))).scalars().all()

    needles = _tokens(" ".join(filter(None, [query, concept, *(tags or [])])))
    scored: list[tuple[int, StudyEducationalAsset]] = []
    for row in rows:
        blob_parts = [
            row.name_ar or "",
            row.name_en or "",
            row.category or "",
            row.subcategory or "",
            row.keywords_ar or "",
            row.tags_json or "",
        ]
        blob = " ".join(blob_parts).lower()
        score = 0
        for n in needles:
            if n.lower() in blob:
                score += 3
        if tags:
            try:
                row_tags = json.loads(row.tags_json or "[]")
            except json.JSONDecodeError:
                row_tags = []
            for t in tags:
                if t in row_tags:
                    score += 5
        if concept and concept in (row.name_ar or ""):
            score += 8
        if score > 0 or not needles:
            scored.append((score + int(row.usage_count or 0), row))
    scored.sort(key=lambda x: x[0], reverse=True)
    out = []
    for score, row in scored[:limit]:
        out.append(
            {
                "id": row.id,
                "asset_uid": row.asset_uid,
                "name_ar": row.name_ar,
                "category": row.category,
                "public_url": row.public_url,
                "kind": row.kind,
                "score": score,
                "reuse": True,
            }
        )
    return out


async def find_reusable_audio(
    db: AsyncSession,
    *,
    exact_text: str,
    voice_profile: str | None = None,
) -> dict[str, Any] | None:
    """Reuse only when exact spoken text (with diacritics) matches."""
    text = (exact_text or "").strip()
    if not text:
        return None
    # StudyMediaAsset stores title; spoken text often in title for uploaded audio
    stmt = select(StudyMediaAsset).where(StudyMediaAsset.kind.in_(("audio", "sound", "narration")))
    rows = (await db.execute(stmt.limit(500))).scalars().all()
    for row in rows:
        title = (row.title or "").strip()
        if title == text:
            if voice_profile and voice_profile not in title:
                continue
            return {
                "id": row.id,
                "url": row.public_url,
                "title": row.title,
                "reuse": True,
                "exact_text": text,
            }
    # Educational library sounds
    assets = (
        await db.execute(
            select(StudyEducationalAsset).where(
                StudyEducationalAsset.kind == "sound",
                StudyEducationalAsset.status == "active",
                or_(
                    StudyEducationalAsset.name_ar == text,
                    StudyEducationalAsset.keywords_ar == text,
                ),
            )
        )
    ).scalars().all()
    if assets:
        a = assets[0]
        return {
            "id": a.id,
            "asset_uid": a.asset_uid,
            "url": a.public_url,
            "title": a.name_ar,
            "reuse": True,
            "exact_text": text,
        }
    return None


def media_requirements_for_wizard(payload: dict[str, Any]) -> dict[str, Any]:
    """Structured media plan for future lesson generation (no paid calls)."""
    pages = payload.get("pages") if isinstance(payload.get("pages"), list) else []
    vocab = payload.get("vocabulary") if isinstance(payload.get("vocabulary"), list) else []
    return {
        "cover_required": True,
        "page_illustrations": [
            {"page_id": p.get("id"), "concept": p.get("text") or p.get("title"), "status": "search_library"}
            for p in pages
            if isinstance(p, dict)
        ],
        "vocabulary_images": [
            {"word": v.get("word") if isinstance(v, dict) else str(v), "status": "search_library"}
            for v in vocab
        ],
        "audio": {
            "narration_pages": len(pages),
            "pronunciation_words": len(vocab),
            "provider_gate": "deepgram_arabic_tts_unavailable",
            "status": "pending_manual_or_unsupported",
        },
        "workflow": [
            "generate_structured_content",
            "select_visual_templates",
            "select_game_templates",
            "identify_illustrations",
            "identify_vocabulary",
            "identify_audio",
            "search_approved_assets",
            "reuse_or_request_generation",
            "estimate_cost",
            "budget_approval",
            "generate_missing",
            "save_assets",
            "link_to_pages",
            "validate",
            "admin_review",
        ],
    }
