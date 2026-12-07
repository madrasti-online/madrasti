"""Educational asset library: import Fluent/Kenney, CRUD, usage guards."""

from __future__ import annotations

import hashlib
import json
import re
import uuid
import zipfile
from io import BytesIO
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, get_db
from app.models import User
from app.models.study import StudyAssetUsage, StudyEducationalAsset
from app.modules.study.access import require_study_admin, require_study_access
from app.modules.study.fluent_catalog import (
    CATEGORIES,
    FLUENT_COPYRIGHT,
    FLUENT_ICONS,
    FLUENT_LICENSE,
    FLUENT_SOURCE,
    fluent_color_svg_url,
)

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "study"
_ASSET_ROOT = _UPLOAD_ROOT / "library"
_LICENCE_ROOT = _ASSET_ROOT / "licences"


def _public_url(rel: str) -> str:
    base = (settings.api_public_url or "").rstrip("/")
    return f"{base}/uploads/study/{rel.lstrip('/')}"


def _hash_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _safe_svg(data: bytes) -> bytes:
    text = data.decode("utf-8", errors="ignore")
    # Strip scripts / event handlers from SVG
    text = re.sub(r"<script[\s\S]*?</script>", "", text, flags=re.I)
    text = re.sub(r"\son\w+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", text, flags=re.I)
    text = re.sub(r"javascript:", "", text, flags=re.I)
    return text.encode("utf-8")


def _asset_out(a: StudyEducationalAsset) -> dict[str, Any]:
    tags = []
    try:
        tags = json.loads(a.tags_json or "[]")
    except json.JSONDecodeError:
        tags = []
    return {
        "id": a.id,
        "asset_uid": a.asset_uid,
        "kind": a.kind,
        "name_ar": a.name_ar,
        "name_en": a.name_en,
        "category": a.category,
        "subcategory": a.subcategory,
        "tags": tags,
        "keywords_ar": a.keywords_ar,
        "public_url": a.public_url,
        "thumb_url": a.thumb_url or a.public_url,
        "mime_type": a.mime_type,
        "file_hash": a.file_hash,
        "source": a.source,
        "source_url": a.source_url,
        "licence": a.licence,
        "copyright_notice": a.copyright_notice,
        "character_id": a.character_id,
        "pose": a.pose,
        "expression": a.expression,
        "status": a.status,
        "usage_count": a.usage_count,
        "generation_cost_usd": float(a.generation_cost_usd) if a.generation_cost_usd is not None else None,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


class AssetPatch(BaseModel):
    name_ar: str | None = None
    category: str | None = None
    subcategory: str | None = None
    tags: list[str] | None = None
    keywords_ar: str | None = None
    status: str | None = None


class BulkCategoryIn(BaseModel):
    asset_ids: list[int] = Field(min_length=1)
    category: str


class ImportFluentIn(BaseModel):
    limit: int | None = Field(default=None, ge=1, le=2000)
    categories: list[str] | None = None


async def persist_asset_bytes(
    db: AsyncSession,
    *,
    data: bytes,
    name_ar: str,
    category: str,
    kind: str = "icon",
    name_en: str | None = None,
    tags: list[str] | None = None,
    keywords_ar: str | None = None,
    source: str,
    source_url: str | None,
    licence: str,
    copyright_notice: str | None,
    mime_type: str,
    ext: str,
    user_id: int | None,
    subcategory: str | None = None,
    character_id: int | None = None,
    pose: str | None = None,
    expression: str | None = None,
    generation_cost_usd: float | None = None,
) -> tuple[StudyEducationalAsset, bool]:
    """Save bytes under library/; skip duplicate by hash. Returns (asset, created)."""
    if mime_type == "image/svg+xml":
        data = _safe_svg(data)
    digest = _hash_bytes(data)
    existing = (
        await db.execute(select(StudyEducationalAsset).where(StudyEducationalAsset.file_hash == digest))
    ).scalar_one_or_none()
    if existing:
        return existing, False

    _ASSET_ROOT.mkdir(parents=True, exist_ok=True)
    folder = kind if kind in ("icon", "sound", "reward", "ui", "illustration", "character_pose") else "other"
    dest_dir = _ASSET_ROOT / folder
    dest_dir.mkdir(parents=True, exist_ok=True)
    uid = uuid.uuid4().hex[:16]
    fname = f"{uid}{ext}"
    path = dest_dir / fname
    path.write_bytes(data)
    rel = f"library/{folder}/{fname}"
    url = _public_url(rel)
    row = StudyEducationalAsset(
        asset_uid=f"ast_{uid}",
        kind=kind,
        name_ar=name_ar,
        name_en=name_en,
        category=category,
        subcategory=subcategory,
        tags_json=json.dumps(tags or [], ensure_ascii=False),
        keywords_ar=keywords_ar or " ".join(tags or []),
        file_path=str(path),
        public_url=url,
        thumb_url=url,
        mime_type=mime_type,
        file_hash=digest,
        source=source,
        source_url=source_url,
        licence=licence,
        copyright_notice=copyright_notice,
        character_id=character_id,
        pose=pose,
        expression=expression,
        status="active",
        generation_cost_usd=generation_cost_usd,
        created_by_user_id=user_id,
    )
    db.add(row)
    await db.flush()
    return row, True


async def import_fluent_icons(
    db: AsyncSession,
    *,
    user_id: int | None,
    limit: int | None = None,
    categories: list[str] | None = None,
) -> dict[str, Any]:
    _LICENCE_ROOT.mkdir(parents=True, exist_ok=True)
    licence_path = _LICENCE_ROOT / "FLUENT_EMOJI_MIT.txt"
    if not licence_path.exists():
        licence_path.write_text(
            f"{FLUENT_COPYRIGHT}\nSource: {FLUENT_SOURCE}\nLicence: {FLUENT_LICENSE}\n",
            encoding="utf-8",
        )

    items = FLUENT_ICONS
    if categories:
        cat_set = set(categories)
        items = [i for i in items if i.get("category") in cat_set]
    if limit:
        items = items[:limit]

    created = skipped = failed = 0
    failures: list[dict[str, str]] = []
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        for item in items:
            folder = str(item["folder"])
            url = fluent_color_svg_url(folder)
            try:
                res = await client.get(url)
                if res.status_code == 404:
                    # try alternate slug from folder
                    alt_slug = folder.lower().replace(" ", "_").replace("-", "_")
                    alt = (
                        "https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/"
                        f"{quote(folder)}/Color/{alt_slug}_color.svg"
                    )
                    res = await client.get(alt)
                if res.status_code >= 400:
                    failed += 1
                    if len(failures) < 40:
                        failures.append({"folder": folder, "status": str(res.status_code)})
                    continue
                tags = item.get("tags") if isinstance(item.get("tags"), list) else []
                _, was_new = await persist_asset_bytes(
                    db,
                    data=res.content,
                    name_ar=str(item["name_ar"]),
                    name_en=folder,
                    category=str(item["category"]),
                    kind="icon",
                    tags=[str(t) for t in tags],
                    keywords_ar=" ".join([str(item["name_ar"]), *[str(t) for t in tags]]),
                    source="fluent_emoji",
                    source_url=url,
                    licence=FLUENT_LICENSE,
                    copyright_notice=FLUENT_COPYRIGHT,
                    mime_type="image/svg+xml",
                    ext=".svg",
                    user_id=user_id,
                )
                if was_new:
                    created += 1
                else:
                    skipped += 1
                if (created + skipped) % 40 == 0:
                    await db.commit()
            except Exception as exc:  # noqa: BLE001
                failed += 1
                if len(failures) < 40:
                    failures.append({"folder": folder, "error": str(exc)[:120]})
    await db.commit()
    return {
        "source": "fluent_emoji",
        "licence": FLUENT_LICENSE,
        "catalog_size": len(FLUENT_ICONS),
        "attempted": len(items),
        "created": created,
        "skipped_duplicates": skipped,
        "failed": failed,
        "failures_sample": failures,
        "licence_notice_path": str(licence_path),
    }


# Kenney free packs (CC0) — verified download endpoints from kenney.nl asset pages
# Direct kenney.nl CDN often returns a JS challenge page; use verified CC0 GitHub mirrors of the same packs.
KENNEY_PACKS = [
    {
        "code": "interface-sounds",
        "name_ar": "أصوات الواجهة",
        "kind": "sound",
        "category": "النجوم والمكافآت",
        "url": "https://github.com/Calinou/kenney-interface-sounds/archive/refs/heads/master.zip",
        "licence": "CC0",
        "copyright": "Kenney.nl Interface Sounds — Creative Commons CC0 1.0 (public domain dedication). Mirror: Calinou/kenney-interface-sounds.",
        "source_page": "https://kenney.nl/assets/interface-sounds",
    },
    {
        "code": "ui-audio",
        "name_ar": "أصوات واجهة الألعاب",
        "kind": "sound",
        "category": "أدوات الألعاب",
        "url": "https://github.com/Calinou/kenney-ui-audio/archive/refs/heads/master.zip",
        "licence": "CC0",
        "copyright": "Kenney.nl UI Audio — Creative Commons CC0 1.0. Mirror when available.",
        "source_page": "https://kenney.nl/assets/ui-audio",
    },
]


async def import_kenney_packs(db: AsyncSession, *, user_id: int | None) -> dict[str, Any]:
    _LICENCE_ROOT.mkdir(parents=True, exist_ok=True)
    notice = _LICENCE_ROOT / "KENNEY_CC0.txt"
    notice.write_text(
        "Kenney Game Assets — CC0 1.0 Universal.\n"
        "https://kenney.nl/support\n"
        "Commercial use, modification and distribution permitted. Attribution optional.\n"
        "Do not use the Kenney logo as a brand mark.\n",
        encoding="utf-8",
    )
    results = []
    async with httpx.AsyncClient(timeout=120, follow_redirects=True) as client:
        for pack in KENNEY_PACKS:
            created = skipped = failed = 0
            try:
                res = await client.get(pack["url"])
                if res.status_code >= 400:
                    results.append({"pack": pack["code"], "ok": False, "status": res.status_code})
                    continue
                with zipfile.ZipFile(BytesIO(res.content)) as zf:
                    for info in zf.infolist():
                        if info.is_dir():
                            continue
                        name = info.filename.lower()
                        if not name.endswith((".ogg", ".wav", ".mp3", ".png", ".svg")):
                            continue
                        # Skip human/character art folders if present
                        if any(x in name for x in ("/character", "/characters", "/human", "/people", "/person")):
                            continue
                        raw = zf.read(info)
                        ext = Path(name).suffix.lower()
                        mime = {
                            ".ogg": "audio/ogg",
                            ".wav": "audio/wav",
                            ".mp3": "audio/mpeg",
                            ".png": "image/png",
                            ".svg": "image/svg+xml",
                        }.get(ext, "application/octet-stream")
                        kind = "sound" if ext in (".ogg", ".wav", ".mp3") else ("ui" if "ui" in name else "reward")
                        base = Path(info.filename).stem.replace("_", " ").replace("-", " ")
                        _, was_new = await persist_asset_bytes(
                            db,
                            data=raw,
                            name_ar=base[:120] or pack["name_ar"],
                            name_en=base[:120],
                            category="أدوات الألعاب" if kind != "sound" else "النجوم والمكافآت",
                            kind=kind,
                            tags=["kenney", pack["code"], kind],
                            source="kenney",
                            source_url=pack["source_page"],
                            licence=pack["licence"],
                            copyright_notice=pack["copyright"],
                            mime_type=mime,
                            ext=ext,
                            user_id=user_id,
                            subcategory=pack["code"],
                        )
                        if was_new:
                            created += 1
                        else:
                            skipped += 1
                await db.commit()
                results.append(
                    {
                        "pack": pack["code"],
                        "ok": True,
                        "created": created,
                        "skipped_duplicates": skipped,
                        "licence": pack["licence"],
                        "source_page": pack["source_page"],
                    }
                )
            except Exception as exc:  # noqa: BLE001
                results.append({"pack": pack["code"], "ok": False, "error": str(exc)[:200]})
    return {"source": "kenney", "licence": "CC0", "packs": results, "licence_notice_path": str(notice)}


def register_asset_routes(router: APIRouter) -> None:
    @router.get("/assets/categories")
    async def asset_categories(user: User = Depends(require_study_access)) -> dict:
        return {"categories": CATEGORIES}

    @router.get("/assets/meta/stats")
    async def asset_stats(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        total = (
            await db.execute(
                select(func.count())
                .select_from(StudyEducationalAsset)
                .where(StudyEducationalAsset.status == "active")
            )
        ).scalar() or 0
        by_source = (
            await db.execute(
                select(StudyEducationalAsset.source, func.count())
                .where(StudyEducationalAsset.status == "active")
                .group_by(StudyEducationalAsset.source)
            )
        ).all()
        by_kind = (
            await db.execute(
                select(StudyEducationalAsset.kind, func.count())
                .where(StudyEducationalAsset.status == "active")
                .group_by(StudyEducationalAsset.kind)
            )
        ).all()
        by_cat = (
            await db.execute(
                select(StudyEducationalAsset.category, func.count())
                .where(StudyEducationalAsset.status == "active")
                .group_by(StudyEducationalAsset.category)
            )
        ).all()
        return {
            "total_active": int(total),
            "by_source": {r[0]: int(r[1]) for r in by_source},
            "by_kind": {r[0]: int(r[1]) for r in by_kind},
            "by_category": {r[0]: int(r[1]) for r in by_cat},
            "categories_defined": CATEGORIES,
        }

    @router.get("/assets")
    async def list_assets(
        q: str | None = None,
        category: str | None = None,
        kind: str | None = None,
        status: str = "active",
        character_id: int | None = None,
        pose: str | None = None,
        expression: str | None = None,
        limit: int = Query(default=100, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        stmt = select(StudyEducationalAsset)
        if status:
            stmt = stmt.where(StudyEducationalAsset.status == status)
        if category:
            stmt = stmt.where(StudyEducationalAsset.category == category)
        if kind:
            stmt = stmt.where(StudyEducationalAsset.kind == kind)
        if character_id:
            stmt = stmt.where(StudyEducationalAsset.character_id == character_id)
        if pose:
            stmt = stmt.where(StudyEducationalAsset.pose == pose)
        if expression:
            stmt = stmt.where(StudyEducationalAsset.expression == expression)
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(
                    StudyEducationalAsset.name_ar.like(like),
                    StudyEducationalAsset.keywords_ar.like(like),
                    StudyEducationalAsset.name_en.like(like),
                    StudyEducationalAsset.tags_json.like(like),
                )
            )
        total = (await db.execute(select(func.count()).select_from(stmt.subquery()))).scalar() or 0
        rows = (await db.execute(stmt.order_by(StudyEducationalAsset.id.desc()).offset(offset).limit(limit))).scalars().all()
        return {"total": int(total), "items": [_asset_out(r) for r in rows]}

    @router.get("/assets/{asset_id}")
    async def get_asset(
        asset_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        row = await db.get(StudyEducationalAsset, asset_id)
        if not row:
            raise HTTPException(404, "الأصل غير موجود")
        usage = (
            await db.execute(select(StudyAssetUsage).where(StudyAssetUsage.asset_id == asset_id).limit(50))
        ).scalars().all()
        out = _asset_out(row)
        out["usage"] = [
            {"ref_type": u.ref_type, "ref_id": u.ref_id, "field_name": u.field_name} for u in usage
        ]
        return out

    @router.patch("/assets/{asset_id}")
    async def patch_asset(
        asset_id: int,
        body: AssetPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = await db.get(StudyEducationalAsset, asset_id)
        if not row:
            raise HTTPException(404, "الأصل غير موجود")
        if body.name_ar is not None:
            row.name_ar = body.name_ar
        if body.category is not None:
            row.category = body.category
        if body.subcategory is not None:
            row.subcategory = body.subcategory
        if body.tags is not None:
            row.tags_json = json.dumps(body.tags, ensure_ascii=False)
        if body.keywords_ar is not None:
            row.keywords_ar = body.keywords_ar
        if body.status is not None:
            if body.status == "archived":
                # prevent archive if used? allow archive but not delete
                pass
            row.status = body.status
        await db.commit()
        return _asset_out(row)

    @router.delete("/assets/{asset_id}")
    async def delete_asset(
        asset_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        row = await db.get(StudyEducationalAsset, asset_id)
        if not row:
            raise HTTPException(404, "الأصل غير موجود")
        used = (
            await db.execute(select(func.count()).select_from(StudyAssetUsage).where(StudyAssetUsage.asset_id == asset_id))
        ).scalar() or 0
        if used or (row.usage_count or 0) > 0:
            raise HTTPException(400, "لا يمكن حذف أصل مستخدم في محتوى منشور — استخدم الأرشفة")
        row.status = "archived"
        await db.commit()
        return {"ok": True, "status": "archived"}

    @router.post("/assets/upload")
    async def upload_asset(
        file: UploadFile = File(...),
        name_ar: str = Query(...),
        category: str = Query(...),
        kind: str = Query(default="icon"),
        role: str = Query(default="page"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        from app.modules.study.image_optimize import IMAGE_SIZE_GUIDE, optimize_image_bytes

        data = await file.read()
        if len(data) > 12_000_000:
            raise HTTPException(400, "الملف كبير جداً")
        fname = file.filename or "upload.bin"
        ext = Path(fname).suffix.lower() or ".bin"
        mime = file.content_type or "application/octet-stream"
        if ext == ".svg":
            mime = "image/svg+xml"
        optimized_meta: dict[str, Any] = {}
        if mime.startswith("image/") and mime != "image/svg+xml":
            opt_role = role if role in IMAGE_SIZE_GUIDE else "page"
            try:
                opt = optimize_image_bytes(data, role=opt_role, prefer_webp=True, source_mime=mime)  # type: ignore[arg-type]
                data = opt.data
                mime = opt.mime_type
                ext = opt.ext
                optimized_meta = {
                    "width": opt.width,
                    "height": opt.height,
                    "bytes_in": opt.original_bytes,
                    "bytes_out": opt.optimized_bytes,
                    "role": opt_role,
                }
            except Exception:
                pass
        row, created = await persist_asset_bytes(
            db,
            data=data,
            name_ar=name_ar,
            category=category,
            kind=kind,
            source="upload",
            source_url=None,
            licence="upload",
            copyright_notice="Uploaded by Madrasti administrator",
            mime_type=mime,
            ext=ext,
            user_id=user.id,
        )
        await db.commit()
        await db.refresh(row)
        return {"created": created, "asset": _asset_out(row), "optimized": optimized_meta or None}

    @router.post("/assets/bulk-category")
    async def bulk_category(
        body: BulkCategoryIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        rows = (
            await db.execute(select(StudyEducationalAsset).where(StudyEducationalAsset.id.in_(body.asset_ids)))
        ).scalars().all()
        for r in rows:
            r.category = body.category
        await db.commit()
        return {"updated": len(rows)}

    @router.post("/assets/import/fluent")
    async def import_fluent(
        body: ImportFluentIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        return await import_fluent_icons(
            db, user_id=user.id, limit=body.limit, categories=body.categories
        )

    @router.post("/assets/import/kenney")
    async def import_kenney(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        return await import_kenney_packs(db, user_id=user.id)
