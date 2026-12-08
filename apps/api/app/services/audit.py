"""Admin activity log.

`AdminAuditMiddleware` records every successful change (POST/PUT/PATCH/DELETE) made by a
platform admin, on any route, so new admin pages are covered without extra code.
Endpoints can add a clearer description with `note(request, ...)`.
"""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any

from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("madrasti.audit")

API_PREFIX = "/api/v1"
_MUTATING = {"POST", "PUT", "PATCH", "DELETE"}
_SKIP_PREFIXES = (
    "/auth/",
    "/oauth/",
)
_SKIP_SUFFIXES = ("/preview",)
_MAX_BODY = 64 * 1024
_MAX_DETAILS = 6000
_SECRET_KEY = re.compile(r"(pass(word)?|secret|token|api_?key|private|signature|otp|pin)$", re.I)

_ADMIN_TTL = 60.0
_admin_cache: dict[int, tuple[float, bool, str]] = {}


def note(
    request: Request,
    *,
    summary: str | None = None,
    action: str | None = None,
    target_type: str | None = None,
    target_id: Any = None,
    details: dict[str, Any] | None = None,
) -> None:
    """Attach a human description to the audit row the middleware will write for this request."""
    data = dict(getattr(request.state, "audit", None) or {})
    if summary is not None:
        data["summary"] = summary
    if action is not None:
        data["action"] = action
    if target_type is not None:
        data["target_type"] = target_type
    if target_id is not None:
        data["target_id"] = str(target_id)
    if details:
        data.setdefault("details", {}).update(details)
    request.state.audit = data


def redact(value: Any, depth: int = 0) -> Any:
    if depth > 6:
        return "…"
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if _SECRET_KEY.search(str(k)) and v not in (None, ""):
                out[k] = "••••"
            else:
                out[k] = redact(v, depth + 1)
        return out
    if isinstance(value, list):
        return [redact(v, depth + 1) for v in value[:50]]
    if isinstance(value, str) and len(value) > 600:
        return value[:600] + "…"
    return value


_RULES: list[tuple[str, re.Pattern[str], str, str, str | None]] = [
    # (method, path regex, action, summary template, target_type)
    ("PUT", re.compile(r"^/admin/settings$"), "settings.update", "Updated platform settings", "settings"),
    ("PUT", re.compile(r"^/admin/email/templates/(?P<id>[\w-]+)$"), "email.template_edit", "Edited system email “{id}”", "email_template"),
    ("DELETE", re.compile(r"^/admin/email/templates/(?P<id>[\w-]+)$"), "email.template_reset", "Reset system email “{id}” to default", "email_template"),
    ("POST", re.compile(r"^/admin/email/templates/(?P<id>[\w-]+)/test$"), "email.test", "Sent test of “{id}” to {to_email}", "email_template"),
    ("POST", re.compile(r"^/admin/email/outbox/(?P<id>[\w-]+)/resend$"), "email.resend", "Resent an email from the sent log", "email"),
    ("POST", re.compile(r"^/modules/ops/admin/schools$"), "school.create", "Created school “{name}”", "school"),
    ("PATCH", re.compile(r"^/modules/ops/admin/schools/(?P<id>\d+)$"), "school.update", "Edited school #{id} ({fields})", "school"),
    ("POST", re.compile(r"^/modules/ops/admin/schools/(?P<id>\d+)/duplicate$"), "school.duplicate", "Duplicated school #{id}", "school"),
    ("POST", re.compile(r"^/modules/ops/admin/schools/(?P<id>\d+)/media$"), "school.media", "Uploaded media for school #{id}", "school"),
    ("PUT", re.compile(r"^/modules/ops/admin/schools/(?P<id>\d+)/subscription$"), "school.subscription", "Changed subscription of school #{id}", "school"),
    ("POST", re.compile(r"^/modules/ops/admin/schools/(?P<id>\d+)/join-code/rotate$"), "school.join_code", "Rotated join code of school #{id}", "school"),
    ("PATCH", re.compile(r"^/modules/ops/admin/users/(?P<id>\d+)$"), "user.update", "Changed user #{id} ({fields})", "user"),
    ("PATCH", re.compile(r"^/modules/ops/admin/tutors/(?P<id>\d+)/verify$"), "tutor.verify", "Changed verification of tutor #{id}", "tutor"),
    ("PATCH", re.compile(r"^/modules/ops/admin/tutors/(?P<id>\d+)$"), "tutor.update", "Edited tutor #{id} ({fields})", "tutor"),
    ("POST", re.compile(r"^/modules/ops/admin/tutors/(?P<id>\d+)/media$"), "tutor.media", "Uploaded file for tutor #{id}", "tutor"),
    ("POST", re.compile(r"^/modules/ops/admin/payouts/(?P<tutor>\d+)/(?P<id>\d+)/mark-paid$"), "cashout.paid", "Marked cashout #{id} of tutor #{tutor} paid", "cashout"),
    ("POST", re.compile(r"^/modules/ops/admin/payouts/(?P<tutor>\d+)/(?P<id>\d+)/reject$"), "cashout.reject", "Rejected cashout #{id} of tutor #{tutor}", "cashout"),
    ("POST", re.compile(r"^/modules/ops/admin/payouts/(?P<id>\d+)/message$"), "cashout.message", "Messaged tutor #{id} about a cashout", "tutor"),
    ("POST", re.compile(r"^/modules/ops/admin/packages$"), "package.create", "Created package “{name}”", "package"),
    ("PATCH", re.compile(r"^/modules/ops/admin/packages/(?P<id>\d+)$"), "package.update", "Edited package #{id}", "package"),
    ("DELETE", re.compile(r"^/modules/ops/admin/packages/(?P<id>\d+)$"), "package.delete", "Deleted package #{id}", "package"),
    ("POST", re.compile(r"^/modules/ops/admin/subscriptions$"), "subscription.create", "Assigned a subscription", "subscription"),
    ("PATCH", re.compile(r"^/modules/ops/admin/subscriptions/(?P<id>\d+)$"), "subscription.update", "Edited subscription #{id}", "subscription"),
    ("POST", re.compile(r"^/modules/directory/claims/(?P<id>\d+)/approve$"), "claim.approve", "Approved school claim #{id}", "claim"),
    ("POST", re.compile(r"^/modules/directory/claims/(?P<id>\d+)/reject$"), "claim.reject", "Rejected school claim #{id}", "claim"),
    ("POST", re.compile(r"^/modules/directory/tutor-applications/(?P<id>\d+)/approve$"), "tutor_application.approve", "Approved tutor application #{id}", "tutor_application"),
    ("POST", re.compile(r"^/modules/directory/tutor-applications/(?P<id>\d+)/reject$"), "tutor_application.reject", "Rejected tutor application #{id}", "tutor_application"),
    ("POST", re.compile(r"^/modules/onboarding/school-invites(/bulk)?$"), "invite.create", "Sent school invite(s)", "invite"),
    ("POST", re.compile(r"^/modules/marketplace/products$"), "product.create", "Created product “{name}”", "product"),
    ("PATCH", re.compile(r"^/modules/marketplace/products/(?P<id>\d+)$"), "product.update", "Edited product #{id} ({fields})", "product"),
    ("POST", re.compile(r"^/modules/org/(?P<id>[\w-]+)/toggle$"), "module.toggle", "Turned module “{id}” {onoff} for school #{organisation_id}", "school"),
    ("PUT", re.compile(r"^/modules/hr_finance/admin/commission$"), "hr.commission", "Changed HR & Finance commission", "settings"),
    ("PUT", re.compile(r"^/modules/seo/admin$"), "seo.update", "Updated SEO settings", "settings"),
    ("PUT", re.compile(r"^/modules/quran/admin/settings$"), "quran.settings", "Updated Quran settings", "settings"),
]

_GENERIC_TARGET = re.compile(r"/([a-z_-]+?)s?/(\d+)(?:/|$)")


def describe(method: str, path: str, body: Any) -> dict[str, Any]:
    fields = ""
    values: dict[str, Any] = {}
    if isinstance(body, dict):
        values = {k: v for k, v in body.items() if isinstance(v, (str, int, float, bool))}
        fields = ", ".join(sorted(k for k in body.keys() if not _SECRET_KEY.search(str(k))))[:160]
    for m, rx, action, tpl, ttype in _RULES:
        if m != method:
            continue
        hit = rx.match(path)
        if not hit:
            continue
        params = {**{k: v for k, v in values.items()}, **{k: v for k, v in hit.groupdict().items() if v}}
        params.setdefault("fields", fields or "no fields")
        params.setdefault("onoff", "on" if values.get("enabled") else "off")
        params.setdefault("organisation_id", "?")
        params.setdefault("name", "")
        params.setdefault("to_email", "")
        try:
            summary = tpl.format(**params)
        except (KeyError, IndexError, ValueError):
            summary = tpl
        tid = hit.groupdict().get("id")
        if action == "module.toggle":
            tid = str(values.get("organisation_id") or "") or None
        return {"action": action, "summary": summary, "target_type": ttype, "target_id": tid}
    segs = [s for s in path.split("/") if s]
    action = ".".join(s for s in segs[:3] if not s.isdigit())[:60] or "change"
    tm = list(_GENERIC_TARGET.finditer(path))
    target_type = tm[-1].group(1).replace("-", "_") if tm else None
    target_id = tm[-1].group(2) if tm else None
    verb = {"POST": "Action", "PUT": "Saved", "PATCH": "Edited", "DELETE": "Deleted"}[method]
    return {
        "action": f"{method.lower()}:{action}",
        "summary": f"{verb}: {path}" + (f" ({fields})" if fields else ""),
        "target_type": target_type,
        "target_id": target_id,
    }


async def _actor(user_id: int) -> tuple[bool, str]:
    now = time.monotonic()
    hit = _admin_cache.get(user_id)
    if hit and now - hit[0] < _ADMIN_TTL:
        return hit[1], hit[2]
    from app.db.session import AsyncSessionLocal
    from app.models import GlobalRole, User

    async with AsyncSessionLocal() as db:
        u = await db.get(User, user_id)
        is_admin = bool(u and u.is_active and u.global_role == GlobalRole.platform_admin)
        email = u.email if u else ""
    _admin_cache[user_id] = (now, is_admin, email)
    return is_admin, email


def forget_actor(user_id: int) -> None:
    _admin_cache.pop(user_id, None)


def _token_user_id(scope: Scope) -> int | None:
    from app.core.security import decode_token

    for k, v in scope.get("headers") or []:
        if k == b"authorization":
            raw = v.decode("latin-1")
            if not raw.lower().startswith("bearer "):
                return None
            try:
                payload = decode_token(raw[7:].strip())
            except Exception:  # noqa: BLE001
                return None
            if payload.get("type") != "access":
                return None
            try:
                return int(payload.get("sub"))
            except (TypeError, ValueError):
                return None
    return None


def _client_ip(scope: Scope) -> str | None:
    for k, v in scope.get("headers") or []:
        if k in (b"x-forwarded-for", b"x-real-ip"):
            return v.decode("latin-1").split(",")[0].strip()[:64]
    client = scope.get("client")
    return client[0] if client else None


def _content_type(scope: Scope) -> str:
    for k, v in scope.get("headers") or []:
        if k == b"content-type":
            return v.decode("latin-1").lower()
    return ""


async def write_entry(
    *,
    actor_id: int | None,
    actor_email: str | None,
    method: str,
    path: str,
    status_code: int,
    ip: str | None,
    info: dict[str, Any],
    details: dict[str, Any] | None,
) -> None:
    from app.db.session import AsyncSessionLocal
    from app.models import AdminAuditLog

    text = json.dumps(redact(details), ensure_ascii=False, default=str) if details else None
    if text and len(text) > _MAX_DETAILS:
        text = text[:_MAX_DETAILS] + "…"
    try:
        async with AsyncSessionLocal() as db:
            db.add(
                AdminAuditLog(
                    actor_id=actor_id,
                    actor_email=actor_email,
                    method=method,
                    path=path[:500],
                    action=str(info.get("action") or "change")[:80],
                    summary=str(info.get("summary") or path)[:500],
                    target_type=(str(info["target_type"])[:40] if info.get("target_type") else None),
                    target_id=(str(info["target_id"])[:64] if info.get("target_id") else None),
                    status_code=status_code,
                    ip=ip,
                    details_json=text,
                )
            )
            await db.commit()
    except Exception:  # noqa: BLE001
        logger.exception("Could not write admin audit entry for %s %s", method, path)


class AdminAuditMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope.get("method") not in _MUTATING:
            await self.app(scope, receive, send)
            return
        full_path: str = scope.get("path") or ""
        if not full_path.startswith(API_PREFIX):
            await self.app(scope, receive, send)
            return
        path = full_path[len(API_PREFIX):] or "/"
        if path.startswith(_SKIP_PREFIXES) or path.endswith(_SKIP_SUFFIXES):
            await self.app(scope, receive, send)
            return
        user_id = _token_user_id(scope)
        if user_id is None:
            await self.app(scope, receive, send)
            return

        chunks: list[bytes] = []
        size = 0

        async def receive_wrapper() -> Message:
            nonlocal size
            message = await receive()
            if message["type"] == "http.request":
                body = message.get("body", b"")
                if size < _MAX_BODY:
                    chunks.append(body[: _MAX_BODY - size])
                size += len(body)
            return message

        status = {"code": 500}

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                status["code"] = int(message.get("status", 500))
            await send(message)

        await self.app(scope, receive_wrapper, send_wrapper)

        if status["code"] >= 400 or (scope.get("state") or {}).get("audit_recorded"):
            return
        try:
            is_admin, email = await _actor(user_id)
        except Exception:  # noqa: BLE001
            logger.exception("Audit actor lookup failed")
            return
        if not is_admin:
            return

        ctype = _content_type(scope)
        body: Any = None
        if "multipart/form-data" in ctype:
            body = {"upload": f"file upload ({size} bytes)"}
        elif "application/x-www-form-urlencoded" in ctype and chunks:
            from urllib.parse import parse_qsl

            body = dict(parse_qsl(b"".join(chunks).decode("utf-8", "replace")))
        elif chunks:
            raw = b"".join(chunks)
            try:
                body = json.loads(raw.decode("utf-8")) if raw.strip() else None
            except (UnicodeDecodeError, json.JSONDecodeError):
                body = {"raw": raw[:300].decode("utf-8", "replace")}
        query = scope.get("query_string", b"").decode("latin-1")

        info = describe(scope["method"], path, body)
        extra = (scope.get("state") or {}).get("audit") or {}
        info.update({k: v for k, v in extra.items() if k != "details" and v})
        details: dict[str, Any] = {}
        if body is not None:
            details["request"] = body
        if query:
            details["query"] = query
        if extra.get("details"):
            details.update(extra["details"])

        # The response is already sent; writing here (not in a detached task) means no entry is lost on shutdown.
        await write_entry(
            actor_id=user_id,
            actor_email=email,
            method=scope["method"],
            path=path + (f"?{query}" if query else ""),
            status_code=status["code"],
            ip=_client_ip(scope),
            info=info,
            details=details or None,
        )
