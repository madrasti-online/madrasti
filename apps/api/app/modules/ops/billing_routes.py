"""School, family, and admin bank-transfer billing routes."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.core.management_access import _demo_open
from app.db.session import get_db
from app.models import GlobalRole, Organisation, User
from app.models.billing import BankTransferRequest, BillingRate, LiveClassAgreement, LiveClassInvoice
from app.modules.self_study import access as ss_access
from app.services import billing
from app.services.payments import (
    capture_paypal,
    create_payment_session,
    simulate_allowed,
    use_payment_config,
    verify_stripe_session,
)
from app.services.platform_settings import payment_config_dict

router = APIRouter()


class HoursBody(BaseModel):
    learner_id: int | None = None
    hours: int = Field(ge=1, le=100)
    kind: str = Field(pattern="^(arabic|recording)$")
    provider: str = Field(default="bank_wire", pattern="^(stripe|paypal|bank_wire|simulate)$")


class HoursConfirmBody(BaseModel):
    request_id: int
    provider: str = Field(pattern="^(stripe|paypal|simulate)$")
    payment_ref: str | None = None
    session_id: str | None = None


class NoteBody(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class RatePatch(BaseModel):
    price_gbp: Decimal = Field(ge=0)
    name: str | None = Field(default=None, max_length=160)


class TrialPatch(BaseModel):
    enabled: bool
    days: int = Field(default=30, ge=1, le=90)


class CoreStudentsBody(BaseModel):
    students: int | None = Field(default=None, ge=0, le=100000)


class SubscribeBody(BaseModel):
    students: int | None = Field(default=None, ge=0, le=100000)
    interactive: bool = False
    live: bool = False


def _admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


async def _school_org(db: AsyncSession, user: User) -> Organisation:
    from app.modules.ops import _school_org_id

    org_id = await _school_org_id(db, user, enforce_management=False)
    org = await db.get(Organisation, org_id)
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    return org


def register_billing_routes(router: APIRouter) -> None:
    router.include_router(router_billing)


router_billing = APIRouter()


@router_billing.get("/billing/catalog")
async def public_catalog(db: AsyncSession = Depends(get_db)) -> dict:
    rates = [billing.rate_out(row) for row in await billing.list_rates(db)]
    return {
        "rates": rates,
        "bank_ready": (await billing.bank_details(db))["ready"],
        "trial": await billing.trial_settings(db),
    }


@router_billing.get("/school/billing")
async def school_billing(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    snap = await billing.school_billing_snapshot(db, org)
    from app.core.management_access import management_open, online_classes_open
    from app.services.school_modules import school_module_open

    snap["core_open"] = await management_open(db, org)
    snap["interactive_open"] = await school_module_open(db, org, "interactive_learning")
    snap["live_open"] = await online_classes_open(db, org)
    snap["demo"] = await _demo_open(db, org)
    trial = snap.get("trial") or {"enabled": False, "days": 30}
    snap["trial_available"] = bool(trial.get("enabled")) and not snap["trial_used"] and not snap["core_open"] and not snap["demo"]
    core_open = bool(snap["core_open"])
    snap["groups"] = [
        {
            "code": "free",
            "name": "Free",
            "items": [
                {"code": code, "name": name, "description": description, "open": True}
                for code, name, description in billing.FREE_MODULE_CARDS
            ],
        },
        {
            "code": "core",
            "name": "Core modules",
            "items": [
                {"code": code, "name": name, "description": description, "open": core_open}
                for code, name, description in billing.CORE_MODULE_CARDS
            ],
        },
        {
            "code": "addon",
            "name": "Add-on modules",
            "items": [
                {
                    "code": "interactive_learning",
                    "name": "Interactive learning",
                    "description": (
                        "School learning library, homework builder, curriculum, and student reports. "
                        f"£{float(snap.get('interactive_price_gbp') or 150):.2f} a year."
                    ),
                    "open": bool(snap["interactive_open"]),
                },
                {
                    "code": "live_classes",
                    "name": "Live classroom",
                    "description": (
                        "Online live classes. Agree to pay, then "
                        f"£{float(snap.get('live_hour_price_gbp') or 4):.2f} per started hour on the month-end invoice. A class counts after 8 minutes from the start."
                    ),
                    "open": bool(snap["live_open"]),
                },
            ],
        },
    ]
    return snap


@router_billing.post("/school/billing/cancel")
async def cancel_school_billing(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    return await billing.cancel_school_subscription(db, org)


@router_billing.post("/school/billing/trial")
async def start_trial(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    return await billing.start_school_trial(db, org)


@router_billing.post("/school/billing/subscribe")
async def subscribe_school(
    body: SubscribeBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    from app.core.management_access import management_open
    from app.services.school_modules import school_module_open

    core_open = await management_open(db, org)
    interactive_open = await school_module_open(db, org, "interactive_learning")
    active = await billing.active_student_count(db, org.id)
    chosen = int(body.students) if body.students is not None else active
    count = max(active, chosen)
    band_code, _band_max = billing.band_for_students(count)
    core_amount = await billing.rate_price(db, band_code)
    interactive_amount = await billing.rate_price(db, "interactive_learning")
    include_core = not core_open
    include_interactive = bool(body.interactive) and not interactive_open
    waiting = (
        await db.execute(
            select(BankTransferRequest).where(
                BankTransferRequest.organisation_id == org.id,
                BankTransferRequest.status == "awaiting",
                BankTransferRequest.product_code.in_(("school_core", "interactive_learning", "school_subscribe")),
            )
        )
    ).scalars().first()
    if waiting is not None:
        await billing.ensure_plain_reference(db, waiting)
        await db.commit()
        await db.refresh(waiting)
        return {
            "payment": billing.request_out(waiting, bank=await billing.bank_details(db)),
            "live_agreed": bool(body.live),
            "amount_gbp": float(waiting.amount_gbp or 0),
        }
    if body.live:
        agreement = (
            await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == org.id))
        ).scalar_one_or_none()
        if agreement is None:
            db.add(LiveClassAgreement(organisation_id=org.id, agreed_by_user_id=user.id, status="active"))
        else:
            agreement.status = "active"
            agreement.cancel_on = None
            agreement.agreed_by_user_id = user.id
    amount = Decimal("0")
    if include_core:
        amount += core_amount
    if include_interactive:
        amount += interactive_amount
    if amount <= 0 and not body.live:
        raise HTTPException(status_code=400, detail="Choose Core or an add-on to subscribe")
    payment = None
    row = None
    if amount > 0:
        row = await billing.create_request(
            db,
            product_code="school_subscribe",
            amount=amount,
            payer=user,
            organisation_id=org.id,
            meta={
                "core": include_core,
                "interactive": include_interactive,
                "live": bool(body.live),
                "band_code": band_code,
                "active_students": active,
                "chosen_students": count,
                "core_amount": float(core_amount if include_core else 0),
                "interactive_amount": float(interactive_amount if include_interactive else 0),
            },
        )
    await db.commit()
    if row is not None:
        await db.refresh(row)
        payment = billing.request_out(row, bank=await billing.bank_details(db))
        await billing.send_school_payment_email(db, org, user, row)
    return {"payment": payment, "live_agreed": bool(body.live), "amount_gbp": float(amount)}


@router_billing.post("/school/billing/core")
async def request_core(
    body: CoreStudentsBody | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    from app.core.management_access import management_open

    if await management_open(db, org):
        raise HTTPException(status_code=409, detail="Core is already open")
    active = await billing.active_student_count(db, org.id)
    chosen = int(body.students) if body and body.students is not None else active
    count = max(active, chosen)
    band_code, _band_max = billing.band_for_students(count)
    amount = await billing.rate_price(db, band_code)
    row = await billing.create_request(
        db,
        product_code="school_core",
        amount=amount,
        payer=user,
        organisation_id=org.id,
        meta={"band_code": band_code, "active_students": active, "chosen_students": count},
    )
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row, bank=await billing.bank_details(db))


@router_billing.post("/school/billing/interactive")
async def request_interactive(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    amount = await billing.rate_price(db, "interactive_learning")
    row = await billing.create_request(
        db,
        product_code="interactive_learning",
        amount=amount,
        payer=user,
        organisation_id=org.id,
    )
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row, bank=await billing.bank_details(db))


@router_billing.post("/school/billing/live")
async def agree_live(
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    row = (
        await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == org.id))
    ).scalar_one_or_none()
    if row is None:
        row = LiveClassAgreement(organisation_id=org.id, agreed_by_user_id=user.id, status="active")
        db.add(row)
    else:
        row.status = "active"
        row.cancel_on = None
        row.agreed_by_user_id = user.id
    await db.commit()
    return {"ok": True, "live_agreed": True}


@router_billing.post("/school/billing/invoices/{invoice_id}/pay")
async def pay_live_invoice(
    invoice_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    org = await _school_org(db, user)
    invoice = await db.get(LiveClassInvoice, invoice_id)
    if invoice is None or invoice.organisation_id != org.id:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if invoice.status == "paid":
        raise HTTPException(status_code=409, detail="Invoice already paid")
    row = await billing.create_request(
        db,
        product_code="live_invoice",
        amount=Decimal(str(invoice.amount_gbp or 0)),
        payer=user,
        organisation_id=org.id,
        invoice_id=invoice.id,
    )
    invoice.transfer_request_id = row.id
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row, bank=await billing.bank_details(db))


@router_billing.post("/billing/hours")
async def buy_hours(
    body: HoursBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    learner_id = 0
    if body.kind == "arabic":
        if not body.learner_id:
            raise HTTPException(status_code=400, detail="learner_id required")
        await ss_access.require_learner_access(db, user, body.learner_id, need_manage_subscription=True)
        learner_id = body.learner_id
    rate_code = "arabic_hour" if body.kind == "arabic" else "recording_hour"
    unit = await billing.rate_price(db, rate_code)
    amount = (unit * body.hours).quantize(Decimal("0.01"))
    provider = body.provider
    row = await billing.create_request(
        db,
        product_code="arabic_hours" if body.kind == "arabic" else "recording_hours",
        amount=amount,
        payer=user,
        learner_id=learner_id,
        quantity=body.hours,
        require_bank=provider == "bank_wire",
    )
    if provider == "bank_wire":
        await db.commit()
        await db.refresh(row)
        return billing.request_out(row, bank=await billing.bank_details(db))

    use_payment_config(await payment_config_dict(db))
    try:
        session = create_payment_session(
            provider=provider,  # type: ignore[arg-type]
            order_id=row.id,
            amount_gbp=amount,
            product_name=f"{body.hours} Arabic self-study hour" if body.kind == "arabic" else f"{body.hours} recording hour",
            buyer_email=user.email or "",
            kind="hours",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    meta = {}
    if row.meta_json:
        try:
            meta = json.loads(row.meta_json)
        except json.JSONDecodeError:
            meta = {}
    if not isinstance(meta, dict):
        meta = {}
    meta["checkout_provider"] = session.provider
    meta["checkout_ref"] = session.payment_ref
    row.provider = session.provider
    row.meta_json = json.dumps(meta, ensure_ascii=False)
    await db.commit()
    await db.refresh(row)
    payload = billing.request_out(row)
    payload["pay_url"] = session.pay_url
    payload["payment_ref"] = session.payment_ref
    payload["provider"] = session.provider
    return payload


@router_billing.post("/billing/hours/confirm")
async def confirm_hours(
    body: HoursConfirmBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    row = await db.get(BankTransferRequest, body.request_id)
    if row is None or row.payer_user_id != user.id:
        raise HTTPException(status_code=404, detail="Hours request not found")
    if row.product_code not in ("arabic_hours", "recording_hours"):
        raise HTTPException(status_code=400, detail="This request is not an hours purchase")
    if row.status == "received":
        return billing.request_out(row)
    if row.status != "awaiting":
        raise HTTPException(status_code=409, detail=f"Request is {row.status}")
    meta = {}
    if row.meta_json:
        try:
            meta = json.loads(row.meta_json)
        except json.JSONDecodeError:
            meta = {}
    if not isinstance(meta, dict):
        meta = {}
    expected_ref = str(meta.get("checkout_ref") or "")
    use_payment_config(await payment_config_dict(db))
    if body.provider == "simulate":
        if not simulate_allowed():
            raise HTTPException(status_code=400, detail="Simulated payments are disabled")
        if expected_ref and body.payment_ref and body.payment_ref != expected_ref:
            raise HTTPException(status_code=400, detail="Invalid simulate ref")
    elif body.provider == "stripe":
        session_id = body.session_id or body.payment_ref or expected_ref
        if not session_id:
            raise HTTPException(status_code=400, detail="session_id required")
        try:
            info = verify_stripe_session(session_id)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Stripe verify failed: {exc}") from exc
        if info.get("client_reference_id") != f"hours:{row.id}":
            raise HTTPException(status_code=400, detail="This payment does not belong to this hours request")
        if info.get("payment_status") != "paid":
            raise HTTPException(status_code=402, detail=f"Stripe status: {info.get('payment_status')}")
    elif body.provider == "paypal":
        ref = body.payment_ref or expected_ref
        if not ref:
            raise HTTPException(status_code=400, detail="payment_ref required")
        if expected_ref and ref != expected_ref:
            raise HTTPException(status_code=400, detail="This payment does not belong to this hours request")
        try:
            captured = capture_paypal(ref)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"PayPal capture failed: {exc}") from exc
        if captured.get("status") not in ("COMPLETED", "APPROVED"):
            raise HTTPException(status_code=402, detail=f"PayPal status: {captured.get('status')}")
    await billing.credit_paid_hours(db, row)
    row.status = "received"
    row.received_at = datetime.now(timezone.utc)
    row.provider = body.provider
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row)


@router_billing.get("/billing/hours")
async def my_hours(
    learner_id: int | None = None,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    arabic_learner = 0
    if learner_id:
        await ss_access.require_learner_access(db, user, learner_id)
        arabic_learner = learner_id
    arabic = await billing.remaining_minutes(db, owner_user_id=user.id, learner_id=arabic_learner, kind="arabic")
    recording = await billing.remaining_minutes(db, owner_user_id=user.id, learner_id=0, kind="recording")
    catalog = await billing.rate_price(db, "arabic_hour")
    return {
        "arabic_minutes": arabic,
        "recording_minutes": recording,
        "arabic_hour_price_gbp": float(catalog),
        "learner_id": arabic_learner or None,
    }


@router_billing.get("/billing/requests/{request_id}")
async def my_request(
    request_id: int,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    row = await db.get(BankTransferRequest, request_id)
    if row is None or (row.payer_user_id != user.id and user.global_role != GlobalRole.platform_admin):
        raise HTTPException(status_code=404, detail="Request not found")
    bank = await billing.bank_details(db) if row.status == "awaiting" else None
    return billing.request_out(row, bank=bank)


@router_billing.get("/admin/billing/trial")
async def admin_trial(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    _admin(user)
    return await billing.trial_settings(db)


@router_billing.patch("/admin/billing/trial")
async def admin_patch_trial(
    body: TrialPatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _admin(user)
    return await billing.save_trial_settings(db, enabled=body.enabled, days=body.days)


@router_billing.get("/admin/billing/rates")
async def admin_rates(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
    _admin(user)
    return [billing.rate_out(row) for row in await billing.list_rates(db)]


@router_billing.patch("/admin/billing/rates/{code}")
async def admin_patch_rate(
    code: str,
    body: RatePatch,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _admin(user)
    await billing.ensure_billing_rates(db)
    row = (await db.execute(select(BillingRate).where(BillingRate.code == code))).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=404, detail="Price not found")
    row.price_gbp = body.price_gbp
    if body.name:
        row.name = body.name.strip()
    if code.startswith("core_"):
        from app.models import SubscriptionPackage

        pkg = (await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == code))).scalar_one_or_none()
        if pkg is not None:
            pkg.price_gbp = body.price_gbp
    await db.commit()
    await db.refresh(row)
    return billing.rate_out(row)


@router_billing.get("/admin/billing/invoices")
async def admin_invoices(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    _admin(user)
    await billing.issue_previous_month_invoices(db)
    pending = await billing.pending_live_invoicing(db)
    invoices = await billing.admin_live_invoices(db)
    return {"pending": pending, "invoices": invoices}


@router_billing.get("/admin/billing/requests")
async def admin_requests(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
    _admin(user)
    await billing.issue_previous_month_invoices(db)
    rows = (
        await db.execute(select(BankTransferRequest).order_by(BankTransferRequest.id.desc()).limit(200))
    ).scalars().all()
    for row in rows:
        await billing.ensure_plain_reference(db, row)
    await db.commit()
    rows = (
        await db.execute(select(BankTransferRequest).order_by(BankTransferRequest.id.desc()).limit(200))
    ).scalars().all()
    out = []
    for row in rows:
        item = billing.request_out(row)
        org = await db.get(Organisation, row.organisation_id) if row.organisation_id else None
        payer = await db.get(User, row.payer_user_id) if row.payer_user_id else None
        item["school_name"] = org.name if org else ""
        item["payer_email"] = payer.email if payer else ""
        item["payer_name"] = (payer.full_name if payer else "") or ""
        out.append(item)
    return out


@router_billing.post("/admin/billing/requests/{request_id}/received")
async def admin_received(
    request_id: int,
    body: NoteBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _admin(user)
    row = await db.get(BankTransferRequest, request_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Request not found")
    await billing.mark_received(db, row, user, body.note)
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row)


@router_billing.post("/admin/billing/requests/{request_id}/reject")
async def admin_reject(
    request_id: int,
    body: NoteBody,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict:
    _admin(user)
    row = await db.get(BankTransferRequest, request_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Request not found")
    await billing.mark_rejected(db, row, user, body.note)
    await db.commit()
    await db.refresh(row)
    return billing.request_out(row)
