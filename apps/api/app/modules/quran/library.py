"""Local Quran library reads (Content Sync materialised rows)."""

from __future__ import annotations

from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranChapter, QuranVerse, QuranWord
from app.modules.quran import settings_service as qsettings


async def library_stats(db: AsyncSession) -> dict[str, Any]:
    cfg = await qsettings.get_config(db)
    env = cfg["environment"]
    chapters = await db.scalar(
        select(func.count()).select_from(QuranChapter).where(QuranChapter.environment == env)
    ) or 0
    verses = await db.scalar(
        select(func.count()).select_from(QuranVerse).where(QuranVerse.environment == env)
    ) or 0
    words = await db.scalar(
        select(func.count()).select_from(QuranWord).where(QuranWord.environment == env)
    ) or 0
    return {
        "environment": env,
        "chapters": int(chapters),
        "verses": int(verses),
        "words": int(words),
        "ready": int(chapters) >= 114 and int(verses) >= 6000,
    }


async def list_chapters(db: AsyncSession) -> list[dict[str, Any]]:
    cfg = await qsettings.get_config(db)
    rows = (
        await db.execute(
            select(QuranChapter)
            .where(QuranChapter.environment == cfg["environment"])
            .order_by(QuranChapter.chapter_number)
        )
    ).scalars().all()
    return [_chapter_dict(r) for r in rows]


async def get_chapter(db: AsyncSession, chapter_number: int) -> dict[str, Any] | None:
    cfg = await qsettings.get_config(db)
    chapter = (
        await db.execute(
            select(QuranChapter).where(
                QuranChapter.environment == cfg["environment"],
                QuranChapter.chapter_number == chapter_number,
            )
        )
    ).scalar_one_or_none()
    if not chapter:
        return None
    verses = (
        await db.execute(
            select(QuranVerse)
            .where(
                QuranVerse.environment == cfg["environment"],
                QuranVerse.chapter_number == chapter_number,
            )
            .order_by(QuranVerse.verse_number)
        )
    ).scalars().all()
    return {
        **_chapter_dict(chapter),
        "verses": [_verse_dict(v, include_text=True) for v in verses],
    }


async def get_verse_with_words(db: AsyncSession, verse_key: str) -> dict[str, Any] | None:
    cfg = await qsettings.get_config(db)
    verse = (
        await db.execute(
            select(QuranVerse).where(
                QuranVerse.environment == cfg["environment"],
                QuranVerse.verse_key == verse_key,
            )
        )
    ).scalar_one_or_none()
    if not verse:
        return None
    words = (
        await db.execute(
            select(QuranWord)
            .where(
                QuranWord.environment == cfg["environment"],
                QuranWord.verse_key == verse_key,
            )
            .order_by(QuranWord.position)
        )
    ).scalars().all()
    return {
        **_verse_dict(verse, include_text=True),
        "words": [_word_dict(w) for w in words],
    }


def _chapter_dict(row: QuranChapter) -> dict[str, Any]:
    return {
        "id": row.id,
        "provider_id": row.provider_id,
        "chapter_number": row.chapter_number,
        "name_arabic": row.name_arabic,
        "name_simple": row.name_simple,
        "name_complex": row.name_complex,
        "revelation_place": row.revelation_place,
        "verses_count": row.verses_count,
        "bismillah_pre": row.bismillah_pre,
    }


def _verse_dict(row: QuranVerse, *, include_text: bool = False) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": row.id,
        "provider_id": row.provider_id,
        "chapter_number": row.chapter_number,
        "verse_number": row.verse_number,
        "verse_index": row.verse_index,
        "verse_key": row.verse_key,
    }
    if include_text:
        out["text_uthmani"] = row.text_uthmani
    return out


def _word_dict(row: QuranWord) -> dict[str, Any]:
    return {
        "id": row.id,
        "provider_id": row.provider_id,
        "position": row.position,
        "location": row.location,
        "char_type_name": row.char_type_name,
        "text_uthmani": row.text_uthmani,
        "text_imlaei": row.text_imlaei,
        "text_indopak_nastaleeq": row.text_indopak_nastaleeq,
    }
