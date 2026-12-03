"""Import media completion pack + attach page/cover images after title verification."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import (
    StudyActivity,
    StudyActivityTemplate,
    StudyEducationalAsset,
    StudyLesson,
    StudyLessonVersion,
    StudyVocabularyEntry,
    StudyVisualTeachingTemplate,
)
from app.modules.study.asset_library import persist_asset_bytes
from app.modules.study.image_optimize import IMAGE_SIZE_GUIDE, optimize_image_bytes
from app.modules.study.lesson_flow import parse_content


def _norm(s: str | None) -> str:
    return " ".join(str(s or "").split())


def _title_key(s: str | None) -> str:
    t = _norm(s).replace("—", "-").replace("–", "-").replace("ـ", "")
    t = re.sub(r"[()（）\[\]«»\"']", " ", t)
    return " ".join(t.split())


def titles_compatible(expected: str, actual: str) -> bool:
    if not expected:
        return True
    e, a = _title_key(expected), _title_key(actual)
    return e == a or e in a or a in e


async def verify_registry_counts(db: AsyncSession) -> dict[str, int]:
    lessons = (await db.execute(select(StudyLesson))).scalars().all()
    vt = (await db.execute(select(func.count()).select_from(StudyVisualTeachingTemplate))).scalar() or 0
    at = (await db.execute(select(func.count()).select_from(StudyActivityTemplate))).scalar() or 0
    vo = (await db.execute(select(func.count()).select_from(StudyVocabularyEntry))).scalar() or 0
    return {
        "lessons": len(lessons),
        "published": sum(1 for l in lessons if l.status == "published"),
        "draft": sum(1 for l in lessons if l.status == "draft"),
        "visual_teaching_templates": int(vt),
        "activity_templates": int(at),
        "vocabulary_entries": int(vo),
    }


async def import_media_pack_images(
    db: AsyncSession,
    pack_dir: Path,
    *,
    user_id: int | None = None,
) -> dict[str, Any]:
    images_dir = Path(pack_dir) / "images"
    if not images_dir.is_dir():
        raise FileNotFoundError("images/ missing from media pack")
    imported: list[dict[str, Any]] = []
    reused: list[dict[str, Any]] = []
    name_map = {
        "apple": "تفاحة",
        "banana": "موزة",
        "book": "كتاب",
        "contrast": "أضداد",
        "door": "باب",
        "flower": "زهرة",
        "garden": "حديقة",
        "lab": "مختبر",
        "library": "مكتبة",
        "plant": "نبتة",
        "school": "مدرسة",
        "write": "كتابة",
    }
    for src in sorted(images_dir.glob("*.png")):
        raw = src.read_bytes()
        opt = optimize_image_bytes(raw, role="page", prefer_webp=True, source_mime="image/png")
        stem = src.stem
        name_ar = name_map.get(stem, stem)
        row, created = await persist_asset_bytes(
            db,
            data=opt.data,
            name_ar=name_ar,
            category="media_completion",
            kind="illustration",
            name_en=stem,
            tags=["media_completion", stem, "lesson_illustration"],
            keywords_ar=name_ar,
            source="media_completion_pack",
            source_url=None,
            licence="original_demo",
            copyright_notice="Original draft PNG from madrasti_media_completion",
            mime_type=opt.mime_type,
            ext=opt.ext,
            user_id=user_id,
            subcategory="pack_v1",
        )
        entry = {
            "file": src.name,
            "asset_id": row.id,
            "asset_uid": row.asset_uid,
            "url": row.public_url,
            "created": created,
            "bytes_in": opt.original_bytes,
            "bytes_out": opt.optimized_bytes,
        }
        (imported if created else reused).append(entry)
    await db.flush()
    return {"imported": imported, "reused": reused, "total_files": len(imported) + len(reused)}


def _asset_url_by_filename(assets: list[StudyEducationalAsset], filename: str) -> str | None:
    stem = Path(filename).stem
    for a in assets:
        tags = []
        try:
            tags = json.loads(a.tags_json or "[]")
        except Exception:
            pass
        if stem in tags or a.name_en == stem or stem in (a.file_path or ""):
            return a.public_url
    return None


async def apply_image_mappings(
    db: AsyncSession,
    pack_dir: Path,
    *,
    only_missing: bool = True,
    user_id: int | None = None,
) -> dict[str, Any]:
    mapping_path = Path(pack_dir) / "image_mapping.json"
    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
    # Ensure pack images are in library first
    pack_stats = await import_media_pack_images(db, pack_dir, user_id=user_id)
    assets = (
        await db.execute(
            select(StudyEducationalAsset).where(StudyEducationalAsset.source == "media_completion_pack")
        )
    ).scalars().all()
    # also include any with tag media_completion
    more = (
        await db.execute(
            select(StudyEducationalAsset).where(StudyEducationalAsset.category == "media_completion")
        )
    ).scalars().all()
    by_id = {a.id: a for a in list(assets) + list(more)}
    asset_list = list(by_id.values())

    applied: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []

    for item in mapping:
        lid = int(item["lesson_id"])
        expected = str(item.get("expected_title") or "")
        lesson = await db.get(StudyLesson, lid)
        if not lesson:
            skipped.append({"lesson_id": lid, "reason": "lesson_not_found"})
            continue
        if not titles_compatible(expected, lesson.title or ""):
            skipped.append(
                {
                    "lesson_id": lid,
                    "reason": "title_mismatch",
                    "expected": expected,
                    "actual": lesson.title,
                }
            )
            continue

        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == lesson.id,
                    StudyLessonVersion.version == lesson.current_version,
                )
            )
        ).scalar_one_or_none()
        if not ver:
            skipped.append({"lesson_id": lid, "reason": "no_version"})
            continue
        content = parse_content(ver.content_json)
        pages = content.get("pages") if isinstance(content.get("pages"), list) else []
        images = content.get("images") if isinstance(content.get("images"), list) else []
        changed = False

        cover_file = item.get("cover_candidate")
        if cover_file:
            cover_url = _asset_url_by_filename(asset_list, str(cover_file))
            if cover_url and (not only_missing or not lesson.cover_url):
                # Published: only fill missing cover; drafts: fill missing
                if lesson.status == "published" and lesson.cover_url and only_missing:
                    pass
                else:
                    lesson.cover_url = cover_url
                    changed = True

        for cand in item.get("page_candidates") or []:
            ref = str(cand.get("reference_key") or "")
            img_file = str(cand.get("image") or "")
            expected_text = _norm(cand.get("expected_text"))
            url = _asset_url_by_filename(asset_list, img_file)
            if not url:
                skipped.append({"lesson_id": lid, "reason": "asset_url_missing", "file": img_file})
                continue
            page = None
            for p in pages:
                if not isinstance(p, dict):
                    continue
                if str(p.get("id")) == ref:
                    page = p
                    break
            if page is None and pages:
                # match by text similarity for reading pages
                for p in pages:
                    if not isinstance(p, dict):
                        continue
                    text = _norm(p.get("text") or p.get("sentence") or "")
                    if expected_text and (expected_text in text or text in expected_text):
                        page = p
                        break
            if page is None and len(pages) == 1:
                page = pages[0]
            if page is None:
                skipped.append({"lesson_id": lid, "reason": "page_not_found", "ref": ref})
                continue
            has_img = bool(page.get("image") or page.get("image_url"))
            if only_missing and has_img:
                continue
            # Never overwrite published page image if already set
            if lesson.status == "published" and has_img and only_missing:
                continue
            page["image"] = url
            page["image_url"] = url
            if cand.get("expected_text") and not page.get("image_alt"):
                page["image_alt"] = expected[:40] if (expected := str(item.get("expected_title") or "")) else ref
            # keep content.images in sync
            pid = str(page.get("id"))
            found = False
            for im in images:
                if isinstance(im, dict) and str(im.get("page_id")) == pid:
                    im["url"] = url
                    found = True
                    break
            if not found:
                images.append({"url": url, "page_id": pid, "alt": page.get("image_alt") or ""})
            changed = True

        if changed:
            content["pages"] = pages
            content["images"] = images
            ver.content_json = json.dumps(content, ensure_ascii=False)
            ver.change_note = (ver.change_note or "") + " · media completion images"
            applied.append({"lesson_id": lid, "title": lesson.title, "status": lesson.status})

    await db.commit()
    return {"pack": pack_stats, "applied": applied, "skipped": skipped, "image_size_guide": IMAGE_SIZE_GUIDE}


async def import_lesson_cover_pack(
    db: AsyncSession,
    pack_dir: Path,
    *,
    user_id: int | None = None,
) -> dict[str, Any]:
    """Import lesson cover PNGs (flat pack root or images/). Hash-dedupe."""
    root = Path(pack_dir)
    files = sorted(root.glob("*.png"))
    if not files:
        images_dir = root / "images"
        files = sorted(images_dir.glob("*.png")) if images_dir.is_dir() else []
    if not files:
        raise FileNotFoundError("No PNG covers found in lesson images pack")

    mapping_path = root / "image_mapping.json"
    title_by_file: dict[str, str] = {}
    if mapping_path.is_file():
        for item in json.loads(mapping_path.read_text(encoding="utf-8")):
            if isinstance(item, dict) and item.get("image"):
                title_by_file[Path(str(item["image"])).name] = str(item.get("title") or "")

    imported: list[dict[str, Any]] = []
    reused: list[dict[str, Any]] = []
    for src in files:
        raw = src.read_bytes()
        opt = optimize_image_bytes(raw, role="cover", prefer_webp=True, source_mime="image/png")
        stem = src.stem
        name_ar = title_by_file.get(src.name) or stem
        notes = []
        if "letter_baa" in stem or stem.startswith("09_"):
            notes.append("contains_letter_glyph")
        if "parsing" in stem or "simile" in stem or stem.startswith(("06_", "12_")):
            notes.append("generic_scene_review")
        row, created = await persist_asset_bytes(
            db,
            data=opt.data,
            name_ar=name_ar,
            category="lesson_cover",
            kind="illustration",
            name_en=stem,
            tags=["lesson_cover", "lesson_images_pack", stem, *notes],
            keywords_ar=name_ar,
            source="lesson_images_pack",
            source_url=None,
            licence="original_demo",
            copyright_notice="Lesson cover PNG from madrasti_lesson_images",
            mime_type=opt.mime_type,
            ext=opt.ext,
            user_id=user_id,
            subcategory="covers_v1",
        )
        entry = {
            "file": src.name,
            "asset_id": row.id,
            "asset_uid": row.asset_uid,
            "url": row.public_url,
            "created": created,
            "bytes_in": opt.original_bytes,
            "bytes_out": opt.optimized_bytes,
            "notes": notes,
        }
        (imported if created else reused).append(entry)
    await db.flush()
    return {"imported": imported, "reused": reused, "total_files": len(imported) + len(reused)}


async def apply_lesson_cover_candidates(
    db: AsyncSession,
    pack_dir: Path,
    *,
    only_missing: bool = True,
    update_draft_covers: bool = True,
    user_id: int | None = None,
) -> dict[str, Any]:
    """Attach verified cover candidates only — never auto-assign page illustrations."""
    mapping_path = Path(pack_dir) / "image_mapping.json"
    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))
    pack_stats = await import_lesson_cover_pack(db, pack_dir, user_id=user_id)
    assets = (
        await db.execute(
            select(StudyEducationalAsset).where(StudyEducationalAsset.source == "lesson_images_pack")
        )
    ).scalars().all()
    by_stem: dict[str, StudyEducationalAsset] = {}
    for a in assets:
        if a.name_en:
            by_stem[a.name_en] = a
        try:
            tags = json.loads(a.tags_json or "[]")
        except json.JSONDecodeError:
            tags = []
        for t in tags:
            if isinstance(t, str) and (t.startswith(("0", "1")) or "_" in t):
                by_stem.setdefault(t, a)

    applied: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    review: list[dict[str, Any]] = []

    for item in mapping:
        if not isinstance(item, dict):
            continue
        lid = int(item["lesson_id"])
        expected = str(item.get("title") or "")
        image_name = Path(str(item.get("image") or "")).name
        stem = Path(image_name).stem
        lesson = await db.get(StudyLesson, lid)
        if not lesson:
            skipped.append({"lesson_id": lid, "reason": "lesson_not_found"})
            continue
        if not titles_compatible(expected, lesson.title or ""):
            skipped.append(
                {
                    "lesson_id": lid,
                    "reason": "title_mismatch",
                    "expected": expected,
                    "actual": lesson.title,
                }
            )
            continue
        asset = by_stem.get(stem)
        if not asset:
            skipped.append({"lesson_id": lid, "reason": "asset_missing", "file": image_name})
            continue
        notes = []
        if item.get("review_required"):
            notes.append("review_required")
        if "letter_baa" in stem:
            notes.append("contains_letter")
        if "parsing" in stem or "simile" in stem:
            notes.append("generic_scene")
        if notes:
            review.append(
                {
                    "lesson_id": lid,
                    "title": lesson.title,
                    "file": image_name,
                    "notes": notes,
                    "asset_uid": asset.asset_uid,
                    "url": asset.public_url,
                }
            )

        # Covers only — never touch pages here
        if lesson.status == "published":
            if lesson.cover_url and only_missing:
                skipped.append(
                    {
                        "lesson_id": lid,
                        "reason": "published_cover_preserved",
                        "asset_uid": asset.asset_uid,
                        "candidate_url": asset.public_url,
                    }
                )
                continue
        else:
            if lesson.cover_url and only_missing and not update_draft_covers:
                skipped.append({"lesson_id": lid, "reason": "draft_cover_exists"})
                continue

        lesson.cover_url = asset.public_url
        applied.append(
            {
                "lesson_id": lid,
                "title": lesson.title,
                "status": lesson.status,
                "cover_url": asset.public_url,
                "asset_uid": asset.asset_uid,
                "notes": notes,
            }
        )

    await db.commit()
    return {
        "pack": pack_stats,
        "applied": applied,
        "skipped": skipped,
        "review": review,
        "note": "Cover candidates only; page illustrations were not auto-assigned.",
    }


async def media_completion_report(db: AsyncSession) -> dict[str, Any]:
    lessons = (await db.execute(select(StudyLesson).order_by(StudyLesson.id))).scalars().all()
    versions = (
        await db.execute(select(StudyLessonVersion))
    ).scalars().all()
    latest: dict[int, StudyLessonVersion] = {}
    for v in versions:
        cur = latest.get(v.lesson_id)
        if not cur or v.version > cur.version:
            latest[v.lesson_id] = v
    acts = (await db.execute(select(StudyActivity))).scalars().all()
    act_by_lesson: dict[int, list[StudyActivity]] = {}
    for a in acts:
        act_by_lesson.setdefault(a.lesson_id, []).append(a)

    rows = []
    totals = {
        "lessons": 0,
        "covers_ok": 0,
        "covers_missing": 0,
        "pages_missing_image": 0,
        "audio_missing": 0,
        "video_missing": 0,
        "dictation_gated": 0,
    }
    for lesson in lessons:
        totals["lessons"] += 1
        ver = latest.get(lesson.id)
        content = parse_content(ver.content_json if ver else None)
        pages = content.get("pages") if isinstance(content.get("pages"), list) else []
        missing_page_img = 0
        audio_needed = 0
        for p in pages:
            if not isinstance(p, dict):
                continue
            if not (p.get("image") or p.get("image_url")):
                missing_page_img += 1
            if not p.get("audio"):
                # narration useful for reading/visual pages
                audio_needed += 1
        cover_ok = bool(lesson.cover_url)
        if cover_ok:
            totals["covers_ok"] += 1
        else:
            totals["covers_missing"] += 1
        totals["pages_missing_image"] += missing_page_img
        totals["audio_missing"] += audio_needed
        lesson_acts = act_by_lesson.get(lesson.id, [])
        gated = [
            a.activity_type
            for a in lesson_acts
            if a.activity_type in ("dictation", "pronunciation", "interactive_video")
        ]
        if "dictation" in gated:
            totals["dictation_gated"] += 1
        if "interactive_video" in gated:
            totals["video_missing"] += 1
        rows.append(
            {
                "id": lesson.id,
                "title": lesson.title,
                "status": lesson.status,
                "category": lesson.category,
                "cover": cover_ok,
                "cover_url": lesson.cover_url,
                "pages": len(pages),
                "pages_missing_image": missing_page_img,
                "audio_pages_without_file": audio_needed,
                "activities": len(lesson_acts),
                "media_gated_types": gated,
            }
        )
    counts = await verify_registry_counts(db)
    return {
        "verified_counts": counts,
        "totals": totals,
        "lessons": rows,
        "image_size_guide": IMAGE_SIZE_GUIDE,
        "deepgram_tts": {
            "arabic_stt": True,
            "arabic_tts": False,
            "note": "Nova-3 supports Arabic STT. Official Deepgram TTS voice catalogs do not list Arabic — keep audio pending or upload manually.",
        },
    }
