"""Seed a few approved public knowledge articles (no secrets)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.engagement import EngagementKbArticle
from app.modules.engagement import kb as kb_svc

ARTICLES = [
    {
        "slug": "what-is-madrasti",
        "title": "What is Madrasti?",
        "language": "en",
        "category": "product",
        "body": "Madrasti is an online platform for Quran, Arabic, school learning and private tutoring. Official site: https://madrasti.online",
    },
    {
        "slug": "how-to-register",
        "title": "How to register",
        "language": "en",
        "category": "onboarding",
        "body": "Schools register at https://madrasti.online/register/school. Tutors register at https://madrasti.online/register/tutor. Parents and learners create an account from https://madrasti.online/auth?mode=register",
    },
    {
        "slug": "support-hours",
        "title": "Support",
        "language": "en",
        "category": "cs",
        "body": "Email support@madrasti.online. The assistant cannot process refunds, cancellations, or password resets in chat. A human will take over when needed.",
    },
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        n = 0
        for art in ARTICLES:
            exists = (
                await db.execute(select(EngagementKbArticle).where(EngagementKbArticle.slug == art["slug"]))
            ).scalar_one_or_none()
            if exists:
                continue
            row = EngagementKbArticle(
                slug=art["slug"],
                title=art["title"],
                body=art["body"],
                language=art["language"],
                category=art["category"],
                enabled=True,
                approved=True,
            )
            db.add(row)
            await db.flush()
            await kb_svc.upsert_embedding(db, row)
            n += 1
        await db.commit()
    print("kb_seeded", n)


if __name__ == "__main__":
    asyncio.run(main())
