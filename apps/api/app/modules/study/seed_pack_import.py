"""Idempotent import of madrasti-reference-v1 template seed packs."""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import (
    StudyActivity,
    StudyEducationalAsset,
    StudyLesson,
    StudyLessonVersion,
    StudyVocabularyEntry,
)
from app.modules.study.content_integrity import validate_referential_integrity
from app.modules.study.lesson_flow import build_default_flow
from app.modules.study.template_registry import TEMPLATE_TYPE_MAP, ensure_templates_seeded

CATEGORY_MAP = {
    "القصص وفهم المقروء": "القصص وفهم المقروء",
    "النحو": "النحو والإعراب",
    "الإعراب": "النحو والإعراب",
    "الصرف": "الصرف",
    "المفردات": "المفردات",
    "الحروف": "الحروف والكتابة",
    "الإملاء": "الإملاء",
    "التعبير": "التعبير والبلاغة",
    "البلاغة": "التعبير والبلاغة",
    "المحادثة": "الاستماع والمحادثة",
    "الاستماع": "الاستماع والمحادثة",
    "القراءة": "القصص وفهم المقروء",
}

AGE_MAP = {
    "4-6": "4-6",
    "7-9": "7-9",
    "9-12": "10-12",
    "10-12": "10-12",
    "13-16": "13-16",
}

# Never overwrite these live lessons by title
PROTECTED_TITLES = {"رحلة إلى الحديقة"}
MEDIA_BLOCKED = {"dictation", "pronunciation", "interactive_video"}


def _slug(seed_id: str) -> str:
    return f"seed-{seed_id}-v1"


def _hash_file(path: Path) -> str:
    h = hashlib.sha256()
    h.update(path.read_bytes())
    return h.hexdigest()


def normalize_activity_payload(template_id: str, data: dict[str, Any], asset_urls: dict[str, str]) -> dict[str, Any]:
    """Map seed example data → native Madrasti game payload."""
    tid = template_id
    d = dict(data or {})

    def resolve_image(raw: str | None) -> str | None:
        if not raw:
            return None
        key = str(raw).replace("\\", "/")
        return asset_urls.get(key) or asset_urls.get(Path(key).name) or key

    if tid == "true_false":
        return {
            "questions": [
                {
                    "prompt": d.get("prompt"),
                    "answer": bool(d.get("answer")),
                    "explanation": d.get("explanation") or "",
                }
            ]
        }

    if tid in ("multiple_choice", "dialogue"):
        return {
            "questions": [
                {
                    "prompt": d.get("prompt"),
                    "options": d.get("options") or [],
                    "answer_index": d.get("answer_index", 0),
                    "explanation": d.get("explanation") or "",
                }
            ]
        }

    if tid == "fill_blank":
        prompt = str(d.get("prompt") or "")
        answer = str(d.get("answer") or "")
        options = list(d.get("options") or [])
        if options:
            return {
                "questions": [
                    {
                        "prompt": prompt.replace("___", "……"),
                        "options": options,
                        "answer": answer,
                    }
                ]
            }
        text = prompt.replace("___", f"{{{{{answer}}}}}") if answer else prompt
        return {"items": [{"text": text, "blanks": [answer] if answer else []}]}

    if tid == "image_match":
        pairs = []
        for i, p in enumerate(d.get("pairs") or []):
            word = str(p.get("word") or "").strip()
            img = resolve_image(p.get("image"))
            pairs.append({"id": str(i), "left": word, "right": word, "image": img})
        return {"pairs": pairs, "mode": "image_match"}

    if tid == "word_match":
        pairs = []
        for i, p in enumerate(d.get("pairs") or []):
            if isinstance(p, (list, tuple)) and len(p) >= 2:
                pairs.append({"id": str(i), "left": str(p[0]), "right": str(p[1])})
            elif isinstance(p, dict):
                pairs.append(
                    {
                        "id": str(i),
                        "left": str(p.get("left") or p.get("word") or ""),
                        "right": str(p.get("right") or p.get("match") or ""),
                    }
                )
        out = {"pairs": pairs}
        if d.get("prompt"):
            out["prompt"] = d["prompt"]
        return out

    if tid == "memory":
        cards = []
        for i, p in enumerate(d.get("pairs") or []):
            word = str(p.get("word") or "").strip()
            img = resolve_image(p.get("image"))
            pid = f"p-{i}"
            cards.append({"id": f"{pid}-a", "pairId": pid, "label": word, "kind": "word"})
            cards.append(
                {"id": f"{pid}-b", "pairId": pid, "label": word, "kind": "image", "image": img}
            )
        return {"cards": cards}

    if tid == "letter_order":
        answer = d.get("answer") or []
        tokens = d.get("tokens") or list(answer)
        word = "".join(str(x) for x in answer) if answer else "".join(str(x) for x in tokens)
        return {"word": word, "letters": [str(t) for t in tokens], "answer": [str(a) for a in answer]}

    if tid == "sentence_order":
        tokens = [str(t) for t in (d.get("tokens") or [])]
        answer = [str(a) for a in (d.get("answer") or tokens)]
        return {"tokens": tokens, "answer": answer, "mode": "sentence"}

    if tid == "story_order":
        items = d.get("items") or []
        answer_ids = [str(a) for a in (d.get("answer") or [it.get("id") for it in items])]
        cards = []
        for order, aid in enumerate(answer_ids):
            it = next((x for x in items if str(x.get("id")) == aid), None) or {}
            cards.append(
                {
                    "id": aid,
                    "text": str(it.get("text") or ""),
                    "image": resolve_image(it.get("image")),
                    "order": order,
                }
            )
        # include any missing items at end
        for it in items:
            if str(it.get("id")) not in answer_ids:
                cards.append(
                    {
                        "id": str(it.get("id")),
                        "text": str(it.get("text") or ""),
                        "image": resolve_image(it.get("image")),
                        "order": len(cards),
                    }
                )
        return {"cards": cards, "context": d.get("context")}

    if tid == "classify":
        groups = list(d.get("groups") or [])
        items = []
        for i, it in enumerate(d.get("items") or []):
            items.append(
                {
                    "id": str(i),
                    "text": str(it.get("text") or ""),
                    "answer": str(it.get("answer") or ""),
                }
            )
        return {"groups": groups, "items": items}

    if tid == "parsing":
        return {
            "sentence": d.get("sentence"),
            "items": d.get("items") or [],
        }

    if tid == "conjugation":
        return {
            "verb": d.get("verb"),
            "tense": d.get("tense"),
            "items": d.get("items") or [],
        }

    if tid == "hotspot":
        return {
            "image": resolve_image(d.get("image")),
            "prompt": d.get("prompt"),
            "region": d.get("region") or {},
        }

    if tid == "flashcard":
        cards = []
        for i, c in enumerate(d.get("cards") or []):
            cards.append(
                {
                    "id": str(i),
                    "word": c.get("word"),
                    "meaning": c.get("meaning"),
                    "image": resolve_image(c.get("image")),
                    "audio_text": c.get("audio_text"),
                    "example": c.get("example"),
                }
            )
        return {"cards": cards}

    if tid == "tracing":
        return {"letter": d.get("letter"), "instruction": d.get("instruction")}

    if tid == "assessment":
        qs = []
        for q in d.get("questions") or []:
            qs.append(
                {
                    "prompt": q.get("prompt"),
                    "options": q.get("options") or [],
                    "answer_index": q.get("answer_index", 0),
                    "explanation": q.get("explanation") or "",
                }
            )
        return {"questions": qs}

    if tid in MEDIA_BLOCKED:
        return {
            **d,
            "disabled": True,
            "reason": "يحتاج وسائط عربية معتمدة قبل التفعيل",
            "audio_file": d.get("audio_file"),
            "video_file": d.get("video_file"),
        }

    return d


async def _import_assets(db: AsyncSession, pack_dir: Path, uploads_root: Path) -> dict[str, str]:
    """Copy seed SVGs into educational assets; return path→public_url map."""
    asset_urls: dict[str, str] = {}
    assets_dir = pack_dir / "assets"
    if not assets_dir.is_dir():
        return asset_urls
    dest_dir = uploads_root / "study" / "seed" / "template_v1"
    dest_dir.mkdir(parents=True, exist_ok=True)
    for src in assets_dir.iterdir():
        if not src.is_file():
            continue
        digest = _hash_file(src)
        existing = (
            await db.execute(select(StudyEducationalAsset).where(StudyEducationalAsset.file_hash == digest))
        ).scalar_one_or_none()
        rel_name = src.name
        dest = dest_dir / rel_name
        if not dest.exists():
            shutil.copy2(src, dest)
        public_url = f"/uploads/study/seed/template_v1/{rel_name}"
        if existing:
            asset_urls[f"assets/{rel_name}"] = existing.public_url
            asset_urls[rel_name] = existing.public_url
            continue
        uid = f"seed-{digest[:16]}"
        db.add(
            StudyEducationalAsset(
                asset_uid=uid,
                kind="illustration",
                name_ar=rel_name.replace(".svg", ""),
                name_en=rel_name,
                category="seed",
                subcategory="template_v1",
                tags_json=json.dumps(["seed", "template"], ensure_ascii=False),
                file_path=str(dest),
                public_url=public_url,
                mime_type="image/svg+xml",
                file_hash=digest,
                source="seed",
                licence="original_demo",
                copyright_notice="Original simple demo illustration from madrasti_template_seed",
                status="active",
                meta_json=json.dumps({"pack": "madrasti-reference-v1"}, ensure_ascii=False),
            )
        )
        asset_urls[f"assets/{rel_name}"] = public_url
        asset_urls[rel_name] = public_url
    await db.flush()
    return asset_urls


async def _ensure_vocab_from_flashcards(
    db: AsyncSession,
    cards: list[dict[str, Any]],
    *,
    age_band: str,
    asset_urls: dict[str, str],
) -> int:
    created = 0
    for c in cards:
        word = str(c.get("word") or "").strip()
        if not word:
            continue
        sense = f"fruit:{word}"
        uid = f"vocab-{hashlib.sha1(sense.encode('utf-8')).hexdigest()[:16]}"
        existing = (
            await db.execute(select(StudyVocabularyEntry).where(StudyVocabularyEntry.vocab_uid == uid))
        ).scalar_one_or_none()
        if existing:
            continue
        img_path = c.get("image")
        image_url = asset_urls.get(str(img_path or "").replace("\\", "/")) if img_path else None
        image_asset_id = None
        if image_url:
            asset = (
                await db.execute(
                    select(StudyEducationalAsset).where(StudyEducationalAsset.public_url == image_url)
                )
            ).scalar_one_or_none()
            if asset:
                image_asset_id = asset.id
        db.add(
            StudyVocabularyEntry(
                vocab_uid=uid,
                word=word,
                word_vocalised=word,
                meaning_ar=str(c.get("meaning") or "") or None,
                example_sentence=str(c.get("example") or "") or None,
                category="المفردات",
                age_band=age_band,
                image_asset_id=image_asset_id,
                sense_key=sense,
                status="draft",
                meta_json=json.dumps({"source": "madrasti-reference-v1", "audio_text": c.get("audio_text")}, ensure_ascii=False),
            )
        )
        created += 1
    await db.flush()
    return created


async def import_template_seed_pack(
    db: AsyncSession,
    pack_dir: Path,
    *,
    uploads_root: Path,
    created_by_user_id: int | None = None,
) -> dict[str, Any]:
    pack_dir = Path(pack_dir)
    manifest_path = pack_dir / "manifest.json"
    templates_path = pack_dir / "templates.json"
    lessons_path = pack_dir / "lessons.json"
    if not templates_path.is_file() or not lessons_path.is_file():
        raise FileNotFoundError("templates.json / lessons.json missing from pack")

    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
    templates = json.loads(templates_path.read_text(encoding="utf-8"))
    lessons = json.loads(lessons_path.read_text(encoding="utf-8"))

    tpl_stats = await ensure_templates_seeded(db, templates)
    asset_urls = await _import_assets(db, pack_dir, uploads_root)

    imported: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []
    vocab_created = 0

    for lesson in lessons:
        seed_id = str(lesson.get("id") or "").strip()
        title = str(lesson.get("title") or "").strip()
        if not seed_id or not title:
            skipped.append({"reason": "missing_id_or_title", "lesson": lesson})
            continue

        slug = _slug(seed_id)
        # Skip overwrite of protected published titles — import under seed slug only if new
        if title in PROTECTED_TITLES:
            existing_pub = (
                await db.execute(
                    select(StudyLesson).where(StudyLesson.title == title, StudyLesson.status == "published")
                )
            ).scalar_one_or_none()
            if existing_pub:
                # Still allow separate seed draft with distinct slug/title suffix
                title = f"{title} (نموذج مرجعي)"
                slug = f"seed-{seed_id}-ref-v1"

        existing = (
            await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))
        ).scalar_one_or_none()
        if existing:
            skipped.append({"reason": "slug_exists", "slug": slug, "lesson_id": existing.id, "title": existing.title})
            continue

        age_band = AGE_MAP.get(str(lesson.get("age_group") or "7-9"), "7-9")
        category = CATEGORY_MAP.get(str(lesson.get("category") or ""), str(lesson.get("category") or "القصص وفهم المقروء"))

        pages: list[dict[str, Any]] = []
        activities_spec: list[dict[str, Any]] = []
        for step in lesson.get("steps") or []:
            st = str(step.get("type") or "")
            if st == "reading":
                pages.append(
                    {
                        "id": f"p{len(pages) + 1}",
                        "text": str(step.get("text") or "").strip(),
                        "kind": "reading",
                    }
                )
            elif st == "activity":
                tid = str(step.get("template_id") or "")
                data = step.get("data") or {}
                payload = normalize_activity_payload(tid, data, asset_urls)
                blocked = tid in MEDIA_BLOCKED or bool(payload.get("disabled"))
                activities_spec.append(
                    {
                        "template_id": tid,
                        "activity_type": TEMPLATE_TYPE_MAP.get(tid, tid),
                        "title": _activity_title(tid, data),
                        "payload": payload,
                        "blocked": blocked,
                    }
                )
                if tid == "flashcard":
                    vocab_created += await _ensure_vocab_from_flashcards(
                        db,
                        list((data.get("cards") or [])),
                        age_band=age_band,
                        asset_urls=asset_urls,
                    )

        if not pages and activities_spec:
            pages.append({"id": "p1", "text": title, "kind": "reading"})

        lesson_row = StudyLesson(
            slug=slug,
            title=title,
            description=f"مسودة مستوردة من حزمة القوالب المرجعية ({seed_id})",
            age_band=age_band,
            category=category,
            estimated_minutes=max(5, 3 * (len(pages) + len(activities_spec))),
            tags_json=json.dumps(["seed", "template_pack", seed_id], ensure_ascii=False),
            status="draft",
            current_version=1,
            created_by_user_id=created_by_user_id,
        )
        db.add(lesson_row)
        await db.flush()

        activity_rows: list[StudyActivity] = []
        for i, spec in enumerate(activities_spec):
            act = StudyActivity(
                lesson_id=lesson_row.id,
                lesson_version=1,
                activity_type=spec["activity_type"],
                title=spec["title"],
                description="يحتاج وسائط معتمدة" if spec["blocked"] else None,
                engine="custom",
                payload_json=json.dumps(spec["payload"], ensure_ascii=False),
                max_score=100,
                sequence=i + 1,
                standalone_available=False,
                depends_on_lesson=True,
                estimated_minutes=3,
            )
            db.add(act)
            activity_rows.append(act)
        await db.flush()

        content = {
            "pages": pages,
            "images": [],
            "locale": "ar",
            "direction": "rtl",
            "player_mode": "sequential",
            "seed_pack": {
                "format": manifest.get("format") or "madrasti-reference-v1",
                "seed_id": seed_id,
            },
        }
        # Build flow after activities exist
        flow = build_default_flow(pages=pages, activities=activity_rows, has_cover=False)
        content["flow"] = flow
        integrity = validate_referential_integrity(
            {
                "id": lesson_row.id,
                "status": "draft",
                "version_status": "draft",
                "school_distributed": False,
                "content": content,
                "activities": [
                    {
                        "id": a.id,
                        "title": a.title,
                        "activity_type": a.activity_type,
                        "sequence": a.sequence,
                    }
                    for a in activity_rows
                ],
            }
        )
        if not integrity.get("ok"):
            codes = [i.get("code") for i in (integrity.get("issues") or [])[:8]]
            raise ValueError(f"seed import integrity failed for {slug}: {codes}")

        db.add(
            StudyLessonVersion(
                lesson_id=lesson_row.id,
                version=1,
                status="draft",
                content_json=json.dumps(content, ensure_ascii=False),
                objectives=None,
                change_note="استيراد حزمة القوالب المرجعية — مسودة",
                created_by_user_id=created_by_user_id,
            )
        )
        imported.append(
            {
                "lesson_id": lesson_row.id,
                "slug": slug,
                "title": title,
                "pages": len(pages),
                "activities": len(activity_rows),
            }
        )

    await db.commit()
    return {
        "manifest": manifest,
        "templates": tpl_stats,
        "assets": len(asset_urls),
        "vocabulary_created": vocab_created,
        "imported": imported,
        "skipped": skipped,
    }


def _activity_title(template_id: str, data: dict[str, Any]) -> str:
    from app.modules.study.template_registry import TEMPLATE_META

    base = TEMPLATE_META.get(template_id, {}).get("title_ar") or template_id
    if template_id == "true_false" and data.get("prompt"):
        return "صح أم خطأ"
    if template_id == "flashcard":
        return "البطاقات التعليمية"
    if data.get("prompt") and template_id in ("multiple_choice", "dialogue", "hotspot"):
        return str(data["prompt"])[:60]
    return str(base)
