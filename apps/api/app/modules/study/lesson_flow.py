"""Unified lesson flow: ordered cover → pages → activities → results."""

from __future__ import annotations

import json
from typing import Any


def parse_content(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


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
    for i, page in enumerate(pages):
        pid = str(page.get("id") or f"p{i + 1}")
        flow.append(
            {
                "key": f"page:{pid}",
                "kind": "page",
                "page_id": pid,
                "required": True,
                "title": f"صفحة القصة {i + 1}",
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
                if str(step.get("page_id")) not in page_ids:
                    continue
            if kind == "activity":
                try:
                    aid = int(step.get("activity_id"))
                except (TypeError, ValueError):
                    continue
                if aid not in act_ids:
                    continue
            cleaned.append(step)
        # Ensure results at end
        if not any(s.get("kind") == "results" for s in cleaned):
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
            item["cover_url"] = cover_url
            item["image_url"] = cover_url or (images[0].get("url") if images else None)
        elif kind == "page":
            page = page_map.get(str(step.get("page_id")))
            item["page"] = page
            # Prefer page-owned illustration (visual teaching / structured pages)
            page_img = None
            if isinstance(page, dict):
                page_img = page.get("image_url") or page.get("image")
            page_keys = [s for s in flow if s.get("kind") == "page"]
            pi = next((i for i, s in enumerate(page_keys) if s.get("page_id") == step.get("page_id")), 0)
            if page_img:
                item["image_url"] = page_img
            elif pi < len(images) and images[pi].get("url"):
                item["image_url"] = images[pi].get("url")
            elif cover_url and pi == 0:
                item["image_url"] = cover_url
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
