from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import (
    FeeInvoice,
    GlobalRole,
    MembershipRole,
    Organisation,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.currency import format_money, normalize_currency
from app.services.email import send_email
from app.services.payments import (
    available_providers,
    capture_paypal,
    create_payment_session,
    use_payment_config,
    verify_stripe_session,
)
from app.services.platform_settings import payment_config_dict

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.accountant,
}


class InvoiceBody(BaseModel):
    family_name: str = Field(min_length=1, max_length=200)
    payer_email: EmailStr
    student_name: str | None = Field(default=None, max_length=200)
    student_id: int | None = None
    description: str = Field(min_length=1, max_length=500)
    amount_gbp: Decimal = Field(gt=0)
    due_on: date | None = None
    notes: str | None = None


class PayInvoiceBody(BaseModel):
    provider: Literal["stripe", "paypal", "simulate", "bank_wire"] = "simulate"


class ConfirmFeeBody(BaseModel):
    order_id: int  # fee invoice id
    provider: Literal["stripe", "paypal", "simulate", "bank_wire"]
    payment_ref: str | None = None
    session_id: str | None = None


async def _org_for_staff(db: AsyncSession, user: User, organisation_id: int | None) -> Organisation:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == organisation_id))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org
    staff = [m for m in (user.memberships or []) if m.role in STAFF_ROLES]
    if not staff:
        raise HTTPException(status_code=403, detail="School staff only")
    oid = organisation_id or staff[0].organisation_id
    if not any(m.organisation_id == oid for m in staff):
        raise HTTPException(status_code=403, detail="Not a member of this organisation")
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    return org


def _invoice_currency(inv: FeeInvoice) -> str:
    return normalize_currency(getattr(inv, "currency", None) or "gbp")


def _invoice_out(inv: FeeInvoice, school_name: str | None = None) -> dict:
    status = inv.status
    if status == "Due" and inv.due_on and inv.due_on < date.today():
        status = "Overdue"
    cur = _invoice_currency(inv)
    return {
        "id": inv.id,
        "invoice_no": inv.invoice_no,
        "organisation_id": inv.organisation_id,
        "school_name": school_name,
        "family_name": inv.family_name,
        "payer_email": inv.payer_email,
        "student_name": inv.student_name,
        "description": inv.description,
        "amount_gbp": float(inv.amount_gbp),
        "currency": cur,
        "amount_label": format_money(inv.amount_gbp, cur),
        "due_on": inv.due_on.isoformat() if inv.due_on else None,
        "status": status,
        "payment_provider": inv.payment_provider,
        "payment_ref": inv.payment_ref,
        "paid_at": inv.paid_at.isoformat() if inv.paid_at else None,
        "notes": inv.notes,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


async def _next_invoice_no(db: AsyncSession, org_id: int) -> str:
    count = (
        await db.execute(select(func.count()).select_from(FeeInvoice).where(FeeInvoice.organisation_id == org_id))
    ).scalar_one()
    return f"INV-{org_id}-{int(count or 0) + 1001}"


def register(router: APIRouter) -> None:
    @router.get("/methods")
    async def fee_payment_methods(db: AsyncSession = Depends(get_db)) -> dict:
        use_payment_config(await payment_config_dict(db))
        return {"providers": available_providers()}

    @router.get("/invoices")
    async def list_school_invoices(
        organisation_id: int | None = None,
        status: str | None = None,
        limit: int = Query(100, ge=1, le=300),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_staff(db, user, organisation_id)
        stmt = (
            select(FeeInvoice)
            .where(FeeInvoice.organisation_id == org.id)
            .order_by(FeeInvoice.created_at.desc())
            .limit(limit)
        )
        if status:
            stmt = stmt.where(FeeInvoice.status == status)
        rows = (await db.execute(stmt)).scalars().all()
        return [_invoice_out(r, org.name) for r in rows]

    @router.get("/invoices/summary")
    async def invoices_summary(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        rows = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org.id))
        ).scalars().all()
        collected = sum((r.amount_gbp for r in rows if r.status == "Paid"), Decimal("0"))
        outstanding = sum((r.amount_gbp for r in rows if r.status in ("Due", "Overdue")), Decimal("0"))
        overdue = sum(
            (
                r.amount_gbp
                for r in rows
                if r.status != "Paid"
                and r.status != "Cancelled"
                and r.due_on
                and r.due_on < date.today()
            ),
            Decimal("0"),
        )
        cur = normalize_currency(getattr(org, "currency", None) or "gbp")
        return {
            "collected_gbp": float(collected),
            "outstanding_gbp": float(outstanding),
            "overdue_gbp": float(overdue),
            "currency": cur,
            "collected_label": format_money(collected, cur),
            "outstanding_label": format_money(outstanding, cur),
            "overdue_label": format_money(overdue, cur),
            "invoice_count": len(rows),
        }

    @router.post("/invoices", status_code=201)
    async def create_invoice(
        payload: InvoiceBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        cur = normalize_currency(getattr(org, "currency", None) or "gbp")
        inv = FeeInvoice(
            organisation_id=org.id,
            invoice_no=await _next_invoice_no(db, org.id),
            family_name=payload.family_name.strip(),
            payer_email=str(payload.payer_email).lower(),
            student_name=payload.student_name,
            student_id=payload.student_id,
            description=payload.description.strip(),
            amount_gbp=payload.amount_gbp,
            currency=cur,
            due_on=payload.due_on,
            status="Due",
            notes=payload.notes,
        )
        db.add(inv)
        await db.commit()
        await db.refresh(inv)
        send_email(
            to=inv.payer_email,
            subject=f"{org.name} invoice {inv.invoice_no}",
            body=(
                f"Hello {inv.family_name},\n\n"
                f"New invoice from {org.name}:\n"
                f"{inv.description}\n"
                f"Amount: {format_money(inv.amount_gbp, cur)}\n"
                f"Due: {inv.due_on or 'ASAP'}\n\n"
                f"Sign in to Madrasti → Payments to pay online.\n\n"
                f"— Madrasti\n"
            ),
        )
        return _invoice_out(inv, org.name)

    @router.get("/mine")
    async def my_invoices(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        rows = (
            await db.execute(
                select(FeeInvoice, Organisation)
                .join(Organisation, Organisation.id == FeeInvoice.organisation_id)
                .where(FeeInvoice.payer_email == user.email.lower())
                .order_by(FeeInvoice.created_at.desc())
            )
        ).all()
        return [_invoice_out(inv, org.name) for inv, org in rows]

    @router.post("/invoices/{invoice_id}/pay", status_code=201)
    async def pay_invoice(
        invoice_id: int,
        payload: PayInvoiceBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        inv = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.id == invoice_id))
        ).scalar_one_or_none()
        if inv is None:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if inv.payer_email.lower() != user.email.lower() and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Not your invoice")
        if inv.status == "Paid":
            raise HTTPException(status_code=409, detail="Already paid")
        if inv.status == "Cancelled":
            raise HTTPException(status_code=409, detail="Invoice cancelled")

        org = (
            await db.execute(select(Organisation).where(Organisation.id == inv.organisation_id))
        ).scalar_one_or_none()
        use_payment_config(await payment_config_dict(db))
        try:
            session = create_payment_session(
                provider=payload.provider,
                order_id=inv.id,
                amount_gbp=inv.amount_gbp,
                product_name=f"{inv.invoice_no}: {inv.description}",
                buyer_email=inv.payer_email,
                kind="fee",
                currency=_invoice_currency(inv),
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        inv.payment_provider = session.provider
        inv.payment_ref = session.payment_ref
        await db.commit()
        await db.refresh(inv)
        return {
            **_invoice_out(inv, org.name if org else None),
            "pay_url": session.pay_url,
            "message": f"Pay with {session.provider}",
        }

    @router.post("/payments/confirm")
    async def confirm_fee_payment(payload: ConfirmFeeBody, db: AsyncSession = Depends(get_db)) -> dict:
        inv = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.id == payload.order_id))
        ).scalar_one_or_none()
        if inv is None:
            raise HTTPException(status_code=404, detail="Invoice not found")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == inv.organisation_id))
        ).scalar_one_or_none()
        if inv.status == "Paid":
            return {**_invoice_out(inv, org.name if org else None), "message": "Already paid"}

        use_payment_config(await payment_config_dict(db))

        if payload.provider == "bank_wire":
            inv.payment_provider = "bank_wire"
            inv.status = "Awaiting wire"
            await db.commit()
            await db.refresh(inv)
            return {
                **_invoice_out(inv, org.name if org else None),
                "message": "Awaiting bank transfer — use the invoice number as payment reference",
            }

        if payload.provider == "simulate":
            if inv.payment_ref and payload.payment_ref and payload.payment_ref != inv.payment_ref:
                raise HTTPException(status_code=400, detail="Invalid simulate ref")
        elif payload.provider == "stripe":
            session_id = payload.session_id or payload.payment_ref or inv.payment_ref
            if not session_id:
                raise HTTPException(status_code=400, detail="session_id required")
            info = verify_stripe_session(session_id)
            if info.get("payment_status") != "paid":
                raise HTTPException(status_code=402, detail=f"Stripe status: {info.get('payment_status')}")
            inv.payment_ref = info["id"]
        elif payload.provider == "paypal":
            ref = payload.payment_ref or inv.payment_ref
            if not ref:
                raise HTTPException(status_code=400, detail="payment_ref required")
            captured = capture_paypal(ref)
            if captured.get("status") != "COMPLETED":
                raise HTTPException(status_code=402, detail=f"PayPal status: {captured.get('status')}")
            inv.payment_ref = captured.get("id") or ref
        else:
            raise HTTPException(status_code=400, detail="Unknown provider")

        inv.status = "Paid"
        inv.payment_provider = payload.provider
        inv.paid_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(inv)
        send_email(
            to=inv.payer_email,
            subject=f"Payment received — {inv.invoice_no}",
            body=(
                f"Hello {inv.family_name},\n\n"
                f"We received {format_money(inv.amount_gbp, _invoice_currency(inv))} for {inv.description}.\n"
                f"Thank you.\n\n— Madrasti\n"
            ),
        )
        return {**_invoice_out(inv, org.name if org else None), "message": "Fee payment confirmed"}


register_module(
    ModuleSpec(
        code="fees",
        name="School Fees",
        description="School fee invoices and online payments",
        default_enabled=True,
        register=register,
    )
)
