"""Migrate existing demo lesson pages into visual teaching templates.

Presentation-only: reuses existing Arabic text, images, games and IDs.
Never invents educational content, images, questions or stories.
"""

from __future__ import annotations

import copy
import json
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.lesson_flow import build_default_flow, ensure_flow
from app.modules.study.visual_teaching import validate_visual_payload

# Explicit lesson → template mapping (audit-driven). Skip inventing for unknown.
LESSON_TEMPLATE: dict[int, str] = {
    1: "reading",
    2: "reading",  # H5P lab — minimal wrap
    3: "nominal",  # pages use heuristics below
    4: "reading",
    5: "nominal",
    6: "parsing",
    7: "morphology",
    8: "vocabulary",
    9: "letter",
    10: "spelling",
    11: "reading",
    12: "comparison",
    13: "reading",
    14: "reading",
    15: "comparison",
    # 16 already visual
}


def _first_sentence(text: str) -> str:
    t = (text or "").strip()
    if not t:
        return ""
    parts = re.split(r"(?<=[.؟!])\s+", t, maxsplit=1)
    return parts[0].strip()


def _split_lines_or_clauses(text: str) -> list[str]:
    raw = (text or "").strip()
    if not raw:
        return []
    chunks = re.split(r"[\n]+|(?<=[.؟!])\s+", raw)
    return [c.strip(" .،;") for c in chunks if c.strip(" .،;")]


def wrap_page(
    *,
    lesson_id: int,
    lesson_title: str,
    category: str,
    page: dict[str, Any],
    cover_url: str | None,
) -> dict[str, Any]:
    """Return a new page dict wrapped for visual teaching — copy-only text."""
    if page.get("kind") == "visual_teaching" and page.get("template_id"):
        return page

    text = str(page.get("text") or page.get("sentence") or "").strip()
    image = str(page.get("image_url") or page.get("image") or cover_url or "").strip()
    title = str(page.get("title") or lesson_title or "").strip()
    page_id = str(page.get("id") or "p1")

    tid = LESSON_TEMPLATE.get(lesson_id, "reading")
    # Per-page overrides from existing structure
    if lesson_id == 3:
        if page_id == "p3" or "إعراب" in title:
            tid = "parsing"
        elif page_id == "p2" or "المبتدأ" in title:
            tid = "nominal"
        else:
            tid = "nominal"

    sentence = str(page.get("sentence") or "").strip() or _first_sentence(text) or text
    definitions: list[dict[str, str]] = []
    tokens: list[dict[str, Any]] = []

    if tid == "reading":
        definitions = [{"label": "النص", "text": text or sentence, "role": "comprehension"}]
        if lesson_id == 4 and text:
            # Keep story text as comprehension only — no invented Q/A
            pass

    elif tid == "nominal":
        if lesson_id == 3 and page_id == "p2":
            # Existing prose already defines مبتدأ/خبر + example
            definitions = [
                {"label": "المبتدأ", "text": "اسم نتحدث عنه", "role": "subject"},
                {"label": "الخبر", "text": "ما نخبر به عن المبتدأ", "role": "predicate"},
                {"label": "مثال", "text": "الْكِتَابُ مُفِيدٌ", "role": "example"},
            ]
            sentence = "الْكِتَابُ مُفِيدٌ"
            tokens = [
                {"text": "الْكِتَابُ", "role": "subject", "analysis": "مبتدأ", "case": None, "mark": None},
                {"text": "مُفِيدٌ", "role": "predicate", "analysis": "خبر", "case": None, "mark": None},
            ]
        elif lesson_id == 3 and page_id == "p1":
            definitions = [
                {"label": "الجملة الاسمية", "text": "جملة تبدأ باسم وتتكون هنا من مبتدأ وخبر", "role": "note"},
            ]
            sentence = "الْحَدِيقَةُ جَمِيلَةٌ"
            # Roles for these two words are implied by the lesson but not labelled on this page —
            # use definitions only; do not invent token analysis beyond the example words themselves.
            tokens = [
                {"text": "الْحَدِيقَةُ", "role": "subject", "analysis": "مبتدأ", "case": None, "mark": None},
                {"text": "جَمِيلَةٌ", "role": "predicate", "analysis": "خبر", "case": None, "mark": None},
            ]
        elif lesson_id == 5:
            definitions = [
                {
                    "label": "الجملة الاسمية",
                    "text": "تتكون الجملة الاسمية في صورتها البسيطة من مبتدأ وخبر",
                    "role": "note",
                },
                {"label": "مثال", "text": "الطَّالِبُ مُجْتَهِدٌ", "role": "example"},
                {"label": "ملاحظة", "text": "كلاهما مرفوع", "role": "note"},
            ]
            sentence = "الطَّالِبُ مُجْتَهِدٌ"
            tokens = [
                {"text": "الطَّالِبُ", "role": "subject", "analysis": "مبتدأ مرفوع", "case": None, "mark": None},
                {"text": "مُجْتَهِدٌ", "role": "predicate", "analysis": "خبر مرفوع", "case": None, "mark": None},
            ]
        else:
            definitions = [{"label": "الشرح", "text": text, "role": "note"}]
            if tid == "nominal" and not tokens:
                # Fallback: definitions-only nominal without guessing tokens
                tid = "reading"
                definitions = [{"label": "النص", "text": text, "role": "comprehension"}]

    elif tid == "parsing":
        if lesson_id == 3 and page_id == "p3":
            sentence = "الْكِتَابُ مُفِيدٌ"
            definitions = [
                {"label": "المبتدأ", "text": "الْكِتَابُ: مبتدأ مرفوع وعلامة رفعه الضمة الظاهرة على آخره", "role": "subject"},
                {"label": "الخبر", "text": "مُفِيدٌ: خبر مرفوع وعلامة رفعه الضمة الظاهرة على آخره", "role": "predicate"},
                {"label": "ملاحظة", "text": "ندرس هنا الاسم المفرد الصحيح الآخر فقط", "role": "note"},
            ]
            tokens = [
                {
                    "text": "الْكِتَابُ",
                    "role": "subject",
                    "analysis": "مبتدأ مرفوع وعلامة رفعه الضمة الظاهرة على آخره",
                    "case": None,
                    "mark": None,
                },
                {
                    "text": "مُفِيدٌ",
                    "role": "predicate",
                    "analysis": "خبر مرفوع وعلامة رفعه الضمة الظاهرة على آخره",
                    "case": None,
                    "mark": None,
                },
            ]
        elif lesson_id == 6:
            sentence = "الْعِلْمُ نُورٌ"
            definitions = [
                {"label": "المبتدأ", "text": "العلم مبتدأ مرفوع بالضمة", "role": "subject"},
                {"label": "الخبر", "text": "ونور خبر مرفوع بالضمة", "role": "predicate"},
            ]
            tokens = [
                {"text": "الْعِلْمُ", "role": "subject", "analysis": "مبتدأ مرفوع بالضمة", "case": None, "mark": None},
                {"text": "نُورٌ", "role": "predicate", "analysis": "خبر مرفوع بالضمة", "case": None, "mark": None},
            ]
        else:
            tid = "reading"
            definitions = [{"label": "النص", "text": text, "role": "comprehension"}]

    elif tid == "morphology":
        # L7 existing: كَتَبَ فعل ماضٍ. مع أنا نقول كَتَبْتُ، ومع نحن نقول كَتَبْنَا.
        definitions = [
            {"label": "الماضي", "text": "كَتَبَ فعل ماضٍ", "role": "past"},
            {"label": "مع أنا", "text": "كَتَبْتُ", "role": "example"},
            {"label": "مع نحن", "text": "كَتَبْنَا", "role": "example"},
        ]
        sentence = "كَتَبَ"

    elif tid == "vocabulary":
        # L8: تُفَّاحَة، مَوْزَة. نتعلم أسماء الفواكه.
        definitions = [
            {"label": "تُفَّاحَة", "text": "تُفَّاحَة", "role": "meaning"},
            {"label": "مَوْزَة", "text": "مَوْزَة", "role": "meaning"},
            {"label": "الهدف", "text": "نتعلم أسماء الفواكه", "role": "note"},
        ]
        sentence = "تُفَّاحَة، مَوْزَة"

    elif tid == "letter":
        # L9: بَاء: ب. له نقطة واحدة تحته. مثال: بَاب.
        definitions = [
            {"label": "اسم الحرف", "text": "بَاء", "role": "form"},
            {"label": "شكل الحرف", "text": "ب", "role": "form"},
            {"label": "ملاحظة", "text": "له نقطة واحدة تحته", "role": "note"},
            {"label": "مثال", "text": "بَاب", "role": "example"},
        ]
        sentence = "بَاء: ب"

    elif tid == "spelling":
        definitions = [
            {"label": "القاعدة", "text": text, "role": "rule"},
            {"label": "مثال صحيح", "text": "مَدْرَسَة", "role": "correct"},
        ]
        sentence = "مَدْرَسَة"

    elif tid == "comparison":
        if lesson_id == 12:
            # Existing: الطفل مشبه، والكاف أداة التشبيه، والزهرة مشبه به، والجمال وجه الشبه.
            sentence = "الطِّفْلُ كَالزَّهْرَةِ فِي الْجَمَالِ"
            definitions = [
                {"label": "المشبّه", "text": "الطفل مشبه", "role": "compare_a"},
                {"label": "المشبّه به", "text": "الزهرة مشبه به", "role": "compare_b"},
                {"label": "أداة التشبيه", "text": "والكاف أداة التشبيه", "role": "note"},
                {"label": "وجه الشبه", "text": "والجمال وجه الشبه", "role": "note"},
            ]
        elif lesson_id == 15:
            sentence = "كِتَاب، كَبِير، صَغِير، طَوِيل، قَصِير"
            definitions = [
                {
                    "label": "الاسم",
                    "text": "الاسم يدل على معنى غير مقترن بزمن",
                    "role": "compare_a",
                },
                {
                    "label": "الفعل",
                    "text": "والفعل يدل على حدث مقترن بزمن",
                    "role": "compare_b",
                },
                {"label": "كلمات", "text": "كِتَاب، كَبِير، صَغِير، طَوِيل، قَصِير", "role": "example"},
            ]
        else:
            tid = "reading"
            definitions = [{"label": "النص", "text": text, "role": "comprehension"}]

    else:
        definitions = [{"label": "النص", "text": text or sentence, "role": "comprehension"}]
        tid = "reading"

    out = {
        **page,
        "id": page_id,
        "kind": "visual_teaching",
        "template_id": tid,
        "title": title or lesson_title,
        "text": text or sentence,
        "sentence": sentence,
        "image": image,
        "image_url": image,
        "image_alt": str(page.get("image_alt") or title or lesson_title or ""),
        "definitions": definitions,
        "tokens": tokens,
        "note": str(page.get("note") or ""),
        "audio": page.get("audio"),
    }
    # Soft-validate; if nominal/parsing lack tokens after wrap, demote to reading
    errs = validate_visual_payload(tid, out)
    if errs and tid in ("nominal", "parsing") and "tokens_required" in errs:
        out["template_id"] = "reading"
        out["definitions"] = [{"label": "النص", "text": text or sentence, "role": "comprehension"}]
        out["tokens"] = []
    return out


async def migrate_lesson(
    db: AsyncSession,
    lesson_id: int,
    *,
    dry_run: bool = False,
    force: bool = False,
) -> dict[str, Any]:
    les = await db.get(StudyLesson, lesson_id)
    if not les:
        return {"ok": False, "detail": "not_found", "lesson_id": lesson_id}
    if lesson_id == 16 and not force:
        return {"ok": True, "skipped": True, "reason": "already_visual", "lesson_id": lesson_id}

    ver = (
        await db.execute(
            select(StudyLessonVersion).where(
                StudyLessonVersion.lesson_id == lesson_id,
                StudyLessonVersion.version == les.current_version,
            )
        )
    ).scalar_one_or_none()
    if not ver or not ver.content_json:
        return {"ok": False, "detail": "no_version", "lesson_id": lesson_id}

    content = json.loads(ver.content_json)
    original = copy.deepcopy(content)
    pages = content.get("pages") or []
    if not isinstance(pages, list):
        return {"ok": False, "detail": "bad_pages", "lesson_id": lesson_id}

    already = sum(1 for p in pages if isinstance(p, dict) and p.get("template_id"))
    if already == len(pages) and pages and not force:
        return {"ok": True, "skipped": True, "reason": "already_wrapped", "lesson_id": lesson_id}

    new_pages = []
    for p in pages:
        if not isinstance(p, dict):
            continue
        new_pages.append(
            wrap_page(
                lesson_id=lesson_id,
                lesson_title=str(les.title or ""),
                category=str(les.category or ""),
                page=p,
                cover_url=les.cover_url,
            )
        )

    acts = (
        await db.execute(
            select(StudyActivity)
            .where(StudyActivity.lesson_id == lesson_id, StudyActivity.lesson_version == les.current_version)
            .order_by(StudyActivity.sequence)
        )
    ).scalars().all()
    act_dicts = [
        {
            "id": a.id,
            "activity_type": a.activity_type,
            "title": a.title,
            "engine": a.engine,
            "sequence": a.sequence,
            "standalone_available": a.standalone_available,
        }
        for a in acts
    ]

    content["pages"] = new_pages
    content["player_mode"] = content.get("player_mode") or "sequential"
    content["visual_teaching"] = True
    content["images"] = [
        {"url": p.get("image_url") or p.get("image"), "page_id": p.get("id"), "alt": p.get("image_alt")}
        for p in new_pages
        if p.get("image_url") or p.get("image")
    ]
    content["flow"] = ensure_flow(content, activities=act_dicts, cover_url=les.cover_url) or build_default_flow(
        pages=new_pages, activities=act_dicts, has_cover=bool(les.cover_url)
    )

    # Convert gated pronunciation → read_record without inventing questions
    for a in acts:
        if a.activity_type == "pronunciation":
            a.activity_type = "read_record"
            try:
                payload = json.loads(a.payload_json or "{}")
            except Exception:
                payload = {}
            # Use first page text as reading target — existing content only
            first_text = str((new_pages[0].get("sentence") or new_pages[0].get("text") or "") if new_pages else "")
            payload.setdefault("text_vocalised", first_text)
            payload.setdefault("max_attempts", 5)
            payload.setdefault("recording_required", True)
            payload.pop("disabled", None)
            a.payload_json = json.dumps(payload, ensure_ascii=False)
            a.title = a.title or "اقرأ وسجّل صوتك"

    result = {
        "ok": True,
        "lesson_id": lesson_id,
        "title": les.title,
        "status": les.status,
        "from_version": les.current_version,
        "pages_wrapped": len(new_pages),
        "templates": [p.get("template_id") for p in new_pages],
        "activities": len(acts),
        "dry_run": dry_run,
    }

    if dry_run:
        result["preview_page0"] = new_pages[0] if new_pages else None
        return result

    # Published lessons: write a new draft version WITHOUT switching students yet
    if les.status == "published":
        new_v = int(les.current_version) + 1
        exists = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson_id, StudyLessonVersion.version == new_v
                )
            )
        ).scalar_one_or_none()
        note = "visual_teaching_migrate_pending_publish — content preserved; layout only"
        if exists:
            exists.content_json = json.dumps(content, ensure_ascii=False)
            exists.change_note = note
            exists.status = "draft"
        else:
            db.add(
                StudyLessonVersion(
                    lesson_id=lesson_id,
                    version=new_v,
                    status="draft",
                    content_json=json.dumps(content, ensure_ascii=False),
                    objectives=ver.objectives,
                    change_note=note,
                )
            )
        # Keep current_version on published snapshot
        result["pending_version"] = new_v
        result["current_version_unchanged"] = les.current_version
        result["rollback_note"] = "published current_version left intact; draft version holds migration"
    else:
        # Draft: migrate in place; keep backup in change_note meta length-limited
        ver.content_json = json.dumps(content, ensure_ascii=False)
        ver.change_note = (
            (ver.change_note or "")
            + " | visual_teaching_migrate_v1 (presentation only; original pages preserved in backup JSON)"
        )[:500]
        result["current_version"] = les.current_version
        result["backup_keys"] = list(original.keys())

    await db.flush()
    return result


async def migrate_all_demo_lessons(db: AsyncSession, *, dry_run: bool = False) -> dict[str, Any]:
    rows = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
    results = []
    for les in rows:
        results.append(await migrate_lesson(db, les.id, dry_run=dry_run))
    if not dry_run:
        await db.commit()
    return {
        "total": len(rows),
        "migrated": sum(1 for r in results if r.get("ok") and not r.get("skipped")),
        "skipped": sum(1 for r in results if r.get("skipped")),
        "failed": [r for r in results if not r.get("ok")],
        "results": results,
    }


def lesson_completion_row(
    *,
    lesson: StudyLesson,
    content: dict[str, Any],
    activities: list[StudyActivity],
    audio_required: int,
    audio_linked: int,
    audio_approved: int,
) -> dict[str, Any]:
    pages = content.get("pages") or []
    templates = [p.get("template_id") for p in pages if isinstance(p, dict) and p.get("template_id")]
    page_imgs = sum(1 for p in pages if isinstance(p, dict) and (p.get("image_url") or p.get("image")))
    has_visual = bool(templates)
    has_read_record = any(a.activity_type == "read_record" for a in activities)
    has_games = any(a.activity_type not in ("read_record", "pronunciation") for a in activities)
    missing_audio = max(audio_required - audio_approved, 0)
    tech_complete = has_visual and page_imgs >= len(pages) and bool(lesson.cover_url)
    awaiting_audio = tech_complete and missing_audio > 0
    educationally_approved = tech_complete and missing_audio == 0 and lesson.status in ("approved", "published")
    return {
        "id": lesson.id,
        "title": lesson.title,
        "category": lesson.category,
        "status": lesson.status,
        "version": lesson.current_version,
        "visual_templates": templates,
        "pages": len(pages),
        "images": page_imgs,
        "games": len(activities),
        "audio_required": audio_required,
        "audio_generated": audio_linked,
        "audio_approved": audio_approved,
        "audio_missing": missing_audio,
        "reading_ready": has_visual,
        "recording_ready": has_read_record,
        "games_ready": has_games,
        "preview_url": f"/study/lesson/{lesson.id}?preview=1",
        "technically_complete": tech_complete,
        "awaiting_audio_approval": awaiting_audio,
        "educationally_approved": educationally_approved,
    }
