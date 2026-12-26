"""Catalog prices, bank-transfer requests, and product access after payment."""

from __future__ import annotations

import json
import math
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Organisation, SchoolSubscription, StudentProfile, SubscriptionPackage, User
from app.models.billing import BankTransferRequest, BillingRate, HourBalance, LiveClassAgreement, LiveClassInvoice
from app.models.classroom import LiveClassSession
from app.models.school_module import SchoolModuleGrant

CORE_BANDS = (
    ("core_100", "Core — up to 100 students", 100, Decimal("99.00"), 20),
    ("core_200", "Core — 101 to 200 students", 200, Decimal("170.00"), 30),
    ("core_300", "Core — 201 to 300 students", 300, Decimal("250.00"), 40),
    ("core_500", "Core — 301 to 500 students", 500, Decimal("350.00"), 50),
    ("core_501", "Core — 501+ students", None, Decimal("450.00"), 60),
)

RATE_DEFAULTS = (
    ("listing", "Website listing and announcements", "Free public listing and website announcements.", Decimal("0.00"), "year", 10),
    ("core_100", "Core — up to 100 students", "Yearly core for up to 100 active students.", Decimal("99.00"), "year", 20),
    ("core_200", "Core — 101 to 200 students", "Yearly core for 101 to 200 active students.", Decimal("170.00"), "year", 30),
    ("core_300", "Core — 201 to 300 students", "Yearly core for 201 to 300 active students.", Decimal("250.00"), "year", 40),
    ("core_500", "Core — 301 to 500 students", "Yearly core for 301 to 500 active students.", Decimal("350.00"), "year", 50),
    ("core_501", "Core — 501+ students", "Yearly core for 501 or more active students.", Decimal("450.00"), "year", 60),
    ("interactive_learning", "Interactive learning", "Yearly interactive learning add-on.", Decimal("150.00"), "year", 70),
    ("live_class_hour", "Live classroom hour", "A class counts after it has been running for 8 minutes. A started hour counts as one hour.", Decimal("4.00"), "hour", 80),
    ("arabic_hour", "Arabic self-study hour", "Prepaid Arabic self-study. A started hour counts as one hour.", Decimal("7.00"), "hour", 90),
    ("recording_hour", "Quran recording hour", "Prepaid Quran recording. £7 per 60 minutes.", Decimal("7.00"), "hour", 100),
)

CORE_MODULES = (
    "mobile_app",
    "classes",
    "students",
    "staff",
    "messages",
    "quran",
    "fees",
    "safeguarding",
    "hr_finance",
)

OLD_PACKAGE_CODES = ("starter_50", "growth_200", "pro_unlimited")
INVOICE_DUE_DAYS = 14
SCHOOL_PAY_CODES = ("school_core", "interactive_learning", "school_subscribe")
PLAIN_REFERENCE = re.compile(r"^[A-Z]{4}[0-9]{4,}$")


def _word_letters(word: str) -> str:
    return re.sub(r"[^A-Za-z]", "", word or "").upper()


def reference_letters(name: str) -> str:
    words = [_word_letters(part) for part in re.split(r"\s+", name or "") if _word_letters(part)]
    if len(words) >= 2:
        first = (words[0] + "XX")[:2]
        second = (words[1] + "XX")[:2]
        return first + second
    letters = words[0] if words else ""
    return (letters + "SCHX")[:4]


def plain_payment_reference(name: str, request_id: int) -> str:
    return f"{reference_letters(name)}{int(request_id):04d}"


def band_for_students(count: int) -> tuple[str, int | None]:
    n = max(0, int(count))
    if n <= 100:
        return "core_100", 100
    if n <= 200:
        return "core_200", 200
    if n <= 300:
        return "core_300", 300
    if n <= 500:
        return "core_500", 500
    return "core_501", None


SESSION_MIN_SECONDS = 8 * 60


def started_hours(seconds: float) -> int:
    if seconds <= 0:
        return 0
    return max(1, math.ceil(seconds / 3600))


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def billable_session_hours(
    started_at: datetime | None,
    ended_at: datetime | None,
    now: datetime | None = None,
) -> int:
    """A live class counts once it has been running for 8 minutes, even if it has not ended."""
    if started_at is None:
        return 0
    start = _aware(started_at)
    end = _aware(ended_at) if ended_at is not None else _aware(now or datetime.now(timezone.utc))
    seconds = (end - start).total_seconds()
    if seconds < SESSION_MIN_SECONDS:
        return 0
    return started_hours(seconds)


def rate_out(row: BillingRate) -> dict:
    return {
        "code": row.code,
        "name": row.name,
        "description": row.description,
        "price_gbp": float(row.price_gbp or 0),
        "unit": row.unit,
        "sort_order": row.sort_order,
    }


async def ensure_billing_rates(db: AsyncSession) -> None:
    for code, name, description, price, unit, sort_order in RATE_DEFAULTS:
        existing = (await db.execute(select(BillingRate).where(BillingRate.code == code))).scalar_one_or_none()
        if existing is None:
            db.add(
                BillingRate(
                    code=code,
                    name=name,
                    description=description,
                    price_gbp=price,
                    unit=unit,
                    sort_order=sort_order,
                )
            )
        elif code == "live_class_hour" and (existing.description or "") == (
            "Charged from class start to class end. A started hour counts as one hour."
        ):
            existing.description = description
    await db.commit()


async def list_rates(db: AsyncSession) -> list[BillingRate]:
    await ensure_billing_rates(db)
    return list((await db.execute(select(BillingRate).order_by(BillingRate.sort_order, BillingRate.id))).scalars().all())


async def rate_price(db: AsyncSession, code: str) -> Decimal:
    await ensure_billing_rates(db)
    row = (await db.execute(select(BillingRate).where(BillingRate.code == code))).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Price not found")
    return Decimal(str(row.price_gbp or 0))


async def bank_details(db: AsyncSession) -> dict:
    from app.services.bank_wire import public_bank_details
    from app.services.platform_settings import payment_config_dict

    cfg = await payment_config_dict(db)
    enabled = (cfg.get("bank_wire_enabled") or "").strip().lower() in ("1", "true", "yes", "on")
    return public_bank_details(cfg, enabled=enabled)


async def require_bank_ready(db: AsyncSession) -> dict:
    details = await bank_details(db)
    if not details["ready"]:
        raise HTTPException(status_code=503, detail="Bank transfer is not available")
    return details


def request_out(row: BankTransferRequest, *, bank: dict | None = None) -> dict:
    payload = {
        "id": row.id,
        "product_code": row.product_code,
        "status": row.status,
        "amount_gbp": float(row.amount_gbp or 0),
        "currency": row.currency,
        "payment_reference": row.payment_reference,
        "provider": row.provider,
        "payer_user_id": row.payer_user_id,
        "organisation_id": row.organisation_id,
        "learner_id": row.learner_id,
        "booking_id": row.booking_id,
        "invoice_id": row.invoice_id,
        "quantity": row.quantity,
        "payer_note": row.payer_note,
        "admin_note": row.admin_note,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "received_at": row.received_at.isoformat() if row.received_at else None,
    }
    meta = {}
    if row.meta_json:
        try:
            meta = json.loads(row.meta_json)
        except json.JSONDecodeError:
            meta = {}
    payload["meta"] = meta if isinstance(meta, dict) else {}
    if bank is not None:
        payload["bank"] = bank
    return payload


async def active_student_count(db: AsyncSession, org_id: int) -> int:
    used = (
        await db.execute(
            select(func.count())
            .select_from(StudentProfile)
            .where(StudentProfile.organisation_id == org_id, func.lower(StudentProfile.status) == "active")
        )
    ).scalar() or 0
    return int(used)


async def create_request(
    db: AsyncSession,
    *,
    product_code: str,
    amount: Decimal,
    payer: User,
    organisation_id: int | None = None,
    learner_id: int | None = None,
    booking_id: int | None = None,
    invoice_id: int | None = None,
    quantity: int = 1,
    meta: dict | None = None,
    require_bank: bool = True,
) -> BankTransferRequest:
    if amount <= 0:
        raise HTTPException(status_code=400, detail="This product does not need a transfer")
    existing = None
    if organisation_id and product_code in ("school_core", "interactive_learning", "school_subscribe"):
        existing = (
            await db.execute(
                select(BankTransferRequest).where(
                    BankTransferRequest.organisation_id == organisation_id,
                    BankTransferRequest.product_code == product_code,
                    BankTransferRequest.status == "awaiting",
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            return await ensure_plain_reference(db, existing)
    if require_bank and not (organisation_id and product_code in ("school_core", "interactive_learning", "school_subscribe")):
        await require_bank_ready(db)
    if booking_id:
        existing = (
            await db.execute(
                select(BankTransferRequest).where(
                    BankTransferRequest.booking_id == booking_id,
                    BankTransferRequest.status.in_(("awaiting", "received")),
                )
            )
        ).scalar_one_or_none()
    elif invoice_id:
        existing = (
            await db.execute(
                select(BankTransferRequest).where(
                    BankTransferRequest.invoice_id == invoice_id,
                    BankTransferRequest.status == "awaiting",
                )
            )
        ).scalar_one_or_none()
    if existing is not None:
        return existing
    row = BankTransferRequest(
        product_code=product_code,
        status="awaiting",
        amount_gbp=amount,
        payment_reference="PENDING",
        provider="bank_wire",
        payer_user_id=payer.id,
        organisation_id=organisation_id,
        learner_id=learner_id,
        booking_id=booking_id,
        invoice_id=invoice_id,
        quantity=quantity,
        meta_json=json.dumps(meta or {}, ensure_ascii=False),
    )
    db.add(row)
    await db.flush()
    label = ""
    if organisation_id:
        org = await db.get(Organisation, organisation_id)
        label = org.name if org else ""
    if not label:
        label = payer.full_name or payer.email or "SCH"
    row.payment_reference = plain_payment_reference(label, row.id)
    await db.flush()
    return row


async def ensure_plain_reference(db: AsyncSession, row: BankTransferRequest) -> BankTransferRequest:
    if row.status != "awaiting" or PLAIN_REFERENCE.fullmatch(row.payment_reference or ""):
        return row
    label = ""
    if row.organisation_id:
        org = await db.get(Organisation, row.organisation_id)
        label = org.name if org else ""
    if not label and row.payer_user_id:
        payer = await db.get(User, row.payer_user_id)
        label = (payer.full_name or payer.email or "") if payer else ""
    row.payment_reference = plain_payment_reference(label or "SCH", row.id)
    await db.flush()
    return row


async def _package(db: AsyncSession, code: str) -> SubscriptionPackage | None:
    return (await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == code))).scalar_one_or_none()


async def activate_core(db: AsyncSession, org_id: int, band_code: str, amount: Decimal) -> SchoolSubscription:
    pkg = await _package(db, band_code)
    if pkg is None:
        raise HTTPException(status_code=500, detail="Core package is not configured")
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
    sub.package_id = pkg.id
    sub.plan = pkg.name
    sub.amount_gbp = amount
    sub.status = "Active"
    sub.cancel_at_period_end = False
    sub.renews_on = (date.today() + timedelta(days=365)).isoformat()
    return sub


async def activate_interactive(db: AsyncSession, org_id: int, amount: Decimal) -> None:
    row = (
        await db.execute(
            select(SchoolModuleGrant).where(
                SchoolModuleGrant.organisation_id == org_id,
                SchoolModuleGrant.module_code == "interactive_learning",
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = SchoolModuleGrant(organisation_id=org_id, module_code="interactive_learning")
        db.add(row)
    row.status = "Active"
    row.cancel_at_period_end = False
    row.amount_gbp = amount
    row.renews_on = (date.today() + timedelta(days=365)).isoformat()


async def add_hour_minutes(
    db: AsyncSession, *, owner_user_id: int, learner_id: int, kind: str, minutes: int
) -> HourBalance:
    row = (
        await db.execute(
            select(HourBalance).where(
                HourBalance.owner_user_id == owner_user_id,
                HourBalance.learner_id == learner_id,
                HourBalance.kind == kind,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = HourBalance(owner_user_id=owner_user_id, learner_id=learner_id, kind=kind, remaining_minutes=0)
        db.add(row)
        await db.flush()
    row.remaining_minutes = int(row.remaining_minutes or 0) + minutes
    return row


async def remaining_minutes(db: AsyncSession, *, owner_user_id: int, learner_id: int, kind: str) -> int:
    stmt = select(HourBalance).where(HourBalance.kind == kind)
    if kind == "arabic":
        stmt = stmt.where(HourBalance.learner_id == learner_id)
    else:
        stmt = stmt.where(HourBalance.owner_user_id == owner_user_id, HourBalance.learner_id == 0)
    row = (await db.execute(stmt)).scalars().first()
    return int(row.remaining_minutes or 0) if row else 0


async def charge_started_hour(db: AsyncSession, *, owner_user_id: int, learner_id: int, kind: str, minutes: int) -> None:
    need = max(1, math.ceil(max(1, minutes) / 60)) * 60
    stmt = select(HourBalance).where(HourBalance.kind == kind)
    if kind == "arabic":
        stmt = stmt.where(HourBalance.learner_id == learner_id)
    else:
        stmt = stmt.where(HourBalance.owner_user_id == owner_user_id, HourBalance.learner_id == 0)
    row = (await db.execute(stmt)).scalars().first()
    have = int(row.remaining_minutes or 0) if row else 0
    if row is None or have < need:
        raise HTTPException(status_code=402, detail="Prepaid hours are required")
    row.remaining_minutes = have - need


async def learner_owner_id(db: AsyncSession, learner_id: int) -> int | None:
    from app.models.self_study import SelfStudyLearner, SelfStudyParentLink

    learner = await db.get(SelfStudyLearner, learner_id)
    if learner is None:
        return None
    if learner.user_id:
        return int(learner.user_id)
    link = (
        await db.execute(
            select(SelfStudyParentLink).where(
                SelfStudyParentLink.learner_id == learner_id,
                SelfStudyParentLink.status == "active",
            )
        )
    ).scalars().first()
    return int(link.parent_user_id) if link else None


async def arabic_minutes_for_learner(db: AsyncSession, learner_id: int) -> int:
    owner = await learner_owner_id(db, learner_id)
    if owner is None:
        return 0
    return await remaining_minutes(db, owner_user_id=owner, learner_id=learner_id, kind="arabic")


async def credit_paid_hours(db: AsyncSession, row: BankTransferRequest) -> None:
    if row.product_code not in ("arabic_hours", "recording_hours") or not row.payer_user_id:
        raise HTTPException(status_code=400, detail="This request is not an hours purchase")
    kind = "arabic" if row.product_code == "arabic_hours" else "recording"
    await add_hour_minutes(
        db,
        owner_user_id=row.payer_user_id,
        learner_id=int(row.learner_id or 0),
        kind=kind,
        minutes=int(row.quantity or 1) * 60,
    )


async def mark_received(db: AsyncSession, row: BankTransferRequest, admin: User, note: str | None = None) -> BankTransferRequest:
    if row.status == "received":
        return row
    if row.status != "awaiting":
        raise HTTPException(status_code=400, detail=f"Request is {row.status}")
    meta = {}
    if row.meta_json:
        try:
            meta = json.loads(row.meta_json)
        except json.JSONDecodeError:
            meta = {}
    amount = Decimal(str(row.amount_gbp or 0))
    if row.product_code == "school_core" and row.organisation_id:
        await activate_core(db, row.organisation_id, str(meta.get("band_code") or "core_100"), amount)
    elif row.product_code == "interactive_learning" and row.organisation_id:
        await activate_interactive(db, row.organisation_id, amount)
    elif row.product_code == "school_subscribe" and row.organisation_id:
        if meta.get("core"):
            await activate_core(
                db,
                row.organisation_id,
                str(meta.get("band_code") or "core_100"),
                Decimal(str(meta.get("core_amount") or amount)),
            )
        if meta.get("interactive"):
            await activate_interactive(db, row.organisation_id, Decimal(str(meta.get("interactive_amount") or 0)))
    elif row.product_code == "live_invoice" and row.invoice_id:
        invoice = await db.get(LiveClassInvoice, row.invoice_id)
        if invoice is None:
            raise HTTPException(status_code=404, detail="Invoice not found")
        invoice.status = "paid"
        invoice.transfer_request_id = row.id
    elif row.product_code in ("arabic_hours", "recording_hours") and row.payer_user_id:
        await credit_paid_hours(db, row)
    elif row.product_code == "tutor_booking":
        from app.services.tutor_booking_flow import confirm_paid_booking

        await confirm_paid_booking(db, row)
    else:
        raise HTTPException(status_code=400, detail="Unknown product")
    row.status = "received"
    row.received_at = datetime.now(timezone.utc)
    row.received_by_user_id = admin.id
    if note:
        row.admin_note = note.strip()
    return row


async def mark_rejected(db: AsyncSession, row: BankTransferRequest, admin: User, note: str | None = None) -> BankTransferRequest:
    if row.status == "received":
        raise HTTPException(status_code=400, detail="A received transfer cannot be rejected")
    row.status = "rejected"
    row.received_by_user_id = admin.id
    if note:
        row.admin_note = note.strip()
    if row.product_code == "tutor_booking":
        from app.services.tutor_booking_flow import reopen_after_rejected_payment

        await reopen_after_rejected_payment(db, row)
    return row


async def booking_payment_received(db: AsyncSession, booking_id: int) -> bool:
    row = (
        await db.execute(
            select(BankTransferRequest).where(
                BankTransferRequest.booking_id == booking_id,
                BankTransferRequest.status == "received",
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def booking_has_request(db: AsyncSession, booking_id: int) -> bool:
    row = (
        await db.execute(select(BankTransferRequest.id).where(BankTransferRequest.booking_id == booking_id).limit(1))
    ).scalar_one_or_none()
    return row is not None


def _month_end(today: date) -> date:
    if today.month == 12:
        return date(today.year, 12, 31)
    return date(today.year, today.month + 1, 1) - timedelta(days=1)


def live_agreement_open(row: LiveClassAgreement | None, today: date | None = None) -> bool:
    if row is None:
        return False
    today = today or date.today()
    if row.status == "active":
        return True
    if row.status != "cancelling":
        return False
    raw = (row.cancel_on or "").strip()
    if not raw:
        return False
    try:
        return date.fromisoformat(raw[:10]) >= today
    except ValueError:
        return False


async def live_agreement_active(db: AsyncSession, org_id: int) -> bool:
    row = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == org_id))
    ).scalar_one_or_none()
    return live_agreement_open(row)


async def overdue_live_invoice(db: AsyncSession, org_id: int, today: date | None = None) -> LiveClassInvoice | None:
    today = today or date.today()
    rows = (
        await db.execute(
            select(LiveClassInvoice).where(
                LiveClassInvoice.organisation_id == org_id,
                LiveClassInvoice.status.in_(("issued", "overdue")),
            )
        )
    ).scalars().all()
    for row in rows:
        if row.due_on < today:
            if row.status != "overdue":
                row.status = "overdue"
            return row
    return None


def _month_bounds(today: date) -> tuple[date, date]:
    first_this = today.replace(day=1)
    last_prev = first_this - timedelta(days=1)
    first_prev = last_prev.replace(day=1)
    return first_prev, last_prev


def _this_month_bounds(today: date) -> tuple[date, date]:
    start = today.replace(day=1)
    if start.month == 12:
        end = date(start.year + 1, 1, 1) - timedelta(days=1)
    else:
        end = date(start.year, start.month + 1, 1) - timedelta(days=1)
    return start, end


async def live_hours_in_period(db: AsyncSession, org_id: int, start: date, end: date) -> int:
    start_dt = datetime(start.year, start.month, start.day, tzinfo=timezone.utc)
    end_dt = datetime(end.year, end.month, end.day, 23, 59, 59, tzinfo=timezone.utc)
    sessions = (
        await db.execute(
            select(LiveClassSession).where(
                LiveClassSession.organisation_id == org_id,
                LiveClassSession.started_at.is_not(None),
                LiveClassSession.started_at >= start_dt,
                LiveClassSession.started_at <= end_dt,
            )
        )
    ).scalars().all()
    now = datetime.now(timezone.utc)
    hours = 0
    for session in sessions:
        hours += billable_session_hours(session.started_at, session.ended_at, now)
    return hours


async def _invoice_for_period(db: AsyncSession, org_id: int, start: date) -> LiveClassInvoice | None:
    return (
        await db.execute(
            select(LiveClassInvoice).where(
                LiveClassInvoice.organisation_id == org_id,
                LiveClassInvoice.period_start == start,
            )
        )
    ).scalar_one_or_none()


async def issue_previous_month_invoices(db: AsyncSession, today: date | None = None) -> int:
    today = today or date.today()
    start, end = _month_bounds(today)
    price = await rate_price(db, "live_class_hour")
    agreements = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.status.in_(("active", "cancelling"))))
    ).scalars().all()
    created = 0
    for agreement in agreements:
        existing = await _invoice_for_period(db, agreement.organisation_id, start)
        if existing is not None:
            continue
        hours = await live_hours_in_period(db, agreement.organisation_id, start, end)
        if hours <= 0:
            continue
        db.add(
            LiveClassInvoice(
                organisation_id=agreement.organisation_id,
                period_start=start,
                period_end=end,
                hours=hours,
                amount_gbp=(price * hours).quantize(Decimal("0.01")),
                status="issued",
                due_on=today + timedelta(days=INVOICE_DUE_DAYS),
            )
        )
        created += 1
    for agreement in agreements:
        if agreement.status == "cancelling" and not live_agreement_open(agreement, today):
            agreement.status = "cancelled"
    await db.commit()
    return created


async def pending_live_invoicing(db: AsyncSession, today: date | None = None) -> list[dict]:
    """Current-month live hours that will be invoiced after the month ends."""
    today = today or date.today()
    start, end = _this_month_bounds(today)
    price = await rate_price(db, "live_class_hour")
    agreements = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.status.in_(("active", "cancelling"))))
    ).scalars().all()
    rows: list[dict] = []
    for agreement in agreements:
        if agreement.status == "cancelling" and not live_agreement_open(agreement, today):
            continue
        if await _invoice_for_period(db, agreement.organisation_id, start) is not None:
            continue
        hours = await live_hours_in_period(db, agreement.organisation_id, start, end)
        if hours <= 0:
            continue
        org = await db.get(Organisation, agreement.organisation_id)
        amount = (price * hours).quantize(Decimal("0.01"))
        rows.append(
            {
                "organisation_id": agreement.organisation_id,
                "school_name": org.name if org else "",
                "period_start": start.isoformat(),
                "period_end": end.isoformat(),
                "hours": hours,
                "hour_price_gbp": float(price),
                "amount_gbp": float(amount),
                "invoices_on": (end + timedelta(days=1)).isoformat(),
                "status": "pending",
            }
        )
    rows.sort(key=lambda item: (item["school_name"] or "", item["organisation_id"]))
    return rows


async def admin_live_invoices(db: AsyncSession, today: date | None = None) -> list[dict]:
    today = today or date.today()
    invoices = (
        await db.execute(select(LiveClassInvoice).order_by(LiveClassInvoice.id.desc()).limit(300))
    ).scalars().all()
    changed = False
    for row in invoices:
        if row.status == "issued" and row.due_on < today:
            row.status = "overdue"
            changed = True
    if changed:
        await db.commit()
        invoices = (
            await db.execute(select(LiveClassInvoice).order_by(LiveClassInvoice.id.desc()).limit(300))
        ).scalars().all()
    out: list[dict] = []
    for row in invoices:
        org = await db.get(Organisation, row.organisation_id)
        reference = ""
        if row.transfer_request_id:
            transfer = await db.get(BankTransferRequest, row.transfer_request_id)
            if transfer is not None:
                reference = transfer.payment_reference
        out.append(
            {
                "id": row.id,
                "invoice_no": f"LIVE-{row.id}",
                "organisation_id": row.organisation_id,
                "school_name": org.name if org else "",
                "period_start": row.period_start.isoformat(),
                "period_end": row.period_end.isoformat(),
                "hours": row.hours,
                "amount_gbp": float(row.amount_gbp or 0),
                "status": row.status,
                "due_on": row.due_on.isoformat(),
                "payment_reference": reference,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
        )
    return out


CORE_MODULE_CARDS = (
    ("mobile_app", "Mobile app", "Show this school listing and its announcements in the Madrasti mobile app."),
    ("push", "Push notifications", "Send school notifications to parents, students, and staff."),
    ("students", "Students and families", "Keep student profiles and email parent invites."),
    ("classes", "Classes", "Create classes, set the timetable, take attendance, record grades, and run school activities."),
    ("staff", "Staff", "Invite teachers and assistants, and set staff roles."),
    ("messages", "Messages", "Message parents and staff from the school inbox."),
    ("quran", "School Quran", "Assign Quran homework, review recitation, and follow memorisation."),
    ("fees", "Fees and invoices", "Create fee invoices and record parent payments."),
    ("safeguarding", "Safeguarding", "Appoint safeguarding officers and manage school safeguarding cases."),
    ("hr_finance", "HR and finance", "Manage staff HR, leave, expenses, teacher pay, accounting, and school reports."),
)

FREE_MODULE_CARDS = (
    ("listing", "Website listing", "The public school page on the Madrasti website."),
    ("announcements", "Website announcements", "Publish school announcements on the website listing."),
)


async def trial_settings(db: AsyncSession) -> dict:
    from app.services.platform_settings import get_bool, get_raw

    raw_days = (await get_raw(db, "school_trial_days") or "30").strip()
    try:
        days = int(raw_days)
    except ValueError:
        days = 30
    days = min(90, max(1, days))
    return {"enabled": await get_bool(db, "school_trial_enabled", False), "days": days}


async def save_trial_settings(db: AsyncSession, *, enabled: bool, days: int) -> dict:
    from app.models.platform_setting import PlatformSetting

    days = min(90, max(1, int(days)))
    for key, value in (("school_trial_enabled", "true" if enabled else "false"), ("school_trial_days", str(days))):
        row = (await db.execute(select(PlatformSetting).where(PlatformSetting.key == key))).scalar_one_or_none()
        if row is None:
            db.add(PlatformSetting(key=key, value=value))
        else:
            row.value = value
    await db.commit()
    return {"enabled": enabled, "days": days}


TRIAL_REMINDER_DAYS = (14, 7, 1)


def trial_reminder_marks(remaining: int, already: set[str]) -> list[int]:
    due = [mark for mark in TRIAL_REMINDER_DAYS if remaining > 0 and remaining <= mark and str(mark) not in already]
    return due


async def school_admin_contact(db: AsyncSession, org: Organisation) -> tuple[str | None, str]:
    from app.models import Membership, MembershipRole

    admin = (
        await db.execute(
            select(User)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.organisation_id == org.id, Membership.role == MembershipRole.school_admin)
            .limit(1)
        )
    ).scalar_one_or_none()
    email = (admin.email if admin and admin.email else None) or (org.email or None)
    name = (admin.full_name if admin and admin.full_name else "") or org.name
    return email, name


async def send_school_payment_email(
    db: AsyncSession,
    org: Organisation,
    user: User,
    row: BankTransferRequest,
) -> dict:
    bank = await bank_details(db)
    from app.services.email_catalog import send_template

    note = ""
    if not bank.get("ready"):
        note = "Bank account details are not saved yet. Keep this reference. The account details will be sent when they are saved."
    return send_template(
        "school_bank_transfer",
        user.email,
        name=(user.full_name or "").strip() or org.name,
        school_name=org.name,
        amount=f"£{float(row.amount_gbp or 0):.2f}",
        reference=row.payment_reference,
        account_name=bank.get("account_name") or "",
        bank_name=bank.get("bank_name") or "",
        sort_code=bank.get("sort_code") or "",
        account_number=bank.get("account_number") or "",
        iban=bank.get("iban") or "",
        bank_note=note,
        url=_hub_modules_url(),
    )


def _hub_modules_url() -> str:
    from app.core.config import settings as app_settings

    return f"{app_settings.hub_public_url.rstrip('/')}/dashboard/modules"


async def start_school_trial(db: AsyncSession, org: Organisation) -> dict:
    settings = await trial_settings(db)
    if not settings["enabled"]:
        raise HTTPException(status_code=403, detail="Free trial is not available")
    if getattr(org, "school_trial_started_on", None):
        raise HTTPException(status_code=409, detail="This school has already used the free trial")
    from app.core.management_access import management_open, school_suspended

    if await school_suspended(db, org):
        raise HTTPException(status_code=403, detail="This school is suspended")
    if await management_open(db, org):
        raise HTTPException(status_code=409, detail="Core is already open")
    count = await active_student_count(db, org.id)
    band_code, _band_max = band_for_students(count)
    sub = await activate_core(db, org.id, band_code, Decimal("0"))
    sub.status = "Trial"
    sub.amount_gbp = 0
    sub.renews_on = (date.today() + timedelta(days=settings["days"])).isoformat()
    org.school_trial_started_on = date.today().isoformat()
    org.school_trial_notified = None
    await db.commit()
    email, _name = await school_admin_contact(db, org)
    from app.services.email_catalog import send_template

    send_template(
        "school_trial_welcome",
        email,
        school_name=org.name,
        days=str(settings["days"]),
        ends_on=sub.renews_on,
        url=_hub_modules_url(),
    )
    return {"ok": True, "trial_ends_on": sub.renews_on, "days": settings["days"]}


async def maybe_start_school_trial(db: AsyncSession, org: Organisation) -> dict | None:
    settings = await trial_settings(db)
    if not settings["enabled"]:
        return None
    try:
        return await start_school_trial(db, org)
    except HTTPException:
        return None


async def send_trial_reminders(db: AsyncSession) -> dict:
    from app.core.management_access import _latest_subscription
    from app.services.email_catalog import send_template

    today = date.today()
    orgs = (
        await db.execute(select(Organisation).where(Organisation.school_trial_started_on.is_not(None)))
    ).scalars().all()
    sent: list[dict] = []
    for org in orgs:
        sub = await _latest_subscription(db, org.id)
        if sub is None or sub.status != "Trial" or not sub.renews_on:
            continue
        try:
            renews = date.fromisoformat(sub.renews_on[:10])
        except ValueError:
            continue
        remaining = (renews - today).days
        already = {part for part in (getattr(org, "school_trial_notified", None) or "").split(",") if part}
        due = trial_reminder_marks(remaining, already)
        if not due:
            continue
        email, _name = await school_admin_contact(db, org)
        mark = min(due)
        send_template(
            "school_trial_ending",
            email,
            school_name=org.name,
            days=str(remaining),
            ends_on=sub.renews_on[:10],
            url=_hub_modules_url(),
        )
        already.update(str(item) for item in due)
        org.school_trial_notified = ",".join(sorted(already, key=lambda item: int(item) if item.isdigit() else 0))
        sent.append({"organisation_id": org.id, "days": remaining, "mark": mark, "email": email})
    await db.commit()
    return {"sent": sent}


async def trial_reminder_loop(session_factory) -> None:
    import asyncio
    import logging

    log = logging.getLogger("madrasti.billing")
    await asyncio.sleep(30)
    while True:
        try:
            async with session_factory() as session:
                await send_trial_reminders(session)
        except Exception:  # noqa: BLE001
            log.exception("Trial reminders failed")
        await asyncio.sleep(6 * 3600)


def _date_text(raw: str | None) -> date | None:
    text = (raw or "").strip()
    if not text:
        return None
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        return None


async def _interactive_grant(db: AsyncSession, org_id: int) -> SchoolModuleGrant | None:
    return (
        await db.execute(
            select(SchoolModuleGrant).where(
                SchoolModuleGrant.organisation_id == org_id,
                SchoolModuleGrant.module_code == "interactive_learning",
            )
        )
    ).scalar_one_or_none()


def _grant_paid_open(grant: SchoolModuleGrant | None, today: date) -> bool:
    if grant is None or (grant.status or "") not in ("Active", "Trial"):
        return False
    renews = _date_text(grant.renews_on)
    return renews is not None and renews >= today


async def school_cancel_state(db: AsyncSession, org: Organisation) -> dict:
    from app.core.management_access import _latest_subscription, _subscription_current

    today = date.today()
    awaiting = (
        await db.execute(
            select(BankTransferRequest).where(
                BankTransferRequest.organisation_id == org.id,
                BankTransferRequest.status == "awaiting",
                BankTransferRequest.product_code.in_(SCHOOL_PAY_CODES),
            )
        )
    ).scalars().first()
    sub = await _latest_subscription(db, org.id)
    trial = bool(sub and sub.status == "Trial" and _subscription_current(sub, today))
    core_paid = bool(sub and sub.status == "Active" and _subscription_current(sub, today))
    grant = await _interactive_grant(db, org.id)
    interactive_paid = _grant_paid_open(grant, today)
    live = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == org.id))
    ).scalar_one_or_none()
    live_open = live_agreement_open(live, today)
    scheduled = bool(
        (core_paid and sub is not None and sub.cancel_at_period_end)
        or (interactive_paid and grant is not None and grant.cancel_at_period_end)
        or (live is not None and live.status == "cancelling" and live_open)
    )
    ends = []
    if core_paid and sub is not None and sub.cancel_at_period_end and sub.renews_on:
        ends.append(sub.renews_on[:10])
    if interactive_paid and grant is not None and grant.cancel_at_period_end and grant.renews_on:
        ends.append(grant.renews_on[:10])
    if live is not None and live.status == "cancelling" and live.cancel_on:
        ends.append(live.cancel_on[:10])
    can_cancel = bool(awaiting or trial or core_paid or interactive_paid or live_open)
    if scheduled and not awaiting and not trial:
        can_cancel = False
    live_hours = 0
    if live_open and not core_paid and not interactive_paid:
        start, end = _this_month_bounds(today)
        live_hours = await live_hours_in_period(db, org.id, start, end)
    if core_paid or interactive_paid or live_hours > 0:
        mode = "period"
    else:
        mode = "now"
    return {
        "can_cancel": can_cancel,
        "cancel_mode": mode if can_cancel or scheduled else None,
        "cancel_scheduled": scheduled,
        "cancel_at": max(ends) if ends else None,
        "core_renews_on": sub.renews_on if core_paid and sub is not None else None,
        "interactive_renews_on": grant.renews_on if interactive_paid and grant is not None else None,
    }


async def cancel_school_subscription(db: AsyncSession, org: Organisation) -> dict:
    from app.core.management_access import _latest_subscription, _subscription_current

    today = date.today()
    state = await school_cancel_state(db, org)
    if not state["can_cancel"]:
        raise HTTPException(status_code=400, detail="There is no subscription to cancel")
    awaiting = (
        await db.execute(
            select(BankTransferRequest).where(
                BankTransferRequest.organisation_id == org.id,
                BankTransferRequest.status == "awaiting",
                BankTransferRequest.product_code.in_(SCHOOL_PAY_CODES),
            )
        )
    ).scalars().all()
    for row in awaiting:
        row.status = "cancelled"
    sub = await _latest_subscription(db, org.id)
    trial = bool(sub and sub.status == "Trial" and _subscription_current(sub, today))
    core_paid = bool(sub and sub.status == "Active" and _subscription_current(sub, today))
    if trial and sub is not None:
        sub.status = "Cancelled"
        sub.renews_on = (today - timedelta(days=1)).isoformat()
        sub.cancel_at_period_end = False
    if core_paid and sub is not None:
        sub.cancel_at_period_end = True
    grant = await _interactive_grant(db, org.id)
    interactive_paid = _grant_paid_open(grant, today)
    if interactive_paid and grant is not None:
        grant.cancel_at_period_end = True
    live = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == org.id))
    ).scalar_one_or_none()
    if live_agreement_open(live, today) and live is not None:
        start, end = _this_month_bounds(today)
        hours = await live_hours_in_period(db, org.id, start, end)
        if core_paid or interactive_paid or hours > 0:
            live.status = "cancelling"
            live.cancel_on = _month_end(today).isoformat()
        else:
            live.status = "cancelled"
            live.cancel_on = today.isoformat()
    await db.commit()
    return await school_cancel_state(db, org)


async def school_billing_snapshot(db: AsyncSession, org: Organisation) -> dict:
    await issue_previous_month_invoices(db)
    count = await active_student_count(db, org.id)
    band_code, band_max = band_for_students(count)
    rates = {row.code: rate_out(row) for row in await list_rates(db)}
    invoices = (
        await db.execute(
            select(LiveClassInvoice)
            .where(LiveClassInvoice.organisation_id == org.id)
            .order_by(LiveClassInvoice.period_start.desc())
        )
    ).scalars().all()
    requests = (
        await db.execute(
            select(BankTransferRequest)
            .where(BankTransferRequest.organisation_id == org.id)
            .order_by(BankTransferRequest.id.desc())
            .limit(20)
        )
    ).scalars().all()
    for row in requests:
        await ensure_plain_reference(db, row)
    if any(row.status == "awaiting" for row in requests):
        await db.commit()
        requests = (
            await db.execute(
                select(BankTransferRequest)
                .where(BankTransferRequest.organisation_id == org.id)
                .order_by(BankTransferRequest.id.desc())
                .limit(20)
            )
        ).scalars().all()
    bank = await bank_details(db)
    from app.core.management_access import _latest_subscription, _subscription_current

    sub = await _latest_subscription(db, org.id)
    trial_active = bool(sub and sub.status == "Trial" and _subscription_current(sub, date.today()))
    return {
        "active_students": count,
        "band_code": band_code,
        "band_max_students": band_max,
        "core_price_gbp": rates.get(band_code, {}).get("price_gbp", 0),
        "interactive_price_gbp": rates.get("interactive_learning", {}).get("price_gbp", 150),
        "live_hour_price_gbp": rates.get("live_class_hour", {}).get("price_gbp", 4),
        "live_agreed": await live_agreement_active(db, org.id),
        "bank": bank,
        "invoices": [
            {
                "id": row.id,
                "period_start": row.period_start.isoformat(),
                "period_end": row.period_end.isoformat(),
                "hours": row.hours,
                "amount_gbp": float(row.amount_gbp or 0),
                "status": row.status,
                "due_on": row.due_on.isoformat(),
            }
            for row in invoices
        ],
        "requests": [request_out(row, bank=bank if row.status == "awaiting" else None) for row in requests],
        "rates": [rate_out(row) for row in await list_rates(db)],
        "trial": await trial_settings(db),
        "trial_used": bool(getattr(org, "school_trial_started_on", None)),
        "trial_active": trial_active,
        "trial_ends_on": sub.renews_on if trial_active and sub is not None else None,
        **(await school_cancel_state(db, org)),
    }
