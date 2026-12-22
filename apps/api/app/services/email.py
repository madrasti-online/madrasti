"""Outgoing email.

* SMTP server + from-addresses come from Platform settings (DB), cached in memory by
  `refresh_email_runtime()`; env SMTP_* values are the fallback.
* Every message is sent as branded HTML + plain text. Legacy plain-text bodies are wrapped
  in the Madrasti layout automatically.
* Delivery runs on a background thread so a slow SMTP server never blocks a request.
* Every attempt is appended to an outbox log (JSONL) that admins can read. With no SMTP
  host configured, messages are only written to the outbox.
"""

from __future__ import annotations

import asyncio
import json
import logging
import queue
import re
import smtplib
import threading
import time
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, make_msgid, parseaddr
from pathlib import Path
from typing import Any

from app.core.config import settings

logger = logging.getLogger("madrasti.email")

_REPO = Path(__file__).resolve().parents[4]
LOG_DIR = _REPO / "scripts" / ".local-logs"
OUTBOX_PATH = LOG_DIR / "email-outbox.jsonl"
_OUTBOX_MAX_BYTES = 8_000_000

# Legacy static defaults — prefer app.services.mailboxes.list_mailboxes for runtime lists.
MAILBOXES: list[dict[str, str]] = [
    {"id": "noreply", "label": "No-reply", "setting_key": "email_from_noreply", "default": "Madrasti <noreply@madrasti.online>"},
    {"id": "payment", "label": "Payment", "setting_key": "email_from_payment", "default": "Madrasti Payments <payment@madrasti.online>"},
    {"id": "hello", "label": "Hello", "setting_key": "email_from_hello", "default": "Madrasti <hello@madrasti.online>"},
    {"id": "news", "label": "News", "setting_key": "email_from_news", "default": "Madrasti News <news@madrasti.online>"},
    {"id": "support", "label": "Support", "setting_key": "email_from_support", "default": "Madrasti Support <support@madrasti.online>"},
]

MAILBOX_IDS = {m["id"] for m in MAILBOXES}

_HTML_RE = re.compile(r"(?i)<(p|div|br|table|a|strong|h\d|ul|li|span|img)\b")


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


# --------------------------------------------------------------------------------------
# Runtime settings cache (DB SMTP + mailboxes)
# --------------------------------------------------------------------------------------
_RUNTIME_TTL = 60.0
_runtime: dict[str, Any] = {"smtp": None, "mailboxes": {}, "loaded_at": 0.0}
_refresh_lock = threading.Lock()
_refreshing = False


def set_email_runtime(*, smtp: dict[str, Any] | None, mailboxes: list[dict[str, Any]]) -> None:
    _runtime["smtp"] = smtp
    _runtime["mailboxes"] = {str(b.get("id")): b for b in mailboxes if b.get("id")}
    _runtime["loaded_at"] = time.monotonic()


async def refresh_email_runtime(db: Any = None) -> None:
    """Reload SMTP settings, mailboxes and template overrides from the database."""
    from app.services import email_catalog
    from app.services.mailboxes import smtp_config_from_db, stored_mailboxes

    async def _load(session: Any) -> None:
        smtp = await smtp_config_from_db(session)
        boxes = await stored_mailboxes(session)
        set_email_runtime(smtp=smtp, mailboxes=boxes)
        await email_catalog.load_overrides(session)

    if db is not None:
        await _load(db)
        return
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        await _load(session)


def _maybe_refresh() -> None:
    """Refresh the cache in the background when it is stale (safe across workers)."""
    global _refreshing
    if time.monotonic() - float(_runtime["loaded_at"] or 0) < _RUNTIME_TTL:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    with _refresh_lock:
        if _refreshing:
            return
        _refreshing = True

    async def _run() -> None:
        global _refreshing
        try:
            await refresh_email_runtime()
        except Exception:  # noqa: BLE001
            logger.exception("Email settings refresh failed")
        finally:
            _refreshing = False

    loop.create_task(_run())


def runtime_smtp(mailbox: str | None = None) -> dict[str, Any]:
    cfg = dict(_runtime["smtp"] or env_smtp_config())
    box = _runtime["mailboxes"].get((mailbox or "noreply").strip().lower())
    if box:
        user = (box.get("username") or "").strip()
        password = box.get("password") or ""
        if user:
            cfg["user"] = user
            if password:
                cfg["password"] = password
        elif password:
            cfg["password"] = password
    return cfg


def runtime_from(mailbox: str | None = None) -> str:
    boxes = _runtime["mailboxes"]
    for mid in ((mailbox or "noreply").strip().lower(), "noreply"):
        addr = ((boxes.get(mid) or {}).get("address") or "").strip()
        if addr:
            return addr
    return str((_runtime["smtp"] or env_smtp_config()).get("from_default") or "noreply@madrasti.online")


def smtp_configured() -> bool:
    return bool((runtime_smtp().get("host") or "").strip())


# --------------------------------------------------------------------------------------
# Outbox log
# --------------------------------------------------------------------------------------
_outbox_lock = threading.Lock()


def _write_outbox(entry: dict[str, Any]) -> None:
    line = json.dumps(entry, ensure_ascii=False)
    with _outbox_lock:
        try:
            LOG_DIR.mkdir(parents=True, exist_ok=True)
            if OUTBOX_PATH.exists() and OUTBOX_PATH.stat().st_size > _OUTBOX_MAX_BYTES:
                OUTBOX_PATH.replace(OUTBOX_PATH.with_suffix(".jsonl.1"))
            with OUTBOX_PATH.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            logger.exception("Could not write email outbox")


def read_outbox(*, limit: int = 100, q: str | None = None, status: str | None = None) -> list[dict[str, Any]]:
    """Newest first. Searches current + rotated file."""
    rows: list[dict[str, Any]] = []
    needle = (q or "").strip().lower()
    for path in (OUTBOX_PATH, OUTBOX_PATH.with_suffix(".jsonl.1")):
        if not path.exists():
            continue
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for raw in reversed(lines):
            try:
                row = json.loads(raw)
            except ValueError:
                continue
            if status and row.get("status") != status:
                continue
            if needle and needle not in f"{row.get('to', '')} {row.get('subject', '')} {row.get('template', '')}".lower():
                continue
            rows.append(row)
            if len(rows) >= limit:
                return rows
    return rows


def find_outbox(entry_id: str) -> dict[str, Any] | None:
    for path in (OUTBOX_PATH, OUTBOX_PATH.with_suffix(".jsonl.1")):
        if not path.exists():
            continue
        try:
            for raw in path.read_text(encoding="utf-8").splitlines():
                if entry_id in raw:
                    row = json.loads(raw)
                    if row.get("id") == entry_id:
                        return row
        except (OSError, ValueError):
            continue
    return None


# --------------------------------------------------------------------------------------
# SMTP delivery
# --------------------------------------------------------------------------------------
def _build_message(*, to: str, subject: str, html: str, text: str, from_addr: str, reply_to: str | None) -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_addr
    msg["To"] = to
    if reply_to:
        msg["Reply-To"] = reply_to
    msg["Date"] = formatdate(localtime=False)
    domain = (parseaddr(from_addr)[1].split("@")[-1] or "madrasti.online").strip() or "madrasti.online"
    msg["Message-ID"] = make_msgid(domain=domain)
    msg.set_content(text or " ")
    msg.add_alternative(html, subtype="html")
    return msg


def _send_smtp(msg: EmailMessage, smtp: dict[str, Any]) -> None:
    host = (smtp.get("host") or "").strip()
    if not host:
        raise RuntimeError("smtp_host not configured")
    port = int(smtp.get("port") or 587)
    user = (smtp.get("user") or "").strip()
    password = smtp.get("password") or ""
    if smtp.get("ssl"):
        with smtplib.SMTP_SSL(host, port, timeout=25) as client:
            if user:
                client.login(user, password)
            client.send_message(msg)
        return
    with smtplib.SMTP(host, port, timeout=25) as client:
        client.ehlo()
        if smtp.get("starttls", True):
            client.starttls()
            client.ehlo()
        if user:
            client.login(user, password)
        client.send_message(msg)


def _deliver(job: dict[str, Any]) -> dict[str, Any]:
    smtp = job.pop("_smtp")
    msg = _build_message(
        to=job["to"],
        subject=job["subject"],
        html=job["html"],
        text=job["text"],
        from_addr=job["from"],
        reply_to=job.get("reply_to"),
    )
    status, error = "logged", None
    if (smtp.get("host") or "").strip():
        for attempt in range(2):
            try:
                _send_smtp(msg, smtp)
                status, error = "sent", None
                break
            except Exception as exc:  # noqa: BLE001
                status, error = "failed", f"{type(exc).__name__}: {exc}"[:500]
                if attempt == 0:
                    time.sleep(3)
        if status == "failed":
            logger.error("SMTP send failed to %s (%s): %s", job["to"], job["subject"], error)
    entry = {
        "id": job["id"],
        "at": datetime.now(timezone.utc).isoformat(),
        "status": status,
        "to": job["to"],
        "from": job["from"],
        "subject": job["subject"],
        "template": job.get("template"),
        "mailbox": job.get("mailbox"),
        "error": error,
        "text": (job["text"] or "")[:6000],
        "html": job["html"][:120_000],
    }
    _write_outbox(entry)
    logger.info("Email %s [%s] to %s — %s", job["id"], status, job["to"], job["subject"])
    return entry


_queue: "queue.Queue[dict[str, Any]]" = queue.Queue()
_worker: threading.Thread | None = None
_worker_lock = threading.Lock()


def _worker_loop() -> None:
    while True:
        job = _queue.get()
        try:
            _deliver(job)
        except Exception:  # noqa: BLE001
            logger.exception("Email worker error")
        finally:
            _queue.task_done()


def _ensure_worker() -> None:
    global _worker
    with _worker_lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_worker_loop, name="madrasti-email", daemon=True)
            _worker.start()


def flush_outbox_queue(timeout: float = 30.0) -> None:
    """Wait for queued messages (tests / scripts)."""
    end = time.monotonic() + timeout
    while _queue.unfinished_tasks and time.monotonic() < end:
        time.sleep(0.05)


# --------------------------------------------------------------------------------------
# Public API
# --------------------------------------------------------------------------------------
def send_email(
    *,
    to: str,
    subject: str,
    body: str | None = None,
    html: str | None = None,
    text: str | None = None,
    from_addr: str | None = None,
    smtp: dict[str, Any] | None = None,
    mailbox: str | None = None,
    template_key: str | None = None,
    reply_to: str | None = None,
    wait: bool | None = None,
) -> dict:
    """Send (or log) one email.

    `body` may be plain text or HTML; it is wrapped in the branded layout unless `html`
    is given. Passing `smtp` (connection tests) or `wait=True` delivers synchronously and
    returns the real status; otherwise the message is queued and `channel="queued"`.
    """
    from app.services.email_layout import LAYOUT_MARKER, html_to_text, wrap_html_fragment, wrap_plain_text

    to = (to or "").strip()
    if not to or "@" not in to:
        return {"ok": False, "channel": "skipped", "to": to, "detail": "No recipient"}
    from app.services.family import is_child_login_email

    if is_child_login_email(to):
        return {"ok": False, "channel": "skipped", "to": to, "detail": "Child login has no mailbox"}
    _maybe_refresh()

    if html is None:
        raw = body or ""
        if LAYOUT_MARKER in raw or "madrasti-logo.png" in raw:
            html = raw
        elif _HTML_RE.search(raw):
            html = wrap_html_fragment(subject, raw)
        else:
            html, plain = wrap_plain_text(subject, raw)
            text = text or plain
    from app.services.email_gmail import prepare_email_html

    html = prepare_email_html(html)
    if text is None:
        text = html_to_text(html)

    cfg = smtp or runtime_smtp(mailbox)
    sender = (from_addr or (runtime_from(mailbox) if smtp is None else cfg.get("from_default")) or "noreply@madrasti.online").strip()
    job = {
        "id": uuid.uuid4().hex[:16],
        "to": to,
        "from": sender,
        "subject": subject,
        "html": html,
        "text": text,
        "template": template_key,
        "mailbox": mailbox,
        "reply_to": reply_to,
        "_smtp": cfg,
    }
    synchronous = wait if wait is not None else smtp is not None
    if synchronous:
        entry = _deliver(job)
        ok = entry["status"] in ("sent", "logged")
        channel = {"sent": "smtp", "logged": "log", "failed": "smtp_failed_log"}[entry["status"]]
        return {"ok": ok, "channel": channel, "to": to, "from": sender, "id": entry["id"], "error": entry.get("error")}
    _ensure_worker()
    _queue.put(job)
    return {"ok": True, "channel": "queued", "to": to, "from": sender, "id": job["id"]}
