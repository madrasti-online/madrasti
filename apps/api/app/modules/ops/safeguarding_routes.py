"""Safeguarding API — mounted on the existing ops module (`/modules/ops/safeguarding*`)."""

from __future__ import annotations

import hashlib
import time
from collections import defaultdict
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.deps import get_current_user, get_current_user_optional
from app.db.session import get_db
from app.models import (
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    SafeguardingAction,
    SafeguardingAttachment,
    SafeguardingAudit,
    SafeguardingCase,
    SafeguardingNote,
    SafeguardingOfficer,
    User,
)
from app.services import safeguarding as sg

router = APIRouter()
ATTACH_ROOT = Path(__file__).resolve().parents[3] / "var" / "safeguarding_attachments"
ATTACH_LIMIT = 10 * 1024 * 1024
_ALLOWED_ATT = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "text/plain",
}
_public_hits: dict[str, list[float]] = defaultdict(list)


def _rate_public(ip: str) -> None:
    now = time.time()
    bucket = [t for t in _public_hits[ip] if now - t < 3600]
    if len(bucket) >= 8:
        raise HTTPException(status_code=429, detail="Too many reports from this network. Try later or email safeguarding@madrasti.online.")
    bucket.append(now)
    _public_hits[ip] = bucket


class ReportBody(BaseModel):
    category: str = "other"
    summary: str = Field(min_length=2, max_length=8000)
    student_name: str | None = Field(default=None, max_length=200)
    person_affected: str | None = Field(default=None, max_length=200)
    person_involved: str | None = Field(default=None, max_length=200)
    involved_name: str | None = None
    student_id: int | None = None
    involved_user_id: int | None = None
    organisation_id: int | None = None
    tutor_profile_id: int | None = None
    class_group_id: int | None = None
    booking_id: int | None = None
    incident_date: str | None = None
    incident_on: str | None = None
    immediate_danger: bool = False
    report_to_madrasti: bool = False
    direct_to_madrasti: bool = False
    contact_method: str | None = Field(default=None, max_length=255)
    reporter_email: str | None = Field(default=None, max_length=255)
    reporter_name: str | None = Field(default=None, max_length=200)
    reported_by: str | None = None
    context_label: str | None = None
    severity: str | None = None
    website: str | None = None  # honeypot


class OfficerBody(BaseModel):
    role: str = "dsl"
    user_id: int | None = None
    link_current_user: bool = False
    full_name: str = Field(min_length=2, max_length=200)
    position: str | None = Field(default=None, max_length=120)
    email: str = Field(min_length=3, max_length=255)
    phone: str | None = Field(default=None, max_length=64)
    confirmed: bool = False
    is_active: bool = True


class CasePatch(BaseModel):
    status: str | None = None
    severity: str | None = None
    assigned_officer_user_id: int | None = None
    follow_up_on: str | None = None
    closure_reason: str | None = None
    reopen_reason: str | None = None
    external_referral: str | None = None
    category: str | None = None


class NoteBody(BaseModel):
    body: str = Field(min_length=2, max_length=8000)


class ActionBody(BaseModel):
    body: str = Field(min_length=2, max_length=8000)
    action_type: str = "action"
    follow_up_on: str | None = None


class EscalateBody(BaseModel):
    reason: str = Field(min_length=2, max_length=2000)


class RestrictBody(BaseModel):
    user_id: int
    is_active: bool
    reason: str = Field(min_length=2, max_length=2000)


class ConfigBody(BaseModel):
    ack_hours: int | None = None
    escalate_hours: int | None = None


async def _school_admin_org(db: AsyncSession, user: User) -> int:
    for m in user.memberships or []:
        if m.role in (MembershipRole.school_admin, MembershipRole.school_manager):
            org = await db.get(Organisation, m.organisation_id)
            if org is not None:
                from app.services.school_modules import require_school_feature

                await require_school_feature(db, org, "safeguarding")
            return m.organisation_id
    raise HTTPException(status_code=403, detail="School administrator only")


async def _load_case(db: AsyncSession, case_id: int) -> SafeguardingCase:
    c = await db.get(SafeguardingCase, case_id)
    if not c:
        raise HTTPException(status_code=404, detail="Case not found")
    return c


def _confirm(c: SafeguardingCase, country: str | None) -> dict:
    em = sg.emergency_for_country(country)
    return {
        **sg.reporter_view(c),
        "emergency": em,
        "emergency_notice": (
            "If someone is in immediate danger, contact emergency services now. "
            f"{em['label']}. Submitting this report does not replace calling emergency services. "
            "Madrasti does not provide 24-hour emergency response."
        ),
    }


@router.get("/safeguarding/meta")
async def safeguarding_meta(
    db: AsyncSession = Depends(get_db),
    user: User | None = Depends(get_current_user_optional),
) -> dict:
    country = (user.country_code if user else None) or "GB"
    org_id = None
    ready = True
    can_manage = False
    if user:
        org_id = await sg.school_org_id_for(db, user)
        if org_id:
            ready = await sg.school_has_dsl(db, org_id)
        can_manage = await sg.is_officer(db, user, organisation_id=org_id, platform=True) or (
            bool(org_id) and await sg.is_officer(db, user, organisation_id=org_id)
        )
    return {
        "categories": sg.category_out(),
        "statuses": list(sg.STATUSES),
        "severities": list(sg.SEVERITIES),
        "emergency": sg.emergency_for_country(country),
        "school_safeguarding_ready": ready,
        "can_manage_cases": can_manage,
        "is_platform_officer": bool(user) and await sg.is_officer(db, user, platform=True),
        "free_core": True,
    }


@router.get("/safeguarding")
async def safeguarding_list(
    status: str | None = None,
    severity: str | None = None,
    category: str | None = None,
    organisation_id: int | None = None,
    assigned_to: int | None = None,
    jurisdiction: str | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[dict]:
    if user.global_role != GlobalRole.platform_admin:
        org_id = await sg.school_org_id_for(db, user)
        if org_id:
            org = await db.get(Organisation, org_id)
            if org is not None:
                from app.services.school_modules import school_module_open

                staff = any(
                    m.organisation_id == org_id and m.role in (
                        MembershipRole.school_admin,
                        MembershipRole.school_manager,
                        MembershipRole.teacher,
                        MembershipRole.accountant,
                        MembershipRole.assistant,
                    )
                    for m in (user.memberships or [])
                )
                if staff and not await school_module_open(db, org, "safeguarding"):
                    raise HTTPException(status_code=403, detail="Safeguarding module subscription required")
    rows = await sg.list_visible_cases(
        db,
        user,
        status=status,
        severity=severity,
        category=category,
        organisation_id=organisation_id,
        assigned_to=assigned_to,
        jurisdiction=jurisdiction,
    )
    out = []
    for c in rows:
        org = await db.get(Organisation, c.organisation_id) if c.organisation_id else None
        out.append(sg.case_public_meta(c, school_name=org.name if org else "Platform"))
    await sg.audit(db, None, None, user.id, "list", f"n={len(out)}")
    await db.commit()
    return out


@router.get("/safeguarding/stats")
async def safeguarding_stats(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    return await sg.stats_for(db, user)


@router.get("/safeguarding/mine")
async def safeguarding_mine(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[dict]:
    rows = (
        await db.execute(
            select(SafeguardingCase)
            .where(
                (SafeguardingCase.reporter_user_id == user.id) | (SafeguardingCase.created_by_user_id == user.id)
            )
            .order_by(SafeguardingCase.created_at.desc())
            .limit(50)
        )
    ).scalars().all()
    return [sg.reporter_view(c) for c in rows]


@router.post("/safeguarding/report", status_code=201)
async def safeguarding_report(
    payload: ReportBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if payload.website:
        return {"ref_code": "SG-RECEIVED", "id": 0, "status": "New", "message": "Received"}
    case = await sg.create_report(db, user=user, payload=payload.model_dump(), source="authenticated")
    return _confirm(case, user.country_code)


@router.post("/safeguarding/public-report", status_code=201)
async def safeguarding_public_report(
    payload: ReportBody,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict:
    ip = request.client.host if request.client else "unknown"
    _rate_public(hashlib.sha256(ip.encode()).hexdigest()[:16])
    if payload.website:
        return {"ref_code": "SG-RECEIVED", "id": 0, "status": "New", "message": "Received"}
    case = await sg.create_report(db, user=None, payload=payload.model_dump(), source="public")
    return _confirm(case, None)


@router.post("/safeguarding", status_code=201)
async def safeguarding_create(
    payload: ReportBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    """Officer manual case, or authenticated report (legacy POST)."""
    org_id = await sg.school_org_id_for(db, user)
    officer = await sg.is_officer(db, user, organisation_id=org_id, platform=True) or (
        bool(org_id) and await sg.is_officer(db, user, organisation_id=org_id)
    )
    data = payload.model_dump()
    if not officer:
        case = await sg.create_report(db, user=user, payload=data, source="legacy_create")
        return _confirm(case, user.country_code)
    case = await sg.create_report(db, user=user, payload=data, source="officer_manual")
    org = await db.get(Organisation, case.organisation_id) if case.organisation_id else None
    return sg.case_public_meta(case, school_name=org.name if org else "Platform")


@router.get("/safeguarding/{case_id}")
async def safeguarding_get(
    case_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    role = await sg.require_view(db, user, c)
    if role != "reporter" and user.global_role != GlobalRole.platform_admin and c.organisation_id:
        org = await db.get(Organisation, c.organisation_id)
        staff = any(
            m.organisation_id == c.organisation_id
            and m.role
            in (
                MembershipRole.school_admin,
                MembershipRole.school_manager,
                MembershipRole.teacher,
                MembershipRole.accountant,
                MembershipRole.assistant,
            )
            for m in (user.memberships or [])
        )
        if org is not None and staff:
            from app.services.school_modules import school_module_open

            if not await school_module_open(db, org, "safeguarding"):
                raise HTTPException(status_code=403, detail="Safeguarding module subscription required")
    await sg.audit(db, c.id, c.organisation_id, user.id, "view", role)
    await db.commit()
    if role == "reporter":
        return sg.reporter_view(c)
    org = await db.get(Organisation, c.organisation_id) if c.organisation_id else None
    notes = (
        await db.execute(select(SafeguardingNote).where(SafeguardingNote.case_id == c.id).order_by(SafeguardingNote.created_at.asc()))
    ).scalars().all()
    actions = (
        await db.execute(
            select(SafeguardingAction).where(SafeguardingAction.case_id == c.id).order_by(SafeguardingAction.created_at.asc())
        )
    ).scalars().all()
    atts = (
        await db.execute(
            select(SafeguardingAttachment).where(SafeguardingAttachment.case_id == c.id).order_by(SafeguardingAttachment.id.asc())
        )
    ).scalars().all()
    history = (
        await db.execute(
            select(SafeguardingAudit)
            .where(SafeguardingAudit.case_id == c.id)
            .order_by(SafeguardingAudit.created_at.asc())
            .limit(200)
        )
    ).scalars().all()
    out = sg.case_public_meta(c, school_name=org.name if org else "Platform")
    out["notes"] = [
        {"id": n.id, "body": n.body, "author_user_id": n.author_user_id, "created_at": n.created_at.isoformat() if n.created_at else None}
        for n in notes
    ]
    out["actions"] = [
        {
            "id": a.id,
            "action_type": a.action_type,
            "body": a.body,
            "follow_up_on": a.follow_up_on.isoformat() if a.follow_up_on else None,
            "author_user_id": a.author_user_id,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in actions
    ]
    out["attachments"] = [
        {"id": a.id, "filename": a.filename, "content_type": a.content_type, "size_bytes": a.size_bytes}
        for a in atts
    ]
    out["history"] = [
        {
            "id": h.id,
            "action": h.action,
            "detail": h.detail,
            "actor_user_id": h.actor_user_id,
            "created_at": h.created_at.isoformat() if h.created_at else None,
        }
        for h in history
    ]
    if not c.acknowledged_at and role == "officer":
        from datetime import datetime, timezone

        c.acknowledged_at = datetime.now(timezone.utc)
        if sg.normalize_status(c.status) == "New":
            c.status = "Under Review"
        await db.commit()
        await db.refresh(c)
        out["status"] = sg.normalize_status(c.status)
        out["acknowledged_at"] = c.acknowledged_at.isoformat()
    return out


@router.patch("/safeguarding/{case_id}")
async def safeguarding_patch(
    case_id: int,
    payload: CasePatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"]:
        st = sg.normalize_status(data["status"])
        if st not in sg.STATUSES:
            raise HTTPException(status_code=400, detail="Invalid status")
        if st == "Closed" and not (data.get("closure_reason") or c.closure_reason):
            raise HTTPException(status_code=400, detail="A closure reason is required")
        if sg.normalize_status(c.status) == "Closed" and st != "Closed" and not (data.get("reopen_reason") or c.reopen_reason):
            raise HTTPException(status_code=400, detail="A reopen reason is required")
        c.status = st
    if "severity" in data and data["severity"]:
        sev = sg.normalize_severity(data["severity"])
        if sev not in sg.SEVERITIES:
            raise HTTPException(status_code=400, detail="Invalid severity")
        if c.immediate_danger and sev != "Critical":
            raise HTTPException(status_code=400, detail="Emergency reports stay Critical until a human reviews them in notes")
        c.severity = sev
    if "assigned_officer_user_id" in data:
        c.assigned_officer_user_id = data["assigned_officer_user_id"]
    if "follow_up_on" in data:
        from datetime import date

        raw = data["follow_up_on"]
        c.follow_up_on = date.fromisoformat(raw[:10]) if raw else None
    if data.get("closure_reason"):
        c.closure_reason = data["closure_reason"]
    if data.get("reopen_reason"):
        c.reopen_reason = data["reopen_reason"]
    if "external_referral" in data:
        c.external_referral = data["external_referral"]
    if data.get("category"):
        c.category = data["category"]
    await sg.audit(db, c.id, c.organisation_id, user.id, "updated", ",".join(data.keys()))
    await db.commit()
    await db.refresh(c)
    org = await db.get(Organisation, c.organisation_id) if c.organisation_id else None
    return sg.case_public_meta(c, school_name=org.name if org else "Platform")


@router.post("/safeguarding/{case_id}/notes", status_code=201)
async def add_note(
    case_id: int,
    payload: NoteBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    n = SafeguardingNote(case_id=c.id, author_user_id=user.id, body=payload.body.strip())
    db.add(n)
    await sg.audit(db, c.id, c.organisation_id, user.id, "note", None)
    await db.commit()
    await db.refresh(n)
    return {"id": n.id, "created_at": n.created_at.isoformat() if n.created_at else None}


@router.post("/safeguarding/{case_id}/actions", status_code=201)
async def add_action(
    case_id: int,
    payload: ActionBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    from datetime import date

    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    follow = date.fromisoformat(payload.follow_up_on[:10]) if payload.follow_up_on else None
    a = SafeguardingAction(
        case_id=c.id,
        author_user_id=user.id,
        action_type=payload.action_type[:64],
        body=payload.body.strip(),
        follow_up_on=follow,
    )
    db.add(a)
    if follow:
        c.follow_up_on = follow
        if sg.normalize_status(c.status) not in ("Closed", "Escalated"):
            c.status = "Monitoring"
    await sg.audit(db, c.id, c.organisation_id, user.id, "action", payload.action_type)
    await db.commit()
    await db.refresh(a)
    return {"id": a.id}


@router.post("/safeguarding/{case_id}/escalate")
async def escalate(
    case_id: int,
    payload: EscalateBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    c = await sg.escalate_case(db, user, c, payload.reason)
    return sg.case_public_meta(c)


@router.post("/safeguarding/{case_id}/attachments", status_code=201)
async def upload_attachment(
    case_id: int,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    raw = await file.read()
    if len(raw) > ATTACH_LIMIT:
        raise HTTPException(status_code=400, detail="File too large (10 MB max)")
    ctype = (file.content_type or "application/octet-stream").split(";")[0].strip().lower()
    if ctype not in _ALLOWED_ATT:
        raise HTTPException(status_code=400, detail="File type not allowed")
    key = uuid4().hex
    ATTACH_ROOT.mkdir(parents=True, exist_ok=True)
    path = ATTACH_ROOT / key
    path.write_bytes(raw)
    row = SafeguardingAttachment(
        case_id=c.id,
        filename=(file.filename or "evidence")[:255],
        storage_key=key,
        content_type=ctype,
        size_bytes=len(raw),
        uploaded_by_user_id=user.id,
    )
    db.add(row)
    await sg.audit(db, c.id, c.organisation_id, user.id, "attachment", ctype)
    await db.commit()
    await db.refresh(row)
    return {"id": row.id, "filename": row.filename}


@router.get("/safeguarding/{case_id}/attachments/{att_id}")
async def download_attachment(
    case_id: int,
    att_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FileResponse:
    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    att = await db.get(SafeguardingAttachment, att_id)
    if not att or att.case_id != c.id:
        raise HTTPException(status_code=404, detail="Attachment not found")
    path = ATTACH_ROOT / att.storage_key
    if not path.exists():
        raise HTTPException(status_code=404, detail="File missing")
    await sg.audit(db, c.id, c.organisation_id, user.id, "attachment_download", None)
    await db.commit()
    return FileResponse(path, filename=att.filename, media_type=att.content_type)


@router.post("/safeguarding/{case_id}/restrict-user")
async def restrict_user(
    case_id: int,
    payload: RestrictBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    c = await _load_case(db, case_id)
    await sg.require_manage(db, user, c)
    if not await sg.is_officer(db, user, platform=True):
        raise HTTPException(status_code=403, detail="Only Madrasti safeguarding officers can restrict accounts")
    target = await db.get(User, payload.user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    target.is_active = payload.is_active
    db.add(
        SafeguardingAction(
            case_id=c.id,
            author_user_id=user.id,
            action_type="account_restrict" if not payload.is_active else "account_restore",
            body=payload.reason.strip(),
        )
    )
    await sg.audit(db, c.id, c.organisation_id, user.id, "restrict_user", f"user={target.id} active={payload.is_active}")
    await db.commit()
    return {"ok": True, "user_id": target.id, "is_active": target.is_active}


@router.get("/safeguarding/officers")
async def list_officers(
    organisation_id: int | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[dict]:
    if user.global_role == GlobalRole.platform_admin or await sg.is_officer(db, user, platform=True):
        if organisation_id:
            rows = await sg.active_officers(db, scope="school", organisation_id=organisation_id)
            extra = (
                await db.execute(
                    select(SafeguardingOfficer).where(SafeguardingOfficer.organisation_id == organisation_id)
                )
            ).scalars().all()
            by_id = {o.id: o for o in extra}
            return [sg.officer_out(o) for o in by_id.values()]
        rows = (await db.execute(select(SafeguardingOfficer).where(SafeguardingOfficer.scope == "platform"))).scalars().all()
        return [sg.officer_out(o) for o in rows]
    org_id = await _school_admin_org(db, user)
    rows = (await db.execute(select(SafeguardingOfficer).where(SafeguardingOfficer.organisation_id == org_id))).scalars().all()
    return [sg.officer_out(o) for o in rows]


@router.post("/safeguarding/officers", status_code=201)
async def upsert_officer(
    payload: OfficerBody,
    organisation_id: int | None = Query(default=None),
    scope: str = Query(default="school"),
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if payload.role not in ("dsl", "deputy"):
        raise HTTPException(status_code=400, detail="role must be dsl or deputy")
    if scope == "platform":
        if user.global_role != GlobalRole.platform_admin and not await sg.is_officer(db, user, platform=True):
            raise HTTPException(status_code=403, detail="Platform admin or officer only")
        org_id = None
        scope = "platform"
    else:
        org_id = organisation_id or await _school_admin_org(db, user)
        if user.global_role != GlobalRole.platform_admin:
            own = await _school_admin_org(db, user)
            if own != org_id:
                raise HTTPException(status_code=403, detail="Not your school")
        scope = "school"
    linked_user_id = payload.user_id
    if payload.link_current_user:
        linked_user_id = user.id
    if not linked_user_id:
        match = (
            await db.execute(select(User.id).where(User.email == payload.email.strip()))
        ).scalar_one_or_none()
        linked_user_id = match
    if payload.role == "dsl" and payload.is_active:
        existing = (
            await db.execute(
                select(SafeguardingOfficer).where(
                    SafeguardingOfficer.scope == scope,
                    SafeguardingOfficer.organisation_id == org_id if org_id else SafeguardingOfficer.organisation_id.is_(None),
                    SafeguardingOfficer.role == "dsl",
                    SafeguardingOfficer.is_active.is_(True),
                )
            )
        ).scalars().all()
        for o in existing:
            o.is_active = False
    row = SafeguardingOfficer(
        scope=scope,
        organisation_id=org_id,
        user_id=linked_user_id,
        role=payload.role,
        full_name=payload.full_name.strip(),
        position=(payload.position or "").strip() or None,
        email=payload.email.strip(),
        phone=(payload.phone or "").strip() or None,
        confirmed=bool(payload.confirmed),
        is_active=bool(payload.is_active),
        updated_by_user_id=user.id,
    )
    db.add(row)
    await sg.audit(db, None, org_id, user.id, "officer_upsert", f"{scope}:{payload.role}:{payload.email}")
    await db.commit()
    await db.refresh(row)
    return sg.officer_out(row)


@router.patch("/safeguarding/officers/{officer_id}")
async def patch_officer(
    officer_id: int,
    payload: OfficerBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    row = await db.get(SafeguardingOfficer, officer_id)
    if not row:
        raise HTTPException(status_code=404, detail="Officer not found")
    if row.scope == "platform":
        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Platform admin only")
    else:
        org_id = await _school_admin_org(db, user) if user.global_role != GlobalRole.platform_admin else row.organisation_id
        if user.global_role != GlobalRole.platform_admin and org_id != row.organisation_id:
            raise HTTPException(status_code=403, detail="Not your school")
    row.user_id = payload.user_id
    row.full_name = payload.full_name.strip()
    row.position = (payload.position or "").strip() or None
    row.email = payload.email.strip()
    row.phone = (payload.phone or "").strip() or None
    row.confirmed = bool(payload.confirmed)
    row.is_active = bool(payload.is_active)
    row.role = payload.role if payload.role in ("dsl", "deputy") else row.role
    row.updated_by_user_id = user.id
    await sg.audit(db, None, row.organisation_id, user.id, "officer_update", str(row.id))
    await db.commit()
    await db.refresh(row)
    return sg.officer_out(row)


@router.get("/safeguarding/config")
async def get_sg_config(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if user.global_role != GlobalRole.platform_admin and not await sg.is_officer(db, user, platform=True):
        raise HTTPException(status_code=403, detail="Platform safeguarding only")
    return await sg.get_config(db)


@router.put("/safeguarding/config")
async def put_sg_config(
    payload: ConfigBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")
    return await sg.save_config(db, payload.model_dump(exclude_unset=True), user.id)


@router.post("/safeguarding/jobs/remind")
async def run_reminders(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    if user.global_role != GlobalRole.platform_admin and not await sg.is_officer(db, user, platform=True):
        raise HTTPException(status_code=403, detail="Platform safeguarding only")
    n = await sg.scan_unacked(db)
    return {"processed": n}
