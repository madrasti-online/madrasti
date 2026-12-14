"""Public reads for the guest phone screens. No lesson body is returned."""

from __future__ import annotations

import json
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import get_db
from app.models import Organisation, TutorProfile
from app.models.study import StudyLesson, StudyLessonVersion
from app.services.geo import country_for_request

router = APIRouter()

_GUEST_LESSON = "MAD-AR-0027"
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


def _first_audio(node: object) -> str | None:
    if isinstance(node, dict):
        if node.get("audio_playback_allowed") is not False:
            for key in _AUDIO_KEYS:
                found = _audio_url(node.get(key))
                if found:
                    return found
        for child in node.values():
            found = _first_audio(child)
            if found:
                return found
    elif isinstance(node, list):
        for child in node:
            found = _first_audio(child)
            if found:
                return found
    return None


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
    """One Level 2 story for the guest trial. Title and audio only."""
    lesson = (
        await db.execute(select(StudyLesson).where(StudyLesson.external_id == _GUEST_LESSON))
    ).scalar_one_or_none()
    if lesson is None:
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
    audio = None
    if version and version.content_json:
        try:
            audio = _first_audio(json.loads(version.content_json))
        except json.JSONDecodeError:
            audio = None
    return {
        "external_id": lesson.external_id,
        "title": lesson.title,
        "category": lesson.category,
        "level": lesson.proficiency or lesson.difficulty,
        "minutes": lesson.estimated_minutes,
        "audio_url": audio,
    }
