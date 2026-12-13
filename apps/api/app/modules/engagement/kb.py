"""Approved knowledge retrieval. Never send the full corpus to DeepSeek."""

from __future__ import annotations

import json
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


def _parse_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x).strip() for x in data if str(x).strip()]
    except json.JSONDecodeError:
        pass
    return [p.strip() for p in raw.split("|") if p.strip()]


def sync_publication_flags(article: EngagementKbArticle) -> None:
    """Keep legacy approved/enabled in sync with status."""
    status = (article.status or "draft").strip().lower()
    if status not in {"draft", "published", "archived"}:
        status = "draft"
        article.status = status
    if status == "published":
        article.approved = True
        article.enabled = True
    elif status == "archived":
        article.approved = False
        article.enabled = False
    else:
        article.approved = False
        article.enabled = True


def _is_published(row: EngagementKbArticle) -> bool:
    status = (row.status or "").strip().lower()
    if status == "published":
        return True
    if status in {"draft", "archived"}:
        return False
    # Legacy rows before status column
    return bool(row.enabled and row.approved)


def _search_blob(row: EngagementKbArticle) -> str:
    parts = [
        row.title or "",
        row.body or "",
        row.keywords or "",
        row.related_services or "",
        row.target_audience or "",
        " ".join(_parse_json_list(row.questions_json)),
    ]
    return " ".join(parts)


async def search_articles(db: AsyncSession, query: str, *, limit: int = 5, language: str | None = None) -> list[dict]:
    q = (query or "").strip()
    if not q:
        return []
    stmt = select(EngagementKbArticle)
    rows = (await db.execute(stmt)).scalars().all()
    published = [r for r in rows if _is_published(r)]
    if language:
        lang = language.lower()[:8]
        preferred = [r for r in published if (r.language or "").lower() == lang]
        if preferred:
            published = preferred + [r for r in published if r not in preferred]
    if not published:
        return []
    qvec = embed_text(q)
    scored: list[tuple[float, EngagementKbArticle]] = []
    for row in published:
        if row.embedding:
            try:
                vec = embedding_from_bytes(row.embedding)
                score = cosine_similarity(qvec, vec) if vec else _keyword_score(q, row)
            except Exception:
                score = _keyword_score(q, row)
        else:
            score = _keyword_score(q, row)
        # Boost when an alternate question matches closely
        for alt in _parse_json_list(row.questions_json):
            if alt.lower() in q.lower() or q.lower() in alt.lower():
                score = max(score, 0.55)
        # Priority slight boost (0–100 → up to +0.05)
        try:
            score += min(0.05, max(0, int(row.priority or 50) - 50) / 1000.0)
        except (TypeError, ValueError):
            pass
        if score > 0.08:
            scored.append((score, row))
    scored.sort(key=lambda x: x[0], reverse=True)
    out = []
    for score, row in scored[:limit]:
        urls = _parse_json_list(row.urls_json)
        if row.source_url and row.source_url not in urls:
            urls = [row.source_url] + urls
        out.append(
            {
                "id": row.id,
                "title": row.title,
                "category": row.category,
                "language": row.language,
                "snippet": (row.body or "")[:600],
                "source_url": row.source_url,
                "urls": urls[:6],
                "target_audience": row.target_audience,
                "score": round(float(score), 4),
            }
        )
    return out


def _keyword_score(query: str, row: EngagementKbArticle) -> float:
    q = set(query.lower().split())
    text = _search_blob(row).lower()
    hits = sum(1 for w in q if w and w in text)
    return hits / max(1, math.sqrt(len(q)))


async def upsert_embedding(db: AsyncSession, article: EngagementKbArticle) -> None:
    blob = _search_blob(article)
    vec = embed_text(blob)
    article.embedding = embedding_to_bytes(vec)
    from app.modules.study.embeddings import current_embedding_model

    article.embedding_model = current_embedding_model()


def article_from_fields(
    *,
    title: str,
    body: str,
    language: str = "en",
    category: str = "general",
    questions: list[str] | None = None,
    target_audience: str | None = None,
    keywords: str | None = None,
    related_services: str | None = None,
    urls: list[str] | None = None,
    source_url: str | None = None,
    source_reference: str | None = None,
    status: str = "draft",
    priority: int = 50,
) -> EngagementKbArticle:
    row = EngagementKbArticle(
        slug=slugify(title),
        title=title,
        body=body,
        language=language,
        category=category,
        questions_json=json.dumps(questions or [], ensure_ascii=False) if questions else None,
        target_audience=target_audience,
        keywords=keywords,
        related_services=related_services,
        urls_json=json.dumps(urls or [], ensure_ascii=False) if urls else None,
        source_url=source_url,
        source_reference=source_reference,
        status=status,
        priority=priority,
    )
    sync_publication_flags(row)
    return row
