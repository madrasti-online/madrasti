"""System email templates with {{variable}} placeholders (HTML bodies)."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_template import EmailTemplate

LOGO_URL = "https://madrasti.online/madrasti-logo.png?v=4"
LOGO_WHITE_URL = "https://madrasti.online/madrasti-logo-white.png?v=2"

_WRAP = (
    '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.55;'
    'color:#1f2937;max-width:560px;margin:0 auto;padding:24px">'
    f'<p style="margin:0 0 20px"><img src="{LOGO_URL}" alt="Madrasti" width="160" '
    'style="display:block;border:0;outline:none;text-decoration:none;height:auto" /></p>'
)
_FOOT = (
    '<p style="margin-top:28px;color:#6b7280;font-size:13px">'
    "— <strong>{{school_name}}</strong>"
    '<br/><span style="font-size:12px">School code: <strong>{{school_code}}</strong> · Powered by Madrasti</span>'
    "</p></div>"
)


def _html(title: str, paragraphs: list[str], cta_label: str | None = None, cta_url: str = "{{invite_url}}") -> str:
    """Body fragment; the sender wraps it in the branded layout (logo header, footer)."""
    bits = [f'<h1 style="margin:0 0 16px;font-size:22px;line-height:1.35;color:#0b6874">{title}</h1>']
    for p in paragraphs:
        bits.append(f'<p style="margin:0 0 14px">{p}</p>')
    if cta_label:
        bits.append(
            f'<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 18px"><tr>'
            f'<td style="border-radius:10px;background:#0f8594" bgcolor="#0f8594"><a href="{cta_url}" target="_blank" '
            'style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:700;color:#ffffff;'
            f'text-decoration:none;border-radius:10px">{cta_label}</a></td></tr></table>'
        )
        bits.append(
            '<p style="margin:0 0 14px;color:#6b7280;font-size:12px">If the button does not work, copy this link:'
            f'<br><a href="{cta_url}" style="color:#0f8594;word-break:break-all">{cta_url}</a></p>'
        )
    bits.append(
        '<p style="margin:22px 0 0;color:#6b7280;font-size:13px">— <strong>{{school_name}}</strong>'
        '<br><span style="font-size:12px">School code: <strong>{{school_code}}</strong> · Powered by Madrasti</span></p>'
    )
    return "".join(bits)


def _legacy_html(title: str, paragraphs: list[str], cta_label: str | None = None, cta_url: str = "{{invite_url}}") -> str:
    bits = [_WRAP, f"<h2 style=\"margin:0 0 16px;color:#0f8594\">{title}</h2>"]
    for p in paragraphs:
        bits.append(f"<p style=\"margin:0 0 14px\">{p}</p>")
    if cta_label:
        bits.append(
            f'<p style="margin:22px 0"><a href="{cta_url}" style="display:inline-block;background:#0f8594;'
            f'color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700">'
            f"{cta_label}</a></p>"
        )
        bits.append(f'<p style="margin:0 0 14px;color:#6b7280;font-size:13px">Or open: {cta_url}</p>')
    bits.append(_FOOT)
    return "".join(bits)


def _defaults(fn) -> list[dict]:
  return [
    {
        "key": "claim_v1",
        "name": "Claim free listing",
        "purpose": "claim",
        "from_mailbox": "hello",
        "subject": "Claim your free Madrasti listing — {{school_name}}",
        "body": fn(
            "Claim your listing",
            [
                "Hello {{contact_name}},",
                "Your school may already have a free listing on Madrasti. Use this invite to claim it and manage your profile.",
                "Short code: <strong>{{short_code}}</strong> · Expires in {{expires_days}} days.",
                "{{message}}",
            ],
            "Claim listing",
        ),
    },
    {
        "key": "register_v1",
        "name": "Register new school",
        "purpose": "register",
        "from_mailbox": "hello",
        "subject": "Register {{school_name}} on Madrasti",
        "body": fn(
            "Register your school",
            [
                "Hello {{contact_name}},",
                "You are invited to register <strong>{{school_name}}</strong> on Madrasti.",
                "Short code: <strong>{{short_code}}</strong> · Expires in {{expires_days}} days.",
                "{{message}}",
            ],
            "Complete registration",
        ),
    },
    {
        "key": "join_qr_parent",
        "name": "Parent join school (QR + password)",
        "purpose": "join",
        "from_mailbox": "hello",
        "subject": "Connect to {{school_name}} ({{school_code}}) on Madrasti",
        "body": fn(
            "Connect to your school",
            [
                "Hello {{contact_name}},",
                "Scan the school QR code in the Madrasti app, or enter school code <strong>{{school_code}}</strong> / join code <strong>{{join_code}}</strong>.",
                "Then enter the school link password: <strong>{{link_password}}</strong>",
                "After the school office links your children, they will appear in your Family workspace.",
                "{{message}}",
            ],
            "Open join link",
            "{{join_url}}",
        ),
    },
    {
        "key": "welcome_school",
        "name": "Welcome — school admin",
        "purpose": "welcome",
        "from_mailbox": "hello",
        "subject": "Welcome to Madrasti, {{school_name}} ({{school_code}})",
        "body": fn(
            "Welcome, {{school_name}}",
            [
                "Hello {{contact_name}},",
                "Your school workspace is ready. School code: <strong>{{school_code}}</strong>.",
                "Invite staff, set your join QR + link password, and publish classes.",
                "Sign in with {{email}} to continue setup.",
                "{{message}}",
            ],
            "Open dashboard",
            "{{dashboard_url}}",
        ),
    },
    {
        "key": "welcome_teacher",
        "name": "Welcome — teacher",
        "purpose": "welcome",
        "from_mailbox": "hello",
        "subject": "Welcome to {{school_name}} ({{school_code}}) on Madrasti",
        "body": fn(
            "Welcome, teacher",
            [
                "Hello {{contact_name}},",
                "You have been added as a teacher at <strong>{{school_name}}</strong> (code <strong>{{school_code}}</strong>).",
                "Use the Madrasti app or dashboard to take Log (attendance), publish Tasks, and message families.",
                "Account: {{email}}",
                "{{message}}",
            ],
            "Open app",
            "{{app_url}}",
        ),
    },
    {
        "key": "welcome_student",
        "name": "Welcome — student",
        "purpose": "welcome",
        "from_mailbox": "hello",
        "subject": "Your Madrasti learning account — {{school_name}}",
        "body": fn(
            "Welcome to Madrasti",
            [
                "Hello {{contact_name}},",
                "Your student account for <strong>{{school_name}}</strong> ({{school_code}}) is ready.",
                "Open Tasks, classes, and progress with {{email}}.",
                "{{message}}",
            ],
            "Open app",
            "{{app_url}}",
        ),
    },
    {
        "key": "welcome_parent",
        "name": "Welcome — parent",
        "purpose": "welcome",
        "from_mailbox": "hello",
        "subject": "Welcome to Madrasti — {{school_name}}",
        "body": fn(
            "Welcome, parent",
            [
                "Hello {{contact_name}},",
                "Your Madrasti parent account is ready. Connect to {{school_name}} (code <strong>{{school_code}}</strong>) with the QR code and link password from the school office.",
                "Account: {{email}}",
                "{{message}}",
            ],
            "Open app",
            "{{app_url}}",
        ),
    },
    {
        "key": "class_reminder",
        "name": "Class reminder",
        "purpose": "reminder",
        "from_mailbox": "noreply",
        "subject": "Reminder: {{class_name}} — {{session_time}} ({{school_code}})",
        "body": fn(
            "Class reminder",
            [
                "Hello {{contact_name}},",
                "<strong>{{class_name}}</strong> at {{school_name}} ({{school_code}}) is coming up.",
                "When: <strong>{{session_time}}</strong>",
                "Where / link: {{session_location}}",
                "{{message}}",
            ],
            "View class",
            "{{class_url}}",
        ),
    },
    {
        "key": "payment_reminder",
        "name": "Payment reminder",
        "purpose": "billing",
        "from_mailbox": "payment",
        "subject": "Payment reminder — {{invoice_no}} · {{school_name}}",
        "body": fn(
            "Payment reminder",
            [
                "Hello {{contact_name}},",
                "This is a reminder that invoice <strong>{{invoice_no}}</strong> for {{school_name}} ({{school_code}}) is {{invoice_status}}.",
                "Amount: <strong>£{{amount}}</strong> · Due: {{due_on}}",
                "Student: {{student_name}}",
                "{{message}}",
            ],
            "Pay now",
            "{{payment_url}}",
        ),
    },
    {
        "key": "payment_receipt",
        "name": "Payment receipt",
        "purpose": "billing",
        "from_mailbox": "payment",
        "subject": "Payment received — {{invoice_no}} · {{school_name}}",
        "body": fn(
            "Payment received",
            [
                "Hello {{contact_name}},",
                "We received your payment for invoice <strong>{{invoice_no}}</strong> at {{school_name}} ({{school_code}}).",
                "Amount: <strong>£{{amount}}</strong> · Student: {{student_name}}",
                "{{message}}",
            ],
            "View payments",
            "{{payment_url}}",
        ),
    },
    {
        "key": "support_reply",
        "name": "Support reply",
        "purpose": "support",
        "from_mailbox": "support",
        "subject": "Re: {{support_subject}} — {{school_name}}",
        "body": fn(
            "Support update",
            [
                "Hello {{contact_name}},",
                "Regarding your request for <strong>{{school_name}}</strong> ({{school_code}}):",
                "<strong>{{support_subject}}</strong>",
                "{{message}}",
                "Ticket: {{ticket_id}}",
            ],
            "Open support",
            "{{support_url}}",
        ),
    },
    {
        "key": "homework_assigned",
        "name": "Task / homework assigned",
        "purpose": "learning",
        "from_mailbox": "noreply",
        "subject": "New task: {{task_title}} — {{school_name}}",
        "body": fn(
            "New task assigned",
            [
                "Hello {{contact_name}},",
                "A new task was published for {{class_name}} at {{school_name}} ({{school_code}}).",
                "<strong>{{task_title}}</strong>",
                "{{task_instructions}}",
                "Due: {{due_on}}",
            ],
            "Open task",
            "{{task_url}}",
        ),
    },
    {
        "key": "attendance_alert",
        "name": "Attendance alert",
        "purpose": "attendance",
        "from_mailbox": "noreply",
        "subject": "Attendance update — {{student_name}} · {{school_code}}",
        "body": fn(
            "Attendance update",
            [
                "Hello {{contact_name}},",
                "{{student_name}} was marked <strong>{{attendance_status}}</strong> for {{class_name}} on {{session_date}} at {{school_name}} ({{school_code}}).",
                "{{message}}",
            ],
        ),
    },
    {
        "key": "password_reset",
        "name": "Password reset",
        "purpose": "auth",
        "from_mailbox": "noreply",
        "subject": "Reset your Madrasti password",
        "body": fn(
            "Password reset",
            [
                "Hello {{contact_name}},",
                "We received a request to reset the password for {{email}}.",
                "Temporary password: <strong>{{temp_password}}</strong>",
                "If you did not request this, contact support.",
            ],
            "Sign in",
            "{{login_url}}",
        ),
    },
  ]


DEFAULTS: list[dict] = _defaults(_html)
_LEGACY_BODIES: dict[str, str] = {d["key"]: d["body"] for d in _defaults(_legacy_html)}

_VAR = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")

TEMPLATE_VARIABLES = sorted(
    {
        "contact_name",
        "school_name",
        "school_code",
        "invite_url",
        "join_url",
        "join_code",
        "link_password",
        "short_code",
        "expires_days",
        "message",
        "email",
        "dashboard_url",
        "app_url",
        "login_url",
        "class_name",
        "class_url",
        "session_time",
        "session_location",
        "session_date",
        "invoice_no",
        "invoice_status",
        "amount",
        "due_on",
        "student_name",
        "payment_url",
        "task_title",
        "task_instructions",
        "task_url",
        "attendance_status",
        "temp_password",
        "support_subject",
        "support_url",
        "ticket_id",
    }
)


def render_template(text: str, variables: dict[str, str]) -> str:
    def repl(m: re.Match[str]) -> str:
        key = m.group(1)
        return variables.get(key, "")

    return _VAR.sub(repl, text)


async def ensure_default_templates(db: AsyncSession) -> None:
    for item in DEFAULTS:
        existing = (await db.execute(select(EmailTemplate).where(EmailTemplate.key == item["key"]))).scalar_one_or_none()
        if existing is None:
            db.add(EmailTemplate(**item))
        else:
            body = (existing.body or "").strip()
            has_logo = LOGO_URL in body or LOGO_WHITE_URL in body
            needs_school = "{{school_code}}" in item["body"] or "{{school_code}}" in item["subject"]
            has_school_code = "{{school_code}}" in body or "{{school_code}}" in (existing.subject or "")
            untouched_legacy = body == (_LEGACY_BODIES.get(item["key"]) or "").strip()
            # Upgrade plain-text / pre-logo / pre-school-code / untouched pre-layout seeds
            if (
                not body
                or "<" not in body
                or untouched_legacy
                or (not has_logo and "<h1" not in body)
                or (needs_school and not has_school_code)
            ):
                existing.body = item["body"]
                existing.subject = item["subject"]
                existing.name = item["name"]
                existing.purpose = item["purpose"]
                existing.from_mailbox = item.get("from_mailbox") or "noreply"
            elif not (existing.subject or "").strip():
                existing.subject = item["subject"]
            if not (getattr(existing, "from_mailbox", None) or "").strip():
                existing.from_mailbox = item.get("from_mailbox") or "noreply"
    await db.commit()


async def get_template(db: AsyncSession, key: str) -> EmailTemplate | None:
    return (await db.execute(select(EmailTemplate).where(EmailTemplate.key == key))).scalar_one_or_none()


async def resolve_template_for_purpose(db: AsyncSession, purpose: str, key: str | None) -> EmailTemplate:
    if key:
        tpl = await get_template(db, key)
        if tpl:
            return tpl
    fallback = "claim_v1" if purpose == "claim" else "register_v1"
    tpl = await get_template(db, fallback)
    if tpl is None:
        d = next(x for x in DEFAULTS if x["key"] == fallback)
        return EmailTemplate(id=0, **d)
    return tpl
