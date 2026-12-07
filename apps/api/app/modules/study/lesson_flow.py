"""Unified lesson flow: ordered cover → pages → activities → results."""

from __future__ import annotations

import json
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import urlparse


def parse_content(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def media_basename(url: str | None) -> str:
    """Filename of a media URL (ignores host/query) for equality checks."""
    if not url:
        return ""
    path = urlparse(str(url).strip()).path or str(url).strip()
    return PurePosixPath(path).name.lower()


def sync_page_images_after_cover_change(
    content: dict[str, Any],
    *,
    old_cover: str | None,
    new_cover: str,
) -> tuple[dict[str, Any], int]:
    """Keep page illustrations aligned when the lesson cover changes.

    Updates pages that:
    - have no image yet, or
    - still use the previous cover file, or
    - all share one common illustration (typical story / single-hero lesson).
    Does not invent new media — only reuses the new cover URL.
    """
    pages = content.get("pages")
    if not isinstance(pages, list) or not new_cover:
        return content, 0

    old_base = media_basename(old_cover)
    new_base = media_basename(new_cover)
    page_bases = [
        media_basename(str(p.get("image_url") or p.get("image") or ""))
        for p in pages
        if isinstance(p, dict)
    ]
    unique = {b for b in page_bases if b}
    mono_shared = len(unique) == 1

    changed = 0
    for p in pages:
        if not isinstance(p, dict):
            continue
        cur = str(p.get("image_url") or p.get("image") or "").strip()
        cur_base = media_basename(cur)
        should = False
        if not cur_base:
            should = True
        elif old_base and cur_base == old_base:
            should = True
        elif mono_shared and cur_base != new_base:
            should = True
        if should and cur_base != new_base:
            p["image"] = new_cover
            p["image_url"] = new_cover
            changed += 1

    images = content.get("images")
    if isinstance(images, list) and images:
        for im in images:
            if not isinstance(im, dict):
                continue
            ub = media_basename(str(im.get("url") or ""))
            if (not ub) or (old_base and ub == old_base) or (mono_shared and ub != new_base):
                im["url"] = new_cover
    else:
        content["images"] = [
            {
                "url": p.get("image_url") or p.get("image"),
                "page_id": p.get("id"),
                "alt": p.get("image_alt") or "",
            }
            for p in pages
            if isinstance(p, dict) and (p.get("image_url") or p.get("image"))
        ]

    content["pages"] = pages
    return content, changed


def absolute_media_url(url: str | None) -> str | None:
    """Make /uploads/... absolute against the API host (hub /uploads is 404)."""
    if not url:
        return None
    u = str(url).strip()
    if not u:
        return None
    if u.startswith(("http://", "https://", "//")):
        return u
    try:
        from app.core.config import settings

        base = (settings.api_public_url or "").rstrip("/")
    except Exception:
        base = ""
    if not base:
        return u
    if u.startswith("uploads/"):
        u = f"/{u}"
    if u.startswith("/"):
        return f"{base}{u}"
    return u


def normalize_page_media(page: dict[str, Any]) -> dict[str, Any]:
    """Return a shallow copy with absolute image/audio URLs for the player."""
    out = dict(page)
    for key in ("image", "image_url", "audio", "audio_url"):
        if out.get(key):
            abs_url = absolute_media_url(str(out.get(key)))
            if abs_url:
                out[key] = abs_url
    return out


_MEDIA_KEYS = (
    "image",
    "image_url",
    "audio",
    "audio_url",
    "audio_file",
    "video_file",
    "reference_audio_url",
    "instruction_audio_url",
)


def absolutize_payload_media(payload: Any) -> Any:
    """Walk activity payload and absolutize relative /uploads media paths for the hub player."""
    if isinstance(payload, dict):
        out: dict[str, Any] = {}
        for k, v in payload.items():
            if k in _MEDIA_KEYS and isinstance(v, str) and v.strip():
                out[k] = absolute_media_url(v) or v
            else:
                out[k] = absolutize_payload_media(v)
        return out
    if isinstance(payload, list):
        return [absolutize_payload_media(x) for x in payload]
    return payload


def build_default_flow(
    *,
    pages: list[dict[str, Any]],
    activities: list[Any],
    has_cover: bool,
) -> list[dict[str, Any]]:
    """Build a reliable sequence from existing lesson data (no invented games)."""
    flow: list[dict[str, Any]] = []
    if has_cover:
        flow.append({"key": "cover", "kind": "cover", "required": False, "title": "الغلاف"})
    visible_i = 0
    for i, page in enumerate(pages):
        if not isinstance(page, dict):
            continue
        # Empty illustration-only pages marked student_hidden must not appear in learner flow.
        if page.get("student_hidden") is True:
            continue
        pid = str(page.get("id") or f"p{i + 1}")
        visible_i += 1
        flow.append(
            {
                "key": f"page:{pid}",
                "kind": "page",
                "page_id": pid,
                "required": True,
                "title": f"صفحة القصة {visible_i}",
            }
        )
    for act in activities:
        aid = int(getattr(act, "id", None) or act.get("id"))  # type: ignore[union-attr]
        title = str(getattr(act, "title", None) or (act.get("title") if isinstance(act, dict) else None) or "نشاط")
        engine = str(getattr(act, "engine", None) or (act.get("engine") if isinstance(act, dict) else "") or "custom")
        atype = str(
            getattr(act, "activity_type", None)
            or (act.get("activity_type") if isinstance(act, dict) else "")
            or ""
        )
        flow.append(
            {
                "key": f"activity:{aid}",
                "kind": "activity",
                "activity_id": aid,
                "activity_type": atype,
                "engine": engine,
                "required": True,
                "title": title,
            }
        )
    flow.append({"key": "results", "kind": "results", "required": False, "title": "النتائج"})
    return flow


def ensure_flow(
    content: dict[str, Any],
    *,
    activities: list[Any],
    cover_url: str | None,
) -> list[dict[str, Any]]:
    pages = content.get("pages") if isinstance(content.get("pages"), list) else []
    existing = content.get("flow")
    if isinstance(existing, list) and existing:
        # Validate activity refs still exist
        act_ids = {
            int(getattr(a, "id", None) or (a.get("id") if isinstance(a, dict) else 0))
            for a in activities
        }
        page_ids = {str(p.get("id")) for p in pages if isinstance(p, dict)}
        cleaned: list[dict[str, Any]] = []
        for step in existing:
            if not isinstance(step, dict):
                continue
            kind = step.get("kind")
            if kind == "page":
                pid = str(step.get("page_id"))
                if pid not in page_ids:
                    continue
                page_obj = next((p for p in pages if isinstance(p, dict) and str(p.get("id")) == pid), None)
                if isinstance(page_obj, dict) and page_obj.get("student_hidden") is True:
                    continue
            if kind == "activity":
                try:
                    aid = int(step.get("activity_id"))
                except (TypeError, ValueError):
                    continue
                if aid not in act_ids:
                    continue
            cleaned.append(step)
        # Append any activities missing from the saved flow (e.g. newly added read_record)
        present = {
            int(s.get("activity_id"))
            for s in cleaned
            if s.get("kind") == "activity" and s.get("activity_id") is not None
        }
        insert_at = next((i for i, s in enumerate(cleaned) if s.get("kind") == "results"), len(cleaned))
        for a in activities:
            aid = int(getattr(a, "id", None) or (a.get("id") if isinstance(a, dict) else 0) or 0)
            if not aid or aid in present:
                continue
            title = str(
                getattr(a, "title", None) or (a.get("title") if isinstance(a, dict) else None) or "نشاط"
            )
            engine = str(
                getattr(a, "engine", None) or (a.get("engine") if isinstance(a, dict) else "") or "custom"
            )
            atype = str(
                getattr(a, "activity_type", None)
                or (a.get("activity_type") if isinstance(a, dict) else "")
                or ""
            )
            cleaned.insert(
                insert_at,
                {
                    "key": f"activity:{aid}",
                    "kind": "activity",
                    "activity_id": aid,
                    "activity_type": atype,
                    "engine": engine,
                    "required": True,
                    "title": title,
                },
            )
            insert_at += 1
            present.add(aid)
        # Ensure results at end
        cleaned = [s for s in cleaned if s.get("kind") != "results"]
        cleaned.append({"key": "results", "kind": "results", "required": False, "title": "النتائج"})
        if cleaned:
            return cleaned
    return build_default_flow(pages=pages, activities=activities, has_cover=bool(cover_url))


def resolve_flow_steps(
    flow: list[dict[str, Any]],
    *,
    pages: list[dict[str, Any]],
    activities: list[dict[str, Any]],
    cover_url: str | None,
    images: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Attach resolved payloads for the player (one step at a time)."""
    page_map = {str(p.get("id")): p for p in pages if isinstance(p, dict)}
    act_map = {int(a["id"]): a for a in activities if a.get("id") is not None}
    images = images or []
    out: list[dict[str, Any]] = []
    for idx, step in enumerate(flow):
        kind = step.get("kind")
        item = {
            **step,
            "index": idx,
            "number": idx + 1,
        }
        if kind == "cover":
            cov = absolute_media_url(cover_url)
            fallback = absolute_media_url(images[0].get("url") if images else None)
            item["cover_url"] = cov
            item["image_url"] = cov or fallback
        elif kind == "page":
            page = page_map.get(str(step.get("page_id")))
            if isinstance(page, dict) and page.get("student_hidden") is True:
                continue
            if isinstance(page, dict):
                page = normalize_page_media(page)
            item["page"] = page
            # Prefer page-owned illustration (visual teaching / structured pages)
            page_img = None
            if isinstance(page, dict):
                page_img = page.get("image_url") or page.get("image")
            page_keys = [s for s in flow if s.get("kind") == "page"]
            pi = next((i for i, s in enumerate(page_keys) if s.get("page_id") == step.get("page_id")), 0)
            if page_img:
                item["image_url"] = absolute_media_url(str(page_img))
            elif pi < len(images) and images[pi].get("url"):
                item["image_url"] = absolute_media_url(str(images[pi].get("url")))
            else:
                # If the page has no illustration yet, reuse the lesson cover / first image
                # so preview never shows an empty "no image" slot while a cover exists.
                item["image_url"] = absolute_media_url(cover_url) or absolute_media_url(
                    images[0].get("url") if images else None
                )
        elif kind == "activity":
            try:
                aid = int(step.get("activity_id"))
            except (TypeError, ValueError):
                continue
            act = act_map.get(aid)
            if not act:
                continue
            item["activity"] = act
        out.append(item)
    # renumber after drops
    for i, item in enumerate(out):
        item["index"] = i
        item["number"] = i + 1
    return out


def lesson_counts(content: dict[str, Any], activities: list[Any]) -> dict[str, int]:
    pages = content.get("pages") if isinstance(content.get("pages"), list) else []
    return {
        "page_count": len(pages),
        "activity_count": len(activities),
        "step_count": len(content.get("flow") or [])
        if isinstance(content.get("flow"), list) and content.get("flow")
        else len(pages) + len(activities) + (2 if True else 0),
    }
