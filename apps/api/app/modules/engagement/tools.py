"""Allowlisted tools for the engagement agent. No unrestricted DB access."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Membership, Organisation, SchoolSubscription, TutorProfile, User
from app.models.engagement import EngagementLead
from app.modules.engagement import identity as ident
from app.modules.engagement import kb as kb_svc
from app.modules.engagement import tickets as ticket_svc

LEAD_STATUSES = (
    "new",
    "contacted",
    "qualified",
    "interested",
    "demo_requested",
    "trial_requested",
    "registration_started",
    "converted",
    "lost",
    "follow_up_required",
)

TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "search_knowledge",
            "description": "Search approved Madrasti knowledge articles. Use before answering product/policy questions.",
            "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "find_schools",
            "description": "Find publicly listed schools by country or city.",
            "parameters": {
                "type": "object",
                "properties": {"q": {"type": "string"}, "country": {"type": "string"}, "city": {"type": "string"}},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "find_tutors",
            "description": "Find publicly listed tutors.",
            "parameters": {"type": "object", "properties": {"q": {"type": "string"}}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "registration_links",
            "description": "Return official registration URLs. Never invent URLs.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_lead",
            "description": "Create a sales lead after the customer consents to follow-up.",
            "parameters": {
                "type": "object",
                "properties": {
                    "lead_type": {"type": "string", "enum": ["school", "parent", "learner", "tutor", "teacher", "partner"]},
                    "name": {"type": "string"},
                    "email": {"type": "string"},
                    "phone": {"type": "string"},
                    "country": {"type": "string"},
                    "city": {"type": "string"},
                    "service_interest": {"type": "string"},
                    "school_name": {"type": "string"},
                    "consent": {"type": "boolean"},
                },
                "required": ["lead_type", "consent"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "send_verification_link",
            "description": "Email a short-lived sign-in verification link so the customer can prove account ownership. Never treat WhatsApp/Facebook/Instagram as proof.",
            "parameters": {"type": "object", "properties": {"email": {"type": "string"}}, "required": ["email"]},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_subscription_status",
            "description": "Authenticated only. Return subscription status for the verified user's school.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_support_ticket",
            "description": "Create a Frappe Helpdesk ticket and link it to this conversation.",
            "parameters": {
                "type": "object",
                "properties": {"subject": {"type": "string"}, "description": {"type": "string"}},
                "required": ["subject", "description"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_ticket_status",
            "description": "Look up a linked Helpdesk ticket by name.",
            "parameters": {"type": "object", "properties": {"ticket_name": {"type": "string"}}, "required": ["ticket_name"]},
        },
    },
]


def _hub() -> str:
    return (settings.hub_public_url or "https://madrasti.online").rstrip("/")


async def run_tool(
    db: AsyncSession,
    name: str,
    arguments: dict[str, Any],
    *,
    session_id: int | None,
    conversation_id: str | None,
    identity_user_id: int | None,
) -> dict[str, Any]:
    if name == "search_knowledge":
        hits = await kb_svc.search_articles(db, str(arguments.get("query") or ""), limit=5)
        return {"articles": hits, "note": "Only these snippets are approved. Do not invent prices or policies."}
    if name == "find_schools":
        stmt = select(Organisation).where(Organisation.is_listed.is_(True))
        if settings.environment == "production":
            stmt = stmt.where(~Organisation.slug.like("demo-%"))
        city = str(arguments.get("city") or "").strip()
        country = str(arguments.get("country") or "").strip()
        q = str(arguments.get("q") or "").strip()
        if city:
            stmt = stmt.where(Organisation.city.ilike(f"%{city}%"))
        if country:
            stmt = stmt.where(Organisation.country_code == country.upper()[:2] if len(country) == 2 else Organisation.country_code.ilike(f"%{country}%"))
        if q:
            like = f"%{q}%"
            stmt = stmt.where(or_(Organisation.name.ilike(like), Organisation.name_ar.ilike(like), Organisation.city.ilike(like)))
        rows = (await db.execute(stmt.order_by(Organisation.is_featured.desc(), Organisation.name).limit(8))).scalars().all()
        return {
            "schools": [
                {"name": r.name, "city": r.city, "slug": r.slug, "url": f"{_hub()}/schools/{r.slug}"}
                for r in rows
            ]
        }
    if name == "find_tutors":
        stmt = select(TutorProfile).where(TutorProfile.is_listed.is_(True))
        q = str(arguments.get("q") or "").strip()
        if q:
            like = f"%{q}%"
            stmt = stmt.where(or_(TutorProfile.display_name.ilike(like), TutorProfile.subjects.ilike(like)))
        rows = (await db.execute(stmt.limit(8))).scalars().all()
        return {
            "tutors": [
                {
                    "name": getattr(r, "display_name", None) or getattr(r, "name", None),
                    "slug": r.slug,
                    "url": f"{_hub()}/tutors/{r.slug}",
                }
                for r in rows
            ]
        }
    if name == "registration_links":
        return {
            "school": f"{_hub()}/register/school",
            "tutor": f"{_hub()}/register/tutor",
            "parent_student": f"{_hub()}/auth?mode=register",
            "pricing": f"{_hub()}/pricing",
        }
    if name == "create_lead":
        if not arguments.get("consent"):
            return {"ok": False, "error": "consent_required"}
        lt = str(arguments.get("lead_type") or "").strip()
        if lt not in {"school", "parent", "learner", "tutor", "teacher", "partner"}:
            return {"ok": False, "error": "invalid_lead_type"}
        lead = EngagementLead(
            lead_type=lt,
            status="new",
            name=str(arguments.get("name") or "")[:160] or None,
            email=str(arguments.get("email") or "")[:255] or None,
            phone=str(arguments.get("phone") or "")[:64] or None,
            country=str(arguments.get("country") or "")[:64] or None,
            city=str(arguments.get("city") or "")[:80] or None,
            service_interest=str(arguments.get("service_interest") or "")[:160] or None,
            school_name=str(arguments.get("school_name") or "")[:160] or None,
            consent=True,
            session_id=session_id,
        )
        db.add(lead)
        await db.flush()
        return {"ok": True, "lead_id": lead.id, "status": lead.status}
    if name == "send_verification_link":
        email = str(arguments.get("email") or "").strip().lower()
        if not email or session_id is None:
            return {"ok": False, "error": "email_and_session_required"}
        user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            return {"ok": False, "error": "no_account_for_email", "hint": "Ask them to register using the official link."}
        url = ident.verify_url(user_id=user.id, session_id=session_id)
        try:
            from app.services.email import send_email

            send_email(
                to=email,
                subject="Verify your Madrasti support chat",
                body=f"Confirm this support chat:\n{url}\n\nThis link expires soon.",
                mailbox="support",
            )
        except Exception:
            return {"ok": False, "error": "email_send_failed", "url_for_admin_only": None}
        return {"ok": True, "sent": True}
    if name == "get_subscription_status":
        if not identity_user_id:
            return {"ok": False, "error": "identity_required"}
        user = await db.get(User, identity_user_id)
        if user is None:
            return {"ok": False, "error": "user_missing"}
        memberships = (await db.execute(select(Membership).where(Membership.user_id == user.id))).scalars().all()
        org_ids = [m.organisation_id for m in memberships]
        if not org_ids:
            return {"ok": True, "subscriptions": [], "note": "No school membership on this account."}
        rows = (await db.execute(select(SchoolSubscription).where(SchoolSubscription.organisation_id.in_(org_ids)))).scalars().all()
        return {
            "ok": True,
            "subscriptions": [
                {
                    "organisation_id": r.organisation_id,
                    "status": getattr(r, "status", None),
                    "plan": getattr(r, "plan", None),
                    "renews_on": getattr(r, "renews_on", None),
                }
                for r in rows
            ],
        }
    if name == "create_support_ticket":
        avail = ticket_svc.helpdesk_available()
        if not avail.get("installed"):
            return {"ok": False, "error": "helpdesk_not_installed", "detail": avail.get("detail")}
        subject = str(arguments.get("subject") or "Support")[:140]
        description = str(arguments.get("description") or "")[:4000]
        remote = ticket_svc.create_ticket(subject=subject, description=description)
        name = str(remote.get("name") or "")
        if name:
            await ticket_svc.link_ticket(db, frappe_name=name, session_id=session_id, conversation_id=conversation_id)
        return {"ok": True, "ticket": name or remote}
    if name == "get_ticket_status":
        name = str(arguments.get("ticket_name") or "")
        if not name:
            return {"ok": False, "error": "ticket_name_required"}
        try:
            doc = ticket_svc.get_ticket(name)
            return {"ok": True, "name": doc.get("name"), "status": doc.get("status"), "subject": doc.get("subject")}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:160]}
    if name in {"issue_refund", "cancel_subscription", "delete_account", "change_ownership"}:
        return {
            "ok": False,
            "error": "human_confirmation_required",
            "note": "Refunds, cancellations, deletions and ownership changes are never executed by the AI agent.",
        }
    return {"ok": False, "error": "unknown_tool"}


def parse_tool_arguments(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            data = json.loads(raw)
            return data if isinstance(data, dict) else {}
        except json.JSONDecodeError:
            return {}
    return {}
