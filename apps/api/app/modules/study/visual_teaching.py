"""Permanent visual teaching templates (explanations ≠ games)."""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyEducationalAsset, StudyLesson, StudyLessonVersion, StudyVisualTeachingTemplate
from app.modules.study.grammar_roles import remap_seed_role, role_meta, roles_catalog
from app.modules.study.lesson_flow import build_default_flow

VISUAL_TEMPLATES: list[dict[str, Any]] = [
    {
        "template_uid": "nominal",
        "title_ar": "الجملة الاسمية",
        "category": "النحو",
        "description_ar": "تعريف المبتدأ والخبر مع جملة ملوّنة وتحليل لكل كلمة.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions", "tokens"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "parsing",
        "title_ar": "الإعراب التفاعلي",
        "category": "الإعراب",
        "description_ar": "جملة كاملة مع بطاقة إعراب لكل كلمة (وظيفة، حالة، علامة).",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions", "tokens"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "morphology",
        "title_ar": "الصرف وأزمنة الفعل",
        "category": "الصرف",
        "description_ar": "بطاقات الماضي والمضارع والأمر والجذور والأوزان.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "vocabulary",
        "title_ar": "بطاقة المفردات",
        "category": "المفردات",
        "description_ar": "صورة كبيرة، كلمة مشكولة، معنى، مثال، صوت عند التوفر.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "letter",
        "title_ar": "الحروف العربية",
        "category": "الحروف",
        "description_ar": "حرف كبير، أشكال المواضع، حركات، كلمات مصوّرة.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "reading",
        "title_ar": "القراءة",
        "category": "القراءة",
        "description_ar": "نص مشكول، سرد صوتي، تلوين الكلمات أثناء القراءة، تسجيل الطالب.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
        "features": [
            "narration_audio",
            "word_highlighting",
            "student_read_record",
            "deepgram_word_match_only",
        ],
    },
    {
        "template_uid": "spelling",
        "title_ar": "الإملاء",
        "category": "الإملاء",
        "description_ar": "قواعد إملائية مع أمثلة صحيحة/خاطئة منفصلة.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
    },
    {
        "template_uid": "comparison",
        "title_ar": "مقارنة القواعد",
        "category": "المقارنة بين القواعد",
        "description_ar": "مقارنة بصرية بين قاعدتين أو شكلين جنباً إلى جنب.",
        "required_fields": ["title", "image", "image_alt", "sentence", "definitions"],
        "layout": "rtl_stacked_cards",
    },
]


def _dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False)


def visual_template_out(row: StudyVisualTeachingTemplate) -> dict[str, Any]:
    def loads(raw: str | None) -> Any:
        if not raw:
            return None
        try:
            return json.loads(raw)
        except Exception:
            return raw

    return {
        "id": row.id,
        "template_uid": row.template_uid,
        "title_ar": row.title_ar,
        "category": row.category,
        "description_ar": row.description_ar,
        "layout": row.layout,
        "required_fields": loads(row.required_fields_json) or [],
        "schema": loads(row.schema_json),
        "config_fields": loads(row.config_fields_json),
        "example_payload": loads(row.example_payload_json),
        "version": row.version,
        "status": row.status,
        "locale": row.locale,
        "direction": row.direction,
    }


async def ensure_visual_templates_seeded(
    db: AsyncSession,
    examples_by_template: dict[str, dict[str, Any]] | None = None,
) -> dict[str, int]:
    created = updated = 0
    examples_by_template = examples_by_template or {}
    for meta in VISUAL_TEMPLATES:
        uid = meta["template_uid"]
        existing = (
            await db.execute(
                select(StudyVisualTeachingTemplate).where(StudyVisualTeachingTemplate.template_uid == uid)
            )
        ).scalar_one_or_none()
        example = examples_by_template.get(uid)
        fields = dict(
            title_ar=meta["title_ar"],
            category=meta["category"],
            description_ar=meta.get("description_ar"),
            layout=meta.get("layout") or "rtl_stacked_cards",
            required_fields_json=_dumps(meta.get("required_fields") or []),
            schema_json=_dumps(
                {
                    "type": "object",
                    "required": meta.get("required_fields") or [],
                    "properties": {
                        "title": {"type": "string"},
                        "image": {"type": "string"},
                        "image_alt": {"type": "string"},
                        "sentence": {"type": "string"},
                        "definitions": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "required": ["label", "text", "role"],
                            },
                        },
                        "tokens": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "required": ["text", "role"],
                            },
                        },
                        "note": {"type": "string"},
                        "audio": {"type": ["string", "null"]},
                    },
                }
            ),
            config_fields_json=_dumps(
                ["title", "image", "image_alt", "sentence", "definitions", "tokens", "note", "audio"]
            ),
            example_payload_json=_dumps(example) if example else None,
            version=1,
            status="active",
            locale="ar",
            direction="rtl",
            meta_json=_dumps({"source": "madrasti-visual-teaching-v1"}),
        )
        if existing:
            for k, v in fields.items():
                setattr(existing, k, v)
            updated += 1
        else:
            db.add(StudyVisualTeachingTemplate(template_uid=uid, **fields))
            created += 1
    await db.flush()
    return {"created": created, "updated": updated, "total": len(VISUAL_TEMPLATES)}


def validate_visual_payload(template_id: str, data: dict[str, Any]) -> list[str]:
    meta = next((t for t in VISUAL_TEMPLATES if t["template_uid"] == template_id), None)
    errors: list[str] = []
    if not meta:
        return [f"unknown_template:{template_id}"]
    for field in meta.get("required_fields") or []:
        if field == "tokens":
            # tokens required for grammar/parsing; optional elsewhere if listed
            if template_id in ("nominal", "parsing") and not data.get("tokens"):
                errors.append("tokens_required")
            continue
        if field == "image" and not data.get("image"):
            errors.append("image_required")
        elif field not in ("image",) and not data.get(field) and data.get(field) != 0:
            if field in ("definitions",) and not data.get(field):
                errors.append(f"{field}_required")
            elif field not in ("definitions", "tokens", "image") and not str(data.get(field) or "").strip():
                errors.append(f"{field}_required")
    for d in data.get("definitions") or []:
        if not d.get("label") or not d.get("text") or not d.get("role"):
            errors.append("definition_incomplete")
        rid = str(d.get("role") or "")
        if rid and role_meta(rid).get("kind") == "unknown":
            errors.append(f"unknown_role:{rid}")
    for t in data.get("tokens") or []:
        if not t.get("text") or not t.get("role"):
            errors.append("token_incomplete")
        rid = str(t.get("role") or "")
        if rid and role_meta(rid).get("kind") == "unknown":
            errors.append(f"unknown_role:{rid}")
    return errors


def normalize_example_page(ex: dict[str, Any], asset_urls: dict[str, str]) -> dict[str, Any]:
    tid = str(ex.get("template_id") or "")
    image_raw = str(ex.get("image") or "")
    image = asset_urls.get(image_raw.replace("\\", "/")) or asset_urls.get(Path(image_raw).name) or image_raw

    definitions = []
    for d in ex.get("definitions") or []:
        role = remap_seed_role(tid, d.get("role"))
        definitions.append(
            {
                "label": d.get("label"),
                "text": d.get("text"),
                "role": role,
            }
        )
    tokens = []
    for t in ex.get("tokens") or []:
        role = remap_seed_role(tid, t.get("role"))
        tokens.append(
            {
                "text": t.get("text"),
                "role": role,
                "analysis": t.get("analysis") or "",
                "case": t.get("case"),
                "mark": t.get("mark"),
            }
        )
    page = {
        "id": str(ex.get("id") or f"vt-{tid}"),
        "kind": "visual_teaching",
        "template_id": tid,
        "title": ex.get("title"),
        "image": image,
        "image_url": image,
        "image_alt": ex.get("image_alt") or "",
        "sentence": ex.get("sentence") or "",
        "definitions": definitions,
        "tokens": tokens,
        "note": ex.get("note") or "",
        "audio": ex.get("audio"),
        # Keep plain text fallback for legacy readers
        "text": ex.get("sentence") or ex.get("title") or "",
    }
    return page


async def _import_assets(db: AsyncSession, pack_dir: Path, uploads_root: Path) -> dict[str, str]:
    asset_urls: dict[str, str] = {}
    assets_dir = pack_dir / "assets"
    if not assets_dir.is_dir():
        return asset_urls
    dest_dir = uploads_root / "study" / "seed" / "visual_teaching_v1"
    dest_dir.mkdir(parents=True, exist_ok=True)
    for src in assets_dir.iterdir():
        if not src.is_file():
            continue
        digest = hashlib.sha256(src.read_bytes()).hexdigest()
        existing = (
            await db.execute(select(StudyEducationalAsset).where(StudyEducationalAsset.file_hash == digest))
        ).scalar_one_or_none()
        dest = dest_dir / src.name
        if not dest.exists():
            shutil.copy2(src, dest)
        public_url = f"/uploads/study/seed/visual_teaching_v1/{src.name}"
        if existing:
            asset_urls[f"assets/{src.name}"] = existing.public_url
            asset_urls[src.name] = existing.public_url
            continue
        db.add(
            StudyEducationalAsset(
                asset_uid=f"visual-{digest[:16]}",
                kind="illustration",
                name_ar=src.stem,
                name_en=src.name,
                category="visual_teaching",
                subcategory="seed",
                tags_json=_dumps(["visual_teaching", "seed"]),
                file_path=str(dest),
                public_url=public_url,
                mime_type="image/svg+xml",
                file_hash=digest,
                source="seed",
                licence="original_demo",
                copyright_notice="Original demo SVG from madrasti_visual_teaching_templates",
                status="active",
                meta_json=_dumps({"pack": "madrasti-visual-teaching-v1"}),
            )
        )
        asset_urls[f"assets/{src.name}"] = public_url
        asset_urls[src.name] = public_url
    await db.flush()
    return asset_urls


async def import_visual_teaching_pack(
    db: AsyncSession,
    pack_dir: Path,
    *,
    uploads_root: Path,
    created_by_user_id: int | None = None,
) -> dict[str, Any]:
    pack_dir = Path(pack_dir)
    templates_path = pack_dir / "templates.json"
    examples_path = pack_dir / "examples.json"
    if not templates_path.is_file() or not examples_path.is_file():
        raise FileNotFoundError("templates.json / examples.json missing")

    examples = json.loads(examples_path.read_text(encoding="utf-8"))
    by_tpl = {str(ex.get("template_id")): ex for ex in examples}
    tpl_stats = await ensure_visual_templates_seeded(db, by_tpl)
    asset_urls = await _import_assets(db, pack_dir, uploads_root)

    pages = [normalize_example_page(ex, asset_urls) for ex in examples]
    validation = {p["id"]: validate_visual_payload(str(p["template_id"]), p) for p in pages}

    slug = "visual-teaching-demo-v1"
    existing = (await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))).scalar_one_or_none()
    if existing:
        return {
            "templates": tpl_stats,
            "assets": len(asset_urls),
            "roles": roles_catalog(),
            "skipped": [{"reason": "slug_exists", "lesson_id": existing.id, "slug": slug}],
            "imported": [],
            "validation": validation,
        }

    lesson = StudyLesson(
        slug=slug,
        title="قوالب الشرح المرئي (مسودة)",
        description="ثمانية أمثلة للقوالب المرئية الدائمة — مسودة للمراجعة",
        age_band="7-9",
        category="النحو والإعراب",
        estimated_minutes=20,
        tags_json=_dumps(["visual_teaching", "seed", "draft"]),
        status="draft",
        current_version=1,
        cover_url=pages[0].get("image") if pages else None,
        created_by_user_id=created_by_user_id,
    )
    db.add(lesson)
    await db.flush()

    content = {
        "pages": pages,
        "images": [{"url": p.get("image"), "alt": p.get("image_alt"), "page_id": p.get("id")} for p in pages],
        "locale": "ar",
        "direction": "rtl",
        "player_mode": "sequential",
        "visual_teaching": True,
        "seed_pack": {"format": "madrasti-visual-teaching-v1"},
    }
    flow = build_default_flow(pages=pages, activities=[], has_cover=False)
    # Mark page titles from visual content
    for step in flow:
        if step.get("kind") == "page":
            page = next((p for p in pages if p.get("id") == step.get("page_id")), None)
            if page and page.get("title"):
                step["title"] = page["title"]
    content["flow"] = flow

    db.add(
        StudyLessonVersion(
            lesson_id=lesson.id,
            version=1,
            status="draft",
            content_json=_dumps(content),
            objectives="عرض قوالب الشرح المرئي المنفصلة مع الألوان الدلالية والصور",
            change_note="استيراد حزمة القوالب المرئية — مسودة",
            created_by_user_id=created_by_user_id,
        )
    )
    await db.commit()
    return {
        "templates": tpl_stats,
        "assets": len(asset_urls),
        "roles": roles_catalog(),
        "imported": [{"lesson_id": lesson.id, "slug": slug, "pages": len(pages)}],
        "skipped": [],
        "validation": validation,
    }


async def list_visual_templates(db: AsyncSession, status: str | None = None) -> list[dict[str, Any]]:
    q = select(StudyVisualTeachingTemplate).order_by(StudyVisualTeachingTemplate.id.asc())
    if status:
        q = q.where(StudyVisualTeachingTemplate.status == status)
    rows = (await db.execute(q)).scalars().all()
    return [visual_template_out(r) for r in rows]
