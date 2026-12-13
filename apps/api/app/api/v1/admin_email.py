"""Admin email centre: system templates, previews, test sends, outbox."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.services import email as mail
from app.services import email_catalog as catalog

router = APIRouter(prefix="/admin/email", tags=["admin-email"])


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _tpl_or_404(key: str) -> catalog.Tpl:
    tpl = catalog.BY_KEY.get(key)
    if tpl is None:
        raise HTTPException(status_code=404, detail="Template not found")
    return tpl


class LangContent(BaseModel):
    subject: str | None = Field(default=None, max_length=255)
    heading: str | None = Field(default=None, max_length=255)
    body: str | None = Field(default=None, max_length=8000)
    button: str | None = Field(default=None, max_length=80)
    note: str | None = Field(default=None, max_length=1000)
    # Full pasted email HTML (complete document or fragment). Empty = use simple fields.
    html: str | None = Field(default=None, max_length=200_000)


class ContentBody(BaseModel):
    en: LangContent = Field(default_factory=LangContent)
    ar: LangContent = Field(default_factory=LangContent)

    def as_dict(self) -> dict[str, dict[str, str]]:
        return {
            "en": {k: v for k, v in self.en.model_dump().items() if v is not None},
            "ar": {k: v for k, v in self.ar.model_dump().items() if v is not None},
        }


class SaveBody(BaseModel):
    enabled: bool = True
    lang: str | None = None
    mailbox: str | None = None
    content: ContentBody = Field(default_factory=ContentBody)


class PreviewBody(BaseModel):
    lang: str | None = None
    content: ContentBody | None = None
    values: dict[str, str] = Field(default_factory=dict)
    # When true, render with {{shortcodes}} left in place (for Full HTML copy/edit).
    placeholders: bool = False


class TestBody(PreviewBody):
    to_email: str = Field(min_length=3, max_length=255)


@router.get("/status")
async def email_status(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    from app.services.mailboxes import list_mailboxes

    await mail.refresh_email_runtime(db)
    smtp = mail.runtime_smtp()
    since = datetime.now(timezone.utc) - timedelta(days=1)
    counts = {"sent": 0, "failed": 0, "logged": 0}
    for row in mail.read_outbox(limit=2000):
        try:
            at = datetime.fromisoformat(str(row.get("at")))
        except ValueError:
            continue
        if at < since:
            break
        if row.get("status") in counts:
            counts[row["status"]] += 1
    return {
        "smtp_configured": bool((smtp.get("host") or "").strip()),
        "smtp_host": smtp.get("host") or "",
        "smtp_port": smtp.get("port"),
        "smtp_has_login": bool((smtp.get("user") or "").strip()),
        "mailboxes": await list_mailboxes(db),
        "last_24h": counts,
        "templates": len(catalog.TEMPLATES),
        "disabled_templates": sum(1 for t in catalog.catalog_summary() if not t["enabled"]),
    }


@router.get("/templates")
async def list_templates(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    await catalog.load_overrides(db)
    return {"categories": catalog.CATEGORIES, "templates": catalog.catalog_summary()}


@router.get("/templates/{key}")
async def get_template(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    _tpl_or_404(key)
    await catalog.load_overrides(db)
    return catalog.catalog_detail(key)


@router.put("/templates/{key}")
async def save_template(
    key: str,
    payload: SaveBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    _tpl_or_404(key)
    if payload.lang is not None and payload.lang not in catalog.LANGS:
        raise HTTPException(status_code=400, detail="lang must be both, en or ar")
    if payload.mailbox:
        from app.services.mailboxes import mailbox_ids

        if payload.mailbox.strip().lower() not in await mailbox_ids(db):
            raise HTTPException(status_code=400, detail="Unknown from-mailbox")
    await catalog.save_override(
        db,
        key,
        enabled=payload.enabled,
        lang=payload.lang,
        mailbox=payload.mailbox,
        content=payload.content.as_dict(),
        updated_by=user.email,
    )
    return catalog.catalog_detail(key)


@router.delete("/templates/{key}")
async def reset_template(
    key: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    _tpl_or_404(key)
    await catalog.delete_override(db, key)
    return catalog.catalog_detail(key)


@router.post("/templates/{key}/preview")
async def preview_template(
    key: str,
    payload: PreviewBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    _tpl_or_404(key)
    if payload.lang is not None and payload.lang not in catalog.LANGS:
        raise HTTPException(status_code=400, detail="lang must be both, en or ar")
    keep = bool(payload.placeholders)
    out = catalog.render(
        key,
        payload.values,
        lang=payload.lang,
        content=payload.content.as_dict() if payload.content else None,
        use_sample=not keep,
        keep_placeholders=keep,
    )
    return {"subject": out["subject"], "html": out["html"], "text": out["text"], "lang": out["lang"]}


@router.post("/templates/{key}/test")
async def test_template(
    key: str,
    payload: TestBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    _tpl_or_404(key)
    to = payload.to_email.strip()
    if "@" not in to:
        raise HTTPException(status_code=400, detail="Enter a valid email")
    await mail.refresh_email_runtime(db)
    out = catalog.render(
        key,
        payload.values,
        lang=payload.lang,
        content=payload.content.as_dict() if payload.content else None,
        use_sample=True,
    )
    result = mail.send_email(
        to=to,
        subject=f"[TEST] {out['subject']}",
        html=out["html"],
        text=out["text"],
        mailbox=out["mailbox"],
        template_key=key,
        wait=True,
    )
    return {**result, "smtp_configured": mail.smtp_configured()}


@router.get("/outbox")
async def outbox(
    limit: int = Query(100, ge=1, le=500),
    q: str | None = None,
    status: str | None = None,
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    rows = mail.read_outbox(limit=limit, q=q, status=status or None)
    return {
        "smtp_configured": mail.smtp_configured(),
        "items": [
            {k: r.get(k) for k in ("id", "at", "status", "to", "from", "subject", "template", "mailbox", "error")}
            for r in rows
        ],
    }


@router.get("/outbox/{entry_id}")
async def outbox_entry(entry_id: str, user: User = Depends(get_current_user)) -> dict[str, Any]:
    _require_admin(user)
    row = mail.find_outbox(entry_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    return row


@router.post("/outbox/{entry_id}/resend")
async def outbox_resend(
    entry_id: str,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _require_admin(user)
    row = mail.find_outbox(entry_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    await mail.refresh_email_runtime(db)
    return mail.send_email(
        to=row["to"],
        subject=row["subject"],
        html=row.get("html") or "",
        text=row.get("text") or "",
        mailbox=row.get("mailbox"),
        template_key=row.get("template"),
        wait=True,
    )
