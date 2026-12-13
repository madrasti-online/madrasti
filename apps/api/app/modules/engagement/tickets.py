"""Frappe Helpdesk proxy. Ticket bodies live in Frappe only."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.engagement import EngagementTicketLink
from app.services import frappe_client

HD_TICKET = "HD Ticket"


def helpdesk_available() -> dict[str, Any]:
    if not frappe_client.frappe_configured():
        return {"ok": False, "installed": False, "detail": "Frappe API credentials are not configured"}
    try:
        versions = frappe_client.get_versions()
        apps = versions if isinstance(versions, dict) else {}
        installed = any("helpdesk" in str(k).lower() or str((v or {}).get("title", "")).lower() == "helpdesk" for k, v in apps.items()) if apps else False
        if not installed:
            # versions payload is {app: {title, version}}
            installed = "helpdesk" in {str(k).lower() for k in apps.keys()}
        return {"ok": True, "installed": installed, "apps": list(apps.keys())[:20]}
    except frappe_client.FrappeError as exc:
        return {"ok": False, "installed": False, "detail": str(exc)[:200]}


def list_tickets(*, limit: int = 50) -> list[dict]:
    fields = ["name", "subject", "status", "priority", "raised_by", "modified", "creation"]
    try:
        return frappe_client.list_resource(HD_TICKET, fields=fields, limit=limit)
    except frappe_client.FrappeError:
        # Older/newer Helpdesk field names
        return frappe_client.list_resource(HD_TICKET, limit=limit)


def get_ticket(name: str) -> dict:
    return frappe_client.get_resource(HD_TICKET, name)


def create_ticket(*, subject: str, description: str, raised_by: str | None = None) -> dict:
    doc: dict[str, Any] = {"subject": subject[:140], "description": description[:8000]}
    if raised_by:
        doc["raised_by"] = raised_by
    return frappe_client.create_resource(HD_TICKET, doc)


def update_ticket(name: str, fields: dict[str, Any]) -> dict:
    allowed = {k: v for k, v in fields.items() if k in {"status", "priority", "agent", "subject", "description"}}
    return frappe_client.update_resource(HD_TICKET, name, allowed)


def add_comment(name: str, comment: str) -> dict:
    return frappe_client.create_resource(
        "HD Ticket Comment",
        {"reference_ticket": name, "commented_by": "Madrasti Admin", "content": comment[:4000]},
    )


async def link_ticket(
    db: AsyncSession,
    *,
    frappe_name: str,
    session_id: int | None,
    conversation_id: str | None,
) -> EngagementTicketLink:
    existing = (
        await db.execute(select(EngagementTicketLink).where(EngagementTicketLink.frappe_ticket_name == frappe_name))
    ).scalar_one_or_none()
    if existing:
        return existing
    row = EngagementTicketLink(
        session_id=session_id,
        chatwoot_conversation_id=conversation_id,
        frappe_ticket_name=frappe_name,
    )
    db.add(row)
    await db.flush()
    return row
