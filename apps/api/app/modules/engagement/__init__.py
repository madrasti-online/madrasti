"""Customer engagement: Chatwoot Agent Bot, DeepSeek chat, Helpdesk proxy, leads."""

from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, User
from app.models.engagement import (
    EngagementAiUsage,
    EngagementAuditLog,
    EngagementFollowUp,
    EngagementKbArticle,
    EngagementLead,
    EngagementMessage,
    EngagementSession,
    EngagementTicketLink,
    EngagementWebhookEvent,
)
from app.modules.engagement import identity as ident
from app.modules.engagement import kb as kb_svc
from app.modules.engagement import process as process_svc
from app.modules.engagement import settings as eng_settings
from app.modules.engagement import tickets as ticket_svc
from app.modules.engagement.chatwoot_client import ChatwootClient, ChatwootError
from app.modules.registry import ModuleSpec, register_module

CHANNELS = ("whatsapp", "messenger", "instagram", "tiktok", "website", "api", "email")


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


class SettingsIn(BaseModel):
    base_url: str | None = None
    account_id: str | None = None
    api_access_token: str | None = Field(default=None)
    agent_bot_secret: str | None = Field(default=None)
    integration_enabled: bool | None = None
    ai_global_enabled: bool | None = None
    emergency_stop: bool | None = None
    human_takeover_stops_ai: bool | None = None
    escalate_on_ai_failure: bool | None = None
    agent_instructions: str | None = None
    supported_languages: str | None = None
    deepseek_model: str | None = None
    daily_spend_usd: str | None = None
    monthly_spend_usd: str | None = None
    max_response_chars: str | None = None
    channels: dict | None = None
    website_inbox_id: str | None = None
    website_token: str | None = None


class KbIn(BaseModel):
    title: str
    body: str
    language: str = "en"
    category: str = "general"
    source_url: str | None = None
    enabled: bool = True
    approved: bool = False


class LeadIn(BaseModel):
    lead_type: str
    status: str | None = None
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    country: str | None = None
    city: str | None = None
    service_interest: str | None = None
    school_name: str | None = None
    notes: str | None = None
    assigned_to: str | None = None
    consent: bool = True


class ReplyIn(BaseModel):
    content: str
    private: bool = False
    status: str | None = None


class TicketIn(BaseModel):
    subject: str
    description: str
    session_id: int | None = None


class TicketCommentIn(BaseModel):
    comment: str


class TicketStatusIn(BaseModel):
    status: str | None = None
    priority: str | None = None


def register(router: APIRouter) -> None:
    @router.get("/admin/settings")
    async def get_settings(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        return await eng_settings.get_public(db)

    @router.put("/admin/settings")
    async def put_settings(
        body: SettingsIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> dict:
        _require_admin(user)
        return await eng_settings.save(db, body.model_dump(exclude_unset=True))

    @router.post("/admin/test-connection")
    async def test_connection(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        priv = await eng_settings.get_private(db)
        if not priv.get("api_access_token"):
            await eng_settings.record_check(db, ok=False, error="API access token not configured")
            return {"ok": False, "error": "API access token not configured"}
        try:
            client = ChatwootClient(
                base_url=priv["base_url"],
                api_access_token=priv["api_access_token"],
                account_id=priv["account_id"],
            )
            profile = await client.profile()
            if priv.get("account_id"):
                await client.get_account()
            await eng_settings.record_check(db, ok=True, error=None)
            return {"ok": True, "account_id": priv["account_id"], "profile_name": (profile.get("name") if isinstance(profile, dict) else None)}
        except ChatwootError as exc:
            await eng_settings.record_check(db, ok=False, error=str(exc)[:200])
            return {"ok": False, "error": str(exc)[:200]}

    @router.get("/admin/inboxes")
    async def list_inboxes(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        priv = await eng_settings.get_private(db)
        if not priv.get("api_access_token") or not priv.get("account_id"):
            return {"inboxes": [], "error": "not_configured"}
        try:
            client = ChatwootClient(
                base_url=priv["base_url"],
                api_access_token=priv["api_access_token"],
                account_id=priv["account_id"],
            )
            boxes = await client.list_inboxes()
            return {"inboxes": boxes, "error": None}
        except ChatwootError as exc:
            return {"inboxes": [], "error": str(exc)[:200]}

    @router.get("/admin/overview")
    async def overview(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        open_n = (
            await db.execute(select(func.count()).select_from(EngagementSession).where(EngagementSession.control_mode != "closed"))
        ).scalar() or 0
        human_n = (
            await db.execute(select(func.count()).select_from(EngagementSession).where(EngagementSession.control_mode == "human"))
        ).scalar() or 0
        ai_n = (
            await db.execute(select(func.count()).select_from(EngagementSession).where(EngagementSession.control_mode == "ai"))
        ).scalar() or 0
        leads_n = (await db.execute(select(func.count()).select_from(EngagementLead))).scalar() or 0
        qualified_n = (
            await db.execute(select(func.count()).select_from(EngagementLead).where(EngagementLead.status == "qualified"))
        ).scalar() or 0
        converted_n = (
            await db.execute(select(func.count()).select_from(EngagementLead).where(EngagementLead.status == "converted"))
        ).scalar() or 0
        failed_n = (
            await db.execute(select(func.count()).select_from(EngagementWebhookEvent).where(EngagementWebhookEvent.status == "failed"))
        ).scalar() or 0
        spend_rows = (await db.execute(select(EngagementAiUsage.estimated_usd))).scalars().all()
        spend = 0.0
        for v in spend_rows:
            try:
                spend += float(v or 0)
            except ValueError:
                pass
        return {
            "open_conversations": int(open_n),
            "ai_owned": int(ai_n),
            "human_owned": int(human_n),
            "new_leads": int(leads_n),
            "qualified_leads": int(qualified_n),
            "converted_leads": int(converted_n),
            "failed_webhooks": int(failed_n),
            "ai_spend_usd": round(spend, 4),
            "pending_social_comments": None,
            "pending_social_comments_note": "Public comments are deferred until Chatwoot supports them natively.",
        }

    @router.get("/admin/conversations")
    async def conversations(
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
        page: int = Query(1, ge=1),
    ) -> dict:
        _require_admin(user)
        priv = await eng_settings.get_private(db)
        if not priv.get("api_access_token"):
            local = (await db.execute(select(EngagementSession).order_by(EngagementSession.id.desc()).limit(50))).scalars().all()
            return {
                "source": "local",
                "conversations": [
                    {
                        "id": s.chatwoot_conversation_id,
                        "channel": s.channel,
                        "control_mode": s.control_mode,
                        "verified": bool(s.identity_user_id),
                    }
                    for s in local
                ],
            }
        client = ChatwootClient(
            base_url=priv["base_url"],
            api_access_token=priv["api_access_token"],
            account_id=priv["account_id"],
        )
        try:
            data = await client.list_conversations(page=page)
        except ChatwootError as exc:
            raise HTTPException(status_code=502, detail=str(exc)[:200]) from exc
        return {"source": "chatwoot", "data": data}

    @router.get("/admin/conversations/{conversation_id}")
    async def conversation_detail(
        conversation_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> dict:
        _require_admin(user)
        priv = await eng_settings.get_private(db)
        session = (
            await db.execute(
                select(EngagementSession).where(EngagementSession.chatwoot_conversation_id == str(conversation_id))
            )
        ).scalar_one_or_none()
        local_msgs = []
        if session:
            local_msgs = (
                await db.execute(
                    select(EngagementMessage)
                    .where(EngagementMessage.session_id == session.id)
                    .order_by(EngagementMessage.id.asc())
                    .limit(200)
                )
            ).scalars().all()
        remote = None
        if priv.get("api_access_token"):
            client = ChatwootClient(
                base_url=priv["base_url"],
                api_access_token=priv["api_access_token"],
                account_id=priv["account_id"],
            )
            try:
                remote = await client.get_conversation(conversation_id)
            except ChatwootError as exc:
                remote = {"error": str(exc)[:200]}
        return {
            "session": None
            if session is None
            else {
                "id": session.id,
                "channel": session.channel,
                "control_mode": session.control_mode,
                "identity_user_id": session.identity_user_id,
                "verified": bool(session.identity_user_id),
            },
            "local_messages": [
                {"id": m.id, "role": m.role, "body": m.body, "created_at": m.created_at.isoformat() if m.created_at else None}
                for m in local_msgs
            ],
            "chatwoot": remote,
        }

    @router.post("/admin/conversations/{conversation_id}/reply")
    async def reply(
        conversation_id: str,
        body: ReplyIn,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        priv = await eng_settings.get_private(db)
        if not priv.get("api_access_token"):
            raise HTTPException(status_code=503, detail="Chatwoot is not configured")
        client = ChatwootClient(
            base_url=priv["base_url"],
            api_access_token=priv["api_access_token"],
            account_id=priv["account_id"],
        )
        try:
            sent = await client.create_message(conversation_id, body.content, private=body.private)
            if body.status:
                await client.toggle_status(conversation_id, body.status)
        except ChatwootError as exc:
            raise HTTPException(status_code=502, detail=str(exc)[:200]) from exc
        session = (
            await db.execute(
                select(EngagementSession).where(EngagementSession.chatwoot_conversation_id == str(conversation_id))
            )
        ).scalar_one_or_none()
        if session:
            db.add(EngagementMessage(session_id=session.id, role="human", body=body.content, private_note=body.private))
            if not body.private:
                session.control_mode = "human"
            await db.commit()
        return {"ok": True, "message": sent}

    @router.post("/admin/conversations/{conversation_id}/handover")
    async def handover(
        conversation_id: str, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> dict:
        _require_admin(user)
        session = (
            await db.execute(
                select(EngagementSession).where(EngagementSession.chatwoot_conversation_id == str(conversation_id))
            )
        ).scalar_one_or_none()
        if session:
            session.control_mode = "human"
            await db.commit()
        priv = await eng_settings.get_private(db)
        if priv.get("api_access_token"):
            client = ChatwootClient(
                base_url=priv["base_url"],
                api_access_token=priv["api_access_token"],
                account_id=priv["account_id"],
            )
            try:
                await client.toggle_status(conversation_id, "open")
            except ChatwootError as exc:
                return {"ok": True, "local": True, "chatwoot_error": str(exc)[:200]}
        return {"ok": True}

    @router.get("/admin/leads")
    async def list_leads(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(EngagementLead).order_by(EngagementLead.id.desc()).limit(300))).scalars().all()
        return {"leads": [_lead_out(r) for r in rows]}

    @router.post("/admin/leads")
    async def create_lead(body: LeadIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        row = EngagementLead(
            lead_type=body.lead_type,
            status=body.status or "new",
            name=body.name,
            email=body.email,
            phone=body.phone,
            country=body.country,
            city=body.city,
            service_interest=body.service_interest,
            school_name=body.school_name,
            notes=body.notes,
            assigned_to=body.assigned_to,
            consent=body.consent,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _lead_out(row)

    @router.patch("/admin/leads/{lead_id}")
    async def patch_lead(
        lead_id: int, body: LeadIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> dict:
        _require_admin(user)
        row = await db.get(EngagementLead, lead_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Lead not found")
        for k, v in body.model_dump(exclude_unset=True).items():
            setattr(row, k, v)
        await db.commit()
        return _lead_out(row)

    @router.get("/admin/knowledge")
    async def list_kb(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(EngagementKbArticle).order_by(EngagementKbArticle.id.desc()).limit(200))).scalars().all()
        return {"articles": [_kb_out(r) for r in rows]}

    @router.post("/admin/knowledge")
    async def create_kb(body: KbIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        row = EngagementKbArticle(
            slug=kb_svc.slugify(body.title),
            title=body.title,
            body=body.body,
            language=body.language,
            category=body.category,
            source_url=body.source_url,
            enabled=body.enabled,
            approved=body.approved,
        )
        db.add(row)
        await db.flush()
        if row.approved:
            await kb_svc.upsert_embedding(db, row)
        await db.commit()
        await db.refresh(row)
        return _kb_out(row)

    @router.patch("/admin/knowledge/{article_id}")
    async def patch_kb(
        article_id: int, body: KbIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
    ) -> dict:
        _require_admin(user)
        row = await db.get(EngagementKbArticle, article_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Article not found")
        for k, v in body.model_dump(exclude_unset=True).items():
            setattr(row, k, v)
        if row.approved:
            await kb_svc.upsert_embedding(db, row)
        await db.commit()
        return _kb_out(row)

    @router.post("/admin/knowledge/test")
    async def test_kb(body: dict, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        q = str(body.get("query") or "")
        return {"hits": await kb_svc.search_articles(db, q, limit=5)}

    @router.get("/admin/tickets")
    async def list_tickets(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        avail = ticket_svc.helpdesk_available()
        links = (await db.execute(select(EngagementTicketLink).order_by(EngagementTicketLink.id.desc()).limit(100))).scalars().all()
        remote: list = []
        error = None
        if avail.get("installed"):
            try:
                remote = ticket_svc.list_tickets(limit=50)
            except Exception as exc:
                error = str(exc)[:200]
        return {
            "helpdesk": avail,
            "links": [
                {
                    "id": l.id,
                    "frappe_ticket_name": l.frappe_ticket_name,
                    "chatwoot_conversation_id": l.chatwoot_conversation_id,
                }
                for l in links
            ],
            "tickets": remote,
            "error": error,
        }

    @router.post("/admin/tickets")
    async def create_ticket(body: TicketIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        avail = ticket_svc.helpdesk_available()
        if not avail.get("installed"):
            raise HTTPException(status_code=503, detail="Frappe Helpdesk is not installed on this site yet")
        try:
            remote = ticket_svc.create_ticket(subject=body.subject, description=body.description)
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)[:200]) from exc
        name = str(remote.get("name") or "")
        conv = None
        if body.session_id:
            sess = await db.get(EngagementSession, body.session_id)
            conv = sess.chatwoot_conversation_id if sess else None
        if name:
            await ticket_svc.link_ticket(db, frappe_name=name, session_id=body.session_id, conversation_id=conv)
            await db.commit()
        return {"ticket": remote}

    @router.post("/admin/tickets/{name}/comment")
    async def comment_ticket(
        name: str, body: TicketCommentIn, user: User = Depends(get_current_user)
    ) -> dict:
        _require_admin(user)
        try:
            return {"ok": True, "comment": ticket_svc.add_comment(name, body.comment)}
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)[:200]) from exc

    @router.patch("/admin/tickets/{name}")
    async def patch_ticket(name: str, body: TicketStatusIn, user: User = Depends(get_current_user)) -> dict:
        _require_admin(user)
        fields = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v}
        try:
            return {"ticket": ticket_svc.update_ticket(name, fields)}
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)[:200]) from exc

    @router.get("/admin/reports")
    async def reports(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        by_channel = (
            await db.execute(
                select(EngagementSession.channel, func.count()).group_by(EngagementSession.channel)
            )
        ).all()
        by_lead = (await db.execute(select(EngagementLead.status, func.count()).group_by(EngagementLead.status))).all()
        return {
            "conversations_by_channel": {str(k): int(v) for k, v in by_channel},
            "leads_by_status": {str(k): int(v) for k, v in by_lead},
            "estimates_vs_actual": "Spend figures are estimated from DeepSeek token counts using a published rate card, not invoices.",
        }

    @router.get("/admin/audit")
    async def audit(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(EngagementAuditLog).order_by(EngagementAuditLog.id.desc()).limit(200))).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "action": r.action,
                    "actor": r.actor,
                    "session_id": r.session_id,
                    "detail": r.detail,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ]
        }

    @router.get("/admin/followups")
    async def followups(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        _require_admin(user)
        rows = (await db.execute(select(EngagementFollowUp).order_by(EngagementFollowUp.id.desc()).limit(100))).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "lead_id": r.lead_id,
                    "title": r.title,
                    "due_at": r.due_at.isoformat() if r.due_at else None,
                    "done": r.done,
                }
                for r in rows
            ]
        }

    @router.get("/public/widget")
    async def public_widget(db: AsyncSession = Depends(get_db)) -> dict:
        priv = await eng_settings.get_private(db)
        ch = (priv.get("channels") or {}).get("website") or {}
        enabled = bool(priv.get("integration_enabled") and ch.get("enabled") and priv.get("website_token"))
        return {
            "enabled": enabled,
            "base_url": priv["base_url"] if enabled else None,
            "website_token": priv.get("website_token") if enabled else None,
            "locale_map": {"ar": "ar", "en": "en", "de": "de", "fr": "fr", "nl": "nl", "es": "es", "it": "it", "tr": "tr"},
        }

    @router.post("/mobile/start")
    async def mobile_start(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)) -> dict:
        priv = await eng_settings.get_private(db)
        session = EngagementSession(
            chatwoot_account_id=str(priv.get("account_id") or "local"),
            chatwoot_conversation_id=f"mobile-{user.id}-{int(datetime.now(timezone.utc).timestamp())}",
            channel="api",
            control_mode="ai",
            identity_user_id=user.id,
            identity_verified_at=datetime.now(timezone.utc),
            seen_message_ids_json="[]",
            context_json="{}",
        )
        db.add(session)
        await db.commit()
        await db.refresh(session)
        return {"session_id": session.id, "conversation_id": session.chatwoot_conversation_id}

    @router.post("/verify")
    async def verify_link(body: dict, db: AsyncSession = Depends(get_db)) -> dict:
        token = str(body.get("token") or "")
        try:
            user_id, session_id = ident.read_verify_token(token)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        user = await db.get(User, user_id)
        session = await db.get(EngagementSession, session_id)
        if user is None or session is None:
            raise HTTPException(status_code=404, detail="Verification target missing")
        await ident.attach_session(db, session, user)
        await db.commit()
        return {"ok": True, "user_id": user.id, "session_id": session.id}

    @router.post("/webhooks/chatwoot")
    async def webhook_module(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
        return await _handle_webhook(request, db)


async def _handle_webhook(request: Request, db: AsyncSession) -> dict:
    raw = await request.body()
    try:
        payload = json.loads(raw.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON")
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Invalid payload")
    result = await process_svc.process_webhook(
        db,
        raw_body=raw,
        payload=payload,
        signature_header=request.headers.get("x-chatwoot-signature") or request.headers.get("X-Chatwoot-Signature"),
        timestamp_header=request.headers.get("x-chatwoot-timestamp") or request.headers.get("X-Chatwoot-Timestamp"),
    )
    if result.get("error") == "invalid_signature":
        raise HTTPException(status_code=401, detail="Invalid signature")
    if result.get("error") == "account_mismatch":
        raise HTTPException(status_code=403, detail="Account mismatch")
    return result


def _lead_out(r: EngagementLead) -> dict:
    return {
        "id": r.id,
        "lead_type": r.lead_type,
        "status": r.status,
        "name": r.name,
        "email": r.email,
        "phone": r.phone,
        "country": r.country,
        "city": r.city,
        "service_interest": r.service_interest,
        "school_name": r.school_name,
        "assigned_to": r.assigned_to,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _kb_out(r: EngagementKbArticle) -> dict:
    return {
        "id": r.id,
        "slug": r.slug,
        "title": r.title,
        "language": r.language,
        "category": r.category,
        "enabled": r.enabled,
        "approved": r.approved,
        "source_url": r.source_url,
        "body": r.body,
    }


webhook_router = APIRouter()


@webhook_router.post("/webhooks/chatwoot")
async def webhook_root(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    return await _handle_webhook(request, db)


register_module(
    ModuleSpec(
        code="engagement",
        name="Customer engagement",
        description="Chatwoot + DeepSeek customer engagement for Madrasti",
        default_enabled=True,
        register=register,
    )
)
