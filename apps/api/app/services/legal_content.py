"""Editable Legal & Trust documents stored in platform_settings."""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.platform_setting import PlatformSetting

LEGAL_DOCS_KEY = "legal_docs_json"
_DEFAULT_PATH = Path(__file__).resolve().parents[1] / "data" / "legal_docs_default.json"

_DOC_IDS = {
    "terms",
    "privacy",
    "cookies",
    "refunds",
    "safeguarding",
    "verification",
    "complaints",
}


def load_defaults() -> dict[str, Any]:
    raw = json.loads(_DEFAULT_PATH.read_text(encoding="utf-8"))
    return {
        "company": raw.get("company") or {},
        "docs": raw.get("docs") or [],
    }


def _normalize_payload(payload: dict[str, Any] | None) -> dict[str, Any]:
    defaults = load_defaults()
    if not payload or not isinstance(payload, dict):
        return deepcopy(defaults)

    company = defaults["company"].copy()
    incoming_company = payload.get("company")
    if isinstance(incoming_company, dict):
        for key in (
            "tradingName",
            "legalName",
            "number",
            "office",
            "supportEmail",
            "privacyEmail",
            "safeguardingEmail",
        ):
            if key in incoming_company and incoming_company[key] is not None:
                company[key] = str(incoming_company[key]).strip()

    default_by_id = {d["id"]: d for d in defaults["docs"] if isinstance(d, dict) and d.get("id")}
    docs_out: list[dict[str, Any]] = []
    incoming_docs = payload.get("docs")
    if not isinstance(incoming_docs, list):
        incoming_docs = defaults["docs"]

    seen: set[str] = set()
    for item in incoming_docs:
        if not isinstance(item, dict):
            continue
        doc_id = str(item.get("id") or "").strip()
        if doc_id not in _DOC_IDS or doc_id in seen:
            continue
        seen.add(doc_id)
        base = deepcopy(default_by_id.get(doc_id) or {"id": doc_id, "path": f"/{doc_id}", "group": "legal"})
        for key in ("title", "navLabel", "summary", "effective", "lastUpdated", "path", "group"):
            if key in item and item[key] is not None:
                base[key] = str(item[key]).strip() if key != "group" else str(item[key]).strip()
        if base.get("group") not in ("legal", "trust"):
            base["group"] = default_by_id.get(doc_id, {}).get("group", "legal")

        sections_in = item.get("sections")
        sections: list[dict[str, Any]] = []
        if isinstance(sections_in, list):
            for idx, sec in enumerate(sections_in):
                if not isinstance(sec, dict):
                    continue
                sid = str(sec.get("id") or f"section-{idx + 1}").strip() or f"section-{idx + 1}"
                title = str(sec.get("title") or "").strip()
                body_raw = sec.get("body")
                if isinstance(body_raw, str):
                    body = [ln.strip() for ln in body_raw.replace("\r\n", "\n").split("\n") if ln.strip()]
                elif isinstance(body_raw, list):
                    body = [str(ln).strip() for ln in body_raw if str(ln).strip()]
                else:
                    body = []
                html = str(sec.get("html") or "").strip()
                if not title and not body and not html:
                    continue
                entry: dict[str, Any] = {"id": sid, "title": title or sid, "body": body}
                if html:
                    entry["html"] = html
                sections.append(entry)
        if not sections:
            sections = deepcopy(base.get("sections") or [])
        base["sections"] = sections
        docs_out.append(base)

    # Keep default order; append any missing docs from defaults
    ordered: list[dict[str, Any]] = []
    by_id = {d["id"]: d for d in docs_out}
    for default in defaults["docs"]:
        did = default["id"]
        ordered.append(by_id.get(did) or deepcopy(default))
        by_id.pop(did, None)
    for leftover in by_id.values():
        ordered.append(leftover)

    return {"company": company, "docs": ordered}


async def get_legal_bundle(db: AsyncSession) -> dict[str, Any]:
    row = (
        await db.execute(select(PlatformSetting).where(PlatformSetting.key == LEGAL_DOCS_KEY))
    ).scalar_one_or_none()
    if row is None or not (row.value or "").strip():
        data = load_defaults()
        return {"source": "default", "updated_at": None, **data}
    try:
        parsed = json.loads(row.value or "")
    except json.JSONDecodeError:
        data = load_defaults()
        return {"source": "default", "updated_at": None, **data, "warning": "Stored JSON was invalid; serving defaults"}
    data = _normalize_payload(parsed if isinstance(parsed, dict) else None)
    return {
        "source": "database",
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        **data,
    }


async def save_legal_bundle(db: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
    data = _normalize_payload(payload)
    encoded = json.dumps(data, ensure_ascii=False)
    row = (
        await db.execute(select(PlatformSetting).where(PlatformSetting.key == LEGAL_DOCS_KEY))
    ).scalar_one_or_none()
    if row is None:
        db.add(PlatformSetting(key=LEGAL_DOCS_KEY, value=encoded))
    else:
        row.value = encoded
    await db.commit()
    return await get_legal_bundle(db)


async def reset_legal_bundle(db: AsyncSession) -> dict[str, Any]:
    await db.execute(delete(PlatformSetting).where(PlatformSetting.key == LEGAL_DOCS_KEY))
    await db.commit()
    return await get_legal_bundle(db)
