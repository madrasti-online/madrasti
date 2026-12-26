"""Role dashboards: admin / school / parent / tutor — real DB-backed ops."""

from __future__ import annotations

import json
import re
import secrets
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Body, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.management_access import management_open, require_management, school_approval_status
from app.core.security import hash_password
from app.db.session import get_db
from app.models import (
    AppNotification,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    DirectMessage,
    Enrollment,
    FeeInvoice,
    SchoolExpense,
    GlobalRole,
    HomeworkAssignment,
    HomeworkSubmission,
    LiveClassSession,
    MarketingCampaign,
    MarketplaceOrder,
    MarketplaceProduct,
    Membership,
    MembershipRole,
    Organisation,
    DevicePushToken,
    ParentMeeting,
    ProgressEntry,
    RiskFlag,
    SafeguardingCase,
    SchoolEnrolRequest,
    SchoolSubscription,
    SubscriptionPackage,
    SchoolStaffProfile,
    StudentProfile,
    TeacherInvite,
    TeachingCatalogOption,
    TutorBooking,
    TutorOffering,
    TutorProfile,
    User,
)
from app.services.account_photo import account_photo
from app.services.school_location import (
    apply_company_details,
    clean_coordinate,
    clean_postcode,
    details_dict,
    school_company,
    school_is_trusted,
    school_postcode,
)
from app.services.email_catalog import send_template
from app.services.push import send_expo_push
from . import account_documents, payment_details, safeguarding_routes


async def _push_user(db: AsyncSession, user_id: int | None, *, title: str, body: str, kind: str) -> None:
    if not user_id:
        return
    tokens = (
        await db.execute(select(DevicePushToken.token).where(DevicePushToken.user_id == user_id))
    ).scalars().all()
    if tokens:
        send_expo_push(tokens=list(tokens), title=title, body=body, data={"kind": kind})
from app.modules.registry import ModuleSpec, register_module

_UPLOAD_ROOT = Path(__file__).resolve().parents[3] / "uploads"
_STAFF_ROLES = (
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.accountant,
    MembershipRole.assistant,
)
_DEFAULT_ASSISTANT_TASKS = ["attendance", "homework_check"]
_JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_MEDIA_KINDS = frozenset({"logo", "cover", "gallery"})
_DOC_KINDS = frozenset({"reg", "charity", "other", "doc", "id", "dbs", "cert", "security"})
_IMAGE_EXTS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".heic",
    ".heif",
    ".bmp",
    ".tif",
    ".tiff",
}
_DOC_FILE_EXTS = {".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".xls", ".xlsx"}
_DOC_EXTS = _IMAGE_EXTS | _DOC_FILE_EXTS
_MAX_INCOMING_IMAGE = 25 * 1024 * 1024
_MAX_INCOMING_DOC = 25 * 1024 * 1024
_PACKAGE_ALIASES = {
    "starter": "Starter",
    "growth": "Growth",
    "scale": "Scale",
    "custom": "Custom",
    "free": "Free",
}

# Options you can attach to a subscription package (toggles + seats are separate fields)
PACKAGE_OPTION_CATALOG: list[dict[str, str]] = [
    {"code": "public_listing", "label": "Public directory listing", "group": "Listing"},
    {"code": "featured_listing", "label": "Featured in directory", "group": "Listing"},
    {"code": "verified_badge", "label": "Verified badge eligible", "group": "Listing"},
    {"code": "school_app", "label": "School app / dashboard", "group": "App"},
    {"code": "parent_app", "label": "Parent access", "group": "App"},
    {"code": "messaging", "label": "Messaging", "group": "App"},
    {"code": "fees", "label": "Fees & invoices", "group": "App"},
    {"code": "attendance", "label": "Attendance", "group": "App"},
    {"code": "online_classes", "label": "Online classes (LiveKit)", "group": "App"},
    {"code": "announcements", "label": "Announcements", "group": "App"},
    {"code": "safeguarding", "label": "Safeguarding cases (always included, not billable)", "group": "App"},
    {"code": "marketing", "label": "Marketing campaigns", "group": "App"},
    {"code": "join_qr", "label": "Join QR / code", "group": "App"},
    {"code": "custom_theme", "label": "Custom school theme", "group": "Branding"},
    {"code": "hr_finance", "label": "HR & Finance module", "group": "App"},
    {"code": "interactive_learning", "label": "Interactive Learning (/study)", "group": "App"},
]


def _package_options_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x) for x in data if str(x).strip()]
    except json.JSONDecodeError:
        return [x.strip() for x in raw.split(",") if x.strip()]
    return []


def _shrink_upload_image(
    content: bytes,
    *,
    filename: str | None = None,
    mime: str | None = None,
    role: str = "photo",
) -> tuple[bytes, str]:
    """Accept any decodable image and store a small JPEG. Raises HTTPException on failure."""
    from app.modules.study.image_optimize import ingest_user_image

    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(content) > _MAX_INCOMING_IMAGE:
        raise HTTPException(status_code=413, detail="Image too large (max 25MB before compression)")
    try:
        opt = ingest_user_image(content, role=role, source_mime=mime)  # type: ignore[arg-type]
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Could not read this image. Try another photo from your gallery.",
        ) from None
    if opt.mime_type not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=415, detail="Choose a raster photo, not an SVG")
    return opt.data, opt.ext


def _normalize_media_upload(
    content: bytes,
    *,
    filename: str | None,
    mime: str | None,
    force_image: bool,
    image_role: str = "photo",
) -> tuple[bytes, str]:
    """Images → resized JPEG; docs → stored as-is (PDF/Word/Excel/…)."""
    from app.modules.study.image_optimize import looks_like_image

    if not content:
        raise HTTPException(status_code=400, detail="Empty file")
    raw_name = filename or "upload.bin"
    ext = Path(raw_name).suffix.lower()
    as_image = force_image or looks_like_image(content, filename=raw_name, mime=mime)
    if as_image and (force_image or ext in _IMAGE_EXTS or not ext or looks_like_image(content)):
        return _shrink_upload_image(content, filename=raw_name, mime=mime, role=image_role)
    if ext not in _DOC_FILE_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Only images or PDF/Word/Excel documents allowed",
        )
    if len(content) > _MAX_INCOMING_DOC:
        raise HTTPException(status_code=413, detail="File too large (max 25MB)")
    return content, ext or ".pdf"


def _package_out(p: SubscriptionPackage) -> dict:
    opts = _package_options_list(p.options_json)
    label_map = {o["code"]: o["label"] for o in PACKAGE_OPTION_CATALOG}
    return {
        "id": p.id,
        "code": p.code,
        "name": p.name,
        "description": p.description,
        "price_gbp": float(p.price_gbp),
        "billing_period": p.billing_period,
        "max_students": p.max_students,
        "max_staff": p.max_staff,
        "options": opts,
        "option_labels": [label_map.get(c, c) for c in opts],
        "is_active": p.is_active,
        "sort_order": p.sort_order,
    }


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _tutor_payout_rows(tp: TutorProfile) -> list[dict]:
    if not getattr(tp, "payout_requests_json", None):
        return []
    try:
        rows = json.loads(tp.payout_requests_json) or []
        return rows if isinstance(rows, list) else []
    except Exception:
        return []


def _payout_amount_sum(rows: list[dict], statuses: tuple[str, ...]) -> float:
    want = {s.lower() for s in statuses}
    total = 0.0
    for r in rows:
        if str(r.get("status") or "").strip().lower() in want:
            try:
                total += float(r.get("amount") or 0)
            except (TypeError, ValueError):
                continue
    return round(total, 2)


async def _admin_currency_ledger(db: AsyncSession) -> list[dict]:
    """Native amounts by tutor currency — never sum across currencies."""
    from app.models.hr_finance import PlatformHrSettings

    plat = await db.get(PlatformHrSettings, 1)
    default_pct = float(plat.default_commission_percent) if plat else 30.0
    buckets: dict[str, dict] = {}

    def bucket(cur: str) -> dict:
        key = (cur or "GBP").strip().upper() or "GBP"
        if key not in buckets:
            buckets[key] = {
                "currency": key,
                "paid_amount": 0.0,
                "unpaid_amount": 0.0,
                "paid_count": 0,
                "unpaid_count": 0,
                "expected_profit": 0.0,
                "pending_cashouts_amount": 0.0,
                "pending_cashouts_count": 0,
                "paid_cashouts_amount": 0.0,
                "paid_cashouts_count": 0,
                "bookings_count": 0,
                "tutors_count": 0,
            }
        return buckets[key]

    earn_rows = (
        await db.execute(
            select(TutorBooking, TutorOffering, TutorProfile)
            .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
            .join(TutorProfile, TutorProfile.id == TutorOffering.tutor_profile_id)
        )
    ).all()
    from app.services.tutor_credits import hour_paid_booking_ids, wallet_extra_gross

    hour_paid = await hour_paid_booking_ids(db)
    for b, o, tp in earn_rows:
        if b.id in hour_paid:
            continue
        price = float(o.price_gbp or 0)
        if price <= 0:
            continue
        row = bucket((tp.currency if tp else None) or "gbp")
        row["bookings_count"] += 1
        status = str(b.status or "")
        if status == "Confirmed":
            row["paid_amount"] += price
            row["paid_count"] += 1
            pct = float(tp.commission_percent) if tp.commission_percent is not None else default_pct
            row["expected_profit"] += price * pct / 100.0
        elif status == "Pending":
            row["unpaid_amount"] += price
            row["unpaid_count"] += 1

    from app.models.tutor_credits import TutorWalletCredit

    credit_rows = (
        await db.execute(
            select(TutorWalletCredit, TutorProfile).join(
                TutorProfile, TutorProfile.id == TutorWalletCredit.tutor_profile_id
            )
        )
    ).all()
    for credit, tp in credit_rows:
        price = float(credit.gross_gbp or 0)
        if price <= 0:
            continue
        row = bucket((tp.currency if tp else None) or "gbp")
        row["bookings_count"] += 1
        row["paid_amount"] += price
        row["paid_count"] += 1
        pct = float(tp.commission_percent) if tp.commission_percent is not None else default_pct
        row["expected_profit"] += price * pct / 100.0

    tutor_ccy: dict[str, set[int]] = {}
    for tp in (await db.execute(select(TutorProfile))).scalars().all():
        cur = ((tp.currency or "gbp")).strip().upper() or "GBP"
        tutor_ccy.setdefault(cur, set()).add(tp.id)
        for r in _tutor_payout_rows(tp):
            pay_cur = str(r.get("currency") or cur).strip().upper() or cur
            row = bucket(pay_cur)
            st = str(r.get("status") or "").strip().lower()
            try:
                amt = float(r.get("amount") or 0)
            except (TypeError, ValueError):
                amt = 0.0
            if st == "pending":
                row["pending_cashouts_amount"] += amt
                row["pending_cashouts_count"] += 1
            elif st == "paid":
                row["paid_cashouts_amount"] += amt
                row["paid_cashouts_count"] += 1

    for cur, ids in tutor_ccy.items():
        bucket(cur)["tutors_count"] = len(ids)

    out = []
    for row in buckets.values():
        out.append(
            {
                **row,
                "paid_amount": round(row["paid_amount"], 2),
                "unpaid_amount": round(row["unpaid_amount"], 2),
                "expected_profit": round(row["expected_profit"], 2),
                "pending_cashouts_amount": round(row["pending_cashouts_amount"], 2),
                "paid_cashouts_amount": round(row["paid_cashouts_amount"], 2),
            }
        )
    out.sort(key=lambda r: (-(r["paid_amount"] + r["unpaid_amount"] + r["expected_profit"]), r["currency"]))
    return out


def _parse_iso_dt(value: Any) -> datetime | None:
    if not value:
        return None
    try:
        if isinstance(value, datetime):
            return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        s = str(value).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        d = datetime.fromisoformat(s)
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except Exception:
        return None


async def _tutor_earnings_snapshot(db: AsyncSession, tp: TutorProfile) -> dict[str, Any]:
    """Gross/net from confirmed bookings; available wallet after paid + pending cashouts."""
    rows = (
        await db.execute(
            select(TutorBooking, TutorOffering)
            .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
            .where(
                TutorOffering.tutor_profile_id == tp.id,
                TutorBooking.status == "Confirmed",
            )
        )
    ).all()
    from app.services.tutor_credits import hour_paid_booking_ids, wallet_extra_gross

    hour_paid = await hour_paid_booking_ids(db)
    gross = 0.0
    counted = 0
    from app.services.billing import booking_has_request, booking_payment_received

    for b, o in rows:
        if b.id in hour_paid:
            continue
        if await booking_has_request(db, b.id) and not await booking_payment_received(db, b.id):
            continue
        gross += float(o.price_gbp or 0)
        counted += 1
    gross += await wallet_extra_gross(db, tp.id)
    from app.models.hr_finance import PlatformHrSettings

    plat = await db.get(PlatformHrSettings, 1)
    default_pct = float(plat.default_commission_percent) if plat else 30.0
    own_pct = float(tp.commission_percent) if getattr(tp, "commission_percent", None) is not None else None
    admin_charge_percent = own_pct if own_pct is not None else default_pct
    admin_charge_amount = round(gross * admin_charge_percent / 100.0, 2)
    net_total = round(gross - admin_charge_amount, 2)
    payouts = _tutor_payout_rows(tp)
    paid_out = _payout_amount_sum(payouts, ("Paid",))
    pending_payout = _payout_amount_sum(payouts, ("Pending",))
    available = round(max(0.0, net_total - paid_out - pending_payout), 2)
    return {
        "currency": (tp.currency or "gbp").upper(),
        "estimated_total": round(gross, 2),
        "admin_charge_percent": admin_charge_percent,
        "admin_charge_amount": admin_charge_amount,
        "net_total": net_total,
        "paid_out_total": paid_out,
        "pending_payout_total": pending_payout,
        "available_balance": available,
        "payout_requests": payouts,
        "confirmed_bookings": counted,
    }


async def _notify_platform_admins(
    db: AsyncSession,
    *,
    title: str,
    body: str,
    kind: str,
) -> int:
    admins = (
        await db.execute(select(User).where(User.global_role == GlobalRole.platform_admin))
    ).scalars().all()
    for admin in admins:
        db.add(AppNotification(user_id=admin.id, title=title, body=body[:500], kind=kind))
        await _push_user(db, admin.id, title=title, body=body[:180], kind=kind)
    return len(admins)


async def _school_org_id(
    db: AsyncSession,
    user: User,
    *,
    enforce_management: bool = True,
    module: str | None = None,
) -> int:
    result = await db.execute(
        select(Membership).where(
            Membership.user_id == user.id,
            Membership.role.in_(
                [
                    MembershipRole.school_admin,
                    MembershipRole.school_manager,
                    MembershipRole.teacher,
                    MembershipRole.accountant,
                    MembershipRole.assistant,
                ]
            ),
        )
    )
    m = result.scalars().first()
    if not m:
        raise HTTPException(status_code=403, detail="School staff only")
    if module:
        org = await db.get(Organisation, m.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        from app.services.school_modules import require_school_feature

        await require_school_feature(db, org, module)
    elif enforce_management:
        org = await db.get(Organisation, m.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        await require_management(db, org)
    return m.organisation_id


_PARENT_EDIT_ROLES = (MembershipRole.school_admin, MembershipRole.school_manager)
_STAFF_LOGIN_ROLES = (
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.accountant,
    MembershipRole.teacher,
    MembershipRole.assistant,
)


async def _school_can_edit_parents(db: AsyncSession, user: User, org_id: int) -> bool:
    role = (
        await db.execute(
            select(Membership.id).where(
                Membership.user_id == user.id,
                Membership.organisation_id == org_id,
                Membership.role.in_(_PARENT_EDIT_ROLES),
            )
        )
    ).scalar_one_or_none()
    return role is not None


async def _parent_login_locked(db: AsyncSession, parent: User | None) -> bool:
    if parent is None:
        return False
    if parent.global_role == GlobalRole.platform_admin:
        return True
    staff = (
        await db.execute(
            select(Membership.id).where(
                Membership.user_id == parent.id,
                Membership.role.in_(_STAFF_LOGIN_ROLES),
            )
        )
    ).scalar_one_or_none()
    if staff is not None:
        return True
    tutor = (
        await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == parent.id))
    ).scalar_one_or_none()
    return tutor is not None


def _contact_email(value: str | None) -> str:
    email = (value or "").strip().lower()
    if email.count("@") != 1 or " " in email:
        raise HTTPException(status_code=400, detail="Parent email looks wrong")
    local, domain = email.split("@", 1)
    if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
        raise HTTPException(status_code=400, detail="Parent email looks wrong")
    return email


def _student_linked_to_parent(student: StudentProfile, email: str, parent_user_id: int | None) -> bool:
    guardian = (student.guardian_email or "").strip().lower()
    if email and guardian == email:
        return True
    return bool(parent_user_id and student.parent_user_id == parent_user_id)


def _apply_student_display_name(student: StudentProfile, full_name: str) -> None:
    name = " ".join(full_name.split())
    if not name:
        raise HTTPException(status_code=400, detail="Student name is required")
    parts = name.split(" ")
    student.full_name = name
    student.first_name = parts[0]
    student.last_name = " ".join(parts[1:]) or None


async def _tutor_profile(db: AsyncSession, user: User) -> TutorProfile:
    # No dual accounts: school teacher membership blocks freelancer tools.
    has_school_teacher = any(
        m.role == MembershipRole.teacher for m in (user.memberships or [])
    )
    if has_school_teacher:
        raise HTTPException(
            status_code=403,
            detail="School teacher accounts cannot use private tutor tools — register a separate email",
        )
    result = await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))
    tp = result.scalar_one_or_none()
    if not tp:
        raise HTTPException(status_code=404, detail="Tutor profile not found")
    return tp


class OrgPatch(BaseModel):
    name: str | None = None
    name_ar: str | None = None
    description: str | None = None
    description_ar: str | None = None
    city: str | None = None
    address: str | None = None
    country_code: str | None = None
    currency: str | None = None
    phone: str | None = None
    email: str | None = None
    website: str | None = None
    logo_url: str | None = None
    cover_image_url: str | None = None
    gallery: list[str] | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    place_id: str | None = None
    postcode: str | None = None
    company_registered_name: str | None = None
    company_number: str | None = None
    ico_number: str | None = None
    is_listed: bool | None = None
    details: dict[str, Any] | None = None
    contact_first_name: str | None = None
    contact_last_name: str | None = None
    teaching: list[dict[str, Any]] | None = None


class AdminSchoolCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    name_ar: str | None = None
    city: str | None = None
    address: str | None = None
    country_code: str | None = "GB"
    currency: str | None = "gbp"
    description: str | None = None
    description_ar: str | None = None
    phone: str | None = None
    email: str | None = None
    website: str | None = None
    logo_url: str | None = None
    cover_image_url: str | None = None
    gallery: list[str] | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    place_id: str | None = None
    is_listed: bool = True
    is_verified: bool = False
    is_featured: bool = False


class AdminSchoolPatch(BaseModel):
    name: str | None = None
    name_ar: str | None = None
    city: str | None = None
    address: str | None = None
    country_code: str | None = None
    currency: str | None = None
    description: str | None = None
    description_ar: str | None = None
    phone: str | None = None
    email: str | None = None
    website: str | None = None
    logo_url: str | None = None
    cover_image_url: str | None = None
    gallery: list[str] | None = None
    latitude: Decimal | None = None
    longitude: Decimal | None = None
    place_id: str | None = None
    company_registered_name: str | None = None
    company_number: str | None = None
    ico_number: str | None = None
    is_listed: bool | None = None
    is_verified: bool | None = None
    is_featured: bool | None = None
    is_claimed: bool | None = None


class StaffCreate(BaseModel):
    email: EmailStr
    full_name: str | None = Field(default=None, max_length=200)
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=64)
    address: str | None = Field(default=None, max_length=500)
    country: str | None = Field(default=None, max_length=64)
    date_of_birth: str | None = None
    title: str | None = Field(default=None, max_length=120)
    notes: str | None = None
    role: MembershipRole = MembershipRole.teacher
    password: str = Field(default="Password123!", min_length=8)
    invite_only: bool = False
    send_join_qr: bool = False
    linked_teacher_user_id: int | None = None
    assistant_tasks: list[str] | None = None
    class_group_id: int | None = None


class StaffFreezeBody(BaseModel):
    freeze: bool = True


class StaffSendJoinBody(BaseModel):
    send_email: bool = True
    message: str | None = None


class StaffProfilePatch(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    full_name: str | None = None
    phone: str | None = None
    address: str | None = None
    country: str | None = None
    date_of_birth: str | None = None
    title: str | None = None
    notes: str | None = None
    role: MembershipRole | None = None
    linked_teacher_user_id: int | None = None
    assistant_tasks: list[str] | None = None


class TutorBankDetails(BaseModel):
    account_name: str | None = None
    bank_name: str | None = None
    sort_code: str | None = None
    account_number: str | None = None
    iban: str | None = None


class TutorProfilePatch(BaseModel):
    display_name: str | None = None
    display_name_ar: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    date_of_birth: str | None = None  # YYYY-MM-DD
    phone: str | None = None
    email: EmailStr | None = None
    bio: str | None = None
    subjects: str | None = None
    city: str | None = None
    country_code: str | None = None
    country: str | None = None  # display name; also stored in details
    currency: str | None = None
    rate_from_gbp: Decimal | None = None
    is_listed: bool | None = None
    availability_note: str | None = None  # stored in bio_ar as simple availability JSON-ish text
    availability_slots: list[dict] | None = None  # [{dow,start,end}]
    timezone: str | None = None
    bank_details: TutorBankDetails | None = None
    details: dict[str, Any] | None = None  # full registration form dump
    classroom_password: str | None = Field(default=None, min_length=4, max_length=64)


class TutorPayoutRequestIn(BaseModel):
    amount: float = Field(gt=0)
    note: str | None = None


class AdminPayoutActionIn(BaseModel):
    note: str | None = None
    wire_ref: str | None = None


class AdminTutorMessageIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=4000)


class PushTokenIn(BaseModel):
    token: str = Field(min_length=8, max_length=255)
    platform: str = Field(default="expo", max_length=32)


class MeetingCreate(BaseModel):
    parent_email: EmailStr
    child_name: str | None = None
    format: str = Field(default="at_school", pattern="^(at_school|online|in_person)$")
    starts_at: str  # ISO datetime
    ends_at: str | None = None
    timezone: str = "UTC"
    online_url: str | None = None
    note: str | None = None
    organisation_id: int | None = None


class MeetingPatch(BaseModel):
    status: str  # Confirmed | Declined | Cancelled


class OfferingIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    level: str | None = None
    mode: str = "online"
    price_gbp: Decimal | None = None
    capacity: int | None = None
    schedule: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    days_of_week: str | None = None
    notes: str | None = None
    status: str = "Live"


class OfferingPatch(BaseModel):
    title: str | None = None
    level: str | None = None
    mode: str | None = None
    price_gbp: Decimal | None = None
    capacity: int | None = None
    schedule: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    days_of_week: str | None = None
    notes: str | None = None
    status: str | None = None


class OfferingNotifyIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    message: str = Field(min_length=2, max_length=2000)
    kind: str = Field(default="general", pattern="^(general|emergency|cancelled)$")


class OfferingCancelIn(BaseModel):
    reason: str = Field(min_length=3, max_length=2000)


class BookingPatch(BaseModel):
    status: str | None = None  # Pending | AwaitingPayment | Confirmed | Cancelled | Declined
    offering_id: int | None = None
    assessed_level: str | None = None
    assessment_notes: str | None = None
    note: str | None = None


class BookingCreate(BaseModel):
    offering_id: int
    family_child_id: int
    requested_slot: str | None = None
    note: str | None = None


async def _notify_parent_booking(
    db: AsyncSession,
    *,
    parent_user_id: int | None,
    parent_email: str,
    offering_title: str,
    student_name: str,
    requested_slot: str | None,
    booking_id: int,
) -> None:
    """Email + in-app notification whenever a booking involves a parent."""
    slot = requested_slot or "to be confirmed"
    send_template(
        "booking_request",
        parent_email,
        class_name=offering_title,
        student_name=student_name,
        slot=slot,
        booking_id=str(booking_id),
        url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
    )
    if parent_user_id:
        db.add(
            AppNotification(
                user_id=parent_user_id,
                title="Class request sent",
                body=f"{offering_title} · {student_name} · {slot}",
                kind="booking_confirm",
                read=False,
            )
        )
        await _push_user(
            db,
            parent_user_id,
            title="Class request sent",
            body=f"{offering_title} · {student_name}",
            kind="booking_confirm",
        )


class MessageCreate(BaseModel):
    recipient_email: EmailStr
    subject: str = Field(min_length=1, max_length=255)
    body: str = Field(min_length=1)
    related_child: str | None = None
    organisation_id: int | None = None
    send_email: bool = True
    send_push: bool = True


class ParentFreezeBody(BaseModel):
    freeze: bool = True
    user_id: int | None = None
    # Plain text: school records already include reserved domains such as .test.
    email: str | None = Field(default=None, max_length=255)


class SchoolParentStudentPatch(BaseModel):
    id: int
    full_name: str | None = Field(default=None, max_length=200)


class SchoolParentPatch(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    full_name: str | None = Field(default=None, max_length=200)
    new_email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=64)
    student_ids: list[int] | None = None
    students: list[SchoolParentStudentPatch] | None = None


class AccountPatch(BaseModel):
    full_name: str | None = None
    preferred_language: str | None = None
    phone: str | None = None
    country_code: str | None = None
    sync_tutor_country: bool = False


class UserActivePatch(BaseModel):
    is_active: bool


class SafeguardingCreate(BaseModel):
    student_name: str = Field(min_length=2, max_length=200)
    category: str = Field(min_length=2, max_length=120)
    summary: str = Field(min_length=2)
    reported_by: str | None = None
    severity: str = "Normal"
    status: str = "Open"


class SafeguardingPatch(BaseModel):
    status: str | None = None
    severity: str | None = None
    summary: str | None = None
    category: str | None = None


class CampaignCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    channel: str = "email"
    audience: str = "All parents"
    message: str = Field(min_length=2)
    budget_gbp: Decimal | None = None
    status: str = "Draft"


class CampaignPatch(BaseModel):
    name: str | None = None
    channel: str | None = None
    audience: str | None = None
    message: str | None = None
    budget_gbp: Decimal | None = None
    status: str | None = None


def _case_out(c: SafeguardingCase, school_name: str | None = None) -> dict:
    return {
        "id": c.id,
        "ref_code": c.ref_code,
        "organisation_id": c.organisation_id,
        "school_name": school_name,
        "student_name": c.student_name,
        "category": c.category,
        "summary": c.summary,
        "reported_by": c.reported_by,
        "severity": c.severity,
        "status": c.status,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


def _campaign_out(c: MarketingCampaign, school_name: str | None = None) -> dict:
    return {
        "id": c.id,
        "organisation_id": c.organisation_id,
        "school_name": school_name,
        "name": c.name,
        "channel": c.channel,
        "audience": c.audience,
        "message": c.message,
        "budget_gbp": float(c.budget_gbp) if c.budget_gbp is not None else None,
        "status": c.status,
        "scope": "platform" if c.organisation_id is None else "school",
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


class TeachingOptionIn(BaseModel):
    category: str = Field(min_length=2, max_length=32)
    label: str = Field(min_length=1, max_length=120)
    label_ar: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    description_ar: str | None = Field(default=None, max_length=2000)
    code: str | None = Field(default=None, max_length=64)
    is_active: bool = True
    sort_order: int = 100


class TeachingOptionPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=120)
    label_ar: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    description_ar: str | None = Field(default=None, max_length=2000)
    code: str | None = Field(default=None, max_length=64)
    is_active: bool | None = None
    sort_order: int | None = None


class SchoolSubscriptionUpsert(BaseModel):
    package_id: int | None = None
    plan: str | None = None
    amount_gbp: Decimal | None = None
    renews_on: str | None = None
    status: str = "Active"
    management_demo: bool | None = None


class SchoolCheckoutBody(BaseModel):
    package_code: str = Field(min_length=3, max_length=64)
    organisation_id: int | None = None


class AdminTutorPatch(BaseModel):
    display_name: str | None = None
    display_name_ar: str | None = None
    bio: str | None = None
    subjects: str | None = None
    city: str | None = None
    country_code: str | None = None
    currency: str | None = None
    rate_from_gbp: Decimal | None = None
    photo_url: str | None = None
    is_listed: bool | None = None
    is_verified: bool | None = None
    is_featured: bool | None = None
    can_publish_paid: bool | None = None
    is_active: bool | None = None
    cert_docs: list[dict] | None = None


class PackageIn(BaseModel):
    code: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=120)
    description: str | None = None
    price_gbp: Decimal = Decimal("0")
    billing_period: str = "monthly"
    max_students: int | None = None
    max_staff: int | None = None
    options: list[str] = Field(default_factory=list)
    is_active: bool = True
    sort_order: int = 100


class SubscriptionIn(BaseModel):
    organisation_id: int
    package_id: int | None = None
    plan: str = "Starter"
    amount_gbp: Decimal = Decimal("0")
    renews_on: str | None = None
    status: str = "Active"


class RiskIn(BaseModel):
    signal: str = Field(min_length=2, max_length=200)
    account_ref: str = Field(min_length=1, max_length=200)
    score: int = 50
    status: str = "Open"
    notes: str | None = None


def register(router: APIRouter) -> None:
    router.include_router(account_documents.router)
    router.include_router(safeguarding_routes.router)
    from app.modules.ops.tutor_packs import register_tutor_pack_routes

    register_tutor_pack_routes(router)
    from app.modules.ops.billing_routes import register_billing_routes

    register_billing_routes(router)

    @router.get("/public/tutor-offerings/{slug}")
    async def public_tutor_offerings(slug: str, db: AsyncSession = Depends(get_db)) -> list[dict]:
        tp = (await db.execute(select(TutorProfile).where(TutorProfile.slug == slug))).scalar_one_or_none()
        if not tp or not tp.is_listed:
            raise HTTPException(status_code=404, detail="Tutor not found")
        rows = (
            await db.execute(
                select(TutorOffering)
                .where(TutorOffering.tutor_profile_id == tp.id, TutorOffering.status == "Live")
                .order_by(TutorOffering.created_at.desc())
            )
        ).scalars().all()
        return [
            {
                "id": o.id,
                "title": o.title,
                "level": o.level,
                "mode": o.mode,
                "price_gbp": float(o.price_gbp) if o.price_gbp is not None else None,
                "capacity": o.capacity,
                "schedule": o.schedule,
                "status": o.status,
            }
            for o in rows
        ]

    # ---------- Overview ----------
    @router.get("/overview")
    async def overview(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        if user.global_role == GlobalRole.platform_admin:
            schools = (await db.execute(select(func.count()).select_from(Organisation))).scalar() or 0
            pending_school_apps = (
                await db.execute(
                    select(func.count())
                    .select_from(Organisation)
                    .where(Organisation.approval_status == "pending")
                )
            ).scalar() or 0
            tutors = (await db.execute(select(func.count()).select_from(TutorProfile))).scalar() or 0
            users = (await db.execute(select(func.count()).select_from(User))).scalar() or 0
            orders = (
                await db.execute(
                    select(func.count()).select_from(MarketplaceOrder).where(MarketplaceOrder.status == "paid")
                )
            ).scalar() or 0
            live_sessions = (
                await db.execute(
                    select(func.count())
                    .select_from(LiveClassSession)
                    .where(LiveClassSession.status == "live")
                )
            ).scalar() or 0
            live_offerings = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorOffering)
                    .where(TutorOffering.status == "Live")
                )
            ).scalar() or 0
            confirmed_paid = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorBooking)
                    .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                    .where(
                        TutorBooking.status == "Confirmed",
                        TutorOffering.price_gbp.is_not(None),
                        TutorOffering.price_gbp > 0,
                    )
                )
            ).scalar() or 0
            unpaid_pending = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorBooking)
                    .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                    .where(
                        TutorBooking.status.in_(["Pending", "AwaitingPayment"]),
                        TutorOffering.price_gbp.is_not(None),
                        TutorOffering.price_gbp > 0,
                    )
                )
            ).scalar() or 0
            # Expected platform profit + pending cashouts (scan tutor payout JSON)
            from app.models.hr_finance import PlatformHrSettings

            plat = await db.get(PlatformHrSettings, 1)
            default_pct = float(plat.default_commission_percent) if plat else 30.0
            earn_rows = (
                await db.execute(
                    select(TutorBooking, TutorOffering, TutorProfile)
                    .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                    .join(TutorProfile, TutorProfile.id == TutorOffering.tutor_profile_id)
                    .where(TutorBooking.status == "Confirmed")
                )
            ).all()
            expected_profit = 0.0
            for _b, o, tp in earn_rows:
                price = float(o.price_gbp or 0)
                pct = float(tp.commission_percent) if tp.commission_percent is not None else default_pct
                expected_profit += price * pct / 100.0
            expected_profit = round(expected_profit, 2)
            pending_cashouts_n = 0
            pending_cashouts_sum = 0.0
            for tp in (await db.execute(select(TutorProfile))).scalars().all():
                for r in _tutor_payout_rows(tp):
                    if str(r.get("status") or "") == "Pending":
                        pending_cashouts_n += 1
                        try:
                            pending_cashouts_sum += float(r.get("amount") or 0)
                        except (TypeError, ValueError):
                            pass
            pending_cashouts_sum = round(pending_cashouts_sum, 2)
            return {
                "role": "admin",
                "kpis": [
                    {"label": "Schools", "value": str(schools)},
                    {"label": "School applications", "value": str(pending_school_apps)},
                    {"label": "Tutors", "value": str(tutors)},
                    {"label": "Users", "value": str(users)},
                    {"label": "Live now", "value": str(live_sessions)},
                    {"label": "Live classes", "value": str(live_offerings)},
                    {"label": "Pending cashouts", "value": f"{pending_cashouts_n} · £{pending_cashouts_sum:.2f}"},
                    {"label": "Expected profit", "value": f"£{expected_profit:.2f}"},
                    {"label": "Paid students", "value": str(confirmed_paid)},
                    {"label": "Unpaid / pending", "value": str(unpaid_pending)},
                    {"label": "Marketplace paid", "value": str(orders)},
                ],
                "monitor": {
                    "schools": schools,
                    "pending_school_applications": pending_school_apps,
                    "tutors": tutors,
                    "users": users,
                    "live_sessions": live_sessions,
                    "live_offerings": live_offerings,
                    "pending_cashouts": pending_cashouts_n,
                    "pending_cashouts_amount": pending_cashouts_sum,
                    "expected_profit": expected_profit,
                    "paid_students": confirmed_paid,
                    "unpaid_pending": unpaid_pending,
                    "marketplace_paid_orders": orders,
                },
            }

        # school staff?
        try:
            from datetime import timedelta

            org_id = await _school_org_id(db, user, enforce_management=False)
            org = await db.get(Organisation, org_id)
            students = (
                await db.execute(
                    select(func.count()).select_from(StudentProfile).where(StudentProfile.organisation_id == org_id)
                )
            ).scalar() or 0
            classes = (
                await db.execute(
                    select(func.count()).select_from(ClassGroup).where(ClassGroup.organisation_id == org_id)
                )
            ).scalar() or 0
            staff = (
                await db.execute(
                    select(func.count()).select_from(Membership).where(Membership.organisation_id == org_id)
                )
            ).scalar() or 0
            due = (
                await db.execute(
                    select(func.coalesce(func.sum(FeeInvoice.amount_gbp), 0)).where(
                        FeeInvoice.organisation_id == org_id,
                        FeeInvoice.status.in_(["Due", "Overdue"]),
                    )
                )
            ).scalar() or 0
            paid = (
                await db.execute(
                    select(func.coalesce(func.sum(FeeInvoice.amount_gbp), 0)).where(
                        FeeInvoice.organisation_id == org_id,
                        FeeInvoice.status == "Paid",
                    )
                )
            ).scalar() or 0
            fee_due_n = (
                await db.execute(
                    select(func.count()).select_from(FeeInvoice).where(
                        FeeInvoice.organisation_id == org_id,
                        FeeInvoice.status.in_(["Due", "Overdue"]),
                    )
                )
            ).scalar() or 0
            fee_paid_n = (
                await db.execute(
                    select(func.count()).select_from(FeeInvoice).where(
                        FeeInvoice.organisation_id == org_id,
                        FeeInvoice.status == "Paid",
                    )
                )
            ).scalar() or 0
            # Attendance marks last 30 days for health
            present_n = (
                await db.execute(
                    select(func.count())
                    .select_from(AttendanceMark)
                    .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                    .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                    .where(ClassGroup.organisation_id == org_id, AttendanceMark.status == "present")
                )
            ).scalar() or 0
            absent_n = (
                await db.execute(
                    select(func.count())
                    .select_from(AttendanceMark)
                    .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                    .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                    .where(ClassGroup.organisation_id == org_id, AttendanceMark.status == "absent")
                )
            ).scalar() or 0
            late_n = (
                await db.execute(
                    select(func.count())
                    .select_from(AttendanceMark)
                    .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                    .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                    .where(ClassGroup.organisation_id == org_id, AttendanceMark.status == "late")
                )
            ).scalar() or 0
            # Fee paid trend last 7 days
            today = datetime.now(timezone.utc).date()
            day_keys = [(today - timedelta(days=i)) for i in range(6, -1, -1)]
            trend_map = {d.isoformat(): 0.0 for d in day_keys}
            paid_rows = (
                await db.execute(
                    select(FeeInvoice).where(
                        FeeInvoice.organisation_id == org_id,
                        FeeInvoice.status == "Paid",
                    )
                )
            ).scalars().all()
            for inv in paid_rows:
                if inv.created_at:
                    d = inv.created_at.astimezone(timezone.utc).date() if inv.created_at.tzinfo else inv.created_at.date()
                    iso = d.isoformat()
                    if iso in trend_map:
                        trend_map[iso] += float(inv.amount_gbp or 0)
            weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            currency = (getattr(org, "currency", None) or "gbp").upper()
            return {
                "role": "school",
                "org_name": org.name if org else None,
                "kpis": [
                    {"label": "Students", "value": str(students)},
                    {"label": "Classes", "value": str(classes)},
                    {"label": "Staff", "value": str(staff)},
                    {"label": "Fees due", "value": f"{currency} {Decimal(due):.2f}"},
                ],
                "currency": currency,
                "fees_due": float(due),
                "fees_paid": float(paid),
                "students": int(students),
                "classes": int(classes),
                "staff": int(staff),
                "trend_7d": [
                    {
                        "date": d.isoformat(),
                        "label": weekday[d.weekday()],
                        "amount": round(trend_map[d.isoformat()], 2),
                    }
                    for d in day_keys
                ],
                "health": {
                    "paid": int(fee_paid_n),
                    "due": int(fee_due_n),
                    "present": int(present_n),
                    "absent": int(absent_n),
                    "late": int(late_n),
                },
            }
        except HTTPException:
            pass

        tp = (await db.execute(select(TutorProfile).where(TutorProfile.user_id == user.id))).scalar_one_or_none()
        if tp:
            offerings = (
                await db.execute(
                    select(func.count()).select_from(TutorOffering).where(TutorOffering.tutor_profile_id == tp.id)
                )
            ).scalar() or 0
            pending = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorBooking)
                    .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                    .where(TutorOffering.tutor_profile_id == tp.id, TutorBooking.status == "Pending")
                )
            ).scalar() or 0
            confirmed_rows = (
                await db.execute(
                    select(TutorBooking, TutorOffering)
                    .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                    .where(
                        TutorOffering.tutor_profile_id == tp.id,
                        TutorBooking.status == "Confirmed",
                    )
                )
            ).all()
            profit_total = round(sum(float(o.price_gbp or 0) for _b, o in confirmed_rows), 2)
            students = len(
                {
                    f"{b.student_name}|{b.parent_email}"
                    for b, _o in (
                        await db.execute(
                            select(TutorBooking, TutorOffering)
                            .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                            .where(
                                TutorOffering.tutor_profile_id == tp.id,
                                TutorBooking.status.in_(["Pending", "AwaitingPayment", "Confirmed"]),
                            )
                        )
                    ).all()
                }
            )
            currency = (tp.currency or "gbp").upper()
            meetings_n = (
                await db.execute(
                    select(func.count())
                    .select_from(ParentMeeting)
                    .where(ParentMeeting.teacher_user_id == user.id)
                )
            ).scalar() or 0
            return {
                "role": "tutor",
                "kpis": [
                    {"label": "Profit", "value": f"{currency} {profit_total:.2f}"},
                    {"label": "Classes", "value": str(offerings)},
                    {"label": "Students", "value": str(students)},
                    {"label": "Pending requests", "value": str(pending)},
                    {"label": "Meetings", "value": str(meetings_n)},
                    {"label": "Confirmed", "value": str(len(confirmed_rows))},
                    {"label": "Listed", "value": "Yes" if tp.is_listed else "No"},
                    {"label": "Verified", "value": "Yes" if tp.is_verified else "No"},
                ],
                "profit": {
                    "currency": currency,
                    "estimated_total": profit_total,
                    "confirmed_bookings": len(confirmed_rows),
                    "pending_bookings": int(pending or 0),
                },
            }

        # parent
        children = (
            await db.execute(
                select(func.count()).select_from(StudentProfile).where(
                    or_(
                        StudentProfile.parent_user_id == user.id,
                        StudentProfile.guardian_email == user.email,
                        StudentProfile.user_id == user.id,
                    )
                )
            )
        ).scalar() or 0
        invoices = (
            await db.execute(
                select(func.count()).select_from(FeeInvoice).where(
                    FeeInvoice.payer_email == user.email,
                    FeeInvoice.status.in_(["Due", "Overdue"]),
                )
            )
        ).scalar() or 0
        return {
            "role": "parent",
            "kpis": [
                {"label": "Children", "value": str(children)},
                {"label": "Open invoices", "value": str(invoices)},
            ],
        }

    def _gallery_list(raw: str | None) -> list[str]:
        if not raw:
            return []
        try:
            data = json.loads(raw)
            if isinstance(data, list):
                return [str(x) for x in data if str(x).strip()]
        except json.JSONDecodeError:
            return [line.strip() for line in raw.splitlines() if line.strip()]
        return []

    def _org_full(o: Organisation, *, students: int = 0, classes: int = 0, staff: int = 0) -> dict:
        from app.services.currency import normalize_currency

        return {
            "id": o.id,
            "name": o.name,
            "name_ar": o.name_ar,
            "slug": o.slug,
            "city": o.city,
            "address": o.address,
            "description": o.description,
            "description_ar": o.description_ar,
            "country_code": o.country_code,
            "currency": normalize_currency(getattr(o, "currency", None) or "gbp"),
            "phone": o.phone,
            "email": o.email,
            "website": o.website,
            "logo_url": o.logo_url,
            "cover_image_url": o.cover_image_url,
            "gallery": _gallery_list(o.gallery_json),
            "latitude": float(o.latitude) if o.latitude is not None else None,
            "longitude": float(o.longitude) if o.longitude is not None else None,
            "place_id": o.place_id,
            "postcode": school_postcode(getattr(o, "details_json", None)),
            **school_company(getattr(o, "details_json", None)),
            "is_trusted": school_is_trusted(school_approval_status(o), getattr(o, "details_json", None)),
            "join_code": o.join_code,
            "students": students,
            "classes": classes,
            "staff": staff,
            "is_listed": o.is_listed,
            "is_verified": o.is_verified,
            "approval_status": school_approval_status(o),
            "approval_note": getattr(o, "approval_note", None),
            "published_at": o.published_at.isoformat() if getattr(o, "published_at", None) else None,
            "is_featured": o.is_featured,
            "is_claimed": o.is_claimed,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }

    def _apply_school_fields(org: Organisation, data: dict) -> None:
        from app.services.currency import normalize_currency

        gallery = data.pop("gallery", None)
        for k, v in data.items():
            if k == "country_code" and v:
                v = str(v).upper()[:2]
            if k == "currency" and v:
                v = normalize_currency(str(v))
            setattr(org, k, v)
        if gallery is not None:
            cleaned = [str(x).strip() for x in gallery if str(x).strip()]
            org.gallery_json = json.dumps(cleaned) if cleaned else None

    # ---------- Admin ----------
    @router.get("/admin/schools")
    async def admin_schools(
        q: str | None = None,
        limit: int = Query(100, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        stmt = select(Organisation).order_by(Organisation.name).limit(limit)
        if q:
            like = f"%{q}%"
            stmt = stmt.where(or_(Organisation.name.ilike(like), Organisation.city.ilike(like), Organisation.slug.ilike(like)))
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for o in rows:
            students = (
                await db.execute(
                    select(func.count()).select_from(StudentProfile).where(StudentProfile.organisation_id == o.id)
                )
            ).scalar() or 0
            item = _org_full(o, students=students)
            out.append(item)
        return out

    async def _ensure_org_join_code(db: AsyncSession, org: Organisation) -> str:
        if org.join_code:
            return org.join_code
        for _ in range(20):
            code = "".join(secrets.choice(_JOIN_ALPHABET) for _ in range(6))
            exists = (
                await db.execute(select(Organisation).where(Organisation.join_code == code))
            ).scalar_one_or_none()
            if exists is None:
                org.join_code = code
                await db.flush()
                return code
        raise HTTPException(status_code=500, detail="Could not allocate join code")

    def _join_url(code: str) -> str:
        return f"{settings.hub_public_url.rstrip('/')}/join/{code}"

    async def _school_detail_payload(db: AsyncSession, org: Organisation) -> dict:
        student_rows = (
            await db.execute(
                select(StudentProfile)
                .where(StudentProfile.organisation_id == org.id)
                .order_by(StudentProfile.full_name)
                .limit(500)
            )
        ).scalars().all()
        class_rows = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.organisation_id == org.id).order_by(ClassGroup.name).limit(200)
            )
        ).scalars().all()
        memberships = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(Membership.organisation_id == org.id)
                .order_by(Membership.role, User.full_name)
                .limit(500)
            )
        ).all()
        staff_list: list[dict] = []
        parents_list: list[dict] = []
        for m, u in memberships:
            row = {
                "membership_id": m.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "role": m.role.value if hasattr(m.role, "value") else str(m.role),
                "is_active": u.is_active,
            }
            if m.role in _STAFF_ROLES:
                staff_list.append(row)
            elif m.role == MembershipRole.parent:
                parents_list.append(row)

        # Parents linked via student guardian emails (may not have membership yet)
        guardian_emails = {
            (s.guardian_email or "").strip().lower()
            for s in student_rows
            if (s.guardian_email or "").strip()
        }
        known_parent_emails = {(p["email"] or "").strip().lower() for p in parents_list}
        for email in sorted(guardian_emails - known_parent_emails):
            student_names = [
                s.full_name for s in student_rows if (s.guardian_email or "").strip().lower() == email
            ]
            guardian_name = next(
                (s.guardian_name for s in student_rows if (s.guardian_email or "").strip().lower() == email and s.guardian_name),
                None,
            )
            parents_list.append(
                {
                    "membership_id": None,
                    "user_id": None,
                    "full_name": guardian_name or email,
                    "email": email,
                    "role": "parent",
                    "is_active": True,
                    "linked_students": student_names,
                    "via": "guardian",
                }
            )

        sub = (
            await db.execute(
                select(SchoolSubscription)
                .where(SchoolSubscription.organisation_id == org.id)
                .order_by(SchoolSubscription.updated_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        payments = (
            await db.execute(
                select(FeeInvoice)
                .where(FeeInvoice.organisation_id == org.id)
                .order_by(FeeInvoice.created_at.desc())
                .limit(200)
            )
        ).scalars().all()
        join_code = await _ensure_org_join_code(db, org)
        await db.commit()

        out = _org_full(
            org,
            students=len(student_rows),
            classes=len(class_rows),
            staff=len(staff_list),
        )
        out["join_url"] = _join_url(join_code)
        out["staff_list"] = staff_list
        out["students_list"] = [
            {
                "id": s.id,
                "full_name": s.full_name,
                "year_label": s.year_label,
                "guardian_name": s.guardian_name,
                "guardian_email": s.guardian_email,
                "guardian_phone": s.guardian_phone,
                "status": s.status,
            }
            for s in student_rows
        ]
        out["parents_list"] = parents_list
        out["classes_list"] = [
            {
                "id": c.id,
                "name": c.name,
                "year_label": c.year_label,
                "teacher_name": c.teacher_name,
                "room": c.room,
                "capacity": c.capacity,
                "status": c.status,
            }
            for c in class_rows
        ]
        pkg = await db.get(SubscriptionPackage, sub.package_id) if sub and sub.package_id else None
        out["subscription"] = (
            {
                "id": sub.id,
                "package_id": sub.package_id,
                "plan": sub.plan,
                "amount_gbp": float(sub.amount_gbp),
                "renews_on": sub.renews_on,
                "status": sub.status,
                "package": _package_out(pkg) if pkg else None,
            }
            if sub
            else None
        )
        out["payments"] = [
            {
                "id": p.id,
                "invoice_no": p.invoice_no,
                "family_name": p.family_name,
                "payer_email": p.payer_email,
                "student_name": p.student_name,
                "description": p.description,
                "amount_gbp": float(p.amount_gbp),
                "due_on": p.due_on.isoformat() if p.due_on else None,
                "status": p.status,
                "payment_provider": p.payment_provider,
                "paid_at": p.paid_at.isoformat() if p.paid_at else None,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in payments
        ]
        out["management_demo"] = bool(getattr(org, "management_demo", False))
        out["management_open"] = await management_open(db, org)
        return out

    @router.get("/admin/schools/{org_id}")
    async def admin_get_school(
        org_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        return await _school_detail_payload(db, org)

    @router.post("/admin/schools", status_code=201)
    async def admin_create_school(
        payload: AdminSchoolCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        import re

        _require_admin(user)
        slugs = set((await db.execute(select(Organisation.slug))).scalars().all())
        base = re.sub(r"[^a-z0-9]+", "-", payload.name.lower()).strip("-")[:160] or "school"
        slug = base
        n = 2
        while slug in slugs:
            slug = f"{base}-{n}"[:180]
            n += 1
        org = Organisation(slug=slug, is_claimed=False, approval_status="approved")
        _apply_school_fields(org, payload.model_dump())
        if org.is_listed:
            org.published_at = datetime.now(timezone.utc)
        if not org.country_code:
            org.country_code = "GB"
        db.add(org)
        await db.commit()
        await db.refresh(org)
        return _org_full(org)

    @router.patch("/admin/schools/{org_id}")
    async def admin_patch_school(
        org_id: int,
        payload: AdminSchoolPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        data = payload.model_dump(exclude_unset=True)
        company_payload = {
            key: data.pop(key)
            for key in ("company_registered_name", "company_number", "ico_number")
            if key in data
        }
        if data.get("is_listed") is True and school_approval_status(org) != "approved":
            raise HTTPException(status_code=400, detail="Approve the school before it can be listed")
        if data.get("is_listed") is True and getattr(org, "published_at", None) is None:
            org.published_at = datetime.now(timezone.utc)
        _apply_school_fields(org, data)
        if company_payload:
            details = details_dict(getattr(org, "details_json", None))
            apply_company_details(details, company_payload)
            org.details_json = json.dumps(details) if details else None
        await db.commit()
        await db.refresh(org)
        return await _school_detail_payload(db, org)

    @router.post("/admin/schools/{org_id}/duplicate", status_code=201)
    async def admin_duplicate_school(
        org_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        src = await db.get(Organisation, org_id)
        if not src:
            raise HTTPException(status_code=404, detail="School not found")
        slugs = set((await db.execute(select(Organisation.slug))).scalars().all())
        import re

        base = re.sub(r"[^a-z0-9]+", "-", f"{src.name}-copy".lower()).strip("-")[:160] or "school-copy"
        slug = base
        n = 2
        while slug in slugs:
            slug = f"{base}-{n}"[:180]
            n += 1
        copy = Organisation(
            name=f"{src.name} (copy)",
            name_ar=src.name_ar,
            slug=slug,
            city=src.city,
            address=src.address,
            country_code=src.country_code,
            currency=getattr(src, "currency", None) or "gbp",
            description=src.description,
            is_listed=False,
            is_verified=False,
            is_featured=False,
            is_claimed=False,
        )
        db.add(copy)
        await db.commit()
        await db.refresh(copy)
        return {"id": copy.id, "slug": copy.slug, "name": copy.name}

    @router.post("/admin/schools/{org_id}/feature")
    async def admin_feature_school(
        org_id: int,
        featured: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        org.is_featured = featured
        await db.commit()
        return {"ok": True, "id": org.id, "is_featured": org.is_featured}

    async def _save_org_media(db: AsyncSession, org: Organisation, kind: str, file: UploadFile) -> Organisation:
        kind_l = (kind or "").strip().lower()
        if kind_l not in _MEDIA_KINDS and kind_l not in _DOC_KINDS:
            raise HTTPException(status_code=400, detail="kind must be logo, cover, gallery, or doc")
        raw_name = file.filename or ("upload.jpg" if kind_l in _MEDIA_KINDS else "document.pdf")
        content = await file.read()
        content, ext = _normalize_media_upload(
            content,
            filename=raw_name,
            mime=file.content_type,
            force_image=(kind_l in _MEDIA_KINDS),
            image_role="thumb" if kind_l == "logo" else "photo",
        )
        dest_dir = _UPLOAD_ROOT / "schools" / str(org.id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{kind_l}-{uuid.uuid4().hex[:12]}{ext}"
        (dest_dir / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/schools/{org.id}/{fname}"
        if kind_l == "logo":
            org.logo_url = url
        elif kind_l == "cover":
            org.cover_image_url = url
        elif kind_l == "gallery":
            gallery = _gallery_list(org.gallery_json)
            gallery.append(url)
            org.gallery_json = json.dumps(gallery)
        else:
            # registration / charity docs live in details_json.docs
            details: dict = {}
            if getattr(org, "details_json", None):
                try:
                    details = json.loads(org.details_json) or {}
                except Exception:
                    details = {}
            docs = details.get("docs") if isinstance(details.get("docs"), list) else []
            docs.append(
                {
                    "id": uuid.uuid4().hex[:10],
                    "kind": kind_l,
                    "label": kind_l,
                    "name": raw_name,
                    "url": url,
                    "uploaded_at": datetime.now(timezone.utc).isoformat(),
                }
            )
            details["docs"] = docs
            # also mirror into common registration keys when kind matches
            if kind_l == "reg":
                details["regDoc"] = {"name": raw_name, "url": url, "kind": kind_l}
            elif kind_l == "charity":
                details["charityDoc"] = {"name": raw_name, "url": url, "kind": kind_l}
            org.details_json = json.dumps(details)
        await db.commit()
        await db.refresh(org)
        return org

    async def _apply_school_package(db: AsyncSession, org_id: int, package_name: str | None) -> None:
        if not package_name:
            return
        wanted = _PACKAGE_ALIASES.get(str(package_name).strip().lower(), str(package_name).strip())
        pkg = (
            await db.execute(
                select(SubscriptionPackage).where(
                    or_(
                        SubscriptionPackage.name == wanted,
                        SubscriptionPackage.code == wanted.lower().replace(" ", "_"),
                    )
                )
            )
        ).scalar_one_or_none()
        if pkg is None:
            # create lightweight package row so selection is not lost
            code = wanted.lower().replace(" ", "_")[:64]
            pkg = SubscriptionPackage(
                code=code,
                name=wanted,
                description=f"Selected during school registration ({wanted})",
                price_gbp={
                    "Starter": 29,
                    "Growth": 79,
                    "Scale": 149,
                    "Custom": 0,
                }.get(wanted, 0),
                billing_period="monthly",
                max_students={"Starter": 100, "Growth": 500, "Scale": None}.get(wanted),
                is_active=True,
                sort_order=100,
            )
            db.add(pkg)
            await db.flush()
        sub = (
            await db.execute(
                select(SchoolSubscription)
                .where(SchoolSubscription.organisation_id == org_id)
                .order_by(SchoolSubscription.updated_at.desc())
            )
        ).scalars().first()
        if sub is None:
            sub = SchoolSubscription(organisation_id=org_id)
            db.add(sub)
        sub.package_id = pkg.id
        sub.plan = pkg.name
        sub.amount_gbp = float(pkg.price_gbp or 0)
        sub.status = "Cancelled"
        sub.renews_on = None

    @router.post("/admin/schools/{org_id}/media")
    async def admin_school_media(
        org_id: int,
        kind: str = Query(..., description="logo | cover | gallery"),
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        org = await _save_org_media(db, org, kind, file)
        return await _school_detail_payload(db, org)

    @router.put("/admin/schools/{org_id}/subscription")
    async def admin_school_subscription_upsert(
        org_id: int,
        payload: SchoolSubscriptionUpsert,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        if payload.status not in ("Active", "Trial", "Past due", "Cancelled", "Expired"):
            raise HTTPException(status_code=400, detail="Invalid status")
        pkg = None
        if payload.package_id is not None:
            pkg = await db.get(SubscriptionPackage, payload.package_id)
            if not pkg:
                raise HTTPException(status_code=404, detail="Package not found")
        sub = (
            await db.execute(
                select(SchoolSubscription)
                .where(SchoolSubscription.organisation_id == org_id)
                .order_by(SchoolSubscription.updated_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        if sub is None:
            sub = SchoolSubscription(organisation_id=org_id)
            db.add(sub)
        if pkg:
            sub.package_id = pkg.id
            sub.plan = pkg.name
            sub.amount_gbp = pkg.price_gbp
        else:
            if payload.plan is not None:
                sub.plan = payload.plan
            if payload.amount_gbp is not None:
                sub.amount_gbp = payload.amount_gbp
        sub.renews_on = payload.renews_on
        sub.status = payload.status
        if payload.management_demo is not None:
            org.management_demo = payload.management_demo
        await db.commit()
        await db.refresh(org)
        return await _school_detail_payload(db, org)

    @router.post("/school/subscription/checkout")
    async def school_subscription_checkout(
        payload: SchoolCheckoutBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.platform_settings import payment_config_dict
        from app.services.school_packages import catalog_by_code

        if payload.package_code not in catalog_by_code() or payload.package_code == "free_listing":
            raise HTTPException(status_code=400, detail="Choose a paid school package")
        staff = [
            m
            for m in (user.memberships or [])
            if m.role in (MembershipRole.school_admin, MembershipRole.school_manager)
        ]
        if not staff and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="School administrators only")
        org_id = payload.organisation_id or (staff[0].organisation_id if len({m.organisation_id for m in staff}) == 1 else None)
        if org_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        if user.global_role != GlobalRole.platform_admin and not any(m.organisation_id == org_id for m in staff):
            raise HTTPException(status_code=403, detail="Not a member of this organisation")
        org = await db.get(Organisation, org_id)
        pkg = (
            await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == payload.package_code))
        ).scalar_one_or_none()
        if org is None or pkg is None:
            raise HTTPException(status_code=404, detail="School or package not found")
        cfg = await payment_config_dict(db)
        key = (cfg.get("stripe_secret_key") or "").strip()
        if not key:
            raise HTTPException(status_code=503, detail="Stripe is not configured")
        import stripe

        stripe.api_key = key
        unit_amount = int(Decimal(str(pkg.price_gbp or 0)) * 100)
        session = stripe.checkout.Session.create(
            mode="subscription",
            customer_email=user.email,
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": "gbp",
                        "unit_amount": unit_amount,
                        "recurring": {"interval": "month"},
                        "product_data": {"name": pkg.name},
                    },
                }
            ],
            success_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/billing?status=success",
            cancel_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/billing?status=cancel",
            metadata={
                "madrasti_kind": "school_subscription",
                "organisation_id": str(org.id),
                "package_code": pkg.code,
            },
            client_reference_id=f"school_subscription:{org.id}",
        )
        return {"provider": "stripe", "pay_url": session.url, "session_id": session.id}

    @router.post("/admin/schools/{org_id}/join-code/rotate")
    async def admin_school_join_rotate(
        org_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="School not found")
        org.join_code = None
        code = await _ensure_org_join_code(db, org)
        await db.commit()
        return {
            "organisation_id": org.id,
            "school_name": org.name,
            "join_code": code,
            "join_url": _join_url(code),
        }

    _DOC_KINDS = frozenset({"id", "dbs", "addr", "cert", "security", "other"})

    def store_tutor_media(tp: TutorProfile, kind: str, data: bytes, ext: str):
        if kind == "doc":
            path = account_documents.write_private(data, account_documents.ROOT / "tutors" / str(tp.id))
            return path, f"/api/v1/modules/ops/tutor/documents/{tp.id}/{path.name}"
        folder = _UPLOAD_ROOT / "tutors" / str(tp.id)
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / f"photo-{uuid.uuid4().hex[:12]}{ext}"
        path.write_bytes(data)
        return path, f"{settings.api_public_url.rstrip('/')}/uploads/tutors/{tp.id}/{path.name}"

    @router.get("/tutor/documents/{tutor_id}/{key}")
    async def tutor_document_file(tutor_id: int, key: str, db: AsyncSession = Depends(get_db),
                                  user: User = Depends(get_current_user)):
        tp = await db.get(TutorProfile, tutor_id)
        if not tp or (tp.user_id != user.id and user.global_role != GlobalRole.platform_admin):
            raise HTTPException(404, "Document not found")
        if not re.fullmatch(r"[a-f0-9]{32}", key):
            raise HTTPException(404, "Document not found")
        url = f"/api/v1/modules/ops/tutor/documents/{tutor_id}/{key}"
        doc = next((d for d in _cert_docs_list(tp.cert_docs_json) if d["url"] == url), None)
        path = account_documents.ROOT / "tutors" / str(tutor_id) / key
        if not doc or not path.is_file():
            raise HTTPException(404, "Document not found")
        return account_documents.private_response(path, account_documents.display_filename(doc["name"]))

    def _cert_docs_list(raw: str | None) -> list[dict]:
        if not raw:
            return []
        try:
            data = json.loads(raw)
            if isinstance(data, list):
                out = []
                for item in data:
                    if isinstance(item, dict) and item.get("url"):
                        kind = str(item.get("kind") or "cert").lower()
                        if kind not in _DOC_KINDS:
                            kind = "other"
                        out.append(
                            {
                                "url": str(item["url"]),
                                "name": str(item.get("name") or "Document"),
                                "kind": kind,
                                "description": str(item.get("description") or ""),
                            }
                        )
                    elif isinstance(item, str) and item.strip():
                        out.append(
                            {
                                "url": item.strip(),
                                "name": "Document",
                                "kind": "cert",
                                "description": "",
                            }
                        )
                return out
        except json.JSONDecodeError:
            return []
        return []

    async def _tutor_schools(db: AsyncSession, user_id: int) -> list[dict]:
        rows = (
            await db.execute(
                select(Membership, Organisation)
                .join(Organisation, Organisation.id == Membership.organisation_id)
                .where(
                    Membership.user_id == user_id,
                    Membership.role.in_(
                        [
                            MembershipRole.teacher,
                            MembershipRole.school_admin,
                            MembershipRole.school_manager,
                        ]
                    ),
                )
                .order_by(Organisation.name)
            )
        ).all()
        return [
            {
                "organisation_id": o.id,
                "school_name": o.name,
                "role": m.role.value if hasattr(m.role, "value") else str(m.role),
            }
            for m, o in rows
        ]

    async def _tutor_detail(db: AsyncSession, tp: TutorProfile) -> dict:
        from app.services.currency import format_money, normalize_currency

        u = await db.get(User, tp.user_id)
        schools = await _tutor_schools(db, tp.user_id)
        docs = _cert_docs_list(getattr(tp, "cert_docs_json", None))
        cur = normalize_currency(getattr(tp, "currency", None) or "gbp")
        rate = float(tp.rate_from_gbp) if tp.rate_from_gbp is not None else None
        return {
            "id": tp.id,
            "user_id": tp.user_id,
            "email": u.email if u else None,
            "full_name": u.full_name if u else tp.display_name,
            "display_name": tp.display_name,
            "display_name_ar": tp.display_name_ar,
            "slug": tp.slug,
            "bio": tp.bio,
            "bio_ar": tp.bio_ar,
            "subjects": tp.subjects,
            "city": tp.city,
            "country_code": tp.country_code,
            "currency": cur,
            "rate_from_gbp": rate,
            "rate_label": format_money(rate, cur) if rate is not None else None,
            "photo_url": account_photo(getattr(u, "avatar_url", None), tp.photo_url),
            "cert_docs": docs,
            "is_listed": tp.is_listed,
            "is_verified": tp.is_verified,
            "is_featured": tp.is_featured,
            "can_publish_paid": tp.can_publish_paid,
            "is_active": bool(u.is_active) if u else True,
            "connection": "school" if schools else "private",
            "schools": schools,
            "created_at": tp.created_at.isoformat() if tp.created_at else None,
        }

    @router.get("/admin/tutors")
    async def admin_tutors(
        q: str | None = None,
        limit: int = Query(100, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        stmt = select(TutorProfile).order_by(TutorProfile.display_name).limit(limit)
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(TutorProfile.display_name.ilike(like), TutorProfile.subjects.ilike(like), TutorProfile.slug.ilike(like))
            )
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for t in rows:
            detail = await _tutor_detail(db, t)
            out.append(
                {
                    "id": detail["id"],
                    "display_name": detail["display_name"],
                    "slug": detail["slug"],
                    "subjects": detail["subjects"],
                    "city": detail["city"],
                    "email": detail["email"],
                    "rate_from_gbp": detail["rate_from_gbp"],
                    "photo_url": detail["photo_url"],
                    "is_listed": detail["is_listed"],
                    "is_verified": detail["is_verified"],
                    "is_featured": detail["is_featured"],
                    "is_active": detail["is_active"],
                    "connection": detail["connection"],
                    "schools": detail["schools"],
                    "cert_count": len(detail["cert_docs"]),
                }
            )
        return out

    @router.get("/admin/tutors/{tutor_id}")
    async def admin_tutor_get(
        tutor_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        tp = await db.get(TutorProfile, tutor_id)
        if not tp:
            raise HTTPException(status_code=404, detail="Tutor not found")
        return await _tutor_detail(db, tp)

    @router.patch("/admin/tutors/{tutor_id}")
    async def admin_tutor_patch(
        tutor_id: int,
        payload: AdminTutorPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.currency import resolve_allowed

        _require_admin(user)
        tp = await db.get(TutorProfile, tutor_id)
        if not tp:
            raise HTTPException(status_code=404, detail="Tutor not found")
        data = payload.model_dump(exclude_unset=True)
        is_active = data.pop("is_active", None)
        cert_docs = data.pop("cert_docs", None)
        if "currency" in data and data["currency"] is not None:
            data["currency"] = await resolve_allowed(db, data["currency"])
        for k, v in data.items():
            if k == "country_code" and v:
                v = str(v).upper()[:2]
            setattr(tp, k, v)
        if cert_docs is not None:
            cleaned = []
            for item in cert_docs:
                url = str(item.get("url") or "").strip()
                if not url:
                    continue
                kind = str(item.get("kind") or "cert").lower()
                if kind not in _DOC_KINDS:
                    kind = "other"
                cleaned.append(
                    {
                        "url": url,
                        "name": str(item.get("name") or "Document"),
                        "kind": kind,
                        "description": str(item.get("description") or ""),
                    }
                )
            tp.cert_docs_json = json.dumps(cleaned) if cleaned else None
        if is_active is not None:
            u = await db.get(User, tp.user_id)
            if u:
                u.is_active = is_active
        await db.commit()
        await db.refresh(tp)
        return await _tutor_detail(db, tp)

    @router.post("/admin/tutors/{tutor_id}/media")
    async def admin_tutor_media(
        tutor_id: int,
        kind: str = Query(..., description="photo | doc"),
        doc_kind: str = Query("cert", description="id | dbs | cert | security | other"),
        doc_name: str | None = Query(None),
        description: str | None = Query(None),
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        kind_l = (kind or "").strip().lower()
        if kind_l not in ("photo", "doc", "cert"):
            raise HTTPException(status_code=400, detail="kind must be photo or doc")
        if kind_l == "cert":
            kind_l = "doc"
        tp = await db.get(TutorProfile, tutor_id)
        if not tp:
            raise HTTPException(status_code=404, detail="Tutor not found")
        raw_name = file.filename or "upload.bin"
        content = await file.read()
        content, ext = _normalize_media_upload(
            content,
            filename=raw_name,
            mime=file.content_type,
            force_image=(kind_l == "photo"),
            image_role="avatar" if kind_l == "photo" else "photo",
        )
        if kind_l == "doc":
            await db.refresh(tp, attribute_names=["cert_docs_json"], with_for_update=True)
        path, url = store_tutor_media(tp, kind_l, content, ext)
        if kind_l == "photo":
            tp.photo_url = url
            owner = await db.get(User, tp.user_id) if tp.user_id is not None else None
            if owner:
                owner.avatar_url = url
        else:
            dk = (doc_kind or "cert").strip().lower()
            if dk not in _DOC_KINDS:
                dk = "other"
            label_map = {
                "id": "ID document",
                "addr": "Proof of address",
                "dbs": "DBS / background check",
                "cert": "Teaching certificate",
                "security": "Security / clearance",
                "other": "Other document",
            }
            docs = _cert_docs_list(tp.cert_docs_json)
            docs.append(
                {
                    "url": url,
                    "name": (doc_name or "").strip() or Path(raw_name).name or label_map[dk],
                    "kind": dk,
                    "description": (description or "").strip()
                    or {
                        "id": "Government photo ID (passport / driving licence).",
                        "addr": "Proof of address.",
                        "dbs": "DBS or equivalent safeguarding background check.",
                        "cert": "Teaching or subject qualification certificate.",
                        "security": "Security clearance or school safeguarding document.",
                        "other": "Supporting verification document.",
                    }[dk],
                }
            )
            tp.cert_docs_json = json.dumps(docs)
        try:
            await db.commit()
        except Exception:
            account_documents.remove_private(path)
            raise
        await db.refresh(tp)
        return await _tutor_detail(db, tp)

    @router.get("/admin/users")
    async def admin_users(
        q: str | None = None,
        limit: int = Query(100, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        stmt = (
            select(User)
            .options(selectinload(User.memberships), selectinload(User.tutor_profile))
            .order_by(User.created_at.desc())
            .limit(limit)
        )
        if q:
            like = f"%{q}%"
            stmt = stmt.where(or_(User.email.ilike(like), User.full_name.ilike(like)))
        rows = (await db.execute(stmt)).scalars().all()
        return [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "global_role": u.global_role.value,
                "is_active": u.is_active,
                "memberships": [{"organisation_id": m.organisation_id, "role": m.role.value} for m in u.memberships],
                "is_tutor": bool(u.tutor_profile),
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in rows
        ]

    @router.patch("/admin/users/{user_id}")
    async def admin_patch_user(
        user_id: int,
        payload: UserActivePatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        target = await db.get(User, user_id)
        if not target:
            raise HTTPException(status_code=404, detail="User not found")
        if target.id == user.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="Cannot deactivate yourself")
        target.is_active = payload.is_active
        await db.commit()
        return {"ok": True, "id": target.id, "is_active": target.is_active}

    @router.get("/admin/orders")
    async def admin_orders(
        limit: int = Query(100, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        rows = (
            await db.execute(select(MarketplaceOrder).order_by(MarketplaceOrder.created_at.desc()).limit(limit))
        ).scalars().all()
        out = []
        for o in rows:
            product = await db.get(MarketplaceProduct, o.product_id)
            out.append(
                {
                    "id": o.id,
                    "buyer_name": o.buyer_name,
                    "buyer_email": o.buyer_email,
                    "product": product.name if product else f"#{o.product_id}",
                    "quantity": o.quantity,
                    "total_gbp": float(o.total_gbp),
                    "status": o.status,
                    "payment_provider": o.payment_provider,
                    "created_at": o.created_at.isoformat() if o.created_at else None,
                }
            )
        return out

    def _frappe_health() -> dict:
        from app.services import frappe_client

        return frappe_client.ping()

    # ---------- School ----------
    @router.get("/school/management")
    async def school_management_status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        from app.services.safeguarding import school_has_dsl

        published_at = getattr(org, "published_at", None)
        return {
            "open": await management_open(db, org),
            "demo": bool(getattr(org, "management_demo", False)),
            "name": org.name,
            "slug": org.slug,
            "safeguarding_ready": await school_has_dsl(db, org.id),
            "approval_status": school_approval_status(org),
            "approval_note": getattr(org, "approval_note", None),
            "is_listed": bool(org.is_listed),
            "is_verified": bool(org.is_verified),
            "published_at": published_at.isoformat() if published_at else None,
            "can_publish": school_approval_status(org) == "approved" and not bool(org.is_listed),
            "can_unpublish": bool(org.is_listed),
        }

    @router.get("/school/frappe")
    async def school_frappe_status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        await _school_org_id(db, user, enforce_management=False)
        return _frappe_health()

    @router.get("/admin/frappe")
    async def admin_frappe_status(
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        from app.services import frappe_client

        return frappe_client.inventory()

    @router.get("/school/reports")
    async def school_reports(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="hr_finance")
        students = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.organisation_id == org_id).order_by(StudentProfile.full_name)
            )
        ).scalars().all()
        classes = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.organisation_id == org_id).order_by(ClassGroup.name)
            )
        ).scalars().all()
        marks = (
            await db.execute(
                select(AttendanceMark.student_id, AttendanceMark.status, AttendanceSession.class_group_id)
                .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                .where(ClassGroup.organisation_id == org_id)
            )
        ).all()
        invoices = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org_id))
        ).scalars().all()
        staff = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.role.in_([MembershipRole.teacher, MembershipRole.assistant]),
                )
                .order_by(User.full_name)
            )
        ).all()
        by_student: dict[int, list[str]] = {}
        by_class: dict[int, list[str]] = {}
        for student_id, status, class_id in marks:
            by_student.setdefault(student_id, []).append(status)
            by_class.setdefault(class_id, []).append(status)
        fees_by_name: dict[str, list[FeeInvoice]] = {}
        for inv in invoices:
            key = (inv.student_name or "").strip().lower()
            fees_by_name.setdefault(key, []).append(inv)

        def rate(statuses: list[str]) -> str:
            if not statuses:
                return "—"
            present = sum(1 for s in statuses if s in ("present", "late"))
            return f"{int(round(100 * present / len(statuses)))}%"

        class_by_id = {c.id: c for c in classes}
        enrollments = (
            await db.execute(
                select(Enrollment).where(Enrollment.class_group_id.in_([c.id for c in classes] or [0]))
            )
        ).scalars().all() if classes else []
        class_of: dict[int, str] = {}
        headcount: dict[int, int] = {}
        for en in enrollments:
            if en.status != "Active":
                continue
            cg = class_by_id.get(en.class_group_id)
            if cg:
                class_of[en.student_id] = cg.name
                headcount[cg.id] = headcount.get(cg.id, 0) + 1

        student_rows = []
        for s in students:
            own = fees_by_name.get(s.full_name.strip().lower(), [])
            due = sum(float(i.amount_gbp or 0) for i in own if i.status in ("Due", "Overdue"))
            paid = sum(float(i.amount_gbp or 0) for i in own if i.status == "Paid")
            student_rows.append(
                {
                    "id": s.id,
                    "name": s.full_name,
                    "class_name": class_of.get(s.id),
                    "guardian": s.guardian_name,
                    "attendance": rate(by_student.get(s.id, [])),
                    "fees_due": round(due, 2),
                    "fees_paid": round(paid, 2),
                }
            )
        class_rows = []
        for c in classes:
            fees = []
            if c.semester_fees_json:
                try:
                    parsed = json.loads(c.semester_fees_json)
                    if isinstance(parsed, list):
                        fees = parsed
                except json.JSONDecodeError:
                    fees = []
            class_rows.append(
                {
                    "id": c.id,
                    "name": c.name,
                    "teacher": c.teacher_name,
                    "students": headcount.get(c.id, 0),
                    "attendance": rate(by_class.get(c.id, [])),
                    "semester_fees": fees,
                }
            )
        registers = (
            await db.execute(
                select(AttendanceSession.class_group_id, func.count())
                .join(ClassGroup, ClassGroup.id == AttendanceSession.class_group_id)
                .where(ClassGroup.organisation_id == org_id)
                .group_by(AttendanceSession.class_group_id)
            )
        ).all()
        registers_by_class = {cid: int(n) for cid, n in registers}
        teacher_rows = []
        for m, u in staff:
            owned = [c for c in classes if c.teacher_user_id == u.id or (c.teacher_name or "").strip().lower() == u.full_name.strip().lower()]
            teacher_rows.append(
                {
                    "name": u.full_name,
                    "email": u.email,
                    "role": m.role.value if hasattr(m.role, "value") else str(m.role),
                    "classes": [c.name for c in owned],
                    "registers": sum(registers_by_class.get(c.id, 0) for c in owned),
                }
            )
        org = await db.get(Organisation, org_id)
        currency = (getattr(org, "currency", None) or "gbp") if org else "gbp"
        expenses = (
            await db.execute(
                select(SchoolExpense)
                .where(SchoolExpense.organisation_id == org_id)
                .order_by(SchoolExpense.expense_on.desc())
            )
        ).scalars().all()
        today = date.today()
        month_keys: list[str] = []
        year, month = today.year, today.month
        for _ in range(6):
            month_keys.append(f"{year:04d}-{month:02d}")
            month -= 1
            if month == 0:
                month, year = 12, year - 1
        month_keys.reverse()
        income_m = {key: 0.0 for key in month_keys}
        expense_m = {key: 0.0 for key in month_keys}
        collected = outstanding = overdue = 0.0
        for inv in invoices:
            amount = float(inv.amount_gbp or 0)
            if inv.status == "Paid":
                collected += amount
                stamp = inv.paid_at or inv.created_at
                if stamp is not None:
                    key = stamp.date().isoformat()[:7] if hasattr(stamp, "date") else str(stamp)[:7]
                    if key in income_m:
                        income_m[key] += amount
            elif inv.status in ("Due", "Overdue"):
                outstanding += amount
                if inv.status == "Overdue" or (inv.due_on and inv.due_on < today):
                    overdue += amount
        teacher_due = 0.0
        try:
            from app.models import TeacherPayment

            teacher_due = float(
                (
                    await db.execute(
                        select(func.coalesce(func.sum(TeacherPayment.amount), 0)).where(
                            TeacherPayment.organisation_id == org_id,
                            TeacherPayment.status == "Due",
                        )
                    )
                ).scalar_one()
                or 0
            )
        except Exception:
            teacher_due = 0.0
        by_category: dict[str, float] = {}
        spent = 0.0
        recent_expenses = []
        for ex in expenses:
            amount = float(ex.amount or 0)
            spent += amount
            by_category[ex.category] = by_category.get(ex.category, 0.0) + amount
            key = ex.expense_on.isoformat()[:7]
            if key in expense_m:
                expense_m[key] += amount
            if len(recent_expenses) < 12:
                recent_expenses.append(
                    {
                        "id": ex.id,
                        "expense_no": ex.expense_no,
                        "expense_on": ex.expense_on.isoformat(),
                        "category": ex.category,
                        "payee": ex.payee,
                        "description": ex.description,
                        "amount": round(amount, 2),
                        "payment_method": ex.payment_method,
                    }
                )
        return {
            "students": student_rows,
            "classes": class_rows,
            "teachers": teacher_rows,
            "finance": {
                "currency": currency,
                "collected": round(collected, 2),
                "outstanding": round(outstanding, 2),
                "overdue": round(overdue, 2),
                "expenses": round(spent, 2),
                "net": round(collected - spent, 2),
                "teacher_pay_due": round(teacher_due, 2),
                "categories": [
                    {"category": name, "amount": round(total, 2)}
                    for name, total in sorted(by_category.items(), key=lambda item: item[1], reverse=True)
                ],
                "months": [
                    {"month": key, "income": round(income_m[key], 2), "expenses": round(expense_m[key], 2)}
                    for key in month_keys
                ],
                "recent_expenses": recent_expenses,
            },
        }

    @router.get("/school/settings")
    async def school_settings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        from app.services.currency import normalize_currency

        details = details_dict(getattr(org, "details_json", None))
        uname = (user.full_name or "").strip().split()
        return {
            "id": org.id,
            "name": org.name,
            "name_ar": org.name_ar,
            "slug": org.slug,
            "description": org.description,
            "description_ar": org.description_ar,
            "city": org.city,
            "address": org.address,
            "country_code": org.country_code,
            "currency": normalize_currency(getattr(org, "currency", None) or "gbp"),
            "phone": org.phone,
            "email": org.email,
            "website": org.website,
            "logo_url": org.logo_url,
            "cover_image_url": org.cover_image_url,
            "gallery": _gallery_list(org.gallery_json),
            "latitude": float(org.latitude) if org.latitude is not None else None,
            "longitude": float(org.longitude) if org.longitude is not None else None,
            "place_id": org.place_id,
            "postcode": school_postcode(getattr(org, "details_json", None)),
            **school_company(getattr(org, "details_json", None)),
            "is_trusted": school_is_trusted(school_approval_status(org), getattr(org, "details_json", None)),
            "is_listed": org.is_listed,
            "is_verified": org.is_verified,
            "approval_status": school_approval_status(org),
            "approval_note": getattr(org, "approval_note", None),
            "submitted_at": org.submitted_at.isoformat() if getattr(org, "submitted_at", None) else None,
            "published_at": org.published_at.isoformat() if getattr(org, "published_at", None) else None,
            "join_code": org.join_code,
            "details": details,
            "teaching": details.get("teaching") if isinstance(details.get("teaching"), list) else [],
            "contact_first_name": details.get("firstName") or (uname[0] if uname else ""),
            "contact_last_name": details.get("lastName") or (" ".join(uname[1:]) if len(uname) > 1 else ""),
            "contact_email": org.email or user.email,
            "contact_mobile": org.phone or getattr(user, "phone", None),
        }

    @router.patch("/school/settings")
    async def school_settings_patch(
        payload: OrgPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.currency import resolve_allowed

        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        data = payload.model_dump(exclude_unset=True)
        data.pop("is_listed", None)
        gallery = data.pop("gallery", None)
        details = data.pop("details", None)
        teaching = data.pop("teaching", None) if "teaching" in data else None
        teaching_set = "teaching" in payload.model_fields_set
        postcode = data.pop("postcode", None) if "postcode" in data else None
        postcode_set = "postcode" in payload.model_fields_set
        company_payload = {
            key: data.pop(key)
            for key in ("company_registered_name", "company_number", "ico_number")
            if key in data
        }
        contact_first = data.pop("contact_first_name", None)
        contact_last = data.pop("contact_last_name", None)
        try:
            if "latitude" in data:
                data["latitude"] = clean_coordinate(data["latitude"], latitude=True)
            if "longitude" in data:
                data["longitude"] = clean_coordinate(data["longitude"], latitude=False)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if "currency" in data and data["currency"] is not None:
            data["currency"] = await resolve_allowed(db, data["currency"])
        for k, v in data.items():
            if k == "country_code" and v:
                v = str(v).upper()[:2]
            setattr(org, k, v)
        if gallery is not None:
            cleaned = [str(x).strip() for x in gallery if str(x).strip()]
            org.gallery_json = json.dumps(cleaned) if cleaned else None
        existing_details = details_dict(getattr(org, "details_json", None))
        if details is not None and isinstance(details, dict):
            existing_details.update(details)
        if company_payload:
            apply_company_details(existing_details, company_payload)
            org.details_json = json.dumps(existing_details) if existing_details else None
        if teaching_set:
            from app.models.ops import TeachingCatalogOption
            from app.services.school_modules import clean_teaching

            allowed = set(
                (
                    await db.execute(
                        select(TeachingCatalogOption.code).where(
                            TeachingCatalogOption.category == "subject",
                            TeachingCatalogOption.is_active.is_(True),
                        )
                    )
                ).scalars().all()
            )
            # Keep subjects the school already teaches when admin hides them from discovery.
            from app.services.school_modules import teaching_from_details

            for item in teaching_from_details(org.details_json):
                code = str(item.get("subject_code") or "").strip().lower()
                if code:
                    allowed.add(code)
            existing_details["teaching"] = clean_teaching(teaching, allowed)
            org.details_json = json.dumps(existing_details) if existing_details else None
        if postcode_set:
            cleaned_postcode = clean_postcode(postcode if isinstance(postcode, str) or postcode is None else str(postcode))
            if cleaned_postcode:
                existing_details["postcode"] = cleaned_postcode
            else:
                existing_details.pop("postcode", None)
            org.details_json = json.dumps(existing_details) if existing_details else None
        if contact_first is not None:
            existing_details["firstName"] = contact_first
        if contact_last is not None:
            existing_details["lastName"] = contact_last
        if details is not None or contact_first is not None or contact_last is not None:
            # Keep identity mirrors in details for registration UI round-trip
            if data.get("name"):
                existing_details["publicName"] = data["name"]
                existing_details["school_name"] = data["name"]
            if data.get("address"):
                existing_details["address"] = data["address"]
                existing_details.setdefault("addr1", data["address"])
            if data.get("city"):
                existing_details["city"] = data["city"]
            if data.get("email"):
                existing_details["email"] = data["email"]
                existing_details.setdefault("publicEmail", data["email"])
            if data.get("phone"):
                existing_details["mobile"] = data["phone"]
                existing_details.setdefault("phone", data["phone"])
            if data.get("website"):
                existing_details["website"] = data["website"]
            if getattr(org, "logo_url", None):
                existing_details["logo"] = {
                    "name": "logo",
                    "url": org.logo_url,
                    "kind": "logo",
                }
            if getattr(org, "cover_image_url", None):
                existing_details["cover"] = {
                    "name": "cover",
                    "url": org.cover_image_url,
                    "kind": "cover",
                }
            org.details_json = json.dumps(existing_details) if existing_details else None
            await _apply_school_package(db, org.id, existing_details.get("package"))
            existing_details.pop("publicListing", None)
        full = " ".join(
            p for p in [
                str(existing_details.get("firstName") or contact_first or "").strip(),
                str(existing_details.get("lastName") or contact_last or "").strip(),
            ]
            if p
        ).strip()
        if full:
            user.full_name = full
        if data.get("phone"):
            user.phone = data["phone"]
        await db.commit()
        return {"ok": True, "details": existing_details}

    @router.post("/school/media")
    async def school_media_upload(
        kind: str = Query(..., description="logo | cover | gallery | reg | charity | other"),
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        org = await _save_org_media(db, org, kind, file)
        details: dict = {}
        if getattr(org, "details_json", None):
            try:
                details = json.loads(org.details_json) or {}
            except Exception:
                details = {}
        kind_l = (kind or "").strip().lower()
        uploaded = None
        if kind_l == "logo":
            uploaded = {"name": file.filename or "logo", "url": org.logo_url, "kind": "logo"}
        elif kind_l == "cover":
            uploaded = {"name": file.filename or "cover", "url": org.cover_image_url, "kind": "cover"}
        elif kind_l in _DOC_KINDS:
            key = "regDoc" if kind_l == "reg" else "charityDoc" if kind_l == "charity" else None
            if key and isinstance(details.get(key), dict):
                uploaded = details[key]
            else:
                docs = details.get("docs") if isinstance(details.get("docs"), list) else []
                uploaded = docs[-1] if docs else None
        return {
            "ok": True,
            "logo_url": org.logo_url,
            "cover_image_url": org.cover_image_url,
            "gallery": _gallery_list(org.gallery_json),
            "url": (uploaded or {}).get("url") if isinstance(uploaded, dict) else None,
            "name": (uploaded or {}).get("name") if isinstance(uploaded, dict) else (file.filename or "file"),
            "kind": kind_l,
            "details": details,
        }

    async def _school_admin_org(db: AsyncSession, user: User) -> Organisation:
        result = await db.execute(
            select(Membership).where(
                Membership.user_id == user.id,
                Membership.role == MembershipRole.school_admin,
            )
        )
        membership = result.scalars().first()
        if membership is None:
            raise HTTPException(status_code=403, detail="School admin only")
        org = await db.get(Organisation, membership.organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org

    @router.post("/school/submit-approval")
    async def school_submit_approval(
        payload: dict | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _school_admin_org(db, user)
        status = school_approval_status(org)
        if status == "approved":
            raise HTTPException(status_code=409, detail="This school is already approved")
        if status == "pending":
            raise HTTPException(status_code=409, detail="This school is already waiting for approval")
        if not (org.description or "").strip():
            raise HTTPException(status_code=400, detail="Add a school description before submitting for approval")
        if not bool((payload or {}).get("terms_accepted")):
            raise HTTPException(status_code=400, detail="Accept the Terms & Conditions before submitting for approval")
        details = details_dict(getattr(org, "details_json", None))
        details["terms_accepted"] = True
        details["terms_accepted_at"] = datetime.now(timezone.utc).isoformat()
        org.details_json = json.dumps(details)
        org.approval_status = "pending"
        org.approval_note = None
        org.submitted_at = datetime.now(timezone.utc)
        org.is_listed = False
        await _notify_platform_admins(
            db,
            title="School waiting for approval",
            body=f"{org.name} submitted its profile for review.",
            kind="school_approval",
        )
        await db.commit()
        return {
            "ok": True,
            "approval_status": org.approval_status,
            "submitted_at": org.submitted_at.isoformat() if org.submitted_at else None,
        }

    @router.post("/school/publish")
    async def school_publish(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _school_admin_org(db, user)
        if school_approval_status(org) != "approved":
            raise HTTPException(status_code=403, detail="Admin approval is required before publishing")
        from app.services.school_modules import teaching_from_details

        teaching = teaching_from_details(getattr(org, "details_json", None))
        if not any(isinstance(item, dict) and item.get("days") for item in teaching):
            raise HTTPException(status_code=400, detail="Add the subjects and days this school teaches before publishing")
        org.is_listed = True
        org.published_at = datetime.now(timezone.utc)
        await db.commit()
        return {
            "ok": True,
            "is_listed": True,
            "published_at": org.published_at.isoformat() if org.published_at else None,
            "slug": org.slug,
        }

    @router.post("/school/unpublish")
    async def school_unpublish(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _school_admin_org(db, user)
        org.is_listed = False
        await db.commit()
        return {
            "ok": True,
            "is_listed": False,
            "published_at": org.published_at.isoformat() if getattr(org, "published_at", None) else None,
            "slug": org.slug,
        }

    @router.get("/school/subscription")
    async def school_subscription_get(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        sub = (
            await db.execute(
                select(SchoolSubscription)
                .where(SchoolSubscription.organisation_id == org_id)
                .order_by(SchoolSubscription.updated_at.desc())
            )
        ).scalars().first()
        if not sub:
            return {"ok": True, "subscription": None}
        pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
        return {
            "ok": True,
            "subscription": {
                "id": sub.id,
                "plan": sub.plan,
                "status": sub.status,
                "amount_gbp": float(sub.amount_gbp or 0),
                "package_id": sub.package_id,
                "package": _package_out(pkg) if pkg else None,
            },
        }

    @router.get("/school/modules")
    async def school_modules_catalog(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.school_modules import FREE_PAGES, PAGE_MODULE, list_offers, offer_out, open_module_codes

        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        opened = await open_module_codes(db, org)
        offers = [offer_out(row) | {"open": row.code in opened} for row in await list_offers(db)]
        return {
            "free_pages": sorted(FREE_PAGES),
            "page_module": PAGE_MODULE,
            "open_modules": sorted(opened),
            "modules": offers,
        }

    @router.post("/school/modules/checkout")
    async def school_modules_checkout(
        payload: dict,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.services.platform_settings import payment_config_dict
        from app.services.school_modules import list_offers, open_module_codes

        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        if not any(m.organisation_id == org_id and m.role == MembershipRole.school_admin for m in (user.memberships or [])):
            raise HTTPException(status_code=403, detail="Only the school admin can subscribe")
        codes = [str(code) for code in (payload.get("codes") or []) if str(code).strip()]
        offers = {row.code: row for row in await list_offers(db)}
        opened = await open_module_codes(db, org)
        chosen = []
        for code in codes:
            if code not in offers:
                raise HTTPException(status_code=400, detail=f"Unknown module {code}")
            if code not in opened:
                chosen.append(offers[code])
        if not chosen:
            raise HTTPException(status_code=400, detail="Select at least one module that is not already open")
        cfg = await payment_config_dict(db)
        key = (cfg.get("stripe_secret_key") or "").strip()
        if not key:
            raise HTTPException(status_code=503, detail="Stripe is not configured")
        import stripe

        stripe.api_key = key
        session = stripe.checkout.Session.create(
            mode="subscription",
            customer_email=user.email,
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": "gbp",
                        "unit_amount": int(Decimal(str(row.price_gbp or 0)) * 100),
                        "recurring": {"interval": "month"},
                        "product_data": {"name": row.name},
                    },
                }
                for row in chosen
            ],
            success_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/modules?status=success",
            cancel_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/modules?status=cancel",
            metadata={
                "madrasti_kind": "school_modules",
                "organisation_id": str(org.id),
                "module_codes": ",".join(row.code for row in chosen),
            },
            client_reference_id=f"school_modules:{org.id}",
        )
        return {"provider": "stripe", "pay_url": session.url, "session_id": session.id}

    @router.get("/admin/school-modules")
    async def admin_school_modules(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.services.school_modules import list_offers, offer_out

        _require_admin(user)
        return [offer_out(row) for row in await list_offers(db, active_only=False)]

    @router.patch("/admin/school-modules/{code}")
    async def admin_patch_school_module(
        code: str,
        payload: dict,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.models.school_module import SchoolModuleOffer
        from app.services.school_modules import offer_out

        _require_admin(user)
        row = (
            await db.execute(select(SchoolModuleOffer).where(SchoolModuleOffer.code == code))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Module not found")
        if "name" in payload and str(payload.get("name") or "").strip():
            row.name = str(payload["name"]).strip()[:120]
        if "description" in payload and str(payload.get("description") or "").strip():
            row.description = str(payload["description"]).strip()
        if "price_gbp" in payload:
            row.price_gbp = Decimal(str(payload["price_gbp"]))
        if "is_active" in payload:
            row.is_active = bool(payload["is_active"])
        await db.commit()
        await db.refresh(row)
        return offer_out(row)

    @router.get("/marketing/banners")
    async def public_marketing_banners(db: AsyncSession = Depends(get_db)) -> list[dict]:
        from app.services.school_modules import school_module_open

        rows = (
            await db.execute(
                select(MarketingCampaign)
                .where(
                    MarketingCampaign.channel == "ads",
                    MarketingCampaign.status == "Active",
                    MarketingCampaign.organisation_id.is_not(None),
                )
                .order_by(MarketingCampaign.updated_at.desc())
                .limit(8)
            )
        ).scalars().all()
        out = []
        for row in rows:
            org = await db.get(Organisation, row.organisation_id) if row.organisation_id else None
            if org is None or not org.is_listed:
                continue
            if not await school_module_open(db, org, "marketing"):
                continue
            out.append(
                {
                    "id": row.id,
                    "name": row.name,
                    "message": row.message,
                    "school_name": org.name,
                    "slug": org.slug,
                    "logo_url": org.logo_url,
                }
            )
        return out

    def _staff_docs_list(raw: str | None) -> list[dict]:
        if not raw:
            return []
        try:
            data = json.loads(raw)
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _parse_staff_dob(raw: str | None):
        if not raw:
            return None
        from datetime import date as date_cls

        try:
            return date_cls.fromisoformat(str(raw)[:10])
        except ValueError as e:
            raise HTTPException(status_code=400, detail="Invalid date_of_birth") from e

    async def _ensure_staff_profile(db: AsyncSession, *, org_id: int, user_id: int) -> SchoolStaffProfile:
        row = (
            await db.execute(
                select(SchoolStaffProfile).where(
                    SchoolStaffProfile.organisation_id == org_id,
                    SchoolStaffProfile.user_id == user_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = SchoolStaffProfile(organisation_id=org_id, user_id=user_id)
            db.add(row)
            await db.flush()
        return row

    def _assistant_tasks_list(raw: str | None) -> list[str]:
        if not raw:
            return []
        try:
            data = json.loads(raw)
            return [str(x) for x in data] if isinstance(data, list) else []
        except Exception:
            return []

    def _staff_detail_out(
        *,
        membership: Membership,
        profile: SchoolStaffProfile | None,
        u: User | None,
        linked_teacher_name: str | None = None,
    ) -> dict:
        docs = _staff_docs_list(getattr(profile, "docs_json", None) if profile else None)
        first = getattr(profile, "first_name", None) if profile else None
        last = getattr(profile, "last_name", None) if profile else None
        full = (u.full_name if u else None) or " ".join(p for p in [first or "", last or ""] if p).strip()
        linked_id = getattr(profile, "linked_teacher_user_id", None) if profile else None
        tasks = _assistant_tasks_list(getattr(profile, "assistant_tasks_json", None) if profile else None)
        return {
            "membership_id": membership.id,
            "user_id": membership.user_id,
            "email": u.email if u else None,
            "full_name": full,
            "first_name": first,
            "last_name": last,
            "phone": getattr(profile, "phone", None) if profile else getattr(u, "phone", None),
            "address": getattr(profile, "address", None) if profile else None,
            "country": getattr(profile, "country", None) if profile else getattr(u, "country_code", None),
            "date_of_birth": (
                profile.date_of_birth.isoformat()
                if profile and getattr(profile, "date_of_birth", None)
                else None
            ),
            "title": getattr(profile, "title", None) if profile else None,
            "notes": getattr(profile, "notes", None) if profile else None,
            "photo_url": getattr(profile, "photo_url", None) if profile else None,
            "role": membership.role.value,
            "is_active": u.is_active if u else None,
            "frozen": not bool(u.is_active) if u else None,
            "linked_teacher_user_id": linked_id,
            "linked_teacher_name": linked_teacher_name,
            "assistant_tasks": tasks,
            "docs": docs,
            "cert_docs": docs,
        }

    async def _send_staff_join_qr(
        db: AsyncSession,
        *,
        org: Organisation,
        staff_user: User,
        role: MembershipRole,
        invited_by: str | None,
        message: str | None,
        send_email: bool,
    ) -> dict:
        from urllib.parse import quote
        from datetime import timedelta

        email = (staff_user.email or "").strip().lower()
        if not email:
            raise HTTPException(status_code=400, detail="Staff email required")
        # Unique short invite code
        short = None
        for _ in range(30):
            candidate = "".join(secrets.choice(_JOIN_ALPHABET) for _ in range(6))
            clash = (
                await db.execute(select(TeacherInvite).where(TeacherInvite.short_code == candidate))
            ).scalar_one_or_none()
            if clash is None:
                short = candidate
                break
        if not short:
            raise HTTPException(status_code=500, detail="Could not allocate invite code")
        invite = TeacherInvite(
            organisation_id=org.id,
            email=email,
            teacher_name=staff_user.full_name,
            role=role.value,
            token=secrets.token_urlsafe(24),
            short_code=short,
            message=message
            or f"You were added as {role.value.replace('_', ' ')} at {org.name}. Scan the QR or open the link to join.",
            status="pending",
            invited_by=invited_by,
            expires_at=datetime.now(timezone.utc) + timedelta(days=30),
        )
        db.add(invite)
        await db.flush()
        base = settings.hub_public_url.rstrip("/")
        invite_url = f"{base}/invite/teacher?code={short}"
        qr_img = f"https://api.qrserver.com/v1/create-qr-code/?size=280x280&data={quote(invite_url, safe='')}"
        if send_email:
            send_template(
                "staff_invite",
                email,
                name=staff_user.full_name or "",
                email=email,
                school_name=org.name,
                role=role.value,
                invite_url=invite_url,
                invite_code=short,
                qr_url=qr_img,
                message=message or "",
            )
        return {
            "ok": True,
            "email": email,
            "role": role.value,
            "invite_code": short,
            "join_url": invite_url,
            "qr_image_url": qr_img,
            "user_id": staff_user.id,
        }

    @router.get("/school/parents")
    async def school_parents(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org_id = await _school_org_id(db, user, module="students")
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org_id))
        ).scalars().all()
        memberships = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.role == MembershipRole.parent,
                )
                .order_by(User.full_name)
            )
        ).all()
        by_email: dict[str, dict] = {}
        for m, u in memberships:
            email = (u.email or "").strip().lower()
            if not email:
                continue
            kids = [
                {"id": s.id, "full_name": s.full_name, "year_label": s.year_label, "status": s.status}
                for s in students
                if _student_linked_to_parent(s, email, u.id)
            ]
            by_email[email] = {
                "user_id": u.id,
                "membership_id": m.id,
                "full_name": u.full_name or email,
                "email": email,
                "phone": getattr(u, "phone", None),
                "is_active": bool(u.is_active),
                "frozen": not bool(u.is_active),
                "children_count": len(kids),
                "children": kids,
                "via": "membership",
            }
        for s in students:
            email = (s.guardian_email or "").strip().lower()
            if not email and s.parent_user_id:
                owner = next((row for row in by_email.values() if row.get("user_id") == s.parent_user_id), None)
                email = str(owner.get("email") or "") if owner else ""
            if not email:
                continue
            if email not in by_email:
                by_email[email] = {
                    "user_id": None,
                    "membership_id": None,
                    "full_name": s.guardian_name or email,
                    "email": email,
                    "phone": s.guardian_phone,
                    "is_active": True,
                    "frozen": False,
                    "children_count": 0,
                    "children": [],
                    "via": "guardian",
                }
            row = by_email[email]
            if not any(c["id"] == s.id for c in row["children"]):
                row["children"].append(
                    {
                        "id": s.id,
                        "full_name": s.full_name,
                        "year_label": s.year_label,
                        "status": s.status,
                    }
                )
                row["children_count"] = len(row["children"])
            if not row.get("phone") and s.guardian_phone:
                row["phone"] = s.guardian_phone
            if row.get("via") == "guardian" and s.guardian_name and row["full_name"] == email:
                row["full_name"] = s.guardian_name

        invoices = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org_id))
        ).scalars().all()
        unpaid = [inv for inv in invoices if inv.status in ("Due", "Overdue")]
        for row in by_email.values():
            child_ids = {c["id"] for c in row["children"]}
            email = str(row.get("email") or "")
            matched = [
                inv
                for inv in unpaid
                if (inv.payer_email or "").strip().lower() == email
                or (inv.student_id is not None and inv.student_id in child_ids)
            ]
            row["unpaid_invoice_count"] = len(matched)
            row["unpaid_total"] = float(sum((inv.amount_gbp or 0) for inv in matched))
            row["has_unpaid_invoice"] = bool(matched)
            row["grades"] = sorted(
                {str(c.get("year_label") or "").strip() for c in row["children"] if str(c.get("year_label") or "").strip()}
            )
        from app.models import ParentInvite

        pending_invites = (
            await db.execute(
                select(ParentInvite).where(
                    ParentInvite.organisation_id == org_id,
                    ParentInvite.status == "pending",
                )
            )
        ).scalars().all()
        pending_by_email = {(inv.email or "").strip().lower(): inv for inv in pending_invites}
        can_invite = await _school_can_edit_parents(db, user, org_id)
        for row in by_email.values():
            email = str(row.get("email") or "")
            pending = pending_by_email.get(email)
            joined = row.get("membership_id") is not None
            row["joined"] = joined
            row["invite_pending"] = bool(pending) and not joined
            row["invite_id"] = pending.id if pending and not joined else None
            row["can_invite"] = can_invite
            if row.get("frozen"):
                row["join_status"] = "frozen"
            elif joined:
                row["join_status"] = "joined"
            elif pending:
                row["join_status"] = "invited"
            else:
                row["join_status"] = "not_invited"
        return sorted(by_email.values(), key=lambda r: str(r.get("full_name") or "").lower())

    @router.get("/school/parents/detail")
    async def school_parent_detail(
        email: str = Query(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="students")
        email_l = email.strip().lower()
        year = datetime.now(timezone.utc).year
        year_start = date(year, 1, 1)
        year_end = date(year, 12, 31)

        parent_user = (
            await db.execute(select(User).where(func.lower(User.email) == email_l))
        ).scalar_one_or_none()
        membership = None
        if parent_user:
            membership = (
                await db.execute(
                    select(Membership).where(
                        Membership.organisation_id == org_id,
                        Membership.user_id == parent_user.id,
                        Membership.role == MembershipRole.parent,
                    )
                )
            ).scalar_one_or_none()

        all_students = (
            await db.execute(
                select(StudentProfile)
                .where(StudentProfile.organisation_id == org_id)
                .order_by(StudentProfile.full_name)
            )
        ).scalars().all()
        parent_user_id = parent_user.id if parent_user else None
        children = [
            s for s in all_students if _student_linked_to_parent(s, email_l, parent_user_id)
        ]

        invoices_all = (
            await db.execute(
                select(FeeInvoice)
                .where(
                    FeeInvoice.organisation_id == org_id,
                    func.lower(FeeInvoice.payer_email) == email_l,
                )
                .order_by(FeeInvoice.due_on.desc(), FeeInvoice.created_at.desc())
            )
        ).scalars().all()
        invoices = [
            i
            for i in invoices_all
            if (i.due_on and year_start <= i.due_on <= year_end)
            or (
                i.created_at
                and i.created_at.year == year
            )
        ]
        due_to_pay = [i for i in invoices if i.status in ("Due", "Overdue")]

        full_name = (
            (parent_user.full_name if parent_user else None)
            or next((s.guardian_name for s in children if s.guardian_name), None)
            or email_l
        )
        phone = (
            (getattr(parent_user, "phone", None) if parent_user else None)
            or next((s.guardian_phone for s in children if s.guardian_phone), None)
        )

        return {
            "user_id": parent_user.id if parent_user else None,
            "membership_id": membership.id if membership else None,
            "full_name": full_name,
            "email": email_l,
            "phone": phone,
            "is_active": bool(parent_user.is_active) if parent_user else True,
            "frozen": (not bool(parent_user.is_active)) if parent_user else False,
            "has_account": parent_user is not None,
            "can_edit": await _school_can_edit_parents(db, user, org_id),
            "login_locked": await _parent_login_locked(db, parent_user),
            "school_students": [
                {
                    "id": s.id,
                    "full_name": s.full_name,
                    "year_label": s.year_label,
                    "guardian_email": s.guardian_email,
                    "linked": _student_linked_to_parent(s, email_l, parent_user_id),
                }
                for s in all_students
            ],
            "year": year,
            "children": [
                {
                    "id": s.id,
                    "full_name": s.full_name,
                    "year_label": s.year_label,
                    "status": s.status,
                    "guardian_phone": s.guardian_phone,
                }
                for s in children
            ],
            "invoices": [
                {
                    "id": i.id,
                    "invoice_no": i.invoice_no,
                    "description": i.description,
                    "student_name": i.student_name,
                    "amount": float(i.amount_gbp or 0),
                    "currency": (i.currency or "gbp").upper(),
                    "status": i.status,
                    "due_on": i.due_on.isoformat() if i.due_on else None,
                    "paid_at": i.paid_at.isoformat() if i.paid_at else None,
                }
                for i in invoices
            ],
            "invoices_to_pay": [
                {
                    "id": i.id,
                    "invoice_no": i.invoice_no,
                    "description": i.description,
                    "student_name": i.student_name,
                    "amount": float(i.amount_gbp or 0),
                    "currency": (i.currency or "gbp").upper(),
                    "status": i.status,
                    "due_on": i.due_on.isoformat() if i.due_on else None,
                }
                for i in due_to_pay
            ],
            "invoices_to_pay_total": float(sum((i.amount_gbp or 0) for i in due_to_pay)),
        }

    @router.patch("/school/parents")
    async def school_parent_update(
        payload: SchoolParentPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="students")
        if not await _school_can_edit_parents(db, user, org_id):
            raise HTTPException(status_code=403, detail="School administrators only")

        email_l = _contact_email(payload.email)
        parent_user = (
            await db.execute(select(User).where(func.lower(User.email) == email_l))
        ).scalar_one_or_none()
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org_id))
        ).scalars().all()
        linked = [
            s
            for s in students
            if _student_linked_to_parent(s, email_l, parent_user.id if parent_user else None)
        ]
        membership = None
        if parent_user:
            membership = (
                await db.execute(
                    select(Membership).where(
                        Membership.organisation_id == org_id,
                        Membership.user_id == parent_user.id,
                        Membership.role == MembershipRole.parent,
                    )
                )
            ).scalar_one_or_none()
        if not linked and membership is None:
            raise HTTPException(status_code=404, detail="Parent not found at this school")

        login_locked = await _parent_login_locked(db, parent_user)
        next_name = (payload.full_name or "").strip() if payload.full_name is not None else None
        next_phone = (payload.phone or "").strip() if payload.phone is not None else None
        next_email = _contact_email(payload.new_email) if payload.new_email else email_l
        if payload.full_name is not None and not next_name:
            raise HTTPException(status_code=400, detail="Parent name is required")

        if login_locked and (
            (next_name is not None and parent_user and next_name != (parent_user.full_name or ""))
            or next_email != email_l
            or (payload.phone is not None and parent_user and (next_phone or None) != (parent_user.phone or None))
        ):
            raise HTTPException(
                status_code=400,
                detail="This login belongs to a school, tutor, or admin account. Change only the student links.",
            )

        if next_email != email_l:
            clash = (
                await db.execute(select(User).where(func.lower(User.email) == next_email))
            ).scalar_one_or_none()
            if clash is not None and (parent_user is None or clash.id != parent_user.id):
                raise HTTPException(status_code=409, detail="Another account already uses this email")
            if parent_user is not None:
                parent_user.email = next_email
            for student in (
                await db.execute(
                    select(StudentProfile).where(func.lower(StudentProfile.guardian_email) == email_l)
                )
            ).scalars().all():
                student.guardian_email = next_email
            for invoice in (
                await db.execute(select(FeeInvoice).where(func.lower(FeeInvoice.payer_email) == email_l))
            ).scalars().all():
                invoice.payer_email = next_email
            from app.models import ParentInvite

            for invite in (
                await db.execute(
                    select(ParentInvite).where(
                        ParentInvite.organisation_id == org_id,
                        func.lower(ParentInvite.email) == email_l,
                        ParentInvite.status == "pending",
                    )
                )
            ).scalars().all():
                invite.email = next_email

        if parent_user is not None and not login_locked:
            if next_name:
                parent_user.full_name = next_name
            if payload.phone is not None:
                parent_user.phone = next_phone or None

        if parent_user is None and next_email != email_l:
            parent_user = (
                await db.execute(select(User).where(func.lower(User.email) == next_email))
            ).scalar_one_or_none()

        desired_ids = set(payload.student_ids) if payload.student_ids is not None else {s.id for s in linked}
        by_id = {s.id: s for s in students}
        missing = [sid for sid in desired_ids if sid not in by_id]
        if missing:
            raise HTTPException(status_code=404, detail="Student not found")

        display_name = next_name or (parent_user.full_name if parent_user else None) or next(
            (s.guardian_name for s in linked if s.guardian_name), None
        )
        display_phone = next_phone if payload.phone is not None else (
            (parent_user.phone if parent_user else None)
            or next((s.guardian_phone for s in linked if s.guardian_phone), None)
        )

        from app.services.family import attach_parent_by_guardian_email

        linked_ids = {s.id for s in linked}
        for student in students:
            if student.id in desired_ids:
                student.guardian_email = next_email
                if display_name:
                    student.guardian_name = display_name
                if payload.phone is not None or not student.guardian_phone:
                    student.guardian_phone = display_phone
                await attach_parent_by_guardian_email(db, student)
                if parent_user is not None:
                    student.parent_user_id = parent_user.id
            elif student.id in linked_ids:
                student.parent_user_id = None
                student.guardian_email = None
                student.family_child_id = None

        if payload.students:
            for item in payload.students:
                student = by_id.get(item.id)
                if student is None or student.id not in desired_ids:
                    raise HTTPException(status_code=404, detail="Student not found")
                if item.full_name is not None:
                    _apply_student_display_name(student, item.full_name)

        if next_name:
            from app.models import ParentInvite

            for invite in (
                await db.execute(
                    select(ParentInvite).where(
                        ParentInvite.organisation_id == org_id,
                        func.lower(ParentInvite.email) == next_email,
                        ParentInvite.status == "pending",
                    )
                )
            ).scalars().all():
                invite.parent_name = next_name

        await db.commit()
        return await school_parent_detail(email=next_email, db=db, user=user)

    @router.post("/school/parents/invite")
    async def school_parent_invite(
        payload: ParentFreezeBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from datetime import timedelta

        org_id = await _school_org_id(db, user, module="students")
        if not await _school_can_edit_parents(db, user, org_id):
            raise HTTPException(status_code=403, detail="School administrators only")
        email_l = _contact_email(payload.email)
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org_id))
        ).scalars().all()
        parent_user = (
            await db.execute(select(User).where(func.lower(User.email) == email_l))
        ).scalar_one_or_none()
        membership = None
        if parent_user:
            membership = (
                await db.execute(
                    select(Membership).where(
                        Membership.organisation_id == org_id,
                        Membership.user_id == parent_user.id,
                        Membership.role == MembershipRole.parent,
                    )
                )
            ).scalar_one_or_none()
        if membership is not None:
            raise HTTPException(status_code=400, detail="This parent has already joined")
        if parent_user is not None and not bool(parent_user.is_active):
            raise HTTPException(status_code=400, detail="This parent is frozen")
        linked = [
            s
            for s in students
            if _student_linked_to_parent(s, email_l, parent_user.id if parent_user else None)
        ]
        if not linked:
            raise HTTPException(status_code=404, detail="Parent not found at this school")
        parent_name = next((s.guardian_name for s in linked if s.guardian_name), None) or (
            parent_user.full_name if parent_user else None
        )
        for student in linked:
            student.guardian_email = email_l
            if parent_name and not student.guardian_name:
                student.guardian_name = parent_name

        from app.models import ParentInvite
        from app.modules.academic import _CODE_ALPHABET
        from app.services.email_catalog import send_template

        invite = (
            await db.execute(
                select(ParentInvite)
                .where(
                    ParentInvite.organisation_id == org_id,
                    func.lower(ParentInvite.email) == email_l,
                    ParentInvite.status == "pending",
                )
                .order_by(ParentInvite.id.desc())
            )
        ).scalars().first()
        if invite is None:
            short = None
            for _ in range(20):
                candidate = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(6))
                clash = (
                    await db.execute(select(ParentInvite).where(ParentInvite.short_code == candidate))
                ).scalar_one_or_none()
                if clash is None:
                    short = candidate
                    break
            if not short:
                raise HTTPException(status_code=500, detail="Could not allocate invite code")
            invite = ParentInvite(
                organisation_id=org_id,
                email=email_l,
                parent_name=parent_name,
                token=secrets.token_urlsafe(24),
                short_code=short,
                status="pending",
                invited_by=user.email,
                expires_at=datetime.now(timezone.utc) + timedelta(days=30),
            )
            db.add(invite)
            await db.flush()
        else:
            invite.expires_at = datetime.now(timezone.utc) + timedelta(days=30)
            if parent_name:
                invite.parent_name = parent_name
        org = await db.get(Organisation, org_id)
        base = settings.hub_public_url.rstrip("/")
        invite_url = (
            f"{base}/invite/parent?code={invite.short_code}"
            if invite.short_code
            else f"{base}/invite/parent?token={invite.token}"
        )
        send_template(
            "parent_invite",
            invite.email,
            name=invite.parent_name or "",
            email=invite.email,
            school_name=org.name if org else "",
            invite_url=invite_url,
            invite_code=invite.short_code or "",
            message="",
        )
        await db.commit()
        return {
            "ok": True,
            "email": invite.email,
            "short_code": invite.short_code,
            "invite_url": invite_url,
            "status": invite.status,
        }

    @router.post("/school/parents/freeze")
    async def school_parent_freeze(
        payload: ParentFreezeBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="students")
        parent_user: User | None = None
        if payload.user_id:
            parent_user = (
                await db.execute(select(User).where(User.id == payload.user_id))
            ).scalar_one_or_none()
        elif payload.email:
            parent_user = (
                await db.execute(select(User).where(User.email == str(payload.email).lower()))
            ).scalar_one_or_none()
        if parent_user is None:
            raise HTTPException(status_code=404, detail="Parent account not found")
        mem = (
            await db.execute(
                select(Membership).where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == parent_user.id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        if mem is None:
            raise HTTPException(status_code=404, detail="Parent is not linked to this school")
        if parent_user.id == user.id and payload.freeze:
            raise HTTPException(status_code=400, detail="You cannot freeze your own account")
        parent_user.is_active = not payload.freeze
        await db.commit()
        return {
            "ok": True,
            "user_id": parent_user.id,
            "email": parent_user.email,
            "frozen": payload.freeze,
            "is_active": parent_user.is_active,
        }

    @router.get("/school/enrol-requests")
    async def school_enrol_requests(
        status_filter: str | None = Query(None, alias="status"),
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org_id = await _school_org_id(db, user, enforce_management=False)
        stmt = (
            select(SchoolEnrolRequest)
            .where(SchoolEnrolRequest.organisation_id == org_id)
            .order_by(SchoolEnrolRequest.created_at.desc())
            .limit(limit)
        )
        if status_filter:
            stmt = stmt.where(SchoolEnrolRequest.status == status_filter)
        rows = (await db.execute(stmt)).scalars().all()
        return [
            {
                "id": r.id,
                "requester_name": r.requester_name,
                "requester_email": r.requester_email,
                "requester_mobile": r.requester_mobile,
                "preferred_contact": r.preferred_contact,
                "status": r.status,
                "note": r.note,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "resolved_at": r.resolved_at.isoformat() if r.resolved_at else None,
            }
            for r in rows
        ]

    @router.post("/school/enrol-requests/{request_id}/done")
    async def school_enrol_request_done(
        request_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        row = (
            await db.execute(
                select(SchoolEnrolRequest).where(
                    SchoolEnrolRequest.id == request_id,
                    SchoolEnrolRequest.organisation_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Enrol request not found")
        row.status = "done"
        row.resolved_at = datetime.now(timezone.utc)
        await db.commit()
        return {"id": row.id, "status": row.status}

    @router.post("/school/enrol-requests/{request_id}/reopen")
    async def school_enrol_request_reopen(
        request_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, enforce_management=False)
        row = (
            await db.execute(
                select(SchoolEnrolRequest).where(
                    SchoolEnrolRequest.id == request_id,
                    SchoolEnrolRequest.organisation_id == org_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Enrol request not found")
        row.status = "new"
        row.resolved_at = None
        await db.commit()
        return {"id": row.id, "status": row.status}

    @router.get("/school/staff")
    async def school_staff(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org_id = await _school_org_id(db, user, module="staff")
        rows = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.role.in_(list(_STAFF_ROLES)),
                )
                .options(selectinload(Membership.user))
            )
        ).scalars().all()
        profiles = (
            await db.execute(select(SchoolStaffProfile).where(SchoolStaffProfile.organisation_id == org_id))
        ).scalars().all()
        by_user = {p.user_id: p for p in profiles}
        teacher_names = {
            m.user_id: (m.user.full_name if m.user else None)
            for m in rows
            if m.role == MembershipRole.teacher
        }
        return [
            {
                "membership_id": m.id,
                "user_id": m.user_id,
                "full_name": m.user.full_name if m.user else None,
                "email": m.user.email if m.user else None,
                "role": m.role.value,
                "is_active": m.user.is_active if m.user else None,
                "frozen": not bool(m.user.is_active) if m.user else None,
                "title": by_user[m.user_id].title if m.user_id in by_user else None,
                "photo_url": by_user[m.user_id].photo_url if m.user_id in by_user else None,
                "doc_count": len(_staff_docs_list(by_user[m.user_id].docs_json)) if m.user_id in by_user else 0,
                "linked_teacher_user_id": by_user[m.user_id].linked_teacher_user_id if m.user_id in by_user else None,
                "linked_teacher_name": teacher_names.get(
                    by_user[m.user_id].linked_teacher_user_id
                )
                if m.user_id in by_user and by_user[m.user_id].linked_teacher_user_id
                else None,
                "assistant_tasks": _assistant_tasks_list(
                    by_user[m.user_id].assistant_tasks_json if m.user_id in by_user else None
                ),
            }
            for m in rows
        ]

    @router.get("/school/staff/{user_id}")
    async def school_staff_detail(
        user_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        mem = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
                .options(selectinload(Membership.user))
            )
        ).scalar_one_or_none()
        if mem is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        profile = (
            await db.execute(
                select(SchoolStaffProfile).where(
                    SchoolStaffProfile.organisation_id == org_id,
                    SchoolStaffProfile.user_id == user_id,
                )
            )
        ).scalar_one_or_none()
        linked_name = None
        if profile and profile.linked_teacher_user_id:
            tu = await db.get(User, profile.linked_teacher_user_id)
            linked_name = tu.full_name if tu else None
        return _staff_detail_out(
            membership=mem, profile=profile, u=mem.user, linked_teacher_name=linked_name
        )

    @router.post("/school/staff", status_code=201)
    async def school_staff_add(
        payload: StaffCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        if payload.role not in _STAFF_ROLES:
            raise HTTPException(status_code=400, detail="Invalid staff role")
        first = (payload.first_name or "").strip() or None
        last = (payload.last_name or "").strip() or None
        full = " ".join(p for p in [first or "", last or ""] if p).strip() or (payload.full_name or "").strip()
        if not full:
            raise HTTPException(status_code=400, detail="Name is required")

        existing = (
            await db.execute(select(User).where(User.email == payload.email.lower()))
        ).scalar_one_or_none()
        if existing is None:
            existing = User(
                email=payload.email.lower(),
                full_name=full,
                phone=(payload.phone or "").strip() or None,
                country_code=(payload.country or "").strip()[:2].upper() or None,
                password_hash=hash_password(payload.password),
                global_role=GlobalRole.user,
                is_active=True,
            )
            db.add(existing)
            await db.flush()
        else:
            existing.full_name = full or existing.full_name
            if payload.phone:
                existing.phone = payload.phone.strip()
            if payload.country:
                existing.country_code = payload.country.strip()[:2].upper()
            has_tutor = (
                await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == existing.id))
            ).scalar_one_or_none()
            if has_tutor is not None:
                raise HTTPException(
                    status_code=400,
                    detail="This email is a private tutor — use a different email for school staff",
                )

        mem = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == existing.id,
                    Membership.organisation_id == org_id,
                    Membership.role == payload.role,
                )
            )
        ).scalar_one_or_none()
        if mem is None:
            mem = Membership(user_id=existing.id, organisation_id=org_id, role=payload.role)
            db.add(mem)
        profile = await _ensure_staff_profile(db, org_id=org_id, user_id=existing.id)
        profile.first_name = first
        profile.last_name = last
        profile.phone = (payload.phone or "").strip() or None
        profile.address = (payload.address or "").strip() or None
        profile.country = (payload.country or "").strip() or None
        profile.date_of_birth = _parse_staff_dob(payload.date_of_birth)
        profile.title = (payload.title or "").strip() or None
        profile.notes = payload.notes
        if payload.role == MembershipRole.assistant:
            if payload.linked_teacher_user_id:
                # validate teacher membership in same org
                tmem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.organisation_id == org_id,
                            Membership.user_id == payload.linked_teacher_user_id,
                            Membership.role == MembershipRole.teacher,
                        )
                    )
                ).scalar_one_or_none()
                if tmem is None:
                    raise HTTPException(status_code=400, detail="Linked teacher not found in this school")
                profile.linked_teacher_user_id = payload.linked_teacher_user_id
            tasks = payload.assistant_tasks if payload.assistant_tasks is not None else list(_DEFAULT_ASSISTANT_TASKS)
            profile.assistant_tasks_json = json.dumps(tasks)
        assigned_class_id = None
        if payload.class_group_id and payload.role == MembershipRole.teacher:
            cg = await db.get(ClassGroup, payload.class_group_id)
            if cg is None or cg.organisation_id != org_id:
                raise HTTPException(status_code=404, detail="Class not found")
            cg.teacher_user_id = existing.id
            if full:
                cg.teacher_name = full
            assigned_class_id = cg.id
        join_info = None
        if payload.send_join_qr:
            join_info = await _send_staff_join_qr(
                db,
                org=org,
                staff_user=existing,
                role=payload.role,
                invited_by=user.email,
                message=None,
                send_email=True,
            )
        await db.commit()
        out = {
            "ok": True,
            "user_id": existing.id,
            "email": existing.email,
            "role": payload.role.value,
            "full_name": full,
        }
        if assigned_class_id is not None:
            out["class_group_id"] = assigned_class_id
        if join_info:
            out["join"] = join_info
        return out

    @router.patch("/school/staff/{user_id}")
    async def school_staff_patch(
        user_id: int,
        payload: StaffProfilePatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        mem = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
                .options(selectinload(Membership.user))
            )
        ).scalar_one_or_none()
        if mem is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        profile = await _ensure_staff_profile(db, org_id=org_id, user_id=user_id)
        data = payload.model_dump(exclude_unset=True)
        if "first_name" in data:
            profile.first_name = (data["first_name"] or "").strip() or None
        if "last_name" in data:
            profile.last_name = (data["last_name"] or "").strip() or None
        if "phone" in data:
            profile.phone = (data["phone"] or "").strip() or None
        if "address" in data:
            profile.address = (data["address"] or "").strip() or None
        if "country" in data:
            profile.country = (data["country"] or "").strip() or None
        if "date_of_birth" in data:
            profile.date_of_birth = _parse_staff_dob(data["date_of_birth"])
        if "title" in data:
            profile.title = (data["title"] or "").strip() or None
        if "notes" in data:
            profile.notes = data["notes"]
        if "role" in data and data["role"] is not None:
            if data["role"] not in _STAFF_ROLES:
                raise HTTPException(status_code=400, detail="Invalid staff role")
            mem.role = data["role"]
        if "linked_teacher_user_id" in data:
            linked = data["linked_teacher_user_id"]
            if linked:
                tmem = (
                    await db.execute(
                        select(Membership).where(
                            Membership.organisation_id == org_id,
                            Membership.user_id == linked,
                            Membership.role == MembershipRole.teacher,
                        )
                    )
                ).scalar_one_or_none()
                if tmem is None:
                    raise HTTPException(status_code=400, detail="Linked teacher not found in this school")
            profile.linked_teacher_user_id = linked
        if "assistant_tasks" in data and data["assistant_tasks"] is not None:
            profile.assistant_tasks_json = json.dumps([str(x) for x in data["assistant_tasks"]])
        full = (
            " ".join(p for p in [profile.first_name or "", profile.last_name or ""] if p).strip()
            or (data.get("full_name") or "").strip()
        )
        if full and mem.user:
            mem.user.full_name = full
        await db.commit()
        await db.refresh(mem)
        linked_name = None
        if profile.linked_teacher_user_id:
            tu = await db.get(User, profile.linked_teacher_user_id)
            linked_name = tu.full_name if tu else None
        return _staff_detail_out(
            membership=mem, profile=profile, u=mem.user, linked_teacher_name=linked_name
        )

    @router.post("/school/staff/{user_id}/send-join")
    async def school_staff_send_join(
        user_id: int,
        payload: StaffSendJoinBody = StaffSendJoinBody(),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        org = await db.get(Organisation, org_id)
        if not org:
            raise HTTPException(status_code=404, detail="Organisation not found")
        mem = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
                .options(selectinload(Membership.user))
            )
        ).scalar_one_or_none()
        if mem is None or mem.user is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        info = await _send_staff_join_qr(
            db,
            org=org,
            staff_user=mem.user,
            role=mem.role,
            invited_by=user.email,
            message=payload.message,
            send_email=payload.send_email,
        )
        await db.commit()
        return info

    @router.post("/school/staff/{user_id}/freeze")
    async def school_staff_freeze(
        user_id: int,
        payload: StaffFreezeBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        if user_id == user.id and payload.freeze:
            raise HTTPException(status_code=400, detail="You cannot freeze your own account")
        mem = (
            await db.execute(
                select(Membership)
                .where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
                .options(selectinload(Membership.user))
            )
        ).scalar_one_or_none()
        if mem is None or mem.user is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        mem.user.is_active = not payload.freeze
        await db.commit()
        return {"ok": True, "user_id": user_id, "frozen": payload.freeze, "is_active": mem.user.is_active}

    @router.post("/school/staff/{user_id}/docs")
    async def school_staff_upload_doc(
        user_id: int,
        file: UploadFile = File(...),
        label: str = Query(default="Certificate"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        mem = (
            await db.execute(
                select(Membership).where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
            )
        ).scalar_one_or_none()
        if mem is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        raw_name = file.filename or "document.pdf"
        content = await file.read()
        content, ext = _normalize_media_upload(
            content,
            filename=raw_name,
            mime=file.content_type,
            force_image=False,
            image_role="photo",
        )
        dest_dir = _UPLOAD_ROOT / "staff" / str(org_id) / str(user_id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"{uuid.uuid4().hex[:12]}{ext}"
        (dest_dir / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/staff/{org_id}/{user_id}/{fname}"
        profile = await _ensure_staff_profile(db, org_id=org_id, user_id=user_id)
        docs = _staff_docs_list(profile.docs_json)
        docs.append(
            {
                "id": uuid.uuid4().hex[:10],
                "label": label or "Document",
                "url": url,
                "filename": raw_name,
                "uploaded_at": datetime.now(timezone.utc).isoformat(),
            }
        )
        profile.docs_json = json.dumps(docs)
        await db.commit()
        return {"ok": True, "docs": docs, "url": url}

    @router.post("/school/staff/{user_id}/photo")
    async def school_staff_upload_photo(
        user_id: int,
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = await _school_org_id(db, user, module="staff")
        mem = (
            await db.execute(
                select(Membership).where(
                    Membership.organisation_id == org_id,
                    Membership.user_id == user_id,
                    Membership.role.in_(_STAFF_ROLES),
                )
            )
        ).scalar_one_or_none()
        if mem is None:
            raise HTTPException(status_code=404, detail="Staff not found")
        raw_name = file.filename or "photo.jpg"
        content = await file.read()
        content, ext = _shrink_upload_image(
            content, filename=raw_name, mime=file.content_type, role="avatar"
        )
        dest_dir = _UPLOAD_ROOT / "staff" / str(org_id) / str(user_id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"photo-{uuid.uuid4().hex[:10]}{ext}"
        (dest_dir / fname).write_bytes(content)
        url = f"{settings.api_public_url.rstrip('/')}/uploads/staff/{org_id}/{user_id}/{fname}"
        profile = await _ensure_staff_profile(db, org_id=org_id, user_id=user_id)
        profile.photo_url = url
        await db.commit()
        return {"ok": True, "photo_url": url}

    # ---------- Tutor ----------
    @router.get("/tutor/payment-details")
    async def tutor_payment_details(
        response: Response,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        response.headers["Cache-Control"] = "private, no-store"
        return payment_details.fields(await _tutor_profile(db, user))

    @router.patch("/tutor/payment-details")
    async def tutor_payment_details_patch(
        payload: payment_details.PaymentDetailsPatch,
        response: Response,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        await db.refresh(tp, attribute_names=["bank_details_json", "details_json"], with_for_update=True)
        payment_details.apply(tp, payload)
        result = payment_details.fields(tp)
        await db.commit()
        response.headers["Cache-Control"] = "private, no-store"
        return result

    @router.get("/tutor/profile")
    async def tutor_profile_get(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.models.hr_finance import PlatformHrSettings
        from app.services.currency import format_money, normalize_currency

        tp = await _tutor_profile(db, user)
        cur = normalize_currency(getattr(tp, "currency", None) or "gbp")
        rate = float(tp.rate_from_gbp) if tp.rate_from_gbp is not None else None
        bank = {}
        if getattr(tp, "bank_details_json", None):
            try:
                bank = json.loads(tp.bank_details_json) or {}
            except Exception:
                bank = {}
        payouts = []
        if getattr(tp, "payout_requests_json", None):
            try:
                payouts = json.loads(tp.payout_requests_json) or []
            except Exception:
                payouts = []
        details: dict = {}
        if getattr(tp, "details_json", None):
            try:
                details = json.loads(tp.details_json) or {}
            except Exception:
                details = {}
        plat = await db.get(PlatformHrSettings, 1)
        default_pct = float(plat.default_commission_percent) if plat else 30.0
        own_pct = float(tp.commission_percent) if getattr(tp, "commission_percent", None) is not None else None
        admin_charge_percent = own_pct if own_pct is not None else default_pct
        # Ensure every tutor has a classroom password they can see and change
        if not (getattr(tp, "classroom_password", None) or "").strip():
            tp.classroom_password = f"TC-{tp.id}-{secrets.token_hex(3).upper()}"
            await db.commit()
            await db.refresh(tp)
        return {
            "id": tp.id,
            "display_name": tp.display_name,
            "display_name_ar": tp.display_name_ar,
            "first_name": getattr(tp, "first_name", None),
            "last_name": getattr(tp, "last_name", None),
            "date_of_birth": tp.date_of_birth.isoformat() if getattr(tp, "date_of_birth", None) else None,
            "email": user.email,
            "phone": user.phone,
            "slug": tp.slug,
            "bio": tp.bio,
            "availability_note": tp.bio_ar,
            "availability_slots": json.loads(tp.availability_slots_json) if tp.availability_slots_json else [],
            "timezone": tp.timezone or "UTC",
            "subjects": tp.subjects,
            "city": tp.city,
            "country": details.get("country") or tp.country_code,
            "country_code": tp.country_code or user.country_code,
            "currency": cur,
            "rate_from_gbp": rate,
            "rate_label": format_money(rate, cur) if rate is not None else None,
            "is_listed": tp.is_listed,
            "is_verified": tp.is_verified,
            "photo_url": account_photo(user.avatar_url, tp.photo_url),
            "cert_docs": _cert_docs_list(getattr(tp, "cert_docs_json", None)),
            "bank_details": bank,
            "payout_requests": payouts,
            "details": details,
            "admin_charge_percent": admin_charge_percent,
            "commission_percent": own_pct,
            "default_commission_percent": default_pct,
            "classroom_password": tp.classroom_password,
        }

    @router.patch("/tutor/profile")
    async def tutor_profile_patch(
        payload: TutorProfilePatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from datetime import date as date_cls

        from app.services.currency import resolve_allowed

        tp = await _tutor_profile(db, user)
        data = payload.model_dump(exclude_unset=True)
        if {"bank_details", "details", "country"} & data.keys():
            await db.refresh(tp, attribute_names=["bank_details_json", "details_json"], with_for_update=True)
        if "availability_note" in data:
            tp.bio_ar = data.pop("availability_note")
        if "availability_slots" in data:
            slots = data.pop("availability_slots")
            tp.availability_slots_json = json.dumps(slots or [])
        if "bank_details" in data:
            payment_details.patch_wallet_bank(tp, data.pop("bank_details"))
        if "details" in data:
            details = data.pop("details") or {}
            if not isinstance(details, dict):
                raise HTTPException(status_code=400, detail="details must be an object")
            # Merge with existing so partial section saves keep other steps
            existing: dict = {}
            if getattr(tp, "details_json", None):
                try:
                    existing = json.loads(tp.details_json) or {}
                except Exception:
                    existing = {}
            if not isinstance(existing, dict):
                existing = {}
            existing.update(details)
            tp.details_json = json.dumps(existing)
        if "date_of_birth" in data:
            raw = data.pop("date_of_birth")
            if raw in (None, ""):
                tp.date_of_birth = None
            else:
                try:
                    tp.date_of_birth = date_cls.fromisoformat(str(raw)[:10])
                except ValueError as e:
                    raise HTTPException(status_code=400, detail="Invalid date_of_birth") from e
        if "phone" in data:
            user.phone = (data.pop("phone") or "").strip() or None
        if "email" in data and data["email"]:
            new_email = str(data.pop("email")).strip().lower()
            if new_email != user.email.lower():
                clash = (
                    await db.execute(select(User).where(User.email == new_email, User.id != user.id))
                ).scalar_one_or_none()
                if clash:
                    raise HTTPException(status_code=400, detail="Email already in use")
                user.email = new_email
        if "country" in data:
            country_name = (data.pop("country") or "").strip() or None
            # Keep display country inside details as well
            existing: dict = {}
            if getattr(tp, "details_json", None):
                try:
                    existing = json.loads(tp.details_json) or {}
                except Exception:
                    existing = {}
            if not isinstance(existing, dict):
                existing = {}
            if country_name:
                existing["country"] = country_name
            tp.details_json = json.dumps(existing)
        if "country_code" in data and data["country_code"] is not None:
            code = str(data["country_code"]).strip().upper()[:2] or None
            data["country_code"] = code
            user.country_code = code
        if "first_name" in data:
            tp.first_name = (str(data.pop("first_name") or "").strip() or None)
        if "last_name" in data:
            tp.last_name = (str(data.pop("last_name") or "").strip() or None)
        if payload.first_name is not None or payload.last_name is not None:
            composed = " ".join(x for x in [tp.first_name, tp.last_name] if x).strip()
            if composed:
                if not data.get("display_name"):
                    tp.display_name = composed
                user.full_name = composed
        if "currency" in data and data["currency"] is not None:
            data["currency"] = await resolve_allowed(db, data["currency"])
        if "classroom_password" in data:
            pw = (str(data.pop("classroom_password") or "").strip())
            if len(pw) < 4:
                raise HTTPException(status_code=400, detail="Classroom password must be at least 4 characters")
            clash = (
                await db.execute(
                    select(TutorProfile).where(
                        TutorProfile.classroom_password == pw,
                        TutorProfile.id != tp.id,
                    )
                )
            ).scalar_one_or_none()
            if clash:
                raise HTTPException(status_code=400, detail="That classroom password is already in use")
            tp.classroom_password = pw
        for drop in ("phone", "email", "country", "date_of_birth", "details", "first_name", "last_name"):
            data.pop(drop, None)
        for k, v in data.items():
            if hasattr(tp, k):
                setattr(tp, k, v)
        await db.commit()
        return {"ok": True, "classroom_password": tp.classroom_password}

    @router.post("/tutor/media")
    async def tutor_media_self(
        kind: str = Query("doc", description="photo | doc"),
        doc_kind: str = Query("cert", description="id | dbs | cert | security | other"),
        doc_name: str | None = Query(None),
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        kind_l = (kind or "doc").strip().lower()
        if kind_l not in ("photo", "doc", "cert"):
            raise HTTPException(status_code=400, detail="kind must be photo or doc")
        if kind_l == "cert":
            kind_l = "doc"
        raw_name = file.filename or "upload.bin"
        content = await file.read()
        content, ext = _normalize_media_upload(
            content,
            filename=raw_name,
            mime=file.content_type,
            force_image=(kind_l == "photo"),
            image_role="avatar" if kind_l == "photo" else "photo",
        )
        if kind_l == "doc":
            await db.refresh(tp, attribute_names=["cert_docs_json"], with_for_update=True)
        path, url = store_tutor_media(tp, kind_l, content, ext)
        if kind_l == "photo":
            tp.photo_url = url
            user.avatar_url = url
        else:
            dk = (doc_kind or "cert").strip().lower()
            if dk not in _DOC_KINDS:
                dk = "other"
            docs = _cert_docs_list(tp.cert_docs_json)
            docs.append(
                {
                    "url": url,
                    "name": (doc_name or "").strip() or Path(raw_name).name or dk,
                    "kind": dk,
                }
            )
            tp.cert_docs_json = json.dumps(docs)
        try:
            await db.commit()
        except Exception:
            account_documents.remove_private(path)
            raise
        return {"ok": True, "url": url, "photo_url": tp.photo_url if kind_l == "photo" else None}

    @router.post("/tutor/payout-request")
    async def tutor_payout_request(
        payload: TutorPayoutRequestIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        bank = {}
        if getattr(tp, "bank_details_json", None):
            try:
                bank = json.loads(tp.bank_details_json) or {}
            except Exception:
                bank = {}
        if not (bank.get("account_name") or bank.get("account_number") or bank.get("iban")):
            raise HTTPException(status_code=400, detail="Add bank details in profile first")
        snap = await _tutor_earnings_snapshot(db, tp)
        rows = list(snap["payout_requests"])
        if any(r.get("status") == "Pending" for r in rows):
            raise HTTPException(status_code=400, detail="You already have a pending payout request")
        amount = round(float(payload.amount), 2)
        available = float(snap["available_balance"])
        if amount > available + 1e-6:
            raise HTTPException(
                status_code=400,
                detail=f"Amount exceeds available balance ({snap['currency']} {available:.2f})",
            )
        item = {
            "id": uuid.uuid4().hex[:12],
            "amount": amount,
            "currency": snap["currency"],
            "note": (payload.note or "").strip() or None,
            "status": "Pending",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        rows.insert(0, item)
        tp.payout_requests_json = json.dumps(rows[:50])
        tutor_label = tp.display_name or user.full_name or user.email
        await _notify_platform_admins(
            db,
            title="Tutor cashout request",
            body=f"{tutor_label} requested {item['currency']} {amount:.2f}. Open Cashouts to wire and mark paid.",
            kind="tutor_payout_request",
        )
        await db.commit()
        return {"ok": True, "request": item, "available_balance": round(available - amount, 2)}

    @router.get("/tutor/profit")
    async def tutor_profit(
        history_limit: int = Query(20, ge=1, le=50),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Earnings snapshot from confirmed bookings × offering price, minus cashouts."""
        from datetime import timedelta

        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(
                    TutorOffering.tutor_profile_id == tp.id,
                    TutorBooking.status == "Confirmed",
                )
            )
        ).all()
        by_offering: dict[str, dict] = {}
        today = datetime.now(timezone.utc).date()
        day_keys = [(today - timedelta(days=i)) for i in range(6, -1, -1)]
        trend_map: dict[str, float] = {d.isoformat(): 0.0 for d in day_keys}
        for b, o in rows:
            price = float(o.price_gbp or 0)
            key = o.title
            entry = by_offering.get(key) or {"title": o.title, "confirmed": 0, "amount": 0.0}
            entry["confirmed"] += 1
            entry["amount"] += price
            by_offering[key] = entry
            if b.created_at:
                d = b.created_at.astimezone(timezone.utc).date() if b.created_at.tzinfo else b.created_at.date()
                iso = d.isoformat()
                if iso in trend_map:
                    trend_map[iso] += price
        pending = (
            await db.execute(
                select(func.count())
                .select_from(TutorBooking)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(TutorOffering.tutor_profile_id == tp.id, TutorBooking.status == "Pending")
            )
        ).scalar_one()
        cancelled = (
            await db.execute(
                select(func.count())
                .select_from(TutorBooking)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(
                    TutorOffering.tutor_profile_id == tp.id,
                    TutorBooking.status.in_(["Cancelled", "Declined"]),
                )
            )
        ).scalar_one()
        weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        trend = [
            {
                "date": d.isoformat(),
                "label": weekday[d.weekday()],
                "amount": round(trend_map[d.isoformat()], 2),
            }
            for d in day_keys
        ]
        snap = await _tutor_earnings_snapshot(db, tp)
        confirmed_n = int(snap["confirmed_bookings"])
        pending_n = int(pending or 0)
        cancelled_n = int(cancelled or 0)
        return {
            "currency": snap["currency"],
            "confirmed_bookings": confirmed_n,
            "pending_bookings": pending_n,
            "cancelled_bookings": cancelled_n,
            "estimated_total": snap["estimated_total"],
            "admin_charge_percent": snap["admin_charge_percent"],
            "admin_charge_amount": snap["admin_charge_amount"],
            "net_total": snap["net_total"],
            "paid_out_total": snap["paid_out_total"],
            "pending_payout_total": snap["pending_payout_total"],
            "available_balance": snap["available_balance"],
            "wallet": {
                "gross": snap["estimated_total"],
                "admin_charge": snap["admin_charge_amount"],
                "net_earnings": snap["net_total"],
                "held_pending_cashout": snap["pending_payout_total"],
                "paid_out": snap["paid_out_total"],
                "available": snap["available_balance"],
                "formula": "available = net_earnings − paid_out − held_pending_cashout",
            },
            "payout_requests": snap["payout_requests"][:history_limit],
            "by_offering": list(by_offering.values()),
            "trend_7d": trend,
            "health": {
                "confirmed": confirmed_n,
                "pending": pending_n,
                "cancelled": cancelled_n,
                "total": confirmed_n + pending_n + cancelled_n,
            },
        }

    @router.get("/tutor/balance-sheet")
    async def tutor_balance_sheet(
        months: int = Query(12, ge=1, le=36),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Monthly balance sheet: earnings, cashouts, running wallet."""
        from calendar import month_abbr

        tp = await _tutor_profile(db, user)
        snap = await _tutor_earnings_snapshot(db, tp)
        currency = snap["currency"]
        admin_pct = float(snap["admin_charge_percent"])

        booking_rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(
                    TutorOffering.tutor_profile_id == tp.id,
                    TutorBooking.status == "Confirmed",
                )
            )
        ).all()

        now = datetime.now(timezone.utc)
        # Build month keys oldest → newest
        keys: list[tuple[int, int]] = []
        y, m = now.year, now.month
        for _ in range(months):
            keys.append((y, m))
            m -= 1
            if m == 0:
                m = 12
                y -= 1
        keys.reverse()

        month_map: dict[tuple[int, int], dict[str, float]] = {
            k: {"gross": 0.0, "bookings": 0.0, "cashouts_paid": 0.0, "cashouts_requested": 0.0}
            for k in keys
        }

        for b, o in booking_rows:
            if not b.created_at:
                continue
            d = b.created_at.astimezone(timezone.utc) if b.created_at.tzinfo else b.created_at.replace(tzinfo=timezone.utc)
            key = (d.year, d.month)
            if key not in month_map:
                continue
            price = float(o.price_gbp or 0)
            month_map[key]["gross"] += price
            month_map[key]["bookings"] += 1

        for r in snap["payout_requests"]:
            st = str(r.get("status") or "").strip().lower()
            amount = float(r.get("amount") or 0)
            created = _parse_iso_dt(r.get("created_at"))
            paid_at = _parse_iso_dt(r.get("paid_at"))
            if created:
                ck = (created.year, created.month)
                if ck in month_map:
                    month_map[ck]["cashouts_requested"] += amount
            if st == "paid":
                when = paid_at or created
                if when:
                    pk = (when.year, when.month)
                    if pk in month_map:
                        month_map[pk]["cashouts_paid"] += amount

        rows_out: list[dict] = []
        running_net = 0.0
        running_paid = 0.0
        for y, m in keys:
            bucket = month_map[(y, m)]
            gross = round(bucket["gross"], 2)
            charge = round(gross * admin_pct / 100.0, 2)
            net = round(gross - charge, 2)
            paid = round(bucket["cashouts_paid"], 2)
            opening = round(running_net - running_paid, 2)
            running_net += net
            running_paid += paid
            closing = round(running_net - running_paid, 2)
            # Current month: also hold pending so closing matches available
            is_current = y == now.year and m == now.month
            pending_hold = float(snap["pending_payout_total"]) if is_current else 0.0
            closing_available = round(max(0.0, closing - pending_hold), 2)
            rows_out.append(
                {
                    "year": y,
                    "month": m,
                    "label": f"{month_abbr[m]} {y}",
                    "gross": gross,
                    "admin_charge": charge,
                    "net": net,
                    "bookings": int(bucket["bookings"]),
                    "cashouts_requested": round(bucket["cashouts_requested"], 2),
                    "cashouts_paid": paid,
                    "opening_balance": opening,
                    "closing_balance": closing,
                    "closing_available": closing_available,
                    "pending_hold": pending_hold,
                }
            )

        return {
            "currency": currency,
            "admin_charge_percent": admin_pct,
            "months": rows_out,
            "totals": {
                "gross": snap["estimated_total"],
                "admin_charge": snap["admin_charge_amount"],
                "net": snap["net_total"],
                "paid_out": snap["paid_out_total"],
                "pending": snap["pending_payout_total"],
                "available": snap["available_balance"],
            },
            "wallet": {
                "gross": snap["estimated_total"],
                "admin_charge": snap["admin_charge_amount"],
                "net_earnings": snap["net_total"],
                "held_pending_cashout": snap["pending_payout_total"],
                "paid_out": snap["paid_out_total"],
                "available": snap["available_balance"],
                "formula": "available = net_earnings − paid_out − held_pending_cashout",
            },
            "generated_at": now.isoformat(),
        }

    def _booking_payment_row(b: TutorBooking, o: TutorOffering, tp: TutorProfile | None = None) -> dict:
        price = float(o.price_gbp or 0)
        paid = b.status == "Confirmed" and price > 0
        unpaid = price > 0 and b.status in ("Pending", "AwaitingPayment")
        return {
            "booking_id": b.id,
            "student_name": b.student_name,
            "parent_email": b.parent_email,
            "offering_id": o.id,
            "offering": o.title,
            "amount": price,
            "currency": ((tp.currency if tp else None) or "gbp").upper(),
            "status": b.status,
            "payment_status": "Paid" if paid else ("Unpaid" if unpaid else b.status),
            "requested_slot": b.requested_slot,
            "created_at": b.created_at.isoformat() if b.created_at else None,
            "tutor_id": tp.id if tp else o.tutor_profile_id,
            "tutor_name": (tp.display_name if tp else None),
        }

    @router.get("/tutor/students/payments")
    async def tutor_student_payments(
        status: str | None = Query(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        """Who paid for this tutor's classes (Confirmed ≈ paid until gateway exists)."""
        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(TutorOffering.tutor_profile_id == tp.id)
                .order_by(TutorBooking.created_at.desc())
                .limit(300)
            )
        ).all()
        out = [_booking_payment_row(b, o, tp) for b, o in rows]
        if status:
            want = status.strip().lower()
            out = [r for r in out if str(r["payment_status"]).lower() == want or str(r["status"]).lower() == want]
        return out

    def _compose_schedule(o: TutorOffering) -> str | None:
        parts: list[str] = []
        days = getattr(o, "days_of_week", None)
        start = getattr(o, "start_time", None)
        end = getattr(o, "end_time", None)
        if days:
            parts.append(str(days))
        if start and end:
            parts.append(f"{start}–{end}")
        elif start:
            parts.append(str(start))
        if parts:
            return " · ".join(parts)
        return o.schedule

    def _offering_base(o: TutorOffering, tp: TutorProfile) -> dict:
        return {
            "id": o.id,
            "title": o.title,
            "level": o.level,
            "mode": o.mode,
            # price_gbp is a historical column name; the wallet uses the tutor's currency, no FX.
            "currency": (tp.currency or "gbp").upper(),
            "price_gbp": float(o.price_gbp) if o.price_gbp is not None else None,
            "capacity": o.capacity,
            "schedule": _compose_schedule(o) or o.schedule,
            "start_time": getattr(o, "start_time", None),
            "end_time": getattr(o, "end_time", None),
            "days_of_week": getattr(o, "days_of_week", None),
            "notes": getattr(o, "notes", None),
            "status": o.status,
            "created_at": o.created_at.isoformat() if o.created_at else None,
        }

    async def _offering_counts(db: AsyncSession, offering_id: int) -> dict[str, int]:
        rows = (
            await db.execute(
                select(TutorBooking.status, func.count())
                .where(TutorBooking.offering_id == offering_id)
                .group_by(TutorBooking.status)
            )
        ).all()
        by = {str(s): int(c) for s, c in rows}
        confirmed = by.get("Confirmed", 0)
        pending = by.get("Pending", 0)
        return {
            "students": confirmed + pending,
            "confirmed": confirmed,
            "pending": pending,
            "cancelled": by.get("Cancelled", 0) + by.get("Declined", 0),
        }

    async def _offering_delete_meta(db: AsyncSession, o: TutorOffering) -> dict:
        """Guard rails for delete vs archive."""
        counts = await _offering_counts(db, o.id)
        confirmed = int(counts.get("confirmed") or 0)
        pending = int(counts.get("pending") or 0)
        paid = bool(o.price_gbp is not None and float(o.price_gbp) > 0)
        blockers: list[str] = []
        if confirmed > 0 and paid:
            blockers.append(
                f"{confirmed} paid student(s) still enrolled — move them to another class or cancel/refund first"
            )
        elif confirmed > 0:
            blockers.append(f"{confirmed} confirmed student(s) still enrolled — move or remove them first")
        if pending > 0 and not blockers:
            blockers.append(f"{pending} pending request(s) — cancel them first")
        return {
            **counts,
            "paid_class": paid,
            "can_delete": len(blockers) == 0,
            "can_archive": True,
            "delete_blockers": blockers,
        }

    @router.get("/tutor/offerings")
    async def tutor_offerings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorOffering)
                .where(TutorOffering.tutor_profile_id == tp.id)
                .order_by(TutorOffering.created_at.desc())
            )
        ).scalars().all()
        out: list[dict] = []
        for o in rows:
            item = _offering_base(o, tp)
            item.update(await _offering_delete_meta(db, o))
            out.append(item)
        return out

    @router.get("/tutor/offerings/{offering_id}")
    async def tutor_offering_get(
        offering_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        o = await db.get(TutorOffering, offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        bookings = (
            await db.execute(
                select(TutorBooking)
                .where(TutorBooking.offering_id == o.id)
                .order_by(TutorBooking.created_at.desc())
            )
        ).scalars().all()
        students = [
            {
                "id": b.id,
                "student_name": b.student_name,
                "parent_email": b.parent_email,
                "requested_slot": b.requested_slot,
                "status": b.status,
                "note": b.note,
                "assessed_level": b.assessed_level,
                "assessment_notes": b.assessment_notes,
                "created_at": b.created_at.isoformat() if b.created_at else None,
            }
            for b in bookings
            if b.status in ("Pending", "AwaitingPayment", "Confirmed")
        ]
        item = _offering_base(o, tp)
        item.update(await _offering_delete_meta(db, o))
        item["students_list"] = students
        item["bookings"] = [
            {
                "id": b.id,
                "student_name": b.student_name,
                "parent_email": b.parent_email,
                "requested_slot": b.requested_slot,
                "status": b.status,
                "note": b.note,
                "assessed_level": b.assessed_level,
                "assessment_notes": b.assessment_notes,
                "created_at": b.created_at.isoformat() if b.created_at else None,
            }
            for b in bookings
        ]
        return item

    @router.post("/tutor/offerings", status_code=201)
    async def tutor_offering_create(
        payload: OfferingIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        schedule = payload.schedule
        if not schedule and (payload.days_of_week or payload.start_time):
            bits: list[str] = []
            if payload.days_of_week:
                bits.append(payload.days_of_week)
            if payload.start_time and payload.end_time:
                bits.append(f"{payload.start_time}–{payload.end_time}")
            elif payload.start_time:
                bits.append(payload.start_time)
            schedule = " · ".join(bits) if bits else None
        o = TutorOffering(
            tutor_profile_id=tp.id,
            title=payload.title,
            level=payload.level,
            mode=payload.mode,
            price_gbp=payload.price_gbp,
            capacity=payload.capacity,
            schedule=schedule,
            start_time=payload.start_time,
            end_time=payload.end_time,
            days_of_week=payload.days_of_week,
            notes=payload.notes,
            status=payload.status,
        )
        db.add(o)
        await db.flush()
        from app.services.tutor_sessions import materialise_offering_sessions

        created_sessions = await materialise_offering_sessions(
            db,
            o,
            weeks=4,
            host_user_id=user.id,
            host_name=tp.display_name or user.full_name or user.email,
        )
        await db.commit()
        await db.refresh(o)
        return {
            "id": o.id,
            "class_id": o.id,
            "title": o.title,
            "status": o.status,
            "sessions_created": len(created_sessions),
        }

    @router.patch("/tutor/offerings/{offering_id}")
    async def tutor_offering_patch(
        offering_id: int,
        payload: OfferingPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        o = await db.get(TutorOffering, offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        data = payload.model_dump(exclude_unset=True)
        for k, v in data.items():
            setattr(o, k, v)
        # Keep schedule string in sync when times/days change
        if any(k in data for k in ("start_time", "end_time", "days_of_week")) and "schedule" not in data:
            o.schedule = _compose_schedule(o)
        if any(k in data for k in ("start_time", "end_time", "days_of_week")):
            from app.services.tutor_sessions import materialise_offering_sessions

            await materialise_offering_sessions(
                db,
                o,
                weeks=4,
                host_user_id=user.id,
                host_name=tp.display_name or user.full_name or user.email,
            )
        await db.commit()
        return {"ok": True}

    @router.post("/tutor/offerings/{offering_id}/notify")
    async def tutor_offering_notify(
        offering_id: int,
        payload: OfferingNotifyIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        o = await db.get(TutorOffering, offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        bookings = (
            await db.execute(
                select(TutorBooking).where(
                    TutorBooking.offering_id == o.id,
                    TutorBooking.status.in_(["Pending", "AwaitingPayment", "Confirmed"]),
                )
            )
        ).scalars().all()
        # Unique parents by email
        by_email: dict[str, TutorBooking] = {}
        for b in bookings:
            email = (b.parent_email or "").strip().lower()
            if email and email not in by_email:
                by_email[email] = b
        kind_label = {
            "emergency": "Emergency",
            "cancelled": "Class cancelled",
            "general": "Class update",
        }.get(payload.kind, "Class update")
        sent = 0
        for email, b in by_email.items():
            send_template(
                "class_announcement",
                email,
                title=payload.title,
                message=payload.message,
                class_name=o.title,
                student_name=b.student_name,
                tutor_name=tp.display_name,
                kind=kind_label,
            )
            parent = (
                await db.execute(select(User).where(User.email == email))
            ).scalar_one_or_none()
            uid = b.parent_user_id or (parent.id if parent else None)
            if uid:
                db.add(
                    AppNotification(
                        user_id=uid,
                        title=payload.title,
                        body=f"{o.title}: {payload.message[:180]}",
                        kind=f"class_{payload.kind}",
                        read=False,
                    )
                )
                await _push_user(
                    db,
                    uid,
                    title=payload.title,
                    body=f"{o.title}: {payload.message[:120]}",
                    kind=f"class_{payload.kind}",
                )
            sent += 1
        await db.commit()
        return {"ok": True, "sent": sent, "kind": payload.kind}

    @router.post("/tutor/offerings/{offering_id}/cancel")
    async def tutor_offering_cancel(
        offering_id: int,
        payload: OfferingCancelIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Cancel class for enrolled parents only, archive offering, end future sessions."""
        from app.models import LiveClassSession

        tp = await _tutor_profile(db, user)
        o = await db.get(TutorOffering, offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        reason = payload.reason.strip()
        notify = await tutor_offering_notify(
            offering_id,
            OfferingNotifyIn(
                title=f"Class cancelled: {o.title}",
                message=reason,
                kind="cancelled",
            ),
            db=db,
            user=user,
        )
        o.status = "Archived"
        # Cancel pending bookings; leave Confirmed for tutor to move/refund
        pending = (
            await db.execute(
                select(TutorBooking).where(
                    TutorBooking.offering_id == o.id,
                    TutorBooking.status.in_(["Pending", "AwaitingPayment"]),
                )
            )
        ).scalars().all()
        from app.services.tutor_booking_flow import cancel_open_payment

        for b in pending:
            await cancel_open_payment(db, b.id)
            b.status = "Cancelled"
            b.note = ((b.note or "") + f"\nCancelled with class: {reason}").strip()
        # End future scheduled sessions for this class
        future = (
            await db.execute(
                select(LiveClassSession).where(
                    LiveClassSession.offering_id == o.id,
                    LiveClassSession.status.in_(("scheduled", "live")),
                )
            )
        ).scalars().all()
        now = datetime.now(timezone.utc)
        for s in future:
            s.status = "ended"
            s.ended_at = now
        await db.commit()
        return {
            "ok": True,
            "status": o.status,
            "notified": notify.get("sent", 0),
            "sessions_ended": len(future),
            "pending_cancelled": len(pending),
        }

    @router.delete("/tutor/offerings/{offering_id}")
    async def tutor_offering_delete(
        offering_id: int,
        archive: bool = Query(default=False),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.models import LiveClassSession

        tp = await _tutor_profile(db, user)
        o = await db.get(TutorOffering, offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=404, detail="Offering not found")
        meta = await _offering_delete_meta(db, o)
        if archive:
            o.status = "Archived"
            await db.commit()
            return {"ok": True, "status": "Archived", "deleted": False}
        if not meta["can_delete"]:
            raise HTTPException(
                status_code=409,
                detail={
                    "message": "Cannot delete this class yet",
                    "blockers": meta["delete_blockers"],
                    "can_archive": True,
                    "confirmed": meta["confirmed"],
                    "pending": meta["pending"],
                    "paid_class": meta["paid_class"],
                },
            )
        # Clear scheduled sessions first
        sessions = (
            await db.execute(select(LiveClassSession).where(LiveClassSession.offering_id == o.id))
        ).scalars().all()
        for s in sessions:
            await db.delete(s)
        # Remaining bookings should be none / non-active; delete strays
        leftovers = (
            await db.execute(select(TutorBooking).where(TutorBooking.offering_id == o.id))
        ).scalars().all()
        for b in leftovers:
            await db.delete(b)
        await db.delete(o)
        await db.commit()
        return {"ok": True, "deleted": True}

    @router.get("/tutor/bookings")
    async def tutor_bookings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(TutorOffering.tutor_profile_id == tp.id)
                .order_by(TutorBooking.created_at.desc())
            )
        ).all()
        return [
            {
                "id": b.id,
                "student_name": b.student_name,
                "parent_email": b.parent_email,
                "offering": o.title,
                "offering_id": o.id,
                "class_id": o.id,
                "assessed_level": b.assessed_level,
                "assessment_notes": b.assessment_notes,
                "requested_slot": b.requested_slot,
                "status": b.status,
                "note": b.note,
                "price_gbp": float(o.price_gbp) if o.price_gbp is not None else None,
                "created_at": b.created_at.isoformat() if b.created_at else None,
            }
            for b, o in rows
        ]

    @router.patch("/tutor/bookings/{booking_id}")
    async def tutor_booking_patch(
        booking_id: int,
        payload: BookingPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        tp = await _tutor_profile(db, user)
        b = await db.get(TutorBooking, booking_id)
        if not b:
            raise HTTPException(status_code=404, detail="Booking not found")
        o = await db.get(TutorOffering, b.offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=403, detail="Not your booking")
        data = payload.model_dump(exclude_unset=True)
        if "offering_id" in data and data["offering_id"] is not None:
            target = await db.get(TutorOffering, int(data["offering_id"]))
            if target is None or target.tutor_profile_id != tp.id:
                raise HTTPException(status_code=404, detail="Target class not found")
            if target.capacity is not None:
                from app.services.tutor_booking_flow import seats_taken

                if await seats_taken(db, target.id, exclude_booking_id=b.id) >= int(target.capacity):
                    raise HTTPException(status_code=400, detail="Class is at capacity")
            b.offering_id = target.id
            o = target
        if "assessed_level" in data:
            b.assessed_level = (data["assessed_level"] or "").strip() or None
        if "assessment_notes" in data:
            b.assessment_notes = (data["assessment_notes"] or "").strip() or None
        if "note" in data:
            b.note = (data["note"] or "").strip() or None
        payment = None
        if "status" in data and data["status"] is not None:
            if data["status"] not in ("Pending", "Confirmed", "Cancelled", "Declined"):
                raise HTTPException(status_code=400, detail="Invalid status")
            if data["status"] == "Confirmed":
                from app.services.tutor_booking_flow import approve_booking_for_payment_or_register

                if o is None:
                    raise HTTPException(status_code=404, detail="Class not found")
                if b.status == "Confirmed":
                    pass
                else:
                    approved = await approve_booking_for_payment_or_register(
                        db,
                        booking=b,
                        offering=o,
                        tutor_profile_id=tp.id,
                    )
                    payment = approved.get("payment")
                    if b.status == "AwaitingPayment":
                        parent = (
                            await db.execute(select(User).where(func.lower(User.email) == (b.parent_email or "").lower()))
                        ).scalar_one_or_none()
                        uid = b.parent_user_id or (parent.id if parent else None)
                        if uid:
                            await _push_user(
                                db,
                                uid,
                                title="Pay to join the class",
                                body=f"{b.student_name} · {o.title}",
                                kind="booking_payment",
                            )
                    elif b.status == "Confirmed":
                        parent = (
                            await db.execute(select(User).where(func.lower(User.email) == (b.parent_email or "").lower()))
                        ).scalar_one_or_none()
                        uid = b.parent_user_id or (parent.id if parent else None)
                        if uid:
                            await _push_user(
                                db,
                                uid,
                                title="Registered in class",
                                body=f"{b.student_name} · {o.title if o else 'class'}",
                                kind="booking_approved",
                            )
            else:
                if data["status"] in ("Cancelled", "Declined"):
                    from app.services.tutor_booking_flow import cancel_open_payment

                    await cancel_open_payment(db, b.id)
                b.status = data["status"]
        await db.commit()
        return {
            "ok": True,
            "status": b.status,
            "offering_id": b.offering_id,
            "assessed_level": b.assessed_level,
            "assessment_notes": b.assessment_notes,
            "payment": payment,
        }

    @router.delete("/tutor/bookings/{booking_id}", status_code=204)
    async def tutor_booking_delete(
        booking_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        tp = await _tutor_profile(db, user)
        b = await db.get(TutorBooking, booking_id)
        if not b:
            raise HTTPException(status_code=404, detail="Booking not found")
        o = await db.get(TutorOffering, b.offering_id)
        if not o or o.tutor_profile_id != tp.id:
            raise HTTPException(status_code=403, detail="Not your booking")
        await db.delete(b)
        await db.commit()
        return Response(status_code=204)

    @router.get("/tutor/students")
    async def tutor_students(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        tp = await _tutor_profile(db, user)
        rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(
                    TutorOffering.tutor_profile_id == tp.id,
                    TutorBooking.status.in_(["Pending", "AwaitingPayment", "Confirmed", "Cancelled", "Declined"]),
                )
                .order_by(TutorBooking.student_name, TutorBooking.id.desc())
            )
        ).all()
        by_key: dict[str, dict] = {}
        for b, o in rows:
            key = f"{(b.student_name or '').strip().lower()}|{(b.parent_email or '').strip().lower()}"
            booking = {
                "id": b.id,
                "offering": o.title,
                "offering_id": o.id,
                "requested_slot": b.requested_slot,
                "status": b.status,
                "note": b.note,
                "created_at": b.created_at.isoformat() if getattr(b, "created_at", None) else None,
            }
            if key not in by_key:
                by_key[key] = {
                    "id": key,
                    "student_name": b.student_name,
                    "parent_email": b.parent_email,
                    "offering": o.title,
                    "status": b.status,
                    "bookings": [booking],
                    "classes": [o.title],
                    "confirmed": 1 if b.status == "Confirmed" else 0,
                    "pending": 1 if b.status in ("Pending", "AwaitingPayment") else 0,
                    "notes": [booking["note"]] if booking.get("note") else [],
                }
            else:
                entry = by_key[key]
                entry["bookings"].append(booking)
                if o.title not in entry["classes"]:
                    entry["classes"].append(o.title)
                if b.status == "Confirmed":
                    entry["confirmed"] += 1
                if b.status in ("Pending", "AwaitingPayment"):
                    entry["pending"] += 1
                if booking.get("note"):
                    entry.setdefault("notes", []).append(booking["note"])
                # Prefer live status for list chip
                if entry["status"] not in ("Pending", "Confirmed") and b.status in ("Pending", "Confirmed"):
                    entry["status"] = b.status
                    entry["offering"] = o.title
        # Attach meetings for parent emails
        emails = {e["parent_email"] for e in by_key.values() if e.get("parent_email")}
        meetings_by_email: dict[str, list] = {}
        if emails:
            meets = (
                await db.execute(
                    select(ParentMeeting)
                    .where(
                        ParentMeeting.teacher_user_id == user.id,
                        ParentMeeting.parent_email.in_(list(emails)),
                    )
                    .order_by(ParentMeeting.starts_at.desc())
                )
            ).scalars().all()
            for m in meets:
                meetings_by_email.setdefault((m.parent_email or "").lower(), []).append(
                    {
                        "id": m.id,
                        "child_name": m.child_name,
                        "format": m.format,
                        "starts_at": m.starts_at.isoformat() if m.starts_at else None,
                        "status": m.status,
                        "note": m.note,
                        "online_url": m.online_url,
                    }
                )
                if m.note:
                    for e in by_key.values():
                        if (e.get("parent_email") or "").lower() == (m.parent_email or "").lower():
                            e.setdefault("notes", []).append(m.note)

        # Enrich from school student profiles (same guardian email + name)
        profiles_by_email: dict[str, list[StudentProfile]] = {}
        if emails:
            profiles = (
                await db.execute(
                    select(StudentProfile).where(
                        func.lower(StudentProfile.guardian_email).in_([x.lower() for x in emails if x])
                    )
                )
            ).scalars().all()
            for sp in profiles:
                profiles_by_email.setdefault((sp.guardian_email or "").lower(), []).append(sp)

        out = list(by_key.values())
        for e in out:
            e["meetings"] = meetings_by_email.get((e.get("parent_email") or "").lower(), [])
            e.setdefault("homework", [])
            e.setdefault("attendance", [])
            e.setdefault("progress", [])
            e.setdefault("present", 0)
            e.setdefault("absent", 0)
            e.setdefault("late", 0)
            email_l = (e.get("parent_email") or "").lower()
            name_l = (e.get("student_name") or "").strip().lower()
            matched = [
                sp
                for sp in profiles_by_email.get(email_l, [])
                if not name_l or (sp.full_name or "").strip().lower() == name_l
            ]
            if not matched:
                matched = profiles_by_email.get(email_l, [])[:1]
            for sp in matched:
                e["student_profile_id"] = sp.id
                # Homework submissions
                hw_rows = (
                    await db.execute(
                        select(HomeworkSubmission, HomeworkAssignment)
                        .join(HomeworkAssignment, HomeworkAssignment.id == HomeworkSubmission.assignment_id)
                        .where(HomeworkSubmission.student_id == sp.id)
                        .order_by(HomeworkSubmission.submitted_at.desc())
                        .limit(30)
                    )
                ).all()
                for sub, asn in hw_rows:
                    e["homework"].append(
                        {
                            "id": sub.id,
                            "assignment_id": asn.id,
                            "title": asn.title,
                            "status": sub.status,
                            "file_name": sub.file_name,
                            "file_url": sub.file_url,
                            "comment": sub.comment,
                            "grade": sub.grade,
                            "feedback": sub.feedback,
                            "submitted_at": sub.submitted_at.isoformat() if sub.submitted_at else None,
                        }
                    )
                # Attendance marks
                att_rows = (
                    await db.execute(
                        select(AttendanceMark, AttendanceSession)
                        .join(AttendanceSession, AttendanceSession.id == AttendanceMark.session_id)
                        .where(AttendanceMark.student_id == sp.id)
                        .order_by(AttendanceSession.session_date.desc())
                        .limit(40)
                    )
                ).all()
                for mark, sess in att_rows:
                    e["attendance"].append(
                        {
                            "id": mark.id,
                            "date": sess.session_date.isoformat() if sess.session_date else None,
                            "status": mark.status,
                            "note": mark.note,
                        }
                    )
                    if mark.status == "present":
                        e["present"] += 1
                    elif mark.status == "absent":
                        e["absent"] += 1
                    elif mark.status == "late":
                        e["late"] += 1
                # Tutor / teacher notes via progress
                prog = (
                    await db.execute(
                        select(ProgressEntry)
                        .where(ProgressEntry.student_id == sp.id)
                        .order_by(ProgressEntry.created_at.desc())
                        .limit(20)
                    )
                ).scalars().all()
                for p in prog:
                    e["progress"].append(
                        {
                            "id": p.id,
                            "title": p.title,
                            "summary": p.summary,
                            "score_label": p.score_label,
                            "percent": p.percent,
                            "created_at": p.created_at.isoformat() if p.created_at else None,
                        }
                    )
                    if p.summary:
                        e.setdefault("notes", []).append(p.summary)
        out.sort(key=lambda x: (x.get("student_name") or "").lower())
        return out

    # ---------- Parent extras ----------
    @router.get("/parent/schools")
    async def parent_schools(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        students = (
            await db.execute(
                select(StudentProfile).where(
                    or_(
                        StudentProfile.parent_user_id == user.id,
                        StudentProfile.guardian_email == user.email,
                        StudentProfile.user_id == user.id,
                    )
                )
            )
        ).scalars().all()
        org_ids = {s.organisation_id for s in students}
        if not org_ids:
            return []
        orgs = (
            await db.execute(select(Organisation).where(Organisation.id.in_(org_ids)).order_by(Organisation.name))
        ).scalars().all()
        by_org: dict[int, list[str]] = {}
        for s in students:
            by_org.setdefault(s.organisation_id, []).append(s.full_name)
        open_orgs = []
        for o in orgs:
            if await management_open(db, o):
                open_orgs.append(o)
        return [
            {
                "id": o.id,
                "name": o.name,
                "slug": o.slug,
                "city": o.city,
                "children": by_org.get(o.id, []),
            }
            for o in open_orgs
        ]

    @router.get("/parent/courses")
    async def parent_courses(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.services.family import load_parent_students

        students = await load_parent_students(db, user)
        await db.commit()
        out: list[dict] = []
        if students:
            sid_map = {s.id: s for s in students}
            enrollments = (
                await db.execute(
                    select(Enrollment, ClassGroup)
                    .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
                    .where(Enrollment.student_id.in_(list(sid_map.keys())), Enrollment.status == "Active")
                )
            ).all()
            out.extend(
                {
                    "student": sid_map[e.student_id].full_name,
                    "class_name": c.name,
                    "year_label": c.year_label,
                    "teacher_name": c.teacher_name,
                    "status": e.status,
                }
                for e, c in enrollments
            )
        bookings = (
            await db.execute(
                select(TutorBooking, TutorOffering, TutorProfile)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .join(TutorProfile, TutorProfile.id == TutorOffering.tutor_profile_id)
                .where(
                    or_(
                        TutorBooking.parent_user_id == user.id,
                        TutorBooking.parent_email == user.email.lower(),
                    )
                )
                .order_by(TutorBooking.created_at.desc())
                .limit(50)
            )
        ).all()
        out.extend(
            {
                "student": b.student_name,
                "class_name": o.title,
                "year_label": "Tutor",
                "teacher_name": tp.display_name,
                "status": b.status,
            }
            for b, o, tp in bookings
        )
        return out

    @router.post("/parent/bookings", status_code=201)
    async def parent_create_booking(
        payload: BookingCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from app.modules.tutor_tools import TutorBookingMember
        from app.services.family import family_child_for_parent, load_parent_students, school_student_for_child

        from app.services.family import is_child_login

        if is_child_login(user):
            raise HTTPException(status_code=403, detail="A parent account must book the lesson")
        if not (user.email or "").strip() or "@" not in user.email:
            raise HTTPException(status_code=400, detail="Parent email is required")
        await load_parent_students(db, user)
        child = await family_child_for_parent(db, user, payload.family_child_id)
        o = await db.get(TutorOffering, payload.offering_id)
        if not o or o.status != "Live":
            raise HTTPException(status_code=404, detail="Offering not available")
        school_student = await school_student_for_child(db, child)
        b = TutorBooking(
            offering_id=o.id,
            parent_user_id=user.id,
            family_child_id=child.id,
            student_id=school_student.id if school_student else None,
            student_name=child.full_name,
            parent_email=user.email.lower(),
            requested_slot=payload.requested_slot,
            note=payload.note,
            status="Pending",
        )
        db.add(b)
        await db.flush()
        if child.user_id:
            db.add(TutorBookingMember(booking_id=b.id, user_id=child.user_id))
        await _notify_parent_booking(
            db,
            parent_user_id=user.id,
            parent_email=b.parent_email,
            offering_title=o.title,
            student_name=b.student_name,
            requested_slot=b.requested_slot,
            booking_id=b.id,
        )
        from app.services.tutor_booking_flow import notify_tutor_new_request

        await notify_tutor_new_request(db, b, o)
        await db.commit()
        await db.refresh(b)
        return {"id": b.id, "status": b.status, "payment": None}

    @router.get("/parent/bookings")
    async def parent_list_bookings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(
                    or_(
                        TutorBooking.parent_user_id == user.id,
                        TutorBooking.parent_email == user.email.lower(),
                    )
                )
                .order_by(TutorBooking.created_at.desc())
                .limit(50)
            )
        ).all()
        from app.services.tutor_booking_flow import parent_payment_payload

        out = []
        for b, o in rows:
            payment = await parent_payment_payload(db, b)
            out.append(
                {
                    "id": b.id,
                    "student_name": b.student_name,
                    "parent_email": b.parent_email,
                    "offering": o.title,
                    "offering_id": o.id,
                    "price_gbp": float(o.price_gbp) if o.price_gbp is not None else None,
                    "requested_slot": b.requested_slot,
                    "status": b.status,
                    "note": b.note,
                    "created_at": b.created_at.isoformat() if b.created_at else None,
                    "payment": payment,
                    "pay_url": payment.get("pay_url") if payment else None,
                }
            )
        return out

    @router.get("/parent/bookings/{booking_id}/payment")
    async def parent_booking_payment(
        booking_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        b = await db.get(TutorBooking, booking_id)
        if not b:
            raise HTTPException(status_code=404, detail="Booking not found")
        if (
            user.global_role != GlobalRole.platform_admin
            and b.parent_user_id != user.id
            and (b.parent_email or "").lower() != (user.email or "").lower()
        ):
            raise HTTPException(status_code=403, detail="Not your booking")
        o = await db.get(TutorOffering, b.offering_id)
        from app.services.tutor_booking_flow import parent_payment_payload

        payment = await parent_payment_payload(db, b)
        if payment is None:
            raise HTTPException(status_code=404, detail="No payment is due for this booking yet")
        payment["student_name"] = b.student_name
        payment["offering"] = o.title if o else ""
        payment["booking_status"] = b.status
        return payment

    @router.patch("/parent/bookings/{booking_id}")
    async def parent_booking_patch(
        booking_id: int,
        payload: BookingPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        b = await db.get(TutorBooking, booking_id)
        if not b:
            raise HTTPException(status_code=404, detail="Booking not found")
        if b.parent_user_id != user.id and (b.parent_email or "").lower() != user.email.lower():
            raise HTTPException(status_code=403, detail="Not your booking")
        if not payload.status or payload.status not in ("Declined", "Cancelled"):
            raise HTTPException(status_code=400, detail="Parent may Decline or Cancel")
        from app.services.tutor_booking_flow import cancel_open_payment

        await cancel_open_payment(db, b.id)
        b.status = payload.status
        await db.commit()
        return {"ok": True, "status": b.status}

    def _meeting_out(m: ParentMeeting, teacher_name: str | None = None) -> dict:
        assessment = _is_assessment_meeting(m.note)
        return {
            "id": m.id,
            "teacher_user_id": m.teacher_user_id,
            "teacher_name": teacher_name,
            "parent_email": m.parent_email,
            "child_name": m.child_name,
            "format": m.format,
            "starts_at": m.starts_at.isoformat() if m.starts_at else None,
            "ends_at": m.ends_at.isoformat() if m.ends_at else None,
            "timezone": m.timezone,
            "online_url": m.online_url,
            "note": m.note,
            "status": m.status,
            "created_at": m.created_at.isoformat() if m.created_at else None,
            "can_join": bool(assessment and m.status == "Confirmed" and (m.format or "") == "online"),
        }

    async def _meeting_payloads(db: AsyncSession, rows: list[ParentMeeting]) -> list[dict]:
        teacher_ids = {m.teacher_user_id for m in rows}
        names: dict[int, str] = {}
        if teacher_ids:
            teachers = (await db.execute(select(User).where(User.id.in_(teacher_ids)))).scalars().all()
            names = {u.id: (u.full_name or u.email or "") for u in teachers}
        return [_meeting_out(m, names.get(m.teacher_user_id)) for m in rows]

    async def _meeting_access_role(db: AsyncSession, user: User, m: ParentMeeting) -> str | None:
        if m.teacher_user_id == user.id:
            return "teacher"
        if m.parent_user_id == user.id or (m.parent_email or "").lower() == (user.email or "").lower():
            return "student"
        from app.models import FamilyChild

        child = (
            await db.execute(select(FamilyChild).where(FamilyChild.user_id == user.id))
        ).scalar_one_or_none()
        if (
            child is not None
            and m.parent_user_id == child.parent_user_id
            and (m.child_name or "").strip().lower() == (child.full_name or "").strip().lower()
        ):
            return "student"
        return None

    def _is_assessment_meeting(note: str | None) -> bool:
        return (note or "").strip().lower().startswith("assessment")

    def _assessment_join_url(meeting_id: int) -> str:
        from urllib.parse import quote

        room = f"assess-{meeting_id}"
        base = (settings.classroom_web_url or "https://class.madrasti.online").rstrip("/")
        return f"{base}/room/{quote(room)}"

    async def _notify_parent_meeting(db: AsyncSession, m: ParentMeeting, teacher_name: str) -> None:
        is_assess = (m.note or "").lower().startswith("assessment")
        when = m.starts_at.strftime("%d %b %Y %H:%M") if m.starts_at else "TBC"
        kind_label = "assessment meeting" if is_assess else "parents’ evening"
        send_template(
            "meeting_invite",
            m.parent_email,
            teacher_name=teacher_name,
            meeting_type=kind_label,
            meeting_type_ar="لقاء تقييم" if is_assess else "لقاء أولياء الأمور",
            child_name=m.child_name or "",
            when=when,
            timezone=m.timezone or "",
            format=m.format or "",
            has_join_link="yes" if m.online_url else "",
            url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
        )
        if m.parent_user_id:
            db.add(
                AppNotification(
                    user_id=m.parent_user_id,
                    title=f"Confirm {kind_label}",
                    body=f"{teacher_name} · {when}",
                    kind="meeting_confirm",
                    read=False,
                )
            )
            await _push_user(
                db,
                m.parent_user_id,
                title=f"Confirm {kind_label}",
                body=f"{teacher_name} · {when}",
                kind="meeting_confirm",
            )

    async def _student_user_for_meeting(db: AsyncSession, m: ParentMeeting) -> User | None:
        from app.models import FamilyChild

        if not m.parent_user_id or not (m.child_name or "").strip():
            return None
        child = (
            await db.execute(
                select(FamilyChild).where(
                    FamilyChild.parent_user_id == m.parent_user_id,
                    func.lower(FamilyChild.full_name) == m.child_name.strip().lower(),
                )
            )
        ).scalar_one_or_none()
        if child is None or not child.user_id:
            return None
        return await db.get(User, child.user_id)

    async def _notify_assessment_scheduled(db: AsyncSession, m: ParentMeeting, teacher_name: str) -> None:
        """Tutor scheduled the assessment. The family is told the time; approval stays with the tutor."""
        when = m.starts_at.strftime("%d %b %Y %H:%M") if m.starts_at else "TBC"
        page_url = f"{settings.hub_public_url.rstrip('/')}/dashboard/live"
        send_template(
            "assessment_scheduled",
            m.parent_email,
            teacher_name=teacher_name,
            child_name=m.child_name or "",
            when=when,
            timezone=m.timezone or "",
            join_url=page_url,
            url=page_url,
        )
        recipients = [m.parent_user_id] if m.parent_user_id else []
        student = await _student_user_for_meeting(db, m)
        if student is not None and student.id not in recipients:
            recipients.append(student.id)
        for uid in recipients:
            db.add(
                AppNotification(
                    user_id=uid,
                    title="Assessment scheduled",
                    body=f"{teacher_name} · {m.child_name or ''} · {when}".strip(" ·"),
                    kind="assessment_scheduled",
                    read=False,
                )
            )
            await _push_user(
                db,
                uid,
                title="Assessment scheduled",
                body=f"{teacher_name} · {when}",
                kind="assessment_scheduled",
            )
        db.add(
            AppNotification(
                user_id=m.teacher_user_id,
                title="Assessment sent",
                body=f"{m.child_name or m.parent_email} · {when}",
                kind="assessment_scheduled",
                read=False,
            )
        )

    async def _notify_meeting_confirmed(db: AsyncSession, m: ParentMeeting) -> None:
        """Parent confirmed — email join link + notify tutor."""
        when = m.starts_at.strftime("%d %b %Y %H:%M") if m.starts_at else "TBC"
        if m.online_url:
            send_template(
                "meeting_confirmed",
                m.parent_email,
                child_name=m.child_name or "",
                when=when,
                timezone=m.timezone or "",
                join_url=m.online_url,
            )
            if m.parent_user_id:
                db.add(
                    AppNotification(
                        user_id=m.parent_user_id,
                        title="Meeting confirmed",
                        body=f"{when} · tap Live classes for join link",
                        kind="meeting_confirmed",
                        read=False,
                    )
                )
                await _push_user(
                    db,
                    m.parent_user_id,
                    title="Meeting confirmed",
                    body=f"{when} · join from Live classes",
                    kind="meeting_confirmed",
                )
        # Tutor notification
        db.add(
            AppNotification(
                user_id=m.teacher_user_id,
                title="Meeting confirmed",
                body=f"{m.child_name or m.parent_email} · {when}",
                kind="meeting_confirmed",
                read=False,
            )
        )
        await _push_user(
            db,
            m.teacher_user_id,
            title="Meeting confirmed",
            body=f"{m.child_name or m.parent_email} · {when}",
            kind="meeting_confirmed",
        )

    @router.post("/device/push-token")
    async def register_push_token(
        payload: PushTokenIn = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        token = payload.token.strip()
        row = (
            await db.execute(select(DevicePushToken).where(DevicePushToken.token == token))
        ).scalar_one_or_none()
        if row:
            row.user_id = user.id
            row.platform = payload.platform or "expo"
        else:
            db.add(DevicePushToken(user_id=user.id, token=token, platform=payload.platform or "expo"))
        await db.commit()
        return {"ok": True}

    @router.delete("/device/push-token")
    async def unregister_push_token(
        payload: PushTokenIn = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Detach this device token from the current user (logout / account switch)."""
        token = payload.token.strip()
        row = (
            await db.execute(
                select(DevicePushToken).where(
                    DevicePushToken.token == token,
                    DevicePushToken.user_id == user.id,
                )
            )
        ).scalar_one_or_none()
        if row:
            await db.delete(row)
            await db.commit()
        return {"ok": True}

    @router.post("/meetings", status_code=201)
    async def create_meeting(
        payload: MeetingCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        from datetime import datetime as dt

        try:
            starts = dt.fromisoformat(payload.starts_at.replace("Z", "+00:00"))
            ends = dt.fromisoformat(payload.ends_at.replace("Z", "+00:00")) if payload.ends_at else None
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid starts_at / ends_at") from exc
        parent = (
            await db.execute(select(User).where(User.email == payload.parent_email.lower()))
        ).scalar_one_or_none()
        online_url = payload.online_url
        m = ParentMeeting(
            teacher_user_id=user.id,
            parent_user_id=parent.id if parent else None,
            parent_email=payload.parent_email.lower(),
            child_name=payload.child_name,
            organisation_id=payload.organisation_id,
            format=payload.format,
            starts_at=starts,
            ends_at=ends,
            timezone=payload.timezone or "UTC",
            online_url=online_url,
            note=payload.note,
            status="Confirmed" if _is_assessment_meeting(payload.note) else "Pending",
        )
        db.add(m)
        await db.flush()
        if payload.format == "online" and not (m.online_url or "").strip():
            m.online_url = _assessment_join_url(m.id)
        if _is_assessment_meeting(m.note):
            await _notify_assessment_scheduled(db, m, user.full_name or user.email)
        else:
            await _notify_parent_meeting(db, m, user.full_name or user.email)
        await db.commit()
        await db.refresh(m)
        return _meeting_out(m)

    @router.get("/meetings/mine")
    async def meetings_mine(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        rows = (
            await db.execute(
                select(ParentMeeting)
                .where(ParentMeeting.teacher_user_id == user.id)
                .order_by(ParentMeeting.starts_at.desc())
                .limit(50)
            )
        ).scalars().all()
        return await _meeting_payloads(db, list(rows))

    @router.get("/parent/meetings")
    async def parent_meetings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        from app.models import FamilyChild

        child = (
            await db.execute(select(FamilyChild).where(FamilyChild.user_id == user.id))
        ).scalar_one_or_none()
        clauses = [
            ParentMeeting.parent_user_id == user.id,
            ParentMeeting.parent_email == user.email.lower(),
        ]
        if child is not None:
            clauses.append(
                (ParentMeeting.parent_user_id == child.parent_user_id)
                & (func.lower(ParentMeeting.child_name) == (child.full_name or "").strip().lower())
            )
        rows = (
            await db.execute(
                select(ParentMeeting)
                .where(or_(*clauses))
                .order_by(ParentMeeting.starts_at.desc())
                .limit(50)
            )
        ).scalars().all()
        return await _meeting_payloads(db, list(rows))

    @router.patch("/parent/meetings/{meeting_id}")
    async def parent_meeting_patch(
        meeting_id: int,
        payload: MeetingPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        m = await db.get(ParentMeeting, meeting_id)
        if not m:
            raise HTTPException(status_code=404, detail="Meeting not found")
        if m.parent_user_id != user.id and (m.parent_email or "").lower() != user.email.lower():
            raise HTTPException(status_code=403, detail="Not your meeting")
        if payload.status not in ("Confirmed", "Declined", "Cancelled"):
            raise HTTPException(status_code=400, detail="Invalid status")
        if _is_assessment_meeting(m.note):
            if payload.status == "Confirmed":
                return {"ok": True, "status": m.status, "online_url": m.online_url}
            raise HTTPException(status_code=400, detail="The tutor schedules the assessment. Class approval stays with the tutor.")
        m.status = payload.status
        if payload.status == "Confirmed":
            if m.format == "online" and not (m.online_url or "").strip():
                m.online_url = _assessment_join_url(m.id)
            await _notify_meeting_confirmed(db, m)
        await db.commit()
        return {"ok": True, "status": m.status, "online_url": m.online_url}

    @router.post("/meetings/{meeting_id}/join")
    async def join_assessment_meeting(
        meeting_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Open the LiveKit room for an approved assessment video call."""
        from urllib.parse import quote, urlencode

        from app.modules.classroom import _mint_token, _slug_room

        if not settings.livekit_enabled:
            raise HTTPException(status_code=503, detail="LiveKit is disabled")
        if not (settings.livekit_api_key and settings.livekit_api_secret and settings.livekit_url):
            raise HTTPException(status_code=503, detail="LiveKit secrets not configured")
        m = await db.get(ParentMeeting, meeting_id)
        if m is None:
            raise HTTPException(status_code=404, detail="Assessment not found")
        role = await _meeting_access_role(db, user, m)
        if role is None:
            raise HTTPException(status_code=403, detail="Not your assessment")
        if not _is_assessment_meeting(m.note):
            raise HTTPException(status_code=400, detail="This meeting is not an assessment")
        if m.status != "Confirmed":
            raise HTTPException(status_code=409, detail="Join opens after the assessment is approved")
        if (m.format or "") != "online":
            raise HTTPException(status_code=409, detail="This assessment is not an online video call")
        room = _slug_room(f"assess-{m.id}")
        display = (user.full_name or user.email or "Guest").strip()
        identity = f"{role}-{user.id}-assess-{m.id}"[:64]
        token = _mint_token(identity=identity, name=display, room=room, is_teacher=role == "teacher")
        qs = urlencode({"token": token, "url": settings.livekit_url, "name": display, "role": role})
        classroom_url = f"{settings.classroom_web_url.rstrip('/')}/room/{quote(room)}?{qs}"
        return {
            "token": token,
            "url": settings.livekit_url,
            "room": room,
            "role": role,
            "name": display,
            "classroom_url": classroom_url,
            "meeting_id": m.id,
        }

    # ---------- Account + messages ----------
    @router.get("/account")
    async def account_get(user: User = Depends(get_current_user)) -> dict:
        roles = sorted({m.role.value for m in (user.memberships or [])})
        return {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "preferred_language": user.preferred_language,
            "phone": getattr(user, "phone", None),
            "country_code": getattr(user, "country_code", None),
            "avatar_url": account_photo(user.avatar_url, getattr(user.tutor_profile, "photo_url", None)),
            "global_role": user.global_role.value,
            "membership_roles": roles,
            "is_tutor": user.tutor_profile is not None,
        }

    @router.post("/account/avatar")
    async def account_upload_avatar(
        file: UploadFile = File(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Upload profile photo for any role (parent / student / teacher / tutor)."""
        raw_name = file.filename or "avatar.jpg"
        content = await file.read(_MAX_INCOMING_IMAGE + 1)
        content, ext = _shrink_upload_image(
            content, filename=raw_name, mime=file.content_type, role="avatar"
        )
        dest_dir = _UPLOAD_ROOT / "avatars" / str(user.id)
        dest_dir.mkdir(parents=True, exist_ok=True)
        fname = f"avatar-{uuid.uuid4().hex[:12]}{ext}"
        path = dest_dir / fname
        url = f"{settings.api_public_url.rstrip('/')}/uploads/avatars/{user.id}/{fname}"
        # get_current_user eagerly loads tutor_profile; both URLs commit together.
        user.avatar_url = url
        if user.tutor_profile is not None:
            user.tutor_profile.photo_url = url
        try:
            path.write_bytes(content)
            await db.commit()
        except Exception:
            account_documents.remove_private(path)
            raise
        return {
            "ok": True,
            "avatar_url": user.avatar_url or url,
            "photo_url": user.avatar_url or url,
        }

    @router.patch("/account")
    async def account_patch(
        payload: AccountPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if payload.full_name is not None:
            user.full_name = payload.full_name
        if payload.preferred_language is not None:
            user.preferred_language = payload.preferred_language
        if "phone" in payload.model_fields_set:
            user.phone = (payload.phone or "").strip() or None
        if "country_code" in payload.model_fields_set:
            code = (payload.country_code or "").strip().upper()[:2]
            user.country_code = code or None
            if payload.sync_tutor_country:
                # The mobile private-tutor form has one country field; a later tutor PATCH retry
                # must never revert a newer account change after a partial save.
                tp = await _tutor_profile(db, user)
                tp.country_code = code or None
        await db.commit()
        return {"ok": True}

    @router.delete("/account")
    async def account_delete(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Soft-delete: deactivate login and detach push tokens. Irreversible from the app."""
        if user.global_role == GlobalRole.platform_admin:
            raise HTTPException(status_code=400, detail="Platform admin accounts cannot be deleted here")
        tokens = (
            await db.execute(select(DevicePushToken).where(DevicePushToken.user_id == user.id))
        ).scalars().all()
        for row in tokens:
            await db.delete(row)
        user.is_active = False
        user.phone = None
        user.email = f"deleted+{user.id}@deleted.local"
        user.full_name = "Deleted account"
        await db.commit()
        return {"ok": True}

    @router.get("/messages")
    async def messages_list(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        if any(
            m.role
            in (
                MembershipRole.school_admin,
                MembershipRole.school_manager,
                MembershipRole.teacher,
                MembershipRole.accountant,
                MembershipRole.assistant,
            )
            for m in (user.memberships or [])
        ):
            await _school_org_id(db, user, module="messages")
        rows = (
            await db.execute(
                select(DirectMessage)
                .where(
                    or_(
                        DirectMessage.recipient_email == user.email,
                        DirectMessage.sender_user_id == user.id,
                    )
                )
                .order_by(DirectMessage.created_at.desc())
                .limit(100)
            )
        ).scalars().all()
        return [
            {
                "id": m.id,
                "subject": m.subject,
                "body": m.body,
                "related_child": m.related_child,
                "recipient_email": m.recipient_email,
                "sender_user_id": m.sender_user_id,
                "is_read": m.is_read,
                "mine": m.sender_user_id == user.id,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]

    @router.post("/messages", status_code=201)
    async def messages_send(
        payload: MessageCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org_id = payload.organisation_id
        school_staff = any(
            m.role
            in (
                MembershipRole.school_admin,
                MembershipRole.school_manager,
                MembershipRole.teacher,
                MembershipRole.accountant,
                MembershipRole.assistant,
            )
            for m in (user.memberships or [])
        )
        if school_staff:
            org_id = await _school_org_id(db, user, module="messages")
        elif org_id is None:
            org_id = None
        org_name = None
        if org_id:
            org = (await db.execute(select(Organisation).where(Organisation.id == org_id))).scalar_one_or_none()
            org_name = org.name if org else None

        recipient_email = str(payload.recipient_email).lower()
        m = DirectMessage(
            organisation_id=org_id,
            sender_user_id=user.id,
            recipient_email=recipient_email,
            subject=payload.subject.strip(),
            body=payload.body.strip(),
            related_child=payload.related_child,
        )
        db.add(m)
        await db.flush()

        recipient = (
            await db.execute(select(User).where(func.lower(User.email) == recipient_email))
        ).scalar_one_or_none()
        school_label = org_name or (user.full_name or "Madrasti")
        notice_title = f"Message from {school_label}"
        notice_body = (m.subject or m.body or "New message")[:180]

        emailed = False
        pushed = False
        if payload.send_email:
            emailed = bool(
                send_template(
                    "school_message",
                    recipient_email,
                    sender_name=user.full_name or school_label,
                    school_name=school_label,
                    subject=m.subject or notice_title,
                    message=m.body or "",
                    url=f"{settings.hub_public_url.rstrip('/')}/dashboard/messages",
                ).get("ok")
            )
        # Always create in-app notification when recipient has an account.
        if recipient:
            db.add(
                AppNotification(
                    user_id=recipient.id,
                    title=notice_title,
                    body=notice_body,
                    kind="school_message",
                    read=False,
                )
            )
            if payload.send_push:
                await _push_user(
                    db,
                    recipient.id,
                    title=notice_title,
                    body=notice_body,
                    kind="school_message",
                )
                pushed = True

        await db.commit()
        await db.refresh(m)
        return {
            "id": m.id,
            "emailed": emailed,
            "pushed": pushed,
            "message": "Message sent",
        }

    # Safeguarding routes live in safeguarding_routes.py (mounted above).

    # ---------- Marketing campaigns ----------
    @router.get("/campaigns")
    async def campaigns_list(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        if user.global_role == GlobalRole.platform_admin:
            rows = (
                await db.execute(select(MarketingCampaign).order_by(MarketingCampaign.created_at.desc()).limit(200))
            ).scalars().all()
            out = []
            for c in rows:
                org = await db.get(Organisation, c.organisation_id) if c.organisation_id else None
                out.append(_campaign_out(c, org.name if org else None))
            return out

        org_id = await _school_org_id(db, user, enforce_management=False)
        org = await db.get(Organisation, org_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        from app.services.school_modules import require_school_feature

        await require_school_feature(db, org, "marketing")
        rows = (
            await db.execute(
                select(MarketingCampaign)
                .where(MarketingCampaign.organisation_id == org_id)
                .order_by(MarketingCampaign.created_at.desc())
                .limit(200)
            )
        ).scalars().all()
        return [_campaign_out(c) for c in rows]

    @router.post("/campaigns", status_code=201)
    async def campaigns_create(
        payload: CampaignCreate,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if payload.channel not in ("email", "sms", "in_app", "ads"):
            raise HTTPException(status_code=400, detail="Invalid channel")
        if payload.status not in ("Draft", "Scheduled", "Active", "Sent", "Paused"):
            raise HTTPException(status_code=400, detail="Invalid status")

        org_id: int | None = None
        if user.global_role != GlobalRole.platform_admin:
            org_id = await _school_org_id(db, user, enforce_management=False)
            org = await db.get(Organisation, org_id)
            if org is None:
                raise HTTPException(status_code=404, detail="Organisation not found")
            from app.services.school_modules import require_school_feature

            await require_school_feature(db, org, "marketing")

        c = MarketingCampaign(
            organisation_id=org_id,
            name=payload.name,
            channel=payload.channel,
            audience=payload.audience,
            message=payload.message,
            budget_gbp=payload.budget_gbp,
            status=payload.status,
            created_by_user_id=user.id,
        )
        db.add(c)
        await db.commit()
        await db.refresh(c)
        return _campaign_out(c)

    @router.patch("/campaigns/{campaign_id}")
    async def campaigns_patch(
        campaign_id: int,
        payload: CampaignPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        c = await db.get(MarketingCampaign, campaign_id)
        if not c:
            raise HTTPException(status_code=404, detail="Campaign not found")
        if user.global_role != GlobalRole.platform_admin:
            org_id = await _school_org_id(db, user, enforce_management=False)
            if c.organisation_id != org_id:
                raise HTTPException(status_code=403, detail="Not your campaign")
            org = await db.get(Organisation, org_id)
            if org is None:
                raise HTTPException(status_code=404, detail="Organisation not found")
            from app.services.school_modules import require_school_feature

            await require_school_feature(db, org, "marketing")
        data = payload.model_dump(exclude_unset=True)
        if "channel" in data and data["channel"] not in ("email", "sms", "in_app", "ads"):
            raise HTTPException(status_code=400, detail="Invalid channel")
        if "status" in data and data["status"] not in ("Draft", "Scheduled", "Active", "Sent", "Paused"):
            raise HTTPException(status_code=400, detail="Invalid status")
        for k, v in data.items():
            setattr(c, k, v)
        await db.commit()
        await db.refresh(c)
        return _campaign_out(c)

    @router.delete("/campaigns/{campaign_id}", status_code=204)
    async def campaigns_delete(
        campaign_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        c = await db.get(MarketingCampaign, campaign_id)
        if not c:
            raise HTTPException(status_code=404, detail="Campaign not found")
        if user.global_role != GlobalRole.platform_admin:
            org_id = await _school_org_id(db, user, enforce_management=False)
            if c.organisation_id != org_id:
                raise HTTPException(status_code=403, detail="Not your campaign")
            org = await db.get(Organisation, org_id)
            if org is None:
                raise HTTPException(status_code=404, detail="Organisation not found")
            from app.services.school_modules import require_school_feature

            await require_school_feature(db, org, "marketing")
        await db.delete(c)
        await db.commit()
        return Response(status_code=204)

    # ---------- Admin: tutor cashouts / payments monitor ----------
    @router.get("/admin/payouts")
    async def admin_list_payouts(
        status: str | None = Query(None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        tutors = (
            await db.execute(
                select(TutorProfile, User)
                .join(User, User.id == TutorProfile.user_id)
                .order_by(TutorProfile.id.desc())
            )
        ).all()
        items: list[dict] = []
        for tp, u in tutors:
            bank = {}
            if getattr(tp, "bank_details_json", None):
                try:
                    bank = json.loads(tp.bank_details_json) or {}
                except Exception:
                    bank = {}
            snap = await _tutor_earnings_snapshot(db, tp)
            classes_n = (
                await db.execute(
                    select(func.count())
                    .select_from(TutorOffering)
                    .where(TutorOffering.tutor_profile_id == tp.id, TutorOffering.status != "Archived")
                )
            ).scalar() or 0
            live_n = (
                await db.execute(
                    select(func.count())
                    .select_from(LiveClassSession)
                    .where(LiveClassSession.tutor_profile_id == tp.id, LiveClassSession.status == "live")
                )
            ).scalar() or 0
            ended_n = (
                await db.execute(
                    select(func.count())
                    .select_from(LiveClassSession)
                    .where(LiveClassSession.tutor_profile_id == tp.id, LiveClassSession.status == "ended")
                )
            ).scalar() or 0
            for r in snap["payout_requests"]:
                st = str(r.get("status") or "Pending")
                if status and st.lower() != status.strip().lower():
                    continue
                items.append(
                    {
                        "request_id": r.get("id"),
                        "tutor_id": tp.id,
                        "tutor_name": tp.display_name or u.full_name or u.email,
                        "tutor_email": u.email,
                        "amount": float(r.get("amount") or 0),
                        "currency": str(r.get("currency") or snap["currency"]),
                        "note": r.get("note"),
                        "status": st,
                        "created_at": r.get("created_at"),
                        "paid_at": r.get("paid_at"),
                        "rejected_at": r.get("rejected_at"),
                        "wire_ref": r.get("wire_ref"),
                        "admin_note": r.get("admin_note"),
                        "bank": {
                            "account_name": bank.get("account_name"),
                            "bank_name": bank.get("bank_name"),
                            "sort_code": bank.get("sort_code"),
                            "account_number": bank.get("account_number"),
                            "iban": bank.get("iban"),
                        },
                        "available_balance": snap["available_balance"],
                        "net_total": snap["net_total"],
                        "paid_out_total": snap["paid_out_total"],
                        "estimated_total": snap["estimated_total"],
                        "admin_charge_percent": snap["admin_charge_percent"],
                        "admin_charge_amount": snap["admin_charge_amount"],
                        "confirmed_bookings": snap["confirmed_bookings"],
                        "classes_count": int(classes_n),
                        "live_sessions": int(live_n),
                        "ended_sessions": int(ended_n),
                        "payout_history_count": len(snap["payout_requests"]),
                    }
                )
        items.sort(key=lambda x: str(x.get("created_at") or ""), reverse=True)
        pending = [i for i in items if i["status"] == "Pending"]
        return {
            "items": items,
            "pending_count": len(pending),
            "pending_amount": round(sum(float(i["amount"]) for i in pending), 2),
        }

    @router.get("/admin/payouts/{tutor_id}/dossier")
    async def admin_payout_dossier(
        tutor_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Full cashout dossier: wallet, payout history, classes, payments, sessions."""
        _require_admin(user)
        tp = await db.get(TutorProfile, tutor_id)
        if tp is None:
            raise HTTPException(status_code=404, detail="Tutor not found")
        u = await db.get(User, tp.user_id)
        bank = {}
        if getattr(tp, "bank_details_json", None):
            try:
                bank = json.loads(tp.bank_details_json) or {}
            except Exception:
                bank = {}
        snap = await _tutor_earnings_snapshot(db, tp)
        offerings = (
            await db.execute(
                select(TutorOffering)
                .where(TutorOffering.tutor_profile_id == tp.id)
                .order_by(TutorOffering.id.desc())
            )
        ).scalars().all()
        booking_rows = (
            await db.execute(
                select(TutorBooking, TutorOffering)
                .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
                .where(TutorOffering.tutor_profile_id == tp.id)
                .order_by(TutorBooking.created_at.desc())
                .limit(300)
            )
        ).all()
        sessions = (
            await db.execute(
                select(LiveClassSession)
                .where(LiveClassSession.tutor_profile_id == tp.id)
                .order_by(LiveClassSession.created_at.desc())
                .limit(100)
            )
        ).scalars().all()
        classes = []
        for o in offerings:
            parts: list[str] = []
            days = getattr(o, "days_of_week", None)
            start = getattr(o, "start_time", None)
            end = getattr(o, "end_time", None)
            if days:
                parts.append(str(days))
            if start and end:
                parts.append(f"{start}–{end}")
            elif start:
                parts.append(str(start))
            classes.append(
                {
                    "id": o.id,
                    "title": o.title,
                    "status": o.status,
                    "level": o.level,
                    "mode": o.mode,
                    "price_gbp": float(o.price_gbp) if o.price_gbp is not None else None,
                    "schedule": " · ".join(parts) if parts else o.schedule,
                    "days_of_week": days,
                    "start_time": start,
                    "end_time": end,
                    "capacity": o.capacity,
                }
            )

        payments = [_booking_payment_row(b, o, tp) for b, o in booking_rows]
        session_out = [
            {
                "id": s.id,
                "title": s.title,
                "status": s.status,
                "offering_id": s.offering_id,
                "room_name": s.room_name,
                "scheduled_start": s.scheduled_start.isoformat() if s.scheduled_start else None,
                "started_at": s.started_at.isoformat() if s.started_at else None,
                "ended_at": s.ended_at.isoformat() if s.ended_at else None,
            }
            for s in sessions
        ]
        return {
            "tutor": {
                "id": tp.id,
                "user_id": tp.user_id,
                "name": tp.display_name or (u.full_name if u else None) or (u.email if u else None),
                "email": u.email if u else None,
                "phone": getattr(u, "phone", None) if u else None,
                "slug": tp.slug,
                "subjects": tp.subjects,
                "city": tp.city,
                "country_code": tp.country_code,
                "is_verified": tp.is_verified,
                "is_listed": tp.is_listed,
                "commission_percent": float(tp.commission_percent) if tp.commission_percent is not None else None,
            },
            "bank": bank,
            "wallet": {
                "currency": snap["currency"],
                "estimated_total": snap["estimated_total"],
                "admin_charge_percent": snap["admin_charge_percent"],
                "admin_charge_amount": snap["admin_charge_amount"],
                "net_total": snap["net_total"],
                "paid_out_total": snap["paid_out_total"],
                "pending_payout_total": snap["pending_payout_total"],
                "available_balance": snap["available_balance"],
                "confirmed_bookings": snap["confirmed_bookings"],
            },
            "payouts": snap["payout_requests"],
            "classes": classes,
            "payments": payments,
            "sessions": session_out,
            "summary": {
                "classes": len(classes),
                "live_classes": sum(1 for c in classes if c["status"] == "Live"),
                "archived_classes": sum(1 for c in classes if c["status"] == "Archived"),
                "paid_students": sum(1 for p in payments if p["payment_status"] == "Paid"),
                "unpaid_students": sum(1 for p in payments if p["payment_status"] == "Unpaid"),
                "live_sessions": sum(1 for s in session_out if s["status"] == "live"),
                "ended_sessions": sum(1 for s in session_out if s["status"] == "ended"),
                "pending_cashouts": sum(1 for r in snap["payout_requests"] if str(r.get("status")) == "Pending"),
                "paid_cashouts": sum(1 for r in snap["payout_requests"] if str(r.get("status")) == "Paid"),
            },
        }

    @router.post("/admin/payouts/{tutor_id}/message")
    async def admin_payout_message(
        tutor_id: int,
        payload: AdminTutorMessageIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Message a tutor from cashouts (notification + email + inbox)."""
        _require_admin(user)
        tp = await db.get(TutorProfile, tutor_id)
        if tp is None:
            raise HTTPException(status_code=404, detail="Tutor not found")
        u = await db.get(User, tp.user_id)
        if u is None or not u.email:
            raise HTTPException(status_code=404, detail="Tutor user/email not found")
        title = payload.title.strip()
        body = payload.message.strip()
        db.add(AppNotification(user_id=u.id, title=title, body=body[:500], kind="admin_cashout_message"))
        db.add(
            DirectMessage(
                organisation_id=None,
                sender_user_id=user.id,
                recipient_email=u.email.lower(),
                subject=title,
                body=body,
            )
        )
        await _push_user(db, u.id, title=title, body=body[:180], kind="admin_cashout_message")
        emailed = bool(
            send_template(
                "admin_message",
                u.email,
                name=tp.display_name or u.full_name or "",
                title=title,
                message=body,
                url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
            ).get("ok")
        )
        await db.commit()
        return {"ok": True, "emailed": emailed}

    async def _admin_mutate_payout(
        db: AsyncSession,
        *,
        tutor_id: int,
        request_id: str,
        new_status: str,
        actor: User,
        payload: AdminPayoutActionIn | None,
    ) -> dict:
        tp = await db.get(TutorProfile, tutor_id)
        if tp is None:
            raise HTTPException(status_code=404, detail="Tutor not found")
        rows = _tutor_payout_rows(tp)
        found = None
        for r in rows:
            if str(r.get("id")) == str(request_id):
                found = r
                break
        if found is None:
            raise HTTPException(status_code=404, detail="Payout request not found")
        if str(found.get("status") or "").strip().lower() != "pending":
            raise HTTPException(status_code=400, detail=f"Request is already {found.get('status')}")
        before = await _tutor_earnings_snapshot(db, tp)
        now = datetime.now(timezone.utc).isoformat()
        found["status"] = new_status
        found["updated_at"] = now
        found["acted_by_user_id"] = actor.id
        if payload and payload.note:
            found["admin_note"] = payload.note.strip()
        if payload and payload.wire_ref:
            found["wire_ref"] = payload.wire_ref.strip()
        if new_status == "Paid":
            found["paid_at"] = now
            found["wallet_cut"] = True
        elif new_status == "Rejected":
            found["rejected_at"] = now
            found["wallet_cut"] = False
        # Rewrite list so JSON persist is explicit
        for i, r in enumerate(rows):
            if str(r.get("id")) == str(request_id):
                rows[i] = found
                break
        tp.payout_requests_json = json.dumps(rows[:50])
        amount = float(found.get("amount") or 0)
        currency = str(found.get("currency") or (tp.currency or "GBP")).upper()
        title = "Cashout paid — wallet updated" if new_status == "Paid" else "Cashout rejected"
        body = (
            f"Your cashout of {currency} {amount:.2f} was marked paid. Paid-out total updated on your wallet."
            if new_status == "Paid"
            else f"Your cashout of {currency} {amount:.2f} was rejected. Amount returned to available wallet."
        )
        if payload and payload.note:
            body = f"{body} {payload.note.strip()}"
        db.add(
            AppNotification(
                user_id=tp.user_id,
                title=title,
                body=body[:500],
                kind="tutor_payout_paid" if new_status == "Paid" else "tutor_payout_rejected",
            )
        )
        await _push_user(
            db,
            tp.user_id,
            title=title,
            body=body[:180],
            kind="tutor_payout_paid" if new_status == "Paid" else "tutor_payout_rejected",
        )
        await db.commit()
        await db.refresh(tp)
        snap = await _tutor_earnings_snapshot(db, tp)
        return {
            "ok": True,
            "request": found,
            "wallet_before": {
                "available_balance": before["available_balance"],
                "paid_out_total": before["paid_out_total"],
                "pending_payout_total": before["pending_payout_total"],
                "net_total": before["net_total"],
            },
            "wallet_after": {
                "available_balance": snap["available_balance"],
                "paid_out_total": snap["paid_out_total"],
                "pending_payout_total": snap["pending_payout_total"],
                "net_total": snap["net_total"],
            },
            "available_balance": snap["available_balance"],
            "paid_out_total": snap["paid_out_total"],
            "amount_cut": amount if new_status == "Paid" else 0.0,
        }

    @router.post("/admin/payouts/{tutor_id}/{request_id}/mark-paid")
    async def admin_mark_payout_paid(
        tutor_id: int,
        request_id: str,
        payload: AdminPayoutActionIn | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        return await _admin_mutate_payout(
            db,
            tutor_id=tutor_id,
            request_id=request_id,
            new_status="Paid",
            actor=user,
            payload=payload,
        )

    @router.post("/admin/payouts/{tutor_id}/{request_id}/reject")
    async def admin_reject_payout(
        tutor_id: int,
        request_id: str,
        payload: AdminPayoutActionIn | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        return await _admin_mutate_payout(
            db,
            tutor_id=tutor_id,
            request_id=request_id,
            new_status="Rejected",
            actor=user,
            payload=payload,
        )

    @router.get("/admin/booking-payments")
    async def admin_booking_payments(
        payment_status: str | None = Query(None),
        tutor_id: int | None = Query(None),
        limit: int = Query(200, ge=1, le=500),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Platform view of who paid / didn't pay for tutor classes."""
        _require_admin(user)
        stmt = (
            select(TutorBooking, TutorOffering, TutorProfile)
            .join(TutorOffering, TutorOffering.id == TutorBooking.offering_id)
            .join(TutorProfile, TutorProfile.id == TutorOffering.tutor_profile_id)
            .order_by(TutorBooking.created_at.desc())
            .limit(limit)
        )
        if tutor_id:
            stmt = stmt.where(TutorProfile.id == tutor_id)
        rows = (await db.execute(stmt)).all()
        items = [_booking_payment_row(b, o, tp) for b, o, tp in rows]
        if payment_status:
            want = payment_status.strip().lower()
            items = [
                r
                for r in items
                if str(r["payment_status"]).lower() == want or str(r["status"]).lower() == want
            ]
        paid_n = sum(1 for r in items if r["payment_status"] == "Paid")
        unpaid_n = sum(1 for r in items if r["payment_status"] == "Unpaid")
        paid_sum = round(sum(float(r["amount"]) for r in items if r["payment_status"] == "Paid"), 2)
        unpaid_sum = round(sum(float(r["amount"]) for r in items if r["payment_status"] == "Unpaid"), 2)
        return {
            "items": items,
            "paid_count": paid_n,
            "unpaid_count": unpaid_n,
            "paid_amount": paid_sum,
            "unpaid_amount": unpaid_sum,
        }

    @router.get("/admin/currency-ledger")
    async def admin_currency_ledger(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Per-currency totals for platform admin (no FX conversion)."""
        _require_admin(user)
        rows = await _admin_currency_ledger(db)
        return {
            "items": rows,
            "currency_count": len(rows),
            "note": "Amounts are native per currency — never summed across currencies.",
        }

    @router.get("/admin/monitor")
    async def admin_monitor(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Rich platform monitor for admin home."""
        _require_admin(user)
        overview_data = await overview(db=db, user=user)
        payouts = await admin_list_payouts(status="Pending", db=db, user=user)
        payments = await admin_booking_payments(payment_status=None, tutor_id=None, limit=40, db=db, user=user)
        ledger = await _admin_currency_ledger(db)
        live_rows = (
            await db.execute(
                select(LiveClassSession)
                .where(LiveClassSession.status == "live")
                .order_by(LiveClassSession.started_at.desc())
                .limit(20)
            )
        ).scalars().all()
        return {
            **(overview_data.get("monitor") or {}),
            "kpis": overview_data.get("kpis") or [],
            "pending_payouts": payouts.get("items") or [],
            "recent_payments": payments.get("items") or [],
            "payment_summary": {
                "paid_count": payments.get("paid_count"),
                "unpaid_count": payments.get("unpaid_count"),
                "paid_amount": payments.get("paid_amount"),
                "unpaid_amount": payments.get("unpaid_amount"),
            },
            "currency_ledger": ledger,
            "currency_count": len(ledger),
            "live_sessions": [
                {
                    "id": s.id,
                    "title": s.title,
                    "tutor_profile_id": s.tutor_profile_id,
                    "offering_id": s.offering_id,
                    "started_at": s.started_at.isoformat() if s.started_at else None,
                    "room_name": s.room_name,
                }
                for s in live_rows
            ],
        }

    # ---------- Admin: packages / subscriptions / risk / online / integrations ----------
    @router.get("/admin/package-options")
    async def admin_package_option_catalog(user: User = Depends(get_current_user)) -> list[dict]:
        _require_admin(user)
        return PACKAGE_OPTION_CATALOG

    _TEACHING_CATS = ("language", "age_group", "level", "subject", "teaching_type")
    _TEACHING_CAT_META = [
        {"code": "language", "label": "Teaching languages"},
        {"code": "age_group", "label": "Age groups taught"},
        {"code": "level", "label": "Student levels taught"},
        {"code": "subject", "label": "Subjects taught"},
        {"code": "teaching_type", "label": "Teaching type"},
    ]

    def _teaching_out(row: TeachingCatalogOption) -> dict:
        return {
            "id": row.id,
            "category": row.category,
            "label": row.label,
            "label_ar": row.label_ar,
            "description": row.description,
            "description_ar": row.description_ar,
            "code": row.code,
            "is_active": bool(row.is_active),
            "sort_order": row.sort_order,
        }

    def _slug_code(label: str) -> str:
        raw = re.sub(r"[^a-z0-9]+", "-", label.strip().lower()).strip("-")
        return (raw or "option")[:64]

    @router.get("/admin/teaching-options")
    async def admin_teaching_options(
        category: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        stmt = select(TeachingCatalogOption).order_by(
            TeachingCatalogOption.category,
            TeachingCatalogOption.sort_order,
            TeachingCatalogOption.label,
        )
        if category:
            cat = category.strip().lower()
            if cat not in _TEACHING_CATS:
                raise HTTPException(status_code=400, detail="Invalid category")
            stmt = stmt.where(TeachingCatalogOption.category == cat)
        rows = (await db.execute(stmt)).scalars().all()
        grouped: dict[str, list[dict]] = {c: [] for c in _TEACHING_CATS}
        for r in rows:
            if r.category in grouped:
                grouped[r.category].append(_teaching_out(r))
        return {"categories": _TEACHING_CAT_META, "options": grouped, "items": [_teaching_out(r) for r in rows]}

    @router.post("/admin/teaching-options", status_code=201)
    async def admin_teaching_options_create(
        payload: TeachingOptionIn = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        cat = payload.category.strip().lower()
        if cat not in _TEACHING_CATS:
            raise HTTPException(status_code=400, detail="Invalid category")
        label = payload.label.strip()
        code = (payload.code or "").strip().lower() or _slug_code(label)
        # Keep codes unique per category
        clash = (
            await db.execute(
                select(TeachingCatalogOption).where(
                    TeachingCatalogOption.category == cat,
                    TeachingCatalogOption.code == code[:64],
                )
            )
        ).scalar_one_or_none()
        if clash:
            code = f"{code[:50]}-{secrets.token_hex(2)}"
        row = TeachingCatalogOption(
            category=cat,
            label=label,
            label_ar=(payload.label_ar or "").strip() or None,
            description=(payload.description or "").strip() or None,
            description_ar=(payload.description_ar or "").strip() or None,
            code=code[:64],
            is_active=payload.is_active,
            sort_order=payload.sort_order,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _teaching_out(row)

    @router.patch("/admin/teaching-options/{option_id}")
    async def admin_teaching_options_patch(
        option_id: int,
        payload: TeachingOptionPatch = Body(...),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        row = await db.get(TeachingCatalogOption, option_id)
        if not row:
            raise HTTPException(status_code=404, detail="Option not found")
        data = payload.model_dump(exclude_unset=True)
        if "label" in data and data["label"] is not None:
            row.label = str(data["label"]).strip()
        if "label_ar" in data:
            row.label_ar = (str(data["label_ar"]).strip() if data["label_ar"] else None)
        if "description" in data:
            row.description = (str(data["description"]).strip() if data["description"] else None)
        if "description_ar" in data:
            row.description_ar = (
                str(data["description_ar"]).strip() if data["description_ar"] else None
            )
        if "code" in data and data["code"] is not None:
            row.code = str(data["code"]).strip().lower()[:64]
        if "is_active" in data and data["is_active"] is not None:
            row.is_active = bool(data["is_active"])
        if "sort_order" in data and data["sort_order"] is not None:
            row.sort_order = int(data["sort_order"])
        await db.commit()
        await db.refresh(row)
        return _teaching_out(row)

    @router.delete("/admin/teaching-options/{option_id}", status_code=204)
    async def admin_teaching_options_delete(
        option_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        _require_admin(user)
        row = await db.get(TeachingCatalogOption, option_id)
        if not row:
            raise HTTPException(status_code=404, detail="Option not found")
        await db.delete(row)
        await db.commit()
        return Response(status_code=204)

    @router.get("/admin/packages")
    async def admin_packages_list(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        rows = (
            await db.execute(
                select(SubscriptionPackage).order_by(SubscriptionPackage.sort_order, SubscriptionPackage.name)
            )
        ).scalars().all()
        return [_package_out(p) for p in rows]

    @router.post("/admin/packages", status_code=201)
    async def admin_packages_create(
        payload: PackageIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        code = payload.code.strip().lower().replace(" ", "_")
        exists = (
            await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == code))
        ).scalar_one_or_none()
        if exists:
            raise HTTPException(status_code=400, detail="Package code already exists")
        if payload.billing_period not in ("monthly", "yearly", "one_time"):
            raise HTTPException(status_code=400, detail="billing_period must be monthly, yearly, or one_time")
        known = {o["code"] for o in PACKAGE_OPTION_CATALOG}
        opts = [c for c in payload.options if c in known]
        p = SubscriptionPackage(
            code=code,
            name=payload.name.strip(),
            description=payload.description,
            price_gbp=payload.price_gbp,
            billing_period=payload.billing_period,
            max_students=payload.max_students,
            max_staff=payload.max_staff,
            options_json=json.dumps(opts),
            is_active=payload.is_active,
            sort_order=payload.sort_order,
        )
        db.add(p)
        await db.commit()
        await db.refresh(p)
        return _package_out(p)

    @router.patch("/admin/packages/{package_id}")
    async def admin_packages_patch(
        package_id: int,
        payload: PackageIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        p = await db.get(SubscriptionPackage, package_id)
        if not p:
            raise HTTPException(status_code=404, detail="Package not found")
        if payload.billing_period not in ("monthly", "yearly", "one_time"):
            raise HTTPException(status_code=400, detail="Invalid billing_period")
        known = {o["code"] for o in PACKAGE_OPTION_CATALOG}
        opts = [c for c in payload.options if c in known]
        p.name = payload.name.strip()
        p.description = payload.description
        p.price_gbp = payload.price_gbp
        p.billing_period = payload.billing_period
        p.max_students = payload.max_students
        p.max_staff = payload.max_staff
        p.options_json = json.dumps(opts)
        p.is_active = payload.is_active
        p.sort_order = payload.sort_order
        await db.commit()
        await db.refresh(p)
        return _package_out(p)

    @router.delete("/admin/packages/{package_id}", status_code=204)
    async def admin_packages_delete(
        package_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> Response:
        _require_admin(user)
        p = await db.get(SubscriptionPackage, package_id)
        if not p:
            raise HTTPException(status_code=404, detail="Package not found")
        await db.delete(p)
        await db.commit()
        return Response(status_code=204)

    @router.get("/admin/subscriptions")
    async def admin_subscriptions(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        rows = (
            await db.execute(select(SchoolSubscription).order_by(SchoolSubscription.updated_at.desc()).limit(300))
        ).scalars().all()
        out = []
        for s in rows:
            org = await db.get(Organisation, s.organisation_id)
            pkg = await db.get(SubscriptionPackage, s.package_id) if s.package_id else None
            out.append(
                {
                    "id": s.id,
                    "organisation_id": s.organisation_id,
                    "school_name": org.name if org else f"#{s.organisation_id}",
                    "package_id": s.package_id,
                    "package_name": pkg.name if pkg else None,
                    "plan": s.plan,
                    "amount_gbp": float(s.amount_gbp),
                    "renews_on": s.renews_on,
                    "status": s.status,
                    "options": _package_options_list(pkg.options_json) if pkg else [],
                    "max_students": pkg.max_students if pkg else None,
                }
            )
        return out

    @router.post("/admin/subscriptions", status_code=201)
    async def admin_subscription_create(
        payload: SubscriptionIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        if not await db.get(Organisation, payload.organisation_id):
            raise HTTPException(status_code=404, detail="School not found")
        if payload.status not in ("Active", "Trial", "Past due", "Cancelled"):
            raise HTTPException(status_code=400, detail="Invalid status")
        pkg = None
        if payload.package_id is not None:
            pkg = await db.get(SubscriptionPackage, payload.package_id)
            if not pkg:
                raise HTTPException(status_code=404, detail="Package not found")
        s = SchoolSubscription(
            organisation_id=payload.organisation_id,
            package_id=pkg.id if pkg else None,
            plan=pkg.name if pkg else payload.plan,
            amount_gbp=pkg.price_gbp if pkg else payload.amount_gbp,
            renews_on=payload.renews_on,
            status=payload.status,
        )
        db.add(s)
        await db.commit()
        await db.refresh(s)
        return {"id": s.id, "status": s.status}

    @router.patch("/admin/subscriptions/{sub_id}")
    async def admin_subscription_patch(
        sub_id: int,
        payload: SubscriptionIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        s = await db.get(SchoolSubscription, sub_id)
        if not s:
            raise HTTPException(status_code=404, detail="Subscription not found")
        pkg = None
        if payload.package_id is not None:
            pkg = await db.get(SubscriptionPackage, payload.package_id)
            if not pkg:
                raise HTTPException(status_code=404, detail="Package not found")
        s.organisation_id = payload.organisation_id
        if pkg:
            s.package_id = pkg.id
            s.plan = pkg.name
            s.amount_gbp = pkg.price_gbp
        else:
            s.plan = payload.plan
            s.amount_gbp = payload.amount_gbp
        s.renews_on = payload.renews_on
        s.status = payload.status
        await db.commit()
        return {"ok": True}

    @router.get("/admin/risk")
    async def admin_risk_list(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        rows = (await db.execute(select(RiskFlag).order_by(RiskFlag.created_at.desc()).limit(200))).scalars().all()
        return [
            {
                "id": r.id,
                "signal": r.signal,
                "account_ref": r.account_ref,
                "score": r.score,
                "status": r.status,
                "notes": r.notes,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    @router.post("/admin/risk", status_code=201)
    async def admin_risk_create(
        payload: RiskIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        if payload.status not in ("Open", "Investigating", "Resolved"):
            raise HTTPException(status_code=400, detail="Invalid status")
        r = RiskFlag(
            signal=payload.signal,
            account_ref=payload.account_ref,
            score=max(0, min(100, payload.score)),
            status=payload.status,
            notes=payload.notes,
            created_by_user_id=user.id,
        )
        db.add(r)
        await db.commit()
        await db.refresh(r)
        return {"id": r.id}

    @router.patch("/admin/risk/{flag_id}")
    async def admin_risk_patch(
        flag_id: int,
        payload: RiskIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        r = await db.get(RiskFlag, flag_id)
        if not r:
            raise HTTPException(status_code=404, detail="Flag not found")
        r.signal = payload.signal
        r.account_ref = payload.account_ref
        r.score = max(0, min(100, payload.score))
        r.status = payload.status
        r.notes = payload.notes
        await db.commit()
        return {"ok": True, "status": r.status}

    @router.get("/admin/online-classes")
    async def admin_online_classes(
        limit: int = Query(100, ge=1, le=300),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        from app.models import LiveClassJoin, LiveClassSession

        rows = (
            await db.execute(
                select(LiveClassSession).order_by(LiveClassSession.created_at.desc()).limit(limit)
            )
        ).scalars().all()
        out = []
        for s in rows:
            org = await db.get(Organisation, s.organisation_id)
            joins = (
                await db.execute(select(func.count()).select_from(LiveClassJoin).where(LiveClassJoin.session_id == s.id))
            ).scalar() or 0
            out.append(
                {
                    "id": s.id,
                    "title": s.title,
                    "room_name": s.room_name,
                    "status": s.status,
                    "school_name": org.name if org else None,
                    "organisation_id": s.organisation_id,
                    "participants": joins,
                    "created_at": s.created_at.isoformat() if s.created_at else None,
                }
            )
        return out

    @router.get("/admin/integrations")
    async def admin_integrations(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        from app.core.config import settings
        from app.services.platform_settings import get_bool, get_raw, payment_config_dict
        from app.services.payments import available_providers, use_payment_config

        use_payment_config(await payment_config_dict(db))
        providers = available_providers()
        oauth = [
            {
                "id": "google",
                "label": "Google",
                "configured": await get_bool(db, "google_oauth_enabled") and bool(await get_raw(db, "google_client_id")),
            },
            {
                "id": "facebook",
                "label": "Facebook",
                "configured": await get_bool(db, "facebook_oauth_enabled")
                and bool(await get_raw(db, "facebook_app_id")),
            },
            {
                "id": "apple",
                "label": "Apple",
                "configured": await get_bool(db, "apple_oauth_enabled") and bool(await get_raw(db, "apple_client_id")),
            },
        ]
        return {
            "payments": providers,
            "oauth": oauth,
            "livekit": {
                "enabled": settings.livekit_enabled,
                "url": settings.livekit_url,
            },
            "api": {
                "environment": settings.environment,
                "hub_public_url": settings.hub_public_url,
                "api_public_url": settings.api_public_url,
            },
        }

    @router.patch("/admin/tutors/{tutor_id}/verify")
    async def admin_verify_tutor(
        tutor_id: int,
        verified: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        tp = await db.get(TutorProfile, tutor_id)
        if not tp:
            raise HTTPException(status_code=404, detail="Tutor not found")
        tp.is_verified = verified
        await db.commit()
        return {"ok": True, "id": tp.id, "is_verified": tp.is_verified}


register_module(
    ModuleSpec(
        code="ops",
        name="Role operations",
        description="Admin, school, parent and tutor working dashboards",
        default_enabled=True,
        register=register,
    )
)
