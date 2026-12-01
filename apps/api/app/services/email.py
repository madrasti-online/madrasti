"""Email sender: SMTP from env or platform settings; otherwise local log."""

from __future__ import annotations

import logging
import re
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Any

from app.core.config import settings

logger = logging.getLogger("madrasti.email")

_REPO = Path(__file__).resolve().parents[4]
LOG_DIR = _REPO / "scripts" / ".local-logs"

# Legacy static defaults — prefer app.services.mailboxes.list_mailboxes for runtime lists.
MAILBOXES: list[dict[str, str]] = [
    {"id": "noreply", "label": "No-reply", "setting_key": "email_from_noreply", "default": "Madrasti <noreply@madrasti.online>"},
    {"id": "payment", "label": "Payment", "setting_key": "email_from_payment", "default": "Madrasti Payments <payment@madrasti.online>"},
    {"id": "hello", "label": "Hello", "setting_key": "email_from_hello", "default": "Madrasti <hello@madrasti.online>"},
    {"id": "news", "label": "News", "setting_key": "email_from_news", "default": "Madrasti News <news@madrasti.online>"},
    {"id": "support", "label": "Support", "setting_key": "email_from_support", "default": "Madrasti Support <support@madrasti.online>"},
]

MAILBOX_IDS = {m["id"] for m in MAILBOXES}


def _log_email(*, to: str, subject: str, body: str, channel: str, from_addr: str | None = None) -> None:
    stamp = datetime.now(timezone.utc).isoformat()
    block = (
        f"\n{'=' * 60}\n"
        f"{stamp}\n"
        f"CHANNEL: {channel}\n"
        f"FROM: {from_addr or ''}\n"
        f"TO: {to}\n"
        f"SUBJECT: {subject}\n"
        f"{'-' * 60}\n"
        f"{body}\n"
    )
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        path = LOG_DIR / "invite-email.log"
        path.write_text(path.read_text(encoding="utf-8") + block if path.exists() else block, encoding="utf-8")
    except OSError:
        logger.exception("Could not write email log")
    logger.info("Email [%s] from %s to %s — %s", channel, from_addr, to, subject)
    print(block, flush=True)


def _send_smtp(
    *,
    to: str,
    subject: str,
    body: str,
    from_addr: str,
    smtp: dict[str, Any],
) -> None:
    host = (smtp.get("host") or "").strip()
    if not host:
        raise RuntimeError("smtp_host not configured")
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_addr
    msg["To"] = to
    if "<" in body and ">" in body:
        plain = re.sub(r"<[^>]+>", " ", body)
        plain = re.sub(r"\s+", " ", plain).strip() or subject
        msg.set_content(plain)
        msg.add_alternative(body, subtype="html")
    else:
        msg.set_content(body)

    port = int(smtp.get("port") or 587)
    user = (smtp.get("user") or "").strip()
    password = smtp.get("password") or ""
    use_ssl = bool(smtp.get("ssl"))
    use_starttls = bool(smtp.get("starttls", True))

    if use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=20) as client:
            if user:
                client.login(user, password)
            client.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=20) as client:
            client.ehlo()
            if use_starttls:
                client.starttls()
                client.ehlo()
            if user:
                client.login(user, password)
            client.send_message(msg)


def env_smtp_config() -> dict[str, Any]:
    return {
        "host": (settings.smtp_host or "").strip(),
        "port": settings.smtp_port or 587,
        "user": (settings.smtp_user or "").strip(),
        "password": settings.smtp_password or "",
        "ssl": bool(settings.smtp_ssl),
        "starttls": bool(settings.smtp_starttls),
        "from_default": settings.smtp_from or settings.smtp_user or "noreply@madrasti.online",
    }


def send_email(
    *,
    to: str,
    subject: str,
    body: str,
    from_addr: str | None = None,
    smtp: dict[str, Any] | None = None,
) -> dict:
    """
    Prefer SMTP when host is set (env or platform overlay).
    Always append to local log for debugging.
    """
    cfg = smtp or env_smtp_config()
    sender = (from_addr or cfg.get("from_default") or "noreply@madrasti.online").strip()
    use_smtp = bool((cfg.get("host") or "").strip())
    if use_smtp:
        try:
            _send_smtp(to=to, subject=subject, body=body, from_addr=sender, smtp=cfg)
            _log_email(to=to, subject=subject, body=body, channel="smtp", from_addr=sender)
            return {"ok": True, "channel": "smtp", "to": to, "from": sender}
        except Exception:
            logger.exception("SMTP send failed; falling back to log")
            _log_email(to=to, subject=subject, body=body, channel="smtp_failed_log", from_addr=sender)
            return {"ok": False, "channel": "smtp_failed_log", "to": to, "from": sender}

    _log_email(to=to, subject=subject, body=body, channel="log", from_addr=sender)
    return {"ok": True, "channel": "log", "to": to, "from": sender}
