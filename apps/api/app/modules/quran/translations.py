"""Shared reader translations from the authenticated Quran Foundation Content API."""

from __future__ import annotations

import asyncio
import re
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from html.parser import HTMLParser
from typing import Annotated, Any
from weakref import WeakValueDictionary

import httpx
from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.quran import QuranChapter
from app.modules.quran import qf_client, settings_service
from app.modules.quran.access import require_quran_personal_access


class _Text(HTMLParser):
    """Keep translated text and line breaks, not markup or footnote references."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.hidden: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"script", "style", "template"} or (
            tag == "sup" and any(name in {"foot_note", "footnote"} for name, _ in attrs)
        ):
            self.hidden.append(tag)
        elif not self.hidden and tag in {"br", "p", "div", "li"}:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if self.hidden and self.hidden[-1] == tag:
            self.hidden.pop()
        elif not self.hidden and tag in {"p", "div", "li"}:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self.hidden:
            self.parts.append(data)


def _invalid() -> HTTPException:
    return HTTPException(502, "Quran Foundation returned invalid translation data")


def _plain(value: Any) -> str:
    if not isinstance(value, str):
        raise _invalid()
    parser = _Text()
    try:
        parser.feed(value)
        parser.close()
    except (ValueError, AssertionError) as exc:
        raise _invalid() from exc
    return "".join(parser.parts).strip()


async def _rows(db: AsyncSession, path: str, **params: Any) -> list:
    try:
        data = await qf_client.get_json(db, path, params=params, scopes=qf_client.TRANSLATION_SCOPE)
    except qf_client.QFClientError as exc:
        if exc.http_status == 404 and exc.error_type == "api_error":
            raise HTTPException(404, "Translation resource not found") from exc
        if exc.http_status == 504:
            raise HTTPException(504, "Quran Foundation timed out") from exc
        if exc.http_status in (400, 401, 403, 429, 503) or exc.error_type == "auth_failed":
            raise HTTPException(503, "Quran Foundation translations are unavailable") from exc
        raise HTTPException(502, "Quran Foundation translation request failed") from exc
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Quran Foundation timed out") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(502, "Quran Foundation translation request failed") from exc
    if not isinstance(data, dict) or not isinstance(data.get("translations"), list):
        raise _invalid()
    return data["translations"]


async def _catalog(db: AsyncSession) -> dict:
    editions = []
    seen = set()
    for row in await _rows(db, "/resources/translations"):
        if not isinstance(row, dict):
            raise _invalid()
        resource_id = row.get("id")
        name, language = _plain(row.get("name")), _plain(row.get("language_name"))
        if type(resource_id) is not int or resource_id <= 0 or resource_id in seen:
            raise _invalid()
        if not name or not language:
            raise _invalid()
        seen.add(resource_id)
        editions.append({"id": resource_id, "language": language, "name": name})
    editions.sort(key=lambda e: (e["language"].casefold(), e["name"].casefold(), e["id"]))
    return {"editions": editions}


async def _chapter(db: AsyncSession, env: str, edition: int, chapter: int) -> dict:
    verse_count = await db.scalar(
        select(QuranChapter.verses_count).where(
            QuranChapter.environment == env, QuranChapter.chapter_number == chapter,
        )
    )
    if not verse_count:
        raise HTTPException(404, "Chapter not in local Quran library")
    # This edition endpoint returns all rows matching chapter_number in one response.
    rows = await _rows(
        db, f"/quran/translations/{edition}", chapter_number=chapter,
        fields="verse_key,verse_number,chapter_id",
    )
    verses: dict[str, str] = {}
    seen = set()
    verse_pattern = re.compile(rf"{chapter}:([1-9][0-9]{{0,2}})")
    for row in rows:
        if not isinstance(row, dict):
            raise _invalid()
        if type(row.get("resource_id")) is not int or row["resource_id"] != edition:
            raise _invalid()
        key = row.get("verse_key")
        match = verse_pattern.fullmatch(key) if isinstance(key, str) else None
        if not match or key in seen:
            raise _invalid()
        number = int(match[1])
        if number > verse_count:
            raise _invalid()
        for field, expected in (("chapter_id", chapter), ("verse_number", number)):
            if field in row and (type(row[field]) is not int or row[field] != expected):
                raise _invalid()
        seen.add(key)
        text = _plain(row.get("text"))
        if text:
            verses[key] = text
    if not verses:
        raise HTTPException(404, "No translated verses for this chapter and edition")
    return {"verses": verses}


# Successful provider responses only. Shared content, never user/session data.
_Key = tuple[str, int, int]
_cache: OrderedDict[_Key, tuple[float, dict]] = OrderedDict()
_locks: WeakValueDictionary[_Key, asyncio.Lock] = WeakValueDictionary()
_TTL_SECONDS = 3600
_MAX_ENTRIES = 128


async def _cached(key: _Key, load: Callable[[], Awaitable[dict]]) -> dict:
    # Coalesce simultaneous requests to the same resource; failures remain retryable.
    async with _locks.setdefault(key, asyncio.Lock()):
        entry = _cache.get(key)
        if entry and entry[0] > time.monotonic():
            _cache.move_to_end(key)
            return entry[1]
        _cache.pop(key, None)
        value = await load()
        _cache[key] = (time.monotonic() + _TTL_SECONDS, value)
        if len(_cache) > _MAX_ENTRIES:
            _cache.popitem(last=False)
        return value


async def _reader_environment(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user),
) -> str:
    # Match the admin library preview and the shared /me player. No school or
    # programme is required to read translations; no learner data is accessed.
    if user.global_role != GlobalRole.platform_admin:
        await require_quran_personal_access(db)
    return await settings_service.get_environment(db)


def register_translation_routes(router: APIRouter) -> None:
    @router.get("/translations")
    async def editions(db: AsyncSession = Depends(get_db), env: str = Depends(_reader_environment)) -> dict:
        return await _cached((env, 0, 0), lambda: _catalog(db))

    @router.get("/translations/{edition_id}/chapters/{chapter_number}")
    async def translated_chapter(
        edition_id: Annotated[int, Path(gt=0)],
        chapter_number: Annotated[int, Path(ge=1, le=114)],
        db: AsyncSession = Depends(get_db),
        env: str = Depends(_reader_environment),
    ) -> dict:
        return await _cached(
            (env, edition_id, chapter_number), lambda: _chapter(db, env, edition_id, chapter_number)
        )
