"""Duplicate prevention: exact fingerprints + semantic cosine similarity."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.study import StudyContentIndex
from app.modules.study.arabic import fingerprint_text, normalize_arabic
from app.modules.study.embeddings import (
    cosine_similarity,
    current_embedding_model,
    embed_text,
    embedding_from_bytes,
    embedding_status,
    embedding_to_bytes,
    is_degraded,
)


async def index_content(
    db: AsyncSession,
    *,
    source_type: str,
    source_id: str,
    field_name: str,
    text: str,
) -> StudyContentIndex:
    norm = normalize_arabic(text)
    fp = fingerprint_text(text)
    vec = embed_text(text)
    row = StudyContentIndex(
        source_type=source_type,
        source_id=str(source_id),
        field_name=field_name,
        text_raw=text,
        text_norm=norm,
        fingerprint=fp,
        embedding=embedding_to_bytes(vec),
        embedding_model=current_embedding_model(),
    )
    db.add(row)
    await db.flush()
    return row


async def find_duplicates(
    db: AsyncSession,
    *,
    text: str,
    source_type: str | None = None,
    exclude_source_id: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    threshold = float(settings.study_duplicate_similarity_threshold or 0.86)
    fp = fingerprint_text(text)
    query_vec = embed_text(text)
    stmt = select(StudyContentIndex)
    if source_type:
        stmt = stmt.where(StudyContentIndex.source_type == source_type)
    rows = (await db.execute(stmt.order_by(StudyContentIndex.id.desc()).limit(2000))).scalars().all()

    hits: list[dict[str, Any]] = []
    for row in rows:
        if exclude_source_id and row.source_id == str(exclude_source_id):
            continue
        exact = row.fingerprint == fp
        stored = embedding_from_bytes(row.embedding) or embed_text(row.text_norm)
        sim = cosine_similarity(query_vec, stored)
        if exact or sim >= threshold:
            hits.append(
                {
                    "id": row.id,
                    "source_type": row.source_type,
                    "source_id": row.source_id,
                    "field_name": row.field_name,
                    "text": row.text_raw[:500],
                    "fingerprint_match": exact,
                    "similarity": round(sim, 4),
                    "embedding_model": row.embedding_model or current_embedding_model(),
                    "threshold": threshold,
                    "degraded_backend": is_degraded(),
                }
            )
    hits.sort(key=lambda h: (h["fingerprint_match"], h["similarity"]), reverse=True)
    return hits[:limit]


def duplicate_engine_status() -> dict:
    st = embedding_status()
    return {
        **st,
        "method": "fingerprint + cosine similarity over stored BLOB embeddings (MariaDB, no pgvector)",
    }
