"""Approved knowledge retrieval. Never send the full corpus to DeepSeek."""

from __future__ import annotations

import math
import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.engagement import EngagementKbArticle
from app.modules.study.embeddings import cosine_similarity, embed_text, embedding_to_bytes, embedding_from_bytes

_slug_re = re.compile(r"[^a-z0-9]+")


def slugify(title: str) -> str:
    s = _slug_re.sub("-", (title or "").strip().lower()).strip("-")
    return (s or "article")[:160]


async def search_articles(db: AsyncSession, query: str, *, limit: int = 5) -> list[dict]:
    q = (query or "").strip()
    if not q:
        return []
    rows = (
        (
            await db.execute(
                select(EngagementKbArticle).where(
                    EngagementKbArticle.enabled.is_(True),
                    EngagementKbArticle.approved.is_(True),
                )
            )
        )
        .scalars()
        .all()
    )
    if not rows:
        return []
    qvec = embed_text(q)
    scored: list[tuple[float, EngagementKbArticle]] = []
    for row in rows:
        if row.embedding:
            try:
                vec = embedding_from_bytes(row.embedding)
                score = cosine_similarity(qvec, vec) if vec else _keyword_score(q, row)
            except Exception:
                score = _keyword_score(q, row)
        else:
            score = _keyword_score(q, row)
        if score > 0.08:
            scored.append((score, row))
    scored.sort(key=lambda x: x[0], reverse=True)
    out = []
    for score, row in scored[:limit]:
        out.append(
            {
                "id": row.id,
                "title": row.title,
                "category": row.category,
                "language": row.language,
                "snippet": (row.body or "")[:600],
                "source_url": row.source_url,
                "score": round(float(score), 4),
            }
        )
    return out


def _keyword_score(query: str, row: EngagementKbArticle) -> float:
    q = set(query.lower().split())
    text = f"{row.title} {row.body}".lower()
    hits = sum(1 for w in q if w and w in text)
    return hits / max(1, math.sqrt(len(q)))


async def upsert_embedding(db: AsyncSession, article: EngagementKbArticle) -> None:
    vec = embed_text(f"{article.title}\n{article.body}")
    article.embedding = embedding_to_bytes(vec)
    from app.modules.study.embeddings import current_embedding_model

    article.embedding_model = current_embedding_model()
