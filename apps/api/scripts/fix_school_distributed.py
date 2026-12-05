"""Ensure school_distributed column exists and defaults to off for all lessons."""

from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

API = Path("/www/madrasti/apps/api")
if not API.exists():
    API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))
os.chdir(API)

from dotenv import load_dotenv

load_dotenv(API / ".env")

from sqlalchemy import text
from app.db.session import AsyncSessionLocal


async def main() -> None:
    async with AsyncSessionLocal() as db:
        try:
            await db.execute(
                text(
                    "ALTER TABLE study_lessons ADD COLUMN school_distributed TINYINT(1) NOT NULL DEFAULT 0"
                )
            )
            await db.commit()
            print("added school_distributed")
        except Exception as e:
            await db.rollback()
            print("column ok/exists:", type(e).__name__)

        await db.execute(text("UPDATE study_lessons SET school_distributed = 0"))
        await db.commit()
        rows = (
            await db.execute(
                text(
                    "SELECT id, title, status, school_distributed FROM study_lessons WHERE status = 'published'"
                )
            )
        ).all()
        for r in rows:
            print(dict(r._mapping))


if __name__ == "__main__":
    asyncio.run(main())
