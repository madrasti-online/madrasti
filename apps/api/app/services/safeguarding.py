"""School + platform safeguarding workflow.

Reuses `safeguarding_cases`. Confidential access is officer-only — school staff
membership is not enough. Subscription gates must never block reporting.
"""

from __future__ import annotations

import json
import logging
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AppNotification,
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    PlatformSetting,
    SafeguardingAction,
    SafeguardingAttachment,
    SafeguardingAudit,
    SafeguardingCase,
    SafeguardingNote,
    SafeguardingOfficer,
    StudentProfile,
    TutorProfile,
    User,
)
from app.models.self_study import SelfStudyLearner
from app.services.email_catalog import send_template
from app.services.push import send_expo_push
from app.models.push_token import DevicePushToken

log = logging.getLogger("madrasti.safeguarding")

STATUSES = ("New", "Under Review", "Action Required", "Monitoring", "Escalated", "Closed")
SEVERITIES = ("Low", "Medium", "High", "Critical")
STATUS_ALIASES = {
    "Open": "New",
    "open": "New",
    "Under review": "Under Review",
    "under review": "Under Review",
}
SEVERITY_ALIASES = {"Normal": "Medium", "normal": "Medium"}

CATEGORIES: list[tuple[str, str, str]] = [
    ("child_safety", "Child safety concern", "قلق على سلامة الطفل"),
    ("bullying", "Bullying and cyberbullying", "التنمر والتنمر الإلكتروني"),
    ("physical_abuse", "Physical abuse", "إيذاء جسدي"),
    ("emotional_abuse", "Emotional abuse", "إيذاء نفسي"),
    ("sexual_abuse", "Sexual abuse or harassment", "اعتداء أو تحرش جنسي"),
    ("neglect", "Neglect", "إهمال"),
    ("inappropriate_adult", "Inappropriate teacher or tutor behaviour", "سلوك غير لائق من معلّم أو مدرّس"),
    ("inappropriate_comm", "Inappropriate communication", "تواصل غير لائق"),
    ("online_safety", "Online safety", "السلامة على الإنترنت"),
    ("exploitation", "Child exploitation or grooming", "استغلال أو استدراج طفل"),
    ("wellbeing", "Student wellbeing", "رفاه الطالب"),
    ("other", "Other safeguarding concerns", "مخاوف حماية أخرى"),
]
CATEGORY_CODES = {c[0] for c in CATEGORIES}
CATEGORY_LABELS = {c[0]: c[1] for c in CATEGORIES}

CONFIG_KEY = "safeguarding_config_json"
DEFAULT_CONFIG = {"ack_hours": 24, "escalate_hours": 72}

EMERGENCY_BY_COUNTRY = {
    "GB": {"number": "999", "label": "UK emergency services (999)"},
    "US": {"number": "911", "label": "US emergency services (911)"},
    "CA": {"number": "911", "label": "Canada emergency services (911)"},
    "AU": {"number": "000", "label": "Australia emergency services (000)"},
    "IE": {"number": "112", "label": "Ireland emergency services (112 or 999)"},
    "AE": {"number": "999", "label": "UAE emergency services (999)"},
    "SA": {"number": "911", "label": "Saudi Arabia emergency services (911)"},
    "QA": {"number": "999", "label": "Qatar emergency services (999)"},
    "KW": {"number": "112", "label": "Kuwait emergency services (112)"},
    "JO": {"number": "911", "label": "Jordan emergency services (911)"},
    "EG": {"number": "122", "label": "Egypt police (122)"},
    "DE": {"number": "112", "label": "Germany emergency services (112)"},
    "FR": {"number": "112", "label": "France emergency services (112)"},
    "NL": {"number": "112", "label": "Netherlands emergency services (112)"},
    "SE": {"number": "112", "label": "Sweden emergency services (112)"},
    "NO": {"number": "112", "label": "Norway emergency services (112)"},
}


def normalize_status(value: str | None) -> str:
    raw = (value or "New").strip()
    return STATUS_ALIASES.get(raw, raw)


def normalize_severity(value: str | None) -> str:
    raw = (value or "Medium").strip()
    return SEVERITY_ALIASES.get(raw, raw)


def emergency_for_country(code: str | None) -> dict[str, str]:
    cc = (code or "GB").upper()[:2]
    return EMERGENCY_BY_COUNTRY.get(cc) or {
        "number": "112",
        "label": "Local emergency services (use the number for your country)",
    }


def category_out() -> list[dict[str, str]]:
    return [{"code": c, "en": en, "ar": ar} for c, en, ar in CATEGORIES]


async def get_config(db: AsyncSession) -> dict[str, int]:
    row = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == CONFIG_KEY))).scalar_one_or_none()
    data = dict(DEFAULT_CONFIG)
    if row and row.value:
        try:
            parsed = json.loads(row.value)
            if isinstance(parsed, dict):
                for k in DEFAULT_CONFIG:
                    if k in parsed:
                        data[k] = int(parsed[k])
        except (json.JSONDecodeError, TypeError, ValueError):
            pass
    return data


async def save_config(db: AsyncSession, payload: dict[str, Any], actor_id: int | None) -> dict[str, int]:
    data = await get_config(db)
    for k in DEFAULT_CONFIG:
        if k in payload and payload[k] is not None:
            data[k] = max(1, min(720, int(payload[k])))
    row = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == CONFIG_KEY))).scalar_one_or_none()
    if row is None:
        row = PlatformSetting(key=CONFIG_KEY)
        db.add(row)
    row.value = json.dumps(data)
    await audit(db, None, None, actor_id, "config_update", "acknowledgement windows updated")
    await db.commit()
    return data


async def audit(
    db: AsyncSession,
    case_id: int | None,
    organisation_id: int | None,
    actor_user_id: int | None,
    action: str,
    detail: str | None = None,
) -> None:
    db.add(
        SafeguardingAudit(
            case_id=case_id,
            organisation_id=organisation_id,
            actor_user_id=actor_user_id,
            action=action[:64],
            detail=(detail or "")[:500] or None,
        )
    )


async def next_ref(db: AsyncSession) -> str:
    for _ in range(12):
        ref = f"SG-{secrets.randbelow(10_000_000):07d}"
        exists = (
            await db.execute(select(SafeguardingCase.id).where(SafeguardingCase.ref_code == ref))
        ).scalar_one_or_none()
        if exists is None:
            return ref
    raise HTTPException(status_code=500, detail="Could not allocate case reference")


async def reporter_role_for(db: AsyncSession, user: User | None) -> str:
    if user is None:
        return "public"
    if user.global_role == GlobalRole.platform_admin:
        return "platform"
    roles = set((await db.execute(select(Membership.role).where(Membership.user_id == user.id))).scalars().all())
    if MembershipRole.student in roles:
        return "student"
    if MembershipRole.parent in roles:
        return "parent"
    if MembershipRole.teacher in roles:
        return "teacher"
    if MembershipRole.school_admin in roles or MembershipRole.school_manager in roles:
        return "school_admin"
    if MembershipRole.assistant in roles:
        return "assistant"
    tp = (await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
    if tp:
        return "tutor"
    return "user"


async def school_org_id_for(db: AsyncSession, user: User) -> int | None:
    return (
        await db.execute(
            select(Membership.organisation_id).where(
                Membership.user_id == user.id,
                Membership.role.in_(
                    [
                        MembershipRole.school_admin,
                        MembershipRole.school_manager,
                        MembershipRole.teacher,
                        MembershipRole.accountant,
                        MembershipRole.assistant,
                        MembershipRole.parent,
                        MembershipRole.student,
                    ]
                ),
            )
        )
    ).scalars().first()


async def active_officers(
    db: AsyncSession, *, scope: str, organisation_id: int | None = None
) -> list[SafeguardingOfficer]:
    stmt = select(SafeguardingOfficer).where(
        SafeguardingOfficer.scope == scope,
        SafeguardingOfficer.is_active.is_(True),
        SafeguardingOfficer.confirmed.is_(True),
    )
    if scope == "school":
        stmt = stmt.where(SafeguardingOfficer.organisation_id == organisation_id)
    else:
        stmt = stmt.where(SafeguardingOfficer.organisation_id.is_(None))
    return list((await db.execute(stmt.order_by(SafeguardingOfficer.role.asc(), SafeguardingOfficer.id.asc()))).scalars().all())


async def school_has_dsl(db: AsyncSession, organisation_id: int) -> bool:
    """School safeguarding is ready when a linked DSL or deputy can open cases."""
    officers = await active_officers(db, scope="school", organisation_id=organisation_id)
    return any(o.role in ("dsl", "deputy") and o.user_id for o in officers)


async def is_officer(
    db: AsyncSession, user: User, *, organisation_id: int | None = None, platform: bool = False
) -> bool:
    if platform or organisation_id is None:
        plat = await active_officers(db, scope="platform")
        if any(o.user_id == user.id for o in plat):
            return True
    if organisation_id:
        school = await active_officers(db, scope="school", organisation_id=organisation_id)
        if any(o.user_id == user.id for o in school):
            return True
    return False


def _conflict(case: SafeguardingCase, user: User) -> bool:
    if case.involved_user_id and case.involved_user_id == user.id:
        return True
    if case.created_by_user_id == user.id and case.reporter_role in ("teacher", "tutor", "school_admin", "assistant"):
        # Reporters are not case managers; they may see confirmation only.
        return False
    return False


async def can_manage_case(db: AsyncSession, user: User, case: SafeguardingCase) -> bool:
    if _conflict(case, user):
        return False
    if case.jurisdiction == "platform" or case.status == "Escalated":
        return await is_officer(db, user, platform=True)
    if case.organisation_id:
        return await is_officer(db, user, organisation_id=case.organisation_id)
    return await is_officer(db, user, platform=True)


async def can_view_case(db: AsyncSession, user: User, case: SafeguardingCase) -> bool:
    if _conflict(case, user):
        return False
    if await can_manage_case(db, user, case):
        return True
    if case.reporter_user_id == user.id or case.created_by_user_id == user.id:
        return True
    return False


def reporter_view(c: SafeguardingCase) -> dict[str, Any]:
    """Safe payload for the person who submitted the report — no internal notes."""
    return {
        "id": c.id,
        "ref_code": c.ref_code,
        "status": normalize_status(c.status),
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "immediate_danger": bool(c.immediate_danger),
        "message": "Your report was received. Authorised safeguarding staff will review it.",
    }


async def _notify_users(
    db: AsyncSession,
    users: list[User],
    *,
    title: str,
    body: str,
    kind: str,
    email_values: dict[str, str] | None = None,
) -> None:
    seen: set[int] = set()
    for u in users:
        if not u or u.id in seen:
            continue
        seen.add(u.id)
        db.add(AppNotification(user_id=u.id, title=title, body=body[:500], kind=kind, read=False))
        tokens = (await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id == u.id))).scalars().all()
        if tokens:
            send_expo_push(tokens=list(tokens), title=title, body=body[:180], data={"kind": kind})
        if u.email and email_values is not None:
            send_template(
                "safeguarding_officer_alert",
                u.email,
                lang=u.preferred_language,
                name=u.full_name,
                **email_values,
            )


async def notify_officers_for_case(db: AsyncSession, case: SafeguardingCase, *, event: str) -> None:
    officers: list[SafeguardingOfficer] = []
    if case.jurisdiction == "platform" or case.status == "Escalated":
        officers = await active_officers(db, scope="platform")
    elif case.organisation_id:
        officers = await active_officers(db, scope="school", organisation_id=case.organisation_id)
        if not officers:
            officers = await active_officers(db, scope="platform")
    users: list[User] = []
    for o in officers:
        if o.user_id and o.user_id != case.involved_user_id:
            u = await db.get(User, o.user_id)
            if u and u.is_active:
                users.append(u)
    if case.assigned_officer_user_id and case.assigned_officer_user_id != case.involved_user_id:
        u = await db.get(User, case.assigned_officer_user_id)
        if u and u.is_active and u.id not in {x.id for x in users}:
            users.append(u)
    title = "Safeguarding case needs attention"
    body = f"Case {case.ref_code} — open Madrasti to review. This message does not include case details."
    if event == "critical":
        title = "Critical safeguarding case"
    elif event == "follow_up":
        title = "Safeguarding follow-up due"
    elif event == "unacked":
        title = "Safeguarding case unacknowledged"
    await _notify_users(
        db,
        users,
        title=title,
        body=body,
        kind="safeguarding",
        email_values={"ref_code": case.ref_code, "event": event},
    )


async def resolve_jurisdiction(
    db: AsyncSession,
    *,
    user: User | None,
    organisation_id: int | None,
    tutor_profile_id: int | None,
    involved_user_id: int | None,
    report_to_madrasti: bool,
    student_id: int | None,
) -> tuple[str, int | None]:
    if report_to_madrasti:
        return "platform", organisation_id
    if involved_user_id:
        involved = await db.get(User, involved_user_id)
        if involved:
            if involved.global_role == GlobalRole.platform_admin:
                return "platform", organisation_id
            inv_officers = []
            if organisation_id:
                inv_officers = await active_officers(db, scope="school", organisation_id=organisation_id)
            if any(o.user_id == involved_user_id for o in inv_officers):
                return "platform", organisation_id
            inv_roles = set(
                (
                    await db.execute(select(Membership.role).where(Membership.user_id == involved_user_id))
                ).scalars().all()
            )
            if MembershipRole.school_admin in inv_roles or MembershipRole.school_manager in inv_roles:
                return "platform", organisation_id
    role = await reporter_role_for(db, user)
    if role in ("tutor",) and not organisation_id:
        return "platform", None
    if user:
        learner = (
            await db.execute(select(SelfStudyLearner.id).where(SelfStudyLearner.user_id == user.id).limit(1))
        ).scalar_one_or_none()
        if learner and not organisation_id:
            return "platform", None
    if tutor_profile_id and not organisation_id:
        return "platform", None
    if organisation_id:
        if await school_has_dsl(db, organisation_id):
            return "school", organisation_id
        return "platform", organisation_id
    if student_id:
        sp = await db.get(StudentProfile, student_id)
        if sp and sp.organisation_id:
            if await school_has_dsl(db, sp.organisation_id):
                return "school", sp.organisation_id
            return "platform", sp.organisation_id
    return "platform", organisation_id


async def assign_default_officer(db: AsyncSession, case: SafeguardingCase) -> None:
    officers: list[SafeguardingOfficer] = []
    if case.jurisdiction == "platform":
        officers = await active_officers(db, scope="platform")
    elif case.organisation_id:
        officers = await active_officers(db, scope="school", organisation_id=case.organisation_id)
    for o in officers:
        if o.user_id and o.user_id != case.involved_user_id:
            case.assigned_officer_user_id = o.user_id
            return


async def create_report(
    db: AsyncSession,
    *,
    user: User | None,
    payload: dict[str, Any],
    source: str = "app",
) -> SafeguardingCase:
    category = (payload.get("category") or "other").strip()
    if category not in CATEGORY_CODES:
        # accept legacy/free-text labels used by older mobile forms
        lowered = category.lower()
        mapped = None
        for code, en, ar in CATEGORIES:
            if lowered in (en.lower(), ar, code):
                mapped = code
                break
        if "bully" in lowered:
            mapped = "bullying"
        elif "wellbeing" in lowered or "well-being" in lowered:
            mapped = "wellbeing"
        category = mapped or "other"
    summary = (payload.get("summary") or payload.get("details") or "").strip()
    if len(summary) < 2:
        raise HTTPException(status_code=400, detail="Describe what happened")
    student_id = payload.get("student_id")
    student_name = (payload.get("student_name") or payload.get("person_affected") or "").strip()
    org_id = payload.get("organisation_id")
    if student_id:
        sp = await db.get(StudentProfile, student_id)
        if sp:
            student_name = student_name or sp.full_name
            org_id = org_id or sp.organisation_id
    if not student_name:
        student_name = "Not specified"
    tutor_profile_id = payload.get("tutor_profile_id")
    involved_user_id = payload.get("involved_user_id")
    report_to_madrasti = bool(payload.get("report_to_madrasti") or payload.get("direct_to_madrasti"))
    immediate = bool(payload.get("immediate_danger"))
    if user:
        org_id = org_id or await school_org_id_for(db, user)
        if not tutor_profile_id:
            tp = (await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
            if tp:
                tutor_profile_id = tp
    jurisdiction, org_id = await resolve_jurisdiction(
        db,
        user=user,
        organisation_id=org_id,
        tutor_profile_id=tutor_profile_id,
        involved_user_id=involved_user_id,
        report_to_madrasti=report_to_madrasti,
        student_id=student_id,
    )
    severity = normalize_severity(payload.get("severity"))
    if immediate:
        severity = "Critical"
    if severity not in SEVERITIES:
        severity = "Medium"
    status = "New"
    incident_on = payload.get("incident_on") or payload.get("incident_date")
    if isinstance(incident_on, str) and incident_on:
        try:
            incident_on = date.fromisoformat(incident_on[:10])
        except ValueError:
            incident_on = None
    case = SafeguardingCase(
        organisation_id=org_id,
        ref_code=await next_ref(db),
        student_name=student_name[:200],
        category=category,
        summary=summary,
        reported_by=(payload.get("reported_by") or (user.full_name if user else payload.get("reporter_name")) or "Anonymous")[:200],
        severity=severity,
        status=status,
        created_by_user_id=user.id if user else None,
        jurisdiction=jurisdiction,
        student_id=student_id,
        involved_user_id=involved_user_id,
        involved_name=(payload.get("involved_name") or payload.get("person_involved") or "")[:200] or None,
        tutor_profile_id=tutor_profile_id,
        class_group_id=payload.get("class_group_id"),
        booking_id=payload.get("booking_id"),
        reporter_user_id=user.id if user else None,
        reporter_role=await reporter_role_for(db, user) if user else "public",
        reporter_contact=(payload.get("contact_method") or payload.get("reporter_email") or (user.email if user else None) or "")[:255] or None,
        immediate_danger=immediate,
        report_to_madrasti=report_to_madrasti,
        incident_on=incident_on,
        context_label=(payload.get("context_label") or source)[:255] or None,
    )
    db.add(case)
    await db.flush()
    await assign_default_officer(db, case)
    await audit(db, case.id, org_id, user.id if user else None, "created", f"source={source} jurisdiction={jurisdiction}")
    event = "critical" if immediate or severity == "Critical" else "new"
    await notify_officers_for_case(db, case, event=event)
    await db.commit()
    await db.refresh(case)
    return case


def case_public_meta(c: SafeguardingCase, *, school_name: str | None = None, include_summary: bool = True) -> dict[str, Any]:
    out = {
        "id": c.id,
        "ref_code": c.ref_code,
        "organisation_id": c.organisation_id,
        "school_name": school_name,
        "student_name": c.student_name,
        "student_id": c.student_id,
        "category": c.category,
        "category_label": CATEGORY_LABELS.get(c.category, c.category),
        "severity": normalize_severity(c.severity),
        "status": normalize_status(c.status),
        "jurisdiction": c.jurisdiction,
        "reported_by": c.reported_by,
        "reporter_role": c.reporter_role,
        "assigned_officer_user_id": c.assigned_officer_user_id,
        "immediate_danger": bool(c.immediate_danger),
        "report_to_madrasti": bool(c.report_to_madrasti),
        "involved_name": c.involved_name,
        "involved_user_id": c.involved_user_id,
        "context_label": c.context_label,
        "incident_on": c.incident_on.isoformat() if c.incident_on else None,
        "follow_up_on": c.follow_up_on.isoformat() if c.follow_up_on else None,
        "acknowledged_at": c.acknowledged_at.isoformat() if c.acknowledged_at else None,
        "escalated_at": c.escalated_at.isoformat() if c.escalated_at else None,
        "closure_reason": c.closure_reason,
        "reopen_reason": c.reopen_reason,
        "external_referral": c.external_referral,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
        "created_by_user_id": c.created_by_user_id,
    }
    if include_summary:
        out["summary"] = c.summary
    return out


async def list_visible_cases(
    db: AsyncSession,
    user: User,
    *,
    status: str | None = None,
    severity: str | None = None,
    category: str | None = None,
    organisation_id: int | None = None,
    assigned_to: int | None = None,
    jurisdiction: str | None = None,
) -> list[SafeguardingCase]:
    plat = await is_officer(db, user, platform=True)
    school_ids: list[int] = []
    if not plat:
        mem_orgs = set(
            (await db.execute(select(Membership.organisation_id).where(Membership.user_id == user.id))).scalars().all()
        )
        for oid in mem_orgs:
            if await is_officer(db, user, organisation_id=oid):
                school_ids.append(oid)
        if not school_ids:
            raise HTTPException(status_code=403, detail="Safeguarding officer access required")
    stmt = select(SafeguardingCase)
    if plat:
        if organisation_id:
            stmt = stmt.where(SafeguardingCase.organisation_id == organisation_id)
        if jurisdiction:
            stmt = stmt.where(SafeguardingCase.jurisdiction == jurisdiction)
        else:
            stmt = stmt.where(
                or_(
                    SafeguardingCase.jurisdiction == "platform",
                    SafeguardingCase.status == "Escalated",
                    SafeguardingCase.report_to_madrasti.is_(True),
                )
            )
    else:
        stmt = stmt.where(
            SafeguardingCase.organisation_id.in_(school_ids),
            SafeguardingCase.jurisdiction == "school",
        )
    if status:
        want = normalize_status(status)
        stmt = stmt.where(SafeguardingCase.status.in_([want, status]))
    if severity:
        want = normalize_severity(severity)
        stmt = stmt.where(SafeguardingCase.severity.in_([want, severity]))
    if category:
        stmt = stmt.where(SafeguardingCase.category == category)
    if assigned_to:
        stmt = stmt.where(SafeguardingCase.assigned_officer_user_id == assigned_to)
    rows = list((await db.execute(stmt.order_by(SafeguardingCase.created_at.desc()).limit(400))).scalars().all())
    return [c for c in rows if not _conflict(c, user)]


async def stats_for(db: AsyncSession, user: User) -> dict[str, Any]:
    cases = await list_visible_cases(db, user)
    by_status: dict[str, int] = {}
    by_sev: dict[str, int] = {}
    by_cat: dict[str, int] = {}
    for c in cases:
        st = normalize_status(c.status)
        sv = normalize_severity(c.severity)
        by_status[st] = by_status.get(st, 0) + 1
        by_sev[sv] = by_sev.get(sv, 0) + 1
        by_cat[c.category] = by_cat.get(c.category, 0) + 1
    return {
        "total": len(cases),
        "open": sum(v for k, v in by_status.items() if k != "Closed"),
        "by_status": by_status,
        "by_severity": by_sev,
        "by_category": by_cat,
    }


async def require_manage(db: AsyncSession, user: User, case: SafeguardingCase) -> None:
    if not await can_manage_case(db, user, case):
        raise HTTPException(status_code=403, detail="Not authorised for this case")


async def require_view(db: AsyncSession, user: User, case: SafeguardingCase) -> str:
    """Return 'officer' or 'reporter'."""
    if await can_manage_case(db, user, case):
        return "officer"
    if case.reporter_user_id == user.id or case.created_by_user_id == user.id:
        return "reporter"
    raise HTTPException(status_code=403, detail="Not authorised for this case")


async def escalate_case(db: AsyncSession, user: User, case: SafeguardingCase, reason: str) -> SafeguardingCase:
    await require_manage(db, user, case)
    case.jurisdiction = "platform"
    case.status = "Escalated"
    case.escalated_at = datetime.now(timezone.utc)
    await assign_default_officer(db, case)
    db.add(
        SafeguardingAction(
            case_id=case.id,
            author_user_id=user.id,
            action_type="escalated",
            body=reason.strip() or "Escalated to Madrasti",
        )
    )
    await audit(db, case.id, case.organisation_id, user.id, "escalated", None)
    await notify_officers_for_case(db, case, event="escalated")
    await db.commit()
    await db.refresh(case)
    return case


async def scan_unacked(db: AsyncSession) -> int:
    cfg = await get_config(db)
    cutoff = datetime.now(timezone.utc) - timedelta(hours=cfg["ack_hours"])
    rows = (
        await db.execute(
            select(SafeguardingCase).where(
                SafeguardingCase.status.in_(["New", "Open"]),
                SafeguardingCase.acknowledged_at.is_(None),
                SafeguardingCase.created_at < cutoff,
            )
        )
    ).scalars().all()
    n = 0
    for c in rows:
        deputies_needed = True
        if c.jurisdiction == "school" and c.organisation_id:
            officers = await active_officers(db, scope="school", organisation_id=c.organisation_id)
            deputies = [o for o in officers if o.role == "deputy" and o.user_id]
            if deputies:
                c.assigned_officer_user_id = deputies[0].user_id
                deputies_needed = False
        if deputies_needed:
            c.jurisdiction = "platform"
            c.status = "Escalated"
            c.escalated_at = datetime.now(timezone.utc)
            await assign_default_officer(db, c)
        await notify_officers_for_case(db, c, event="unacked")
        n += 1
    due = (
        await db.execute(
            select(SafeguardingCase).where(
                SafeguardingCase.follow_up_on.is_not(None),
                SafeguardingCase.follow_up_on <= date.today(),
                SafeguardingCase.status != "Closed",
            )
        )
    ).scalars().all()
    for c in due:
        await notify_officers_for_case(db, c, event="follow_up")
        n += 1
    await db.commit()
    return n


def officer_out(o: SafeguardingOfficer) -> dict[str, Any]:
    return {
        "id": o.id,
        "scope": o.scope,
        "organisation_id": o.organisation_id,
        "user_id": o.user_id,
        "role": o.role,
        "full_name": o.full_name,
        "position": o.position,
        "email": o.email,
        "phone": o.phone,
        "confirmed": bool(o.confirmed),
        "is_active": bool(o.is_active),
        "updated_at": o.updated_at.isoformat() if o.updated_at else None,
    }
