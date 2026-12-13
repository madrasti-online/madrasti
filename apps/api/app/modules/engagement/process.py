"""Inbound Chatwoot event processing with isolation, idempotency, handover."""

from __future__ import annotations

import hashlib
import json
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.engagement import EngagementMessage, EngagementSession, EngagementWebhookEvent
from app.modules.engagement import agent as agent_svc
from app.modules.engagement import settings as eng_settings
from app.modules.engagement.chatwoot_client import ChatwootClient, ChatwootError
from app.modules.engagement.webhook import extract_inbound_message, verify_agent_bot_signature

log = logging.getLogger("engagement.process")


def _event_key(inbound: dict) -> str:
    return f"{inbound.get('account_id')}:{inbound.get('conversation_id')}:{inbound.get('message_id')}"


async def process_webhook(
    db: AsyncSession,
    *,
    raw_body: bytes,
    payload: dict,
    signature_header: str | None,
    timestamp_header: str | None,
) -> dict:
    priv = await eng_settings.get_private(db)
    if not priv.get("integration_enabled"):
        return {"ok": True, "skipped": "integration_disabled"}
    secret = priv.get("agent_bot_secret") or ""
    if not secret:
        return {"ok": False, "error": "bot_secret_not_configured"}
    if not verify_agent_bot_signature(
        raw_body=raw_body,
        signature_header=signature_header,
        secret=secret,
        timestamp_header=timestamp_header,
    ):
        return {"ok": False, "error": "invalid_signature"}

    inbound = extract_inbound_message(payload)
    if not inbound:
        return {"ok": True, "skipped": "ignored_event"}
    expected_account = str(priv.get("account_id") or "")
    if not expected_account:
        return {"ok": True, "skipped": "account_not_configured"}
    if expected_account and inbound.get("account_id") and str(inbound["account_id"]) != expected_account:
        log.warning("rejected webhook for non-Madrasti account")
        return {"ok": False, "error": "account_mismatch"}
    if not inbound["conversation_id"] or not inbound["message_id"]:
        return {"ok": True, "skipped": "incomplete"}

    key = _event_key(inbound)
    existing = (
        await db.execute(select(EngagementWebhookEvent).where(EngagementWebhookEvent.event_key == key))
    ).scalar_one_or_none()
    if existing and existing.status in {"done", "skipped"}:
        return {"ok": True, "skipped": "duplicate"}
    payload_hash = hashlib.sha256(raw_body).hexdigest()
    if existing is None:
        existing = EngagementWebhookEvent(event_key=key, payload_hash=payload_hash, status="pending")
        db.add(existing)
        await db.flush()
    existing.attempts = int(existing.attempts or 0) + 1

    session = (
        await db.execute(
            select(EngagementSession).where(
                EngagementSession.chatwoot_conversation_id == inbound["conversation_id"]
            )
        )
    ).scalar_one_or_none()
    if session is None:
        session = EngagementSession(
            chatwoot_account_id=expected_account or str(inbound.get("account_id") or ""),
            chatwoot_conversation_id=inbound["conversation_id"],
            chatwoot_inbox_id=inbound.get("inbox_id") or None,
            chatwoot_contact_id=inbound.get("contact_id") or None,
            channel=inbound.get("channel") or "chatwoot",
            control_mode="ai",
            seen_message_ids_json="[]",
            context_json=json.dumps({"contact_name": inbound.get("contact_name")}),
        )
        db.add(session)
        await db.flush()

    seen = []
    try:
        parsed = json.loads(session.seen_message_ids_json or "[]")
        if isinstance(parsed, list):
            seen = parsed
    except json.JSONDecodeError:
        seen = []
    if inbound["message_id"] in seen:
        existing.status = "skipped"
        await db.commit()
        return {"ok": True, "skipped": "duplicate_message"}
    seen.append(inbound["message_id"])
    session.seen_message_ids_json = json.dumps(seen[-200:])
    session.last_message_at = datetime.now(timezone.utc)
    session.channel = inbound.get("channel") or session.channel
    db.add(
        EngagementMessage(
            session_id=session.id,
            role="user",
            body=inbound["content"],
            chatwoot_message_id=inbound["message_id"],
        )
    )

    if priv.get("human_takeover_stops_ai") and inbound.get("assignee_id"):
        session.control_mode = "human"
        session.human_assignee = inbound["assignee_id"]
        existing.status = "skipped"
        existing.processed_at = datetime.now(timezone.utc)
        await db.commit()
        return {"ok": True, "skipped": "human_assignee"}
    if session.control_mode == "human":
        existing.status = "skipped"
        existing.processed_at = datetime.now(timezone.utc)
        await db.commit()
        return {"ok": True, "skipped": "human_mode"}

    try:
        result = await agent_svc.run_agent(db, session, inbound["content"], channel=session.channel)
    except Exception as exc:
        log.exception("engagement agent failed")
        existing.status = "failed"
        existing.error = str(exc)[:400]
        await db.commit()
        if priv.get("escalate_on_ai_failure") and priv.get("api_access_token"):
            try:
                client = ChatwootClient(
                    base_url=priv["base_url"],
                    api_access_token=priv["api_access_token"],
                    account_id=priv["account_id"],
                )
                await client.toggle_status(inbound["conversation_id"], "open")
            except ChatwootError:
                log.exception("escalate toggle_status failed")
        return {"ok": False, "error": "agent_failed"}

    if result.get("skipped"):
        existing.status = "skipped"
        existing.processed_at = datetime.now(timezone.utc)
        await db.commit()
        return {"ok": True, "skipped": result.get("reason")}

    reply = result.get("reply") or ""
    if priv.get("api_access_token") and priv.get("account_id"):
        client = ChatwootClient(
            base_url=priv["base_url"],
            api_access_token=priv["api_access_token"],
            account_id=priv["account_id"],
        )
        private = bool(result.get("draft"))
        try:
            await client.create_message(inbound["conversation_id"], reply, private=private)
        except ChatwootError as exc:
            existing.status = "failed"
            existing.error = str(exc)[:400]
            await db.commit()
            return {"ok": False, "error": "reply_failed"}
        if result.get("draft"):
            await client.toggle_status(inbound["conversation_id"], "open")

    existing.status = "done"
    existing.processed_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ok": True, "draft": bool(result.get("draft"))}
