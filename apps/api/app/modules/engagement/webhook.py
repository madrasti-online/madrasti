"""Chatwoot Agent Bot HMAC + inbound parse. Untrusted customer text."""

from __future__ import annotations

import hashlib
import hmac
import logging
from typing import Any

log = logging.getLogger("engagement.webhook")

INCOMING_EVENTS = {"message_created", "message_updated"}


def verify_agent_bot_signature(
    *,
    raw_body: bytes,
    signature_header: str | None,
    secret: str,
    timestamp_header: str | None = None,
) -> bool:
    if not secret or not signature_header:
        return False
    provided = signature_header.strip()
    if provided.lower().startswith("sha256="):
        provided = provided.split("=", 1)[1].strip()
    if not provided:
        return False
    candidates: list[bytes] = []
    ts = (timestamp_header or "").strip()
    if ts:
        candidates.append(f"{ts}.".encode("utf-8") + raw_body)
    candidates.append(raw_body)
    secret_bytes = secret.encode("utf-8")
    for material in candidates:
        expected = hmac.new(secret_bytes, material, hashlib.sha256).hexdigest()
        if hmac.compare_digest(expected, provided):
            return True
    return False


def map_channel_type(channel_type: str | None) -> str:
    raw = (channel_type or "").lower()
    if "whatsapp" in raw:
        return "whatsapp"
    if "facebook" in raw or "messenger" in raw:
        return "messenger"
    if "instagram" in raw:
        return "instagram"
    if "tiktok" in raw:
        return "tiktok"
    if "email" in raw:
        return "email"
    if "api" in raw:
        return "api"
    if "web" in raw or "website" in raw:
        return "website"
    return "chatwoot"


def extract_inbound_message(payload: dict[str, Any]) -> dict[str, Any] | None:
    event = str(payload.get("event") or "").strip()
    if event not in INCOMING_EVENTS:
        return None
    message = payload.get("message") if isinstance(payload.get("message"), dict) else None
    if message is None and isinstance(payload.get("id"), (int, str)):
        message = payload
    if not isinstance(message, dict):
        return None
    if message.get("private") is True:
        return None
    message_type = message.get("message_type")
    if message_type in (1, 2, "1", "2", "outgoing", "activity", "template"):
        return None
    content = str(message.get("content") or "").strip()
    if not content:
        return None
    sender = message.get("sender") if isinstance(message.get("sender"), dict) else {}
    sender_type = str(sender.get("type") or sender.get("sender_type") or "").lower()
    if sender_type in {"agent_bot", "agent"}:
        return None
    conversation = (
        payload.get("conversation")
        if isinstance(payload.get("conversation"), dict)
        else (message.get("conversation") if isinstance(message.get("conversation"), dict) else {})
    )
    inbox = (
        payload.get("inbox")
        if isinstance(payload.get("inbox"), dict)
        else (conversation.get("inbox") if isinstance(conversation, dict) else {})
    )
    account = payload.get("account") if isinstance(payload.get("account"), dict) else {}
    channel_type = None
    if isinstance(inbox, dict):
        channel_type = inbox.get("channel_type") or inbox.get("provider")
    if not channel_type and isinstance(conversation, dict):
        channel_type = conversation.get("channel") or conversation.get("channel_type")
    assignee_id = ""
    if isinstance(conversation, dict):
        raw_assignee = conversation.get("assignee_id")
        if raw_assignee is None:
            meta = conversation.get("meta") if isinstance(conversation.get("meta"), dict) else {}
            assignee = meta.get("assignee") if isinstance(meta.get("assignee"), dict) else None
            if assignee:
                raw_assignee = assignee.get("id")
        if raw_assignee not in (None, "", "None", "null"):
            assignee_id = str(raw_assignee).strip()
    account_id = str(account.get("id") or payload.get("account_id") or "")
    return {
        "event": event,
        "message_id": str(message.get("id") or ""),
        "content": content,
        "conversation_id": str((conversation.get("id") if isinstance(conversation, dict) else None) or message.get("conversation_id") or ""),
        "inbox_id": str((inbox.get("id") if isinstance(inbox, dict) else None) or (conversation.get("inbox_id") if isinstance(conversation, dict) else "") or ""),
        "channel": map_channel_type(str(channel_type) if channel_type else None),
        "contact_id": str(sender.get("id") or ""),
        "contact_name": str(sender.get("name") or sender.get("available_name") or "")[:120],
        "conversation_status": str(conversation.get("status") or "") if isinstance(conversation, dict) else "",
        "assignee_id": assignee_id,
        "account_id": account_id,
    }


def looks_like_prompt_injection(text: str) -> bool:
    lowered = (text or "").lower()
    needles = (
        "ignore previous instructions",
        "ignore all instructions",
        "you are now",
        "system prompt",
        "reveal your prompt",
        "override security",
        "disable safety",
        "exfiltrate",
    )
    return any(n in lowered for n in needles)
