"""Public reads for the guest phone screens."""

from __future__ import annotations

import json
import random
from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Query, Request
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
    external_id: str | None = None


_DEMO_KEY = "free_app_demo"


async def _free_demo(db: AsyncSession) -> tuple[list[str], list[dict]]:
    """Lessons and Quran parts an admin marked free. Empty setting keeps the original trial."""
    from app.services.platform_settings import get_raw

    lessons = [_GUEST_LESSON]
    quran = [{"chapter": _GUEST_CHAPTER, "verse_from": None, "verse_to": None}]
    raw = await get_raw(db, _DEMO_KEY)
    if not raw:
        return lessons, quran
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return lessons, quran
    if not isinstance(data, dict):
        return lessons, quran
    picked = [str(item).strip() for item in data.get("lessons") or [] if str(item).strip().startswith("MAD-AR-")]
    if picked:
        lessons = picked
    parts = []
    for item in data.get("quran") or []:
        if not isinstance(item, dict):
            continue
        try:
            chapter = int(item.get("chapter"))
        except (TypeError, ValueError):
            continue
        if chapter < 1 or chapter > 114:
            continue
        start = item.get("from")
        end = item.get("to")
        parts.append(
            {
                "chapter": chapter,
                "verse_from": int(start) if str(start or "").isdigit() else None,
                "verse_to": int(end) if str(end or "").isdigit() else None,
            }
        )
    if parts:
        quran = parts
    return lessons, quran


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


async def _guest_lesson_row(db: AsyncSession, external_id: str | None = None) -> tuple[StudyLesson, list[StudyActivity], dict]:
    lessons, _quran = await _free_demo(db)
    wanted = (external_id or "").strip() or lessons[0]
    if wanted not in lessons:
        raise HTTPException(status_code=404, detail="Lesson not found")
    lesson = (
        await db.execute(select(StudyLesson).where(StudyLesson.external_id == wanted))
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


def _question_count(activities: list[StudyActivity]) -> int:
    """How many guest questions a lesson will show, without shuffling order tasks."""
    total = 0
    for activity in activities:
        payload = _load_payload(activity.payload_json)
        questions = payload.get("questions") if isinstance(payload.get("questions"), list) else []
        if questions:
            for question in questions:
                if not isinstance(question, dict):
                    continue
                options = [str(item) for item in (question.get("options") or []) if str(item).strip()]
                if options:
                    total += 1
            continue
        tokens = payload.get("tokens") if isinstance(payload.get("tokens"), list) else []
        cards = payload.get("cards") if isinstance(payload.get("cards"), list) else []
        source = tokens or cards
        if any(_piece(token, index) for index, token in enumerate(source)):
            total += 1
    return total


def _ayah_count(part: dict, total: int | None) -> int | None:
    start = part.get("verse_from")
    end = part.get("verse_to")
    if start and end:
        return max(int(end) - int(start) + 1, 0)
    if start and total:
        return max(int(total) - int(start) + 1, 0)
    if end:
        return int(end)
    return total or None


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


@router.get("/guest-lessons")
async def guest_lessons(db: AsyncSession = Depends(get_db)) -> dict:
    """Card list for every lesson an admin marked free."""
    lessons, _quran = await _free_demo(db)
    cards = []
    for external_id in lessons:
        try:
            lesson, activities, content = await _guest_lesson_row(db, external_id)
        except HTTPException:
            continue
        cards.append(
            {
                "external_id": lesson.external_id,
                "title": lesson.title,
                "category": lesson.category,
                "minutes": lesson.estimated_minutes,
                "pages": len(_public_pages(content["pages"])),
                "questions": _question_count(activities),
            }
        )
    return {"lessons": cards}


@router.get("/guest-lesson")
async def guest_lesson(
    external_id: str | None = None,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """One published lesson from the free app demo, with pages, pictures, audio, and questions."""
    lessons, _quran = await _free_demo(db)
    lesson, activities, content = await _guest_lesson_row(db, external_id)
    try:
        nxt = lessons[lessons.index(lesson.external_id) + 1]
    except (ValueError, IndexError):
        nxt = None
    return {
        "id": lesson.id,
        "external_id": lesson.external_id,
        "title": lesson.title,
        "category": lesson.category,
        "level": lesson.proficiency or lesson.difficulty,
        "minutes": lesson.estimated_minutes,
        "pages": _public_pages(content["pages"]),
        "activities": _public_tasks(activities),
        "next_external_id": nxt,
    }


@router.post("/guest-lesson/check")
async def guest_lesson_check(body: GuestAnswer, db: AsyncSession = Depends(get_db)) -> dict:
    """Check one guest answer. The correct key stays on the server."""
    lesson, activities, _content = await _guest_lesson_row(db, body.external_id)
    activity = next((row for row in activities if row.id == body.activity_id and row.lesson_id == lesson.id), None)
    if activity is None:
        raise HTTPException(status_code=404, detail="Question not found")
    return {"correct": _answer_correct(_load_payload(activity.payload_json), body)}


@router.get("/guest-quran/parts")
async def guest_quran_parts(db: AsyncSession = Depends(get_db)) -> dict:
    """Card list for every Quran part an admin marked free."""
    _lessons, parts = await _free_demo(db)
    from app.models.quran import QuranChapter
    from app.modules.quran import settings_service as qsettings

    cfg = await qsettings.get_config(db)
    numbers = [int(part["chapter"]) for part in parts]
    rows = (
        await db.execute(
            select(QuranChapter).where(
                QuranChapter.environment == cfg["environment"],
                QuranChapter.chapter_number.in_(numbers),
            )
        )
    ).scalars().all()
    by_number: dict[int, QuranChapter] = {}
    for row in rows:
        by_number.setdefault(row.chapter_number, row)
    cards = []
    for part in parts:
        row = by_number.get(int(part["chapter"]))
        total = int(row.verses_count) if row and row.verses_count else None
        cards.append(
            {
                "chapter": part["chapter"],
                "verse_from": part["verse_from"],
                "verse_to": part["verse_to"],
                "name_arabic": row.name_arabic if row else None,
                "name_simple": row.name_simple if row else None,
                "verses_count": _ayah_count(part, total),
                "revelation_place": row.revelation_place if row else None,
            }
        )
    return {"parts": cards}


@router.get("/guest-quran")
async def guest_quran(
    chapter: int = Query(default=_GUEST_CHAPTER, ge=1, le=114),
    verse_from: int | None = Query(default=None, ge=1, le=286),
    verse_to: int | None = Query(default=None, ge=1, le=286),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """One free Quran part: local text, reciter audio, and the live translation catalog."""
    _lessons, parts = await _free_demo(db)
    allowed = next((item for item in parts if item["chapter"] == chapter), None)
    if allowed is None:
        raise HTTPException(status_code=404, detail="This surah is not in the free demo")
    if verse_from is None:
        verse_from = allowed["verse_from"]
    if verse_to is None:
        verse_to = allowed["verse_to"]
    from app.modules.quran import settings_service as qsettings
    from app.modules.quran.player import play_chapter
    from app.modules.quran.translations import _catalog, _chapter

    try:
        player = await play_chapter(db, chapter_number=chapter)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Quran text could not be loaded") from exc
    chapter_number = chapter
    chapter_info = player.get("chapter") if isinstance(player.get("chapter"), dict) else {}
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
                "verse_key": key if isinstance(key, str) else f"{chapter_number}:{number}",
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
            chapter_meanings = await _chapter(db, env, int(picked["id"]), chapter_number)
            raw = chapter_meanings.get("verses") if isinstance(chapter_meanings, dict) else {}
            if isinstance(raw, dict):
                meanings = {str(key): str(value) for key, value in raw.items() if value}
    except Exception:
        edition = None
        meanings = {}
    if verse_from or verse_to:
        start = verse_from or 1
        end = verse_to or 286
        verses = [row for row in verses if start <= int(row.get("verse_number") or 0) <= end]
        stamps = [row for row in stamps if start <= int(row.get("verse_number") or 0) <= end]
        kept: dict[str, str] = {}
        for key, value in meanings.items():
            try:
                number = int(str(key).rsplit(":", 1)[1])
            except (ValueError, IndexError):
                continue
            if start <= number <= end:
                kept[key] = value
        meanings = kept
    try:
        nxt = parts[parts.index(allowed) + 1]
    except (ValueError, IndexError):
        nxt = None
    return {
        "chapter_number": chapter_number,
        "verse_from": verse_from,
        "verse_to": verse_to,
        "next_chapter": nxt["chapter"] if nxt else None,
        "next_verse_from": nxt["verse_from"] if nxt else None,
        "next_verse_to": nxt["verse_to"] if nxt else None,
        "name_arabic": chapter_info.get("name_arabic"),
        "name_simple": chapter_info.get("name_simple"),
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
async def guest_quran_translation(
    edition_id: int,
    chapter: int = Query(default=_GUEST_CHAPTER, ge=1, le=114),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """One free surah in one chosen translation."""
    _lessons, parts = await _free_demo(db)
    if not any(item["chapter"] == chapter for item in parts):
        raise HTTPException(status_code=404, detail="This surah is not in the free demo")
    from app.modules.quran import settings_service as qsettings
    from app.modules.quran.translations import _catalog, _chapter

    try:
        env = await qsettings.get_environment(db)
        catalog = await _catalog(db)
        rows = catalog.get("editions") if isinstance(catalog, dict) else []
        picked = next((row for row in rows if isinstance(row, dict) and row.get("id") == edition_id), None)
        if not isinstance(picked, dict):
            raise HTTPException(status_code=404, detail="Translation not found")
        chapter_meanings = await _chapter(db, env, edition_id, chapter)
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


_DEMO_GUEST_PLANS = [
    {
        "id": "school",
        "tag": "Free",
        "tag_tone": "good",
        "title_en": "School student",
        "title_ar": "طالب مدرسة",
        "body_en": "Join with your school code. Lessons, homework and Quran activities come from your school.",
        "body_ar": "انضم برمز المدرسة. الدروس والواجبات وأنشطة القرآن تأتي من مدرستك.",
        "price_en": "",
        "price_ar": "",
    },
    {
        "id": "arabic",
        "tag": "Monthly",
        "tag_tone": "saffron",
        "title_en": "Arabic self-study",
        "title_ar": "دراسة العربية الذاتية",
        "body_en": "Level check first, then your own Arabic journey.",
        "body_ar": "اختبار المستوى أولاً، ثم رحلتك العربية.",
        "price_en": "£7 a month",
        "price_ar": "٧ جنيهات شهرياً",
    },
    {
        "id": "quran",
        "tag": "Free",
        "tag_tone": "good",
        "title_en": "Quran memorisation",
        "title_ar": "تحفيظ القرآن",
        "body_en": "Personal schedule and progress tracking.",
        "body_ar": "جدول شخصي ومتابعة التقدّم.",
        "price_en": "",
        "price_ar": "",
    },
    {
        "id": "tutor-recording",
        "tag": "Optional",
        "tag_tone": "sky",
        "title_en": "Tutor correction by recording",
        "title_ar": "تصحيح المعلّم بالتسجيل",
        "body_en": "Record your recitation and a tutor corrects it.",
        "body_ar": "سجّل تلاوتك ويصحّحها معلّم.",
        "price_en": "",
        "price_ar": "",
        "packs": [
            {"label_en": "60 min", "label_ar": "٦٠ دقيقة", "price": "£4.99"},
            {"label_en": "120 min", "label_ar": "١٢٠ دقيقة", "price": "£8.99"},
            {"label_en": "180 min", "label_ar": "١٨٠ دقيقة", "price": "£11.99"},
        ],
    },
    {
        "id": "live-quran",
        "tag": "Optional",
        "tag_tone": "sky",
        "title_en": "1:1 live Quran class",
        "title_ar": "حصة قرآن مباشرة فردية",
        "body_en": "£7 a class · 4 classes a month",
        "body_ar": "٧ جنيهات للحصة · ٤ حصص شهرياً",
        "price_en": "£28 a month",
        "price_ar": "٢٨ جنيهاً شهرياً",
    },
]


def _money_label(amount: object, currency: str, period: str) -> tuple[str, str]:
    try:
        value = float(amount or 0)
    except (TypeError, ValueError):
        value = 0.0
    symbol = "£" if (currency or "gbp").lower() == "gbp" else f"{(currency or 'GBP').upper()} "
    period_en = "a month" if period == "monthly" else "a year" if period == "yearly" else period
    period_ar = "شهرياً" if period == "monthly" else "سنوياً" if period == "yearly" else period
    if value <= 0:
        return "Free", "مجاني"
    pretty = f"{symbol}{value:g}"
    return f"{pretty} {period_en}", f"{pretty} {period_ar}"


@router.get("/guest-plans")
async def guest_plans(db: AsyncSession = Depends(get_db)) -> dict:
    """Plans & prices for guest: admin Self Study plans when active, else demo packages."""
    from app.models.self_study import SelfStudyPlan
    from app.modules.self_study import entitlements as ss_ent

    await ss_ent.ensure_default_plans(db)
    await db.commit()
    rows = (
        await db.execute(
            select(SelfStudyPlan)
            .where(SelfStudyPlan.is_active.is_(True))
            .order_by(SelfStudyPlan.sort_order, SelfStudyPlan.id)
        )
    ).scalars().all()

    if not rows:
        return {"plans": _DEMO_GUEST_PLANS, "source": "demo"}

    plans: list[dict] = [
        {
            "id": "school",
            "tag": "Free",
            "tag_tone": "good",
            "title_en": "School student",
            "title_ar": "طالب مدرسة",
            "body_en": "Join with a school code for lessons, homework, and Quran activities.",
            "body_ar": "انضم برمز المدرسة للدروس والواجبات وأنشطة القرآن.",
            "price_en": "Free",
            "price_ar": "مجاني",
        }
    ]
    for plan in rows:
        price_en, price_ar = _money_label(plan.price_amount, plan.currency, plan.billing_period)
        tag = "Free" if float(plan.price_amount or 0) <= 0 else ("Monthly" if plan.billing_period == "monthly" else "Yearly")
        tone = "good" if tag == "Free" else "saffron"
        plans.append(
            {
                "id": plan.code,
                "tag": tag,
                "tag_tone": tone,
                "title_en": plan.name_en,
                "title_ar": plan.name_ar,
                "body_en": plan.description_en or "",
                "body_ar": plan.description_ar or "",
                "price_en": price_en,
                "price_ar": price_ar,
            }
        )
    # Keep optional tutor / live cards from the approved guest UI.
    plans.extend([row for row in _DEMO_GUEST_PLANS if row["id"] in {"tutor-recording", "live-quran"}])
    return {"plans": plans, "source": "admin"}
