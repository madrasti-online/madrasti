"""Allowlisted tools for the engagement agent. No unrestricted DB access."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Membership, ModuleDefinition, Organisation, SchoolSubscription, TutorProfile, User
from app.models.engagement import EngagementLead, EngagementUnansweredQuestion
from app.models.hr_finance import PlatformHrSettings
from app.models.self_study import SelfStudyPlan
from app.modules.engagement import identity as ident
from app.modules.engagement import kb as kb_svc
from app.modules.engagement import tickets as ticket_svc
from app.modules.self_study import access as ss_access
from app.modules.self_study import entitlements as ss_ent
from app.services import geo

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
            "name": "get_school_modules",
            "description": "Return active school module catalogue with kinds and default prices from the live platform. Never invent modules.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_self_study_plans",
            "description": "Return currently active Self Study subscription plans (Arabic / Quran / complete) with live prices. If none are active, say so.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_quran_free_eligibility",
            "description": "Check whether Quran Self Study is free for a given ISO country code using live admin settings. Never claim universal free access.",
            "parameters": {
                "type": "object",
                "properties": {"country_code": {"type": "string", "description": "ISO 3166-1 alpha-2, e.g. GB"}},
                "required": ["country_code"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_policy_links",
            "description": "Return verified public policy and contact URLs (refunds, privacy, safeguarding, terms, contact).",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_tutor_commission_default",
            "description": "Return the platform default tutor commission percent from live HR/finance settings. Per-tutor overrides may differ.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_conversation_context",
            "description": "Remember audience/needs/country for this conversation so the customer is not asked again.",
            "parameters": {
                "type": "object",
                "properties": {
                    "audience": {
                        "type": "string",
                        "enum": ["parent", "school", "teacher", "tutor", "learner", "customer", "visitor"],
                    },
                    "needs": {"type": "string"},
                    "country": {"type": "string"},
                    "city": {"type": "string"},
                    "language": {"type": "string"},
                    "service_interest": {"type": "string"},
                    "school_name": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "flag_unanswered_question",
            "description": "Flag that this customer question could not be answered reliably from knowledge or live data.",
            "parameters": {
                "type": "object",
                "properties": {"question": {"type": "string"}},
                "required": ["question"],
            },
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
                    "lead_type": {
                        "type": "string",
                        "enum": ["school", "parent", "learner", "tutor", "teacher", "partner"],
                    },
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
            "parameters": {
                "type": "object",
                "properties": {"ticket_name": {"type": "string"}},
                "required": ["ticket_name"],
            },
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
            stmt = stmt.where(
                Organisation.country_code == country.upper()[:2]
                if len(country) == 2
                else Organisation.country_code.ilike(f"%{country}%")
            )
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(Organisation.name.ilike(like), Organisation.name_ar.ilike(like), Organisation.city.ilike(like))
            )
        rows = (
            await db.execute(stmt.order_by(Organisation.is_featured.desc(), Organisation.name).limit(8))
        ).scalars().all()
        return {
            "schools": [
                {"name": r.name, "city": r.city, "slug": r.slug, "url": f"{_hub()}/schools/{r.slug}"} for r in rows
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
            "schools_directory": f"{_hub()}/schools",
            "tutors_directory": f"{_hub()}/tutors",
        }
    if name == "get_school_modules":
        rows = (
            await db.execute(
                select(ModuleDefinition).where(ModuleDefinition.is_active.is_(True)).order_by(ModuleDefinition.code)
            )
        ).scalars().all()
        modules = [
            {
                "code": m.code,
                "name": m.name,
                "description": m.description,
                "kind": m.kind.value if hasattr(m.kind, "value") else str(m.kind),
                "default_enabled": m.default_enabled,
                "default_price": float(m.default_price) if m.default_price is not None else None,
            }
            for m in rows
        ]
        return {
            "modules": modules,
            "pricing_page": f"{_hub()}/pricing",
            "note": "Prices are platform defaults. School-specific packages may differ — use the pricing page or human sales for quotes.",
        }
    if name == "get_self_study_plans":
        await ss_ent.ensure_default_plans(db)
        rows = (
            await db.execute(
                select(SelfStudyPlan)
                .where(SelfStudyPlan.is_active.is_(True))
                .order_by(SelfStudyPlan.sort_order, SelfStudyPlan.id)
            )
        ).scalars().all()
        return {
            "self_study_module_enabled": ss_access.module_enabled(),
            "quran_product_enabled": ss_access.quran_product_enabled(),
            "plans": [
                {
                    "code": p.code,
                    "name_en": p.name_en,
                    "name_ar": p.name_ar,
                    "product_scope": p.product_scope,
                    "price_amount": float(p.price_amount) if p.price_amount is not None else None,
                    "currency": p.currency,
                    "billing_period": p.billing_period,
                    "includes_arabic": p.includes_arabic,
                    "includes_quran": p.includes_quran,
                }
                for p in rows
            ],
            "note": (
                "Only active plans are listed. If empty, tell the customer to visit the pricing page or speak with support — do not invent prices."
            ),
            "pricing_page": f"{_hub()}/pricing",
            "flags": ss_access.flag_snapshot(),
        }
    if name == "check_quran_free_eligibility":
        code = str(arguments.get("country_code") or "").strip().upper()[:2]
        if len(code) != 2 or not code.isalpha():
            return {"ok": False, "error": "invalid_country_code", "hint": "Ask for a two-letter country code."}
        if not ss_access.quran_product_enabled():
            return {
                "ok": True,
                "country_code": code,
                "quran_product_enabled": False,
                "free_for_country": False,
                "note": "Quran Self Study product is currently disabled by administrators.",
            }
        free_set = await geo.free_quran_countries(db)
        free = code in free_set
        return {
            "ok": True,
            "country_code": code,
            "quran_product_enabled": True,
            "free_for_country": free,
            "note": (
                "Quran Self Study is free for this country under current admin settings."
                if free
                else "This country is not on the free Quran list. Use get_self_study_plans for paid options — do not invent prices."
            ),
        }
    if name == "get_policy_links":
        return {
            "refunds": f"{_hub()}/refunds",
            "privacy": f"{_hub()}/privacy",
            "safeguarding": f"{_hub()}/safeguarding",
            "terms": f"{_hub()}/terms",
            "contact": f"{_hub()}/contact",
            "report_concern": f"{_hub()}/report",
            "support_email": "support@madrasti.online",
            "safeguarding_email": "safeguarding@madrasti.online",
        }
    if name == "get_tutor_commission_default":
        row = (
            await db.execute(select(PlatformHrSettings).where(PlatformHrSettings.id == 1))
        ).scalar_one_or_none()
        if row is None:
            return {
                "ok": True,
                "default_commission_percent": None,
                "note": "Default commission is not configured in platform settings. Do not invent a percentage; offer human sales follow-up.",
                "register_url": f"{_hub()}/register/tutor",
            }
        return {
            "ok": True,
            "default_commission_percent": float(row.default_commission_percent),
            "note": "This is the platform default. Individual tutors may have a different agreed rate.",
            "register_url": f"{_hub()}/register/tutor",
        }
    if name == "update_conversation_context":
        allowed = ("audience", "needs", "country", "city", "language", "service_interest", "school_name")
        ctx = {k: str(arguments[k])[:200] for k in allowed if arguments.get(k)}
        return {"ok": True, "context": ctx}
    if name == "flag_unanswered_question":
        q = str(arguments.get("question") or "").strip()
        if not q:
            return {"ok": False, "error": "question_required"}
        db.add(
            EngagementUnansweredQuestion(
                question=q[:4000],
                session_id=session_id,
                status="open",
                channel="tool",
            )
        )
        await db.flush()
        return {"ok": True, "recorded": True}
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
        rows = (
            await db.execute(select(SchoolSubscription).where(SchoolSubscription.organisation_id.in_(org_ids)))
        ).scalars().all()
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
        ticket_name = str(remote.get("name") or "")
        if ticket_name:
            await ticket_svc.link_ticket(
                db, frappe_name=ticket_name, session_id=session_id, conversation_id=conversation_id
            )
        return {"ok": True, "ticket": ticket_name or remote}
    if name == "get_ticket_status":
        ticket_name = str(arguments.get("ticket_name") or "")
        if not ticket_name:
            return {"ok": False, "error": "ticket_name_required"}
        try:
            doc = ticket_svc.get_ticket(ticket_name)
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
