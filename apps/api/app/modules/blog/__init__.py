from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, get_current_user_optional
from app.db.session import get_db
from app.i18n.public_locales import PUBLIC_LOCALE_SET
from app.models import BlogPost, GlobalRole, User
from app.modules.registry import ModuleSpec, register_module

_UPLOAD_DIR = Path(__file__).resolve().parents[3] / "uploads" / "blog"
_SLUG_RE = re.compile(r"[^a-z0-9]+")


def _slugify(text: str) -> str:
    s = (text or "").strip().lower().replace("'", "")
    s = _SLUG_RE.sub("-", s).strip("-")
    return (s or "post")[:180]


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _post_out(row: BlogPost, *, admin: bool = False, preview: bool = False) -> dict:
    data = {
        "id": row.id,
        "locale": row.locale,
        "slug": row.slug,
        "title": row.title,
        "excerpt": row.excerpt,
        "body_html": row.body_html,
        "cover_image_url": row.cover_image_url,
        "cover_image_alt": row.cover_image_alt,
        "seo_title": row.seo_title or row.title,
        "seo_description": row.seo_description or row.excerpt,
        "author_name": row.author_name,
        "is_published": row.is_published,
        "published_at": row.published_at.isoformat() if row.published_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        "path": f"/blog/{row.slug}",
        "preview": bool(preview),
    }
    if admin:
        data["created_at"] = row.created_at.isoformat() if row.created_at else None
    return data


class BlogPostBody(BaseModel):
    locale: str = "en"
    slug: str | None = None
    title: str
    excerpt: str | None = None
    body_html: str = ""
    cover_image_url: str | None = None
    cover_image_alt: str | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    author_name: str | None = None
    is_published: bool = False


class BlogPostUpdate(BaseModel):
    locale: str | None = None
    slug: str | None = None
    title: str | None = None
    excerpt: str | None = None
    body_html: str | None = None
    cover_image_url: str | None = None
    cover_image_alt: str | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    author_name: str | None = None
    is_published: bool | None = None


async def list_published_paths(db: AsyncSession) -> list[tuple[str, str, str]]:
    """Return (path, locale, lastmod) for sitemap."""
    rows = (
        await db.execute(
            select(BlogPost).where(BlogPost.is_published.is_(True)).order_by(desc(BlogPost.published_at))
        )
    ).scalars().all()
    out: list[tuple[str, str, str]] = []
    now = datetime.now(timezone.utc).date().isoformat()
    for r in rows:
        lastmod = (r.updated_at or r.published_at or r.created_at)
        out.append((f"/blog/{r.slug}", r.locale, lastmod.date().isoformat() if lastmod else now))
    return out


async def _notify_blog_seo(
    db: AsyncSession,
    *,
    locale: str,
    slug: str | None,
    trigger: str,
) -> dict | None:
    """Push the blog index + optional post URL for this language into IndexNow / URL status."""
    from app.services.seo_notify import notify_public_paths

    paths = ["/blog"]
    if slug:
        paths.insert(0, f"/blog/{slug}")
    return await notify_public_paths(db, paths, trigger=trigger, locales=[locale])


def register(router: APIRouter) -> None:
    @router.get("/posts")
    async def public_list(
        locale: str = Query("en"),
        limit: int = Query(24, ge=1, le=100),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        loc = locale if locale in PUBLIC_LOCALE_SET else "en"
        rows = (
            await db.execute(
                select(BlogPost)
                .where(BlogPost.is_published.is_(True), BlogPost.locale == loc)
                .order_by(desc(BlogPost.published_at), desc(BlogPost.id))
                .limit(limit)
            )
        ).scalars().all()
        # Fallback to English if locale empty (except when already en)
        if not rows and loc != "en":
            rows = (
                await db.execute(
                    select(BlogPost)
                    .where(BlogPost.is_published.is_(True), BlogPost.locale == "en")
                    .order_by(desc(BlogPost.published_at), desc(BlogPost.id))
                    .limit(limit)
                )
            ).scalars().all()
        return {"locale": loc, "items": [_post_out(r) for r in rows]}

    @router.get("/posts/{slug}")
    async def public_detail(
        slug: str,
        locale: str = Query("en"),
        preview: bool = Query(False),
        db: AsyncSession = Depends(get_db),
        user: User | None = Depends(get_current_user_optional),
    ) -> dict:
        loc = locale if locale in PUBLIC_LOCALE_SET else "en"
        allow_draft = bool(preview and user is not None and user.global_role == GlobalRole.platform_admin)
        if preview and not allow_draft:
            raise HTTPException(status_code=401, detail="Admin login required for draft preview")
        q = select(BlogPost).where(BlogPost.slug == slug, BlogPost.locale == loc)
        if not allow_draft:
            q = q.where(BlogPost.is_published.is_(True))
        row = (await db.execute(q)).scalar_one_or_none()
        if row is None and loc != "en" and not allow_draft:
            row = (
                await db.execute(
                    select(BlogPost).where(
                        BlogPost.slug == slug,
                        BlogPost.locale == "en",
                        BlogPost.is_published.is_(True),
                    )
                )
            ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Post not found")
        return _post_out(row, preview=allow_draft and not row.is_published)

    @router.get("/admin/posts")
    async def admin_list(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        rows = (
            await db.execute(select(BlogPost).order_by(desc(BlogPost.updated_at), desc(BlogPost.id)).limit(500))
        ).scalars().all()
        return {"items": [_post_out(r, admin=True) for r in rows]}

    @router.post("/admin/posts")
    async def admin_create(
        payload: BlogPostBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        locale = payload.locale if payload.locale in PUBLIC_LOCALE_SET else "en"
        slug = _slugify(payload.slug or payload.title)
        exists = (
            await db.execute(select(BlogPost).where(BlogPost.locale == locale, BlogPost.slug == slug))
        ).scalar_one_or_none()
        if exists:
            raise HTTPException(status_code=400, detail="Slug already used for this language")
        row = BlogPost(
            locale=locale,
            slug=slug,
            title=payload.title.strip(),
            excerpt=(payload.excerpt or "").strip() or None,
            body_html=payload.body_html or "",
            cover_image_url=payload.cover_image_url,
            cover_image_alt=(payload.cover_image_alt or "").strip() or None,
            seo_title=payload.seo_title,
            seo_description=payload.seo_description,
            author_name=payload.author_name,
            is_published=payload.is_published,
            published_at=datetime.now(timezone.utc) if payload.is_published else None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        seo_notify = None
        if row.is_published:
            try:
                seo_notify = await _notify_blog_seo(
                    db, locale=row.locale, slug=row.slug, trigger="publish"
                )
            except Exception:  # noqa: BLE001
                seo_notify = None
        out = _post_out(row, admin=True)
        if seo_notify is not None:
            out["seo_indexing"] = {
                "ok": bool(seo_notify.get("ok")),
                "url_count": seo_notify.get("url_count"),
                "detail": seo_notify.get("detail"),
            }
        return out

    @router.put("/admin/posts/{post_id}")
    async def admin_update(
        post_id: int,
        payload: BlogPostUpdate,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = (await db.execute(select(BlogPost).where(BlogPost.id == post_id))).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Post not found")
        data = payload.model_dump(exclude_unset=True)
        was_published = row.is_published
        old_slug = row.slug
        old_locale = row.locale
        if "locale" in data and data["locale"] in PUBLIC_LOCALE_SET:
            row.locale = data["locale"]
        if "title" in data and data["title"]:
            row.title = data["title"].strip()
        if "slug" in data and data["slug"]:
            row.slug = _slugify(data["slug"])
        for key in (
            "excerpt",
            "body_html",
            "cover_image_url",
            "cover_image_alt",
            "seo_title",
            "seo_description",
            "author_name",
        ):
            if key in data:
                val = data[key]
                if key == "cover_image_alt" and isinstance(val, str):
                    val = val.strip() or None
                setattr(row, key, val)
        if "is_published" in data:
            row.is_published = bool(data["is_published"])
            if row.is_published and not row.published_at:
                row.published_at = datetime.now(timezone.utc)
            if not row.is_published:
                row.published_at = None
        # uniqueness
        clash = (
            await db.execute(
                select(BlogPost).where(
                    BlogPost.locale == row.locale,
                    BlogPost.slug == row.slug,
                    BlogPost.id != row.id,
                )
            )
        ).scalar_one_or_none()
        if clash:
            raise HTTPException(status_code=400, detail="Slug already used for this language")
        await db.commit()
        await db.refresh(row)
        seo_notify = None
        try:
            if row.is_published:
                seo_notify = await _notify_blog_seo(
                    db,
                    locale=row.locale,
                    slug=row.slug,
                    trigger="publish" if not was_published else "update",
                )
            elif was_published:
                # Dropped from public — refresh IndexNow for old URL + blog index
                seo_notify = await _notify_blog_seo(
                    db, locale=old_locale, slug=old_slug, trigger="unpublish"
                )
        except Exception:  # noqa: BLE001
            seo_notify = None
        out = _post_out(row, admin=True)
        if seo_notify is not None:
            out["seo_indexing"] = {
                "ok": bool(seo_notify.get("ok")),
                "url_count": seo_notify.get("url_count"),
                "detail": seo_notify.get("detail"),
            }
        return out

    @router.delete("/admin/posts/{post_id}")
    async def admin_delete(
        post_id: int,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        row = (await db.execute(select(BlogPost).where(BlogPost.id == post_id))).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Post not found")
        locale = row.locale
        slug = row.slug
        was_published = row.is_published
        await db.delete(row)
        await db.commit()
        if was_published:
            try:
                await _notify_blog_seo(db, locale=locale, slug=slug, trigger="delete")
            except Exception:  # noqa: BLE001
                pass
        return {"ok": True}

    @router.post("/admin/upload")
    async def admin_upload(
        file: UploadFile = File(...),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        content = await file.read()
        if len(content) > 8 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Image too large (max 8MB)")
        ctype = (file.content_type or "").lower()
        if not ctype.startswith("image/") or ctype == "image/svg+xml":
            raise HTTPException(status_code=400, detail="Use a raster image (JPEG, PNG, WebP, GIF, HEIC)")
        from app.modules.study.image_optimize import optimize_image_bytes

        try:
            opt = optimize_image_bytes(content, role="cover", prefer_webp=True, source_mime=ctype)
            content = opt.data
            suffix = opt.ext
            meta = {
                "width": opt.width,
                "height": opt.height,
                "bytes_in": opt.original_bytes,
                "bytes_out": opt.optimized_bytes,
                "mime_type": opt.mime_type,
            }
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=400, detail=f"Could not optimize image: {exc}") from exc
        _UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        fname = f"{uuid.uuid4().hex}{suffix}"
        (_UPLOAD_DIR / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/blog/{fname}"
        return {"url": url, "optimized": True, **meta}


register_module(
    ModuleSpec(
        code="blog",
        name="Blog",
        description="Public blog articles with HTML body and cover images",
        default_enabled=True,
        register=register,
    )
)

# silence unused
_ = Field
