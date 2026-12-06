"""Email assessment report + save address on the follow-up list."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.core.deps import get_current_user
from app.models import User
from app.models.self_study import PlacementSession, SelfStudyAssessmentFollowUp
from app.modules.self_study import access as ss_access
from app.services.email import send_email

_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class EmailReportBody(BaseModel):
    session_token: str = Field(min_length=8, max_length=128)
    email: str = Field(min_length=5, max_length=255)
    lang: str = Field(default="en", pattern="^(en|ar)$")


def _norm_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if not _EMAIL_RE.match(email) or len(email) > 255:
        raise HTTPException(status_code=422, detail="Enter a valid email address")
    return email


def _report_lines(result: dict[str, Any], *, lang: str, reference: str | None) -> tuple[str, str]:
    is_ar = lang == "ar"
    report = result.get("public_report") if isinstance(result.get("public_report"), dict) else {}
    level = result.get("recommended_starting_level") if isinstance(result.get("recommended_starting_level"), dict) else {}
    headline = (
        (report.get("headline_ar") if is_ar else report.get("headline_en"))
        or (level.get("label_ar") if is_ar else level.get("label_en"))
        or ("نتيجة تقييم العربية" if is_ar else "Arabic placement result")
    )
    summary = (
        (report.get("summary_ar") if is_ar else report.get("summary_en"))
        or (level.get("summary_ar") if is_ar else level.get("summary_en"))
        or ""
    )
    focus = report.get("recommended_learning_focus") or []
    focus_bits = []
    for row in focus[:6]:
        if not isinstance(row, dict):
            continue
        focus_bits.append(str(row.get("label_ar" if is_ar else "label_en") or row.get("skill") or "").strip())
    focus_bits = [x for x in focus_bits if x]

    if is_ar:
        subject = f"تقرير مستوى العربية — {reference or 'مدرستي'}"
        lines = [
            "السلام عليكم،",
            "",
            "إليكم ملخص نتيجة تقييم مستوى العربية من مدرستي:",
            "",
            f"العنوان: {headline}",
        ]
        if summary:
            lines.extend(["", summary])
        if reference:
            lines.extend(["", f"رقم المرجع: {reference}", "احتفظوا بهذا الرقم عند التسجيل لحفظ النتيجة."])
        if focus_bits:
            lines.extend(["", "تركيز مقترح:", *[f"- {x}" for x in focus_bits]])
        lines.extend(
            [
                "",
                "احفظوا النتيجة عبر إنشاء حساب على:",
                "https://madrasti.online/auth?mode=register",
                "",
                "مع تحيات فريق مدرستي",
            ]
        )
    else:
        subject = f"Arabic level report — {reference or 'Madrasti'}"
        lines = [
            "Assalamu alaikum,",
            "",
            "Here is a short summary of your Madrasti Arabic placement assessment:",
            "",
            f"Headline: {headline}",
        ]
        if summary:
            lines.extend(["", summary])
        if reference:
            lines.extend(
                [
                    "",
                    f"Reference number: {reference}",
                    "Keep this code when you register so we can save the result to your account.",
                ]
            )
        if focus_bits:
            lines.extend(["", "Suggested focus:", *[f"- {x}" for x in focus_bits]])
        lines.extend(
            [
                "",
                "Save the result by creating an account at:",
                "https://madrasti.online/auth?mode=register",
                "",
                "Madrasti team",
            ]
        )
    return subject, "\n".join(lines)


def register_followup_routes(router: APIRouter) -> None:
    @router.post("/assessment/email-report")
    async def email_assessment_report(
        body: EmailReportBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        if not ss_access.module_enabled() or not ss_access.public_assessment_enabled():
            raise HTTPException(status_code=403, detail="Public placement assessment is disabled")

        email = _norm_email(body.email)
        sess = (
            await db.execute(
                select(PlacementSession).where(PlacementSession.session_token == body.session_token)
            )
        ).scalar_one_or_none()
        if sess is None:
            raise HTTPException(status_code=404, detail="Assessment session not found")
        ss_access.assert_assessment_owner(sess, user)
        if sess.status not in ("completed", "claimed"):
            raise HTTPException(status_code=409, detail="Assessment not completed yet")

        result = json.loads(sess.result_json or "{}")
        if not isinstance(result, dict):
            result = {}
        subject, text_body = _report_lines(result, lang=body.lang, reference=sess.reference_code)
        send_res = send_email(to=email, subject=subject, body=text_body)

        now = datetime.now(timezone.utc)
        existing = (
            await db.execute(
                select(SelfStudyAssessmentFollowUp).where(
                    SelfStudyAssessmentFollowUp.email == email,
                    SelfStudyAssessmentFollowUp.session_id == sess.id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            existing = SelfStudyAssessmentFollowUp(
                email=email,
                session_id=sess.id,
                reference_code=sess.reference_code,
                subject=sess.subject,
                lang=body.lang,
                source="email_report",
                status="new",
            )
            db.add(existing)
        else:
            existing.lang = body.lang
            existing.reference_code = sess.reference_code or existing.reference_code
            existing.source = "email_report"
            if existing.status == "unsubscribed":
                pass
            elif existing.status not in ("contacted", "converted"):
                existing.status = "new"
        existing.report_sent_at = now
        notes = {}
        if existing.notes_json:
            try:
                notes = json.loads(existing.notes_json)
            except json.JSONDecodeError:
                notes = {}
        notes["last_send"] = {
            "at": now.isoformat(),
            "channel": send_res.get("channel"),
            "ok": bool(send_res.get("ok")),
        }
        existing.notes_json = json.dumps(notes, ensure_ascii=False)
        await db.commit()

        return {
            "ok": True,
            "email": email,
            "reference_code": sess.reference_code,
            "report_sent": bool(send_res.get("ok")),
            "channel": send_res.get("channel"),
            "saved_to_followup": True,
        }

    @router.get("/admin/assessment-followups")
    async def list_assessment_followups(
        limit: int = 100,
        status: str | None = None,
        user=Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        lim = max(1, min(int(limit or 100), 500))
        q = select(SelfStudyAssessmentFollowUp).order_by(SelfStudyAssessmentFollowUp.id.desc()).limit(lim)
        if status:
            q = q.where(SelfStudyAssessmentFollowUp.status == status)
        rows = (await db.execute(q)).scalars().all()
        return {
            "items": [
                {
                    "id": r.id,
                    "email": r.email,
                    "reference_code": r.reference_code,
                    "subject": r.subject,
                    "lang": r.lang,
                    "source": r.source,
                    "status": r.status,
                    "session_id": r.session_id,
                    "report_sent_at": r.report_sent_at.isoformat() if r.report_sent_at else None,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ]
        }
