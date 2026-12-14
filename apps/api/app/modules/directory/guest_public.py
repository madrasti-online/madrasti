"""Public reads for the guest phone screens."""

from __future__ import annotations

import json
import random
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.models import Organisation, TutorProfile
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.services.geo import country_for_request

router = APIRouter()

_GUEST_LESSON = "MAD-AR-0095"
_GUEST_CHAPTER = 1
_AUDIO_KEYS = ("audio_url", "audio", "reference_audio_url")


def _audio_url(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    url = value.strip()
    lower = url.lower().split("?", 1)[0]
    if not lower.endswith((".mp3", ".m4a", ".wav", ".ogg", ".aac")):
        return None
    if url.startswith("http") or url.startswith("/"):
        return url
    return None


class GuestAnswer(BaseModel):
    activity_id: int
    question_index: int = 0
    option_index: int | None = None
    token_ids: list[str] = Field(default_factory=list)


def _load_payload(raw: str | None) -> dict:
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def _piece(token: object, index: int) -> dict | None:
    if isinstance(token, dict):
        text = str(token.get("text") or token.get("label") or "").strip()
        if not text:
            return None
        return {"id": str(token.get("id") or index), "text": text}
    text = str(token).strip()
    if not text:
        return None
    return {"id": str(index), "text": text}


def _public_tasks(activities: list[StudyActivity]) -> list[dict]:
    tasks: list[dict] = []
    for activity in activities:
        payload = _load_payload(activity.payload_json)
        prompt = str(payload.get("prompt") or activity.title or "")
        questions = payload.get("questions") if isinstance(payload.get("questions"), list) else []
        if questions:
            for index, question in enumerate(questions):
                if not isinstance(question, dict):
                    continue
                options = [str(item) for item in (question.get("options") or []) if str(item).strip()]
                if not options:
                    continue
                tasks.append(
                    {
                        "id": activity.id,
                        "question_index": index,
                        "kind": "choice",
                        "prompt": str(question.get("prompt") or prompt),
                        "options": options,
                    }
                )
            continue
        pieces: list[dict] = []
        tokens = payload.get("tokens") if isinstance(payload.get("tokens"), list) else []
        cards = payload.get("cards") if isinstance(payload.get("cards"), list) else []
        source = tokens or cards
        for index, token in enumerate(source):
            piece = _piece(token, index)
            if piece:
                pieces.append(piece)
        if not pieces:
            continue
        random.shuffle(pieces)
        tasks.append(
            {
                "id": activity.id,
                "question_index": 0,
                "kind": "order",
                "prompt": prompt,
                "tokens": pieces,
            }
        )
    return tasks


def _expected_order(payload: dict) -> list[str]:
    expected = [str(item) for item in (payload.get("correct_token_ids") or [])]
    if expected:
        return expected
    cards = payload.get("cards") if isinstance(payload.get("cards"), list) else []
    rows = [card for card in cards if isinstance(card, dict) and card.get("id") is not None]
    rows.sort(key=lambda card: int(card.get("order") or 0))
    return [str(card.get("id")) for card in rows]


def _answer_correct(payload: dict, body: GuestAnswer) -> bool:
    questions = payload.get("questions") if isinstance(payload.get("questions"), list) else []
    if questions and body.option_index is not None:
        question = questions[body.question_index] if 0 <= body.question_index < len(questions) else None
        if not isinstance(question, dict):
            return False
        try:
            return int(body.option_index) == int(question.get("answer_index") or 0)
        except (TypeError, ValueError):
            return False
    if body.token_ids:
        return [str(item) for item in body.token_ids] == _expected_order(payload)
    return False


async def _guest_lesson_row(db: AsyncSession) -> tuple[StudyLesson, list[StudyActivity], dict]:
    lesson = (
        await db.execute(select(StudyLesson).where(StudyLesson.external_id == _GUEST_LESSON))
    ).scalar_one_or_none()
    if lesson is None or lesson.status != "published":
        raise HTTPException(status_code=404, detail="Lesson not found")
    version = (
        await db.execute(
            select(StudyLessonVersion)
            .where(
                StudyLessonVersion.lesson_id == lesson.id,
                StudyLessonVersion.version == lesson.current_version,
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    activities = (
        await db.execute(
            select(StudyActivity)
            .where(StudyActivity.lesson_id == lesson.id)
            .order_by(StudyActivity.sequence, StudyActivity.id)
        )
    ).scalars().all()
    from app.modules.study.curriculum_batch_import import sanitize_content_for_student
    from app.modules.study.lesson_flow import normalize_page_media

    content = {}
    if version and version.content_json:
        try:
            parsed = json.loads(version.content_json)
            content = parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            content = {}
    content = sanitize_content_for_student(content)
    pages_raw = content.get("pages") if isinstance(content.get("pages"), list) else []
    pages = [normalize_page_media(page) if isinstance(page, dict) else page for page in pages_raw]
    return lesson, list(activities), {"pages": pages}


def _public_pages(pages: list) -> list[dict]:
    out: list[dict] = []
    for page in pages:
        if not isinstance(page, dict):
            continue
        audio = None
        if page.get("audio_playback_allowed") is not False:
            audio = _audio_url(page.get("audio_url") or page.get("audio"))
        image = page.get("image_url") or page.get("image")
        out.append(
            {
                "title": str(page.get("title") or ""),
                "text": str(page.get("text") or page.get("sentence") or ""),
                "image_url": str(image) if image else None,
                "audio_url": audio,
            }
        )
    return out


@router.get("/places")
async def guest_places(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    """Countries and cities that already have a public school or tutor listing."""
    school_stmt = select(Organisation.country_code, Organisation.city).where(Organisation.is_listed.is_(True))
    tutor_stmt = select(TutorProfile.country_code, TutorProfile.city).where(TutorProfile.is_listed.is_(True))
    if settings.environment == "production":
        school_stmt = school_stmt.where(~Organisation.slug.like("demo-%"))
        tutor_stmt = tutor_stmt.where(~TutorProfile.slug.like("demo-%"))
    schools = (await db.execute(school_stmt)).all()
    tutors = (await db.execute(tutor_stmt)).all()
    cities: dict[str, set[str]] = defaultdict(set)
    for code, city in [*schools, *tutors]:
        country = (code or "").strip().upper()
        if len(country) != 2:
            continue
        name = (city or "").strip()
        if name:
            cities[country].add(name)
    return {
        "visitor_country": country_for_request(request),
        "countries": [
            {"code": code, "cities": sorted(names)}
            for code, names in sorted(cities.items())
        ],
    }


@router.get("/guest-lesson")
async def guest_lesson(db: AsyncSession = Depends(get_db)) -> dict:
    """Published MAD-AR-0095 for the guest trial: pages, pictures, audio, and questions."""
    lesson, activities, content = await _guest_lesson_row(db)
    return {
        "id": lesson.id,
        "external_id": lesson.external_id,
        "title": lesson.title,
        "category": lesson.category,
        "level": lesson.proficiency or lesson.difficulty,
        "minutes": lesson.estimated_minutes,
        "pages": _public_pages(content["pages"]),
        "activities": _public_tasks(activities),
    }


@router.post("/guest-lesson/check")
async def guest_lesson_check(body: GuestAnswer, db: AsyncSession = Depends(get_db)) -> dict:
    """Check one guest answer. The correct key stays on the server."""
    lesson, activities, _content = await _guest_lesson_row(db)
    activity = next((row for row in activities if row.id == body.activity_id and row.lesson_id == lesson.id), None)
    if activity is None:
        raise HTTPException(status_code=404, detail="Question not found")
    return {"correct": _answer_correct(_load_payload(activity.payload_json), body)}


@router.get("/guest-quran")
async def guest_quran(db: AsyncSession = Depends(get_db)) -> dict:
    """Al-Fatiha only: local text, reciter audio, and the live translation catalog."""
    from app.modules.quran import settings_service as qsettings
    from app.modules.quran.player import play_chapter
    from app.modules.quran.translations import _catalog, _chapter

    try:
        player = await play_chapter(db, chapter_number=_GUEST_CHAPTER)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Quran text could not be loaded") from exc
    chapter = player.get("chapter") if isinstance(player.get("chapter"), dict) else {}
    verses = []
    for verse in player.get("verses") or []:
        if not isinstance(verse, dict):
            continue
        words = []
        for word in verse.get("words") or []:
            if isinstance(word, dict) and word.get("text_uthmani"):
                words.append({"position": word.get("position"), "text": str(word["text_uthmani"])})
        verses.append(
            {
                "verse_number": verse.get("verse_number"),
                "verse_key": verse.get("verse_key"),
                "text_uthmani": verse.get("text_uthmani") or "",
                "words": words,
            }
        )
    stamps = []
    for index, stamp in enumerate(player.get("timestamps") or []):
        if not isinstance(stamp, dict):
            continue
        number = stamp.get("verse_number")
        key = stamp.get("verse_key")
        if number is None and isinstance(key, str) and ":" in key:
            try:
                number = int(key.rsplit(":", 1)[1])
            except ValueError:
                number = None
        if number is None and index < len(verses):
            number = verses[index].get("verse_number") or index + 1
        stamps.append(
            {
                "verse_number": number,
                "verse_key": key if isinstance(key, str) else f"{_GUEST_CHAPTER}:{number}",
                "timestamp_from": stamp.get("timestamp_from"),
                "timestamp_to": stamp.get("timestamp_to"),
                "segments": stamp.get("segments") or [],
            }
        )
    audio = player.get("audio") if isinstance(player.get("audio"), dict) else {}
    edition = None
    meanings: dict[str, str] = {}
    try:
        env = await qsettings.get_environment(db)
        catalog = await _catalog(db)
        rows = catalog.get("editions") if isinstance(catalog, dict) else []
        readable = [
            row for row in rows
            if isinstance(row, dict) and "transliterat" not in str(row.get("name") or "").lower()
        ]
        english = [row for row in readable if str(row.get("language") or "").lower() == "english"]
        picked = (english or readable or [None])[0]
        if isinstance(picked, dict):
            edition = {"id": picked["id"], "language": picked["language"], "name": picked["name"]}
            chapter_meanings = await _chapter(db, env, int(picked["id"]), _GUEST_CHAPTER)
            raw = chapter_meanings.get("verses") if isinstance(chapter_meanings, dict) else {}
            if isinstance(raw, dict):
                meanings = {str(key): str(value) for key, value in raw.items() if value}
    except Exception:
        edition = None
        meanings = {}
    return {
        "chapter_number": _GUEST_CHAPTER,
        "name_arabic": chapter.get("name_arabic"),
        "name_simple": chapter.get("name_simple"),
        "audio_url": audio.get("audio_url"),
        "verses": verses,
        "timestamps": stamps,
        "edition": edition,
        "meanings": meanings,
    }


@router.get("/guest-quran/translations")
async def guest_quran_translations(db: AsyncSession = Depends(get_db)) -> dict:
    """Every translation the Quran catalog offers. Chapter text is loaded after a choice."""
    from app.modules.quran.translations import _catalog

    try:
        catalog = await _catalog(db)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Translations could not be loaded") from exc
    rows = catalog.get("editions") if isinstance(catalog, dict) else []
    editions = [
        {"id": row["id"], "language": row["language"], "name": row["name"]}
        for row in rows
        if isinstance(row, dict) and row.get("id") and row.get("language") and row.get("name")
    ]
    return {"editions": editions}


@router.get("/guest-quran/translations/{edition_id}")
async def guest_quran_translation(edition_id: int, db: AsyncSession = Depends(get_db)) -> dict:
    """Al-Fatiha in one chosen translation."""
    from app.modules.quran import settings_service as qsettings
    from app.modules.quran.translations import _catalog, _chapter

    try:
        env = await qsettings.get_environment(db)
        catalog = await _catalog(db)
        rows = catalog.get("editions") if isinstance(catalog, dict) else []
        picked = next((row for row in rows if isinstance(row, dict) and row.get("id") == edition_id), None)
        if not isinstance(picked, dict):
            raise HTTPException(status_code=404, detail="Translation not found")
        chapter_meanings = await _chapter(db, env, edition_id, _GUEST_CHAPTER)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Translation could not be loaded") from exc
    raw = chapter_meanings.get("verses") if isinstance(chapter_meanings, dict) else {}
    meanings = {str(key): str(value) for key, value in raw.items() if value} if isinstance(raw, dict) else {}
    return {
        "edition": {"id": picked["id"], "language": picked["language"], "name": picked["name"]},
        "meanings": meanings,
    }
