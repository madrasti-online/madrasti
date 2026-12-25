import secrets
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.management_access import hr_finance_open, management_open, require_management
from app.db.session import get_db
from app.models import (
    FeeInvoice,
    GlobalRole,
    MembershipRole,
    Organisation,
    SchoolExpense,
    User,
)
from app.models.expense import EXPENSE_CATEGORIES, EXPENSE_METHODS
from app.modules.registry import ModuleSpec, register_module
from app.services.currency import format_money, normalize_currency
from app.services.email_catalog import send_template
from app.services.payments import (
    available_providers,
    capture_paypal,
    create_payment_session,
    simulate_allowed,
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
LEDGER_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.accountant,
}


def _require_ledger(user: User) -> None:
    if user.global_role == GlobalRole.platform_admin:
        return
    if not any(m.role in LEDGER_ROLES for m in (user.memberships or [])):
        raise HTTPException(status_code=403, detail="School accounts only")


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
    from app.services.staff_org import resolve_staff_organisation_id

    oid = resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    from app.core.management_access import require_school_operations
    from app.services.school_modules import require_school_feature

    await require_school_operations(db, org)
    await require_school_feature(db, org, "fees")
    return org


def _invoice_currency(inv: FeeInvoice) -> str:
    return normalize_currency(getattr(inv, "currency", None) or "gbp")


def _invoice_out(inv: FeeInvoice, school_name: str | None = None) -> dict:
    status = inv.status
    if status == "Due" and inv.due_on and inv.due_on < date.today():
        status = "Overdue"
    cur = _invoice_currency(inv)
    discount = float(getattr(inv, "discount_amount", 0) or 0)
    refund = float(getattr(inv, "refund_amount", 0) or 0)
    net = max(float(inv.amount_gbp or 0) - discount, 0)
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
        "discount_amount": discount,
        "refund_amount": refund,
        "net_amount": net,
        "currency": cur,
        "amount_label": format_money(net, cur),
        "receipt_no": getattr(inv, "receipt_no", None),
        "due_on": inv.due_on.isoformat() if inv.due_on else None,
        "status": status,
        "payment_provider": inv.payment_provider,
        "payment_ref": inv.payment_ref,
        "paid_at": inv.paid_at.isoformat() if inv.paid_at else None,
        "notes": inv.notes,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


_METHOD_LABELS = {"stripe": "Card (Stripe)", "paypal": "PayPal", "bank_wire": "Bank transfer", "simulate": "Test payment"}


async def finalize_fee_paid(db: AsyncSession, inv: FeeInvoice, org: Organisation | None, provider: str) -> None:
    """Mark an invoice paid, record platform commission, email the receipt."""
    inv.status = "Paid"
    inv.payment_provider = provider
    inv.paid_at = datetime.now(timezone.utc)
    if not getattr(inv, "receipt_no", None):
        inv.receipt_no = f"RCP-{inv.organisation_id}-{inv.id}-{int(datetime.now(timezone.utc).timestamp()) % 100000}"
    try:
        from app.models import FeeCommission, PlatformHrSettings

        settings_row = await db.get(PlatformHrSettings, 1)
        default_pct = Decimal(str(settings_row.default_commission_percent)) if settings_row else Decimal("0")
        pct = (
            Decimal(str(org.commission_percent))
            if org is not None and getattr(org, "commission_percent", None) is not None
            else default_pct
        )
        gross = Decimal(str(inv.amount_gbp or 0)) - Decimal(str(getattr(inv, "discount_amount", 0) or 0))
        if gross < 0:
            gross = Decimal("0")
        commission_amount = (gross * pct / Decimal("100")).quantize(Decimal("0.01"))
        already = (
            await db.execute(select(FeeCommission).where(FeeCommission.invoice_id == inv.id))
        ).scalar_one_or_none()
        if already is None:
            db.add(
                FeeCommission(
                    organisation_id=inv.organisation_id,
                    invoice_id=inv.id,
                    payment_ref=inv.payment_ref,
                    gross_amount=gross,
                    commission_percent=pct,
                    commission_amount=commission_amount,
                    net_amount=gross - commission_amount,
                    currency=_invoice_currency(inv),
                    status="Recorded",
                )
            )
    except Exception:
        pass
    await db.commit()
    await db.refresh(inv)
    net = Decimal(str(inv.amount_gbp or 0)) - Decimal(str(getattr(inv, "discount_amount", 0) or 0))
    send_template(
        "fee_receipt",
        inv.payer_email,
        name=inv.family_name,
        school_name=org.name if org else "",
        receipt_no=inv.receipt_no,
        invoice_no=inv.invoice_no,
        student_name=inv.student_name or "",
        description=inv.description,
        amount=format_money(net, _invoice_currency(inv)),
        method=_METHOD_LABELS.get(provider, provider.replace("_", " ").title()),
        paid_on=inv.paid_at.strftime("%d %b %Y") if inv.paid_at else "",
        url=f"{settings.hub_public_url.rstrip('/')}/dashboard/payments",
    )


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
        send_template(
            "fee_invoice",
            inv.payer_email,
            name=inv.family_name,
            school_name=org.name,
            invoice_no=inv.invoice_no,
            student_name=inv.student_name or "",
            description=inv.description,
            amount=format_money(inv.amount_gbp, cur),
            due_on=inv.due_on.strftime("%d %b %Y") if inv.due_on else "On receipt",
            message=inv.notes or "",
            pay_url=f"{settings.hub_public_url.rstrip('/')}/dashboard/payments",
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
        out = []
        for inv, org in rows:
            if await management_open(db, org):
                out.append(_invoice_out(inv, org.name))
        return out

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
        if org is None or not await management_open(db, org):
            raise HTTPException(status_code=403, detail="This school is not accepting payments right now")
        use_payment_config(await payment_config_dict(db))
        try:
            session = create_payment_session(
                provider=payload.provider,
                order_id=inv.id,
                amount_gbp=max(Decimal(0), inv.amount_gbp - (inv.discount_amount or Decimal(0))),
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
        payload_out = {
            **_invoice_out(inv, org.name if org else None),
            "pay_url": session.pay_url,
            "message": f"Pay with {session.provider}",
        }
        if session.provider == "bank_wire":
            from app.services.billing import bank_details

            details = await bank_details(db)
            details["reference"] = session.payment_ref
            payload_out["bank"] = details
        return payload_out

    @router.post("/payments/confirm")
    async def confirm_fee_payment(
        payload: ConfirmFeeBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        inv = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.id == payload.order_id))
        ).scalar_one_or_none()
        if inv is None:
            raise HTTPException(status_code=404, detail="Invoice not found")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == inv.organisation_id))
        ).scalar_one_or_none()
        if inv.payer_email.lower() != (user.email or "").lower() and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Not your invoice")
        if inv.status == "Paid":
            return {**_invoice_out(inv, org.name if org else None), "message": "Already paid"}

        use_payment_config(await payment_config_dict(db))

        if inv.status == "Cancelled":
            raise HTTPException(status_code=409, detail="Invoice cancelled")

        if payload.provider == "bank_wire":
            if inv.payment_provider != "bank_wire":
                raise HTTPException(status_code=400, detail="Start a bank transfer from the invoice first")
            inv.payment_provider = "bank_wire"
            inv.status = "Awaiting wire"
            await db.commit()
            await db.refresh(inv)
            return {
                **_invoice_out(inv, org.name if org else None),
                "message": "Awaiting bank transfer — use the invoice number as payment reference",
            }

        if payload.provider == "simulate":
            if not simulate_allowed():
                raise HTTPException(status_code=400, detail="Simulated payments are disabled")
            if inv.payment_ref and payload.payment_ref and payload.payment_ref != inv.payment_ref:
                raise HTTPException(status_code=400, detail="Invalid simulate ref")
        elif payload.provider == "stripe":
            session_id = payload.session_id or payload.payment_ref or inv.payment_ref
            if not session_id:
                raise HTTPException(status_code=400, detail="session_id required")
            info = verify_stripe_session(session_id)
            if info.get("client_reference_id") != f"fee:{inv.id}":
                raise HTTPException(status_code=400, detail="This payment does not belong to this invoice")
            if info.get("payment_status") != "paid":
                raise HTTPException(status_code=402, detail=f"Stripe status: {info.get('payment_status')}")
            inv.payment_ref = info["id"]
        elif payload.provider == "paypal":
            ref = payload.payment_ref or inv.payment_ref
            if not ref:
                raise HTTPException(status_code=400, detail="payment_ref required")
            if inv.payment_ref and ref != inv.payment_ref:
                raise HTTPException(status_code=400, detail="This payment does not belong to this invoice")
            captured = capture_paypal(ref)
            if captured.get("status") != "COMPLETED":
                raise HTTPException(status_code=402, detail=f"PayPal status: {captured.get('status')}")
            inv.payment_ref = captured.get("id") or ref
        else:
            raise HTTPException(status_code=400, detail="Unknown provider")

        await finalize_fee_paid(db, inv, org, payload.provider)
        return {**_invoice_out(inv, org.name if org else None), "message": "Fee payment confirmed"}

    class DiscountBody(BaseModel):
        discount_amount: Decimal = Field(ge=0)

    class RefundBody(BaseModel):
        refund_amount: Decimal = Field(gt=0)
        notes: str | None = None

    @router.post("/invoices/{invoice_id}/discount")
    async def apply_discount(
        invoice_id: int,
        payload: DiscountBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, None)
        inv = await db.get(FeeInvoice, invoice_id)
        if inv is None or inv.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if inv.status == "Paid":
            raise HTTPException(status_code=400, detail="Cannot discount a paid invoice")
        if payload.discount_amount > inv.amount_gbp:
            raise HTTPException(status_code=400, detail="Discount exceeds invoice amount")
        inv.discount_amount = payload.discount_amount
        await db.commit()
        await db.refresh(inv)
        return _invoice_out(inv, org.name)

    @router.post("/invoices/{invoice_id}/refund")
    async def refund_invoice(
        invoice_id: int,
        payload: RefundBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, None)
        inv = await db.get(FeeInvoice, invoice_id)
        if inv is None or inv.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if inv.status != "Paid":
            raise HTTPException(status_code=400, detail="Only paid invoices can be refunded")
        net = Decimal(str(inv.amount_gbp or 0)) - Decimal(str(getattr(inv, "discount_amount", 0) or 0))
        if payload.refund_amount > net:
            raise HTTPException(status_code=400, detail="Refund exceeds paid amount")
        inv.refund_amount = payload.refund_amount
        inv.status = "Refunded"
        if payload.notes:
            inv.notes = ((inv.notes or "") + f"\nRefund: {payload.notes}").strip()
        await db.commit()
        await db.refresh(inv)
        return _invoice_out(inv, org.name)

    class ExpenseBody(BaseModel):
        expense_on: date
        category: str = Field(min_length=1, max_length=32)
        payee: str = Field(min_length=1, max_length=200)
        description: str = Field(min_length=1, max_length=500)
        amount: Decimal = Field(gt=0)
        payment_method: str = "Bank transfer"
        reference: str | None = Field(default=None, max_length=120)
        notes: str | None = None

    class ExpensePatch(BaseModel):
        expense_on: date | None = None
        category: str | None = Field(default=None, max_length=32)
        payee: str | None = Field(default=None, max_length=200)
        description: str | None = Field(default=None, max_length=500)
        amount: Decimal | None = Field(default=None, gt=0)
        payment_method: str | None = None
        reference: str | None = None
        notes: str | None = None

    def _expense_out(row: SchoolExpense) -> dict:
        cur = normalize_currency(row.currency)
        return {
            "id": row.id,
            "expense_no": row.expense_no,
            "expense_on": row.expense_on.isoformat(),
            "category": row.category,
            "payee": row.payee,
            "description": row.description,
            "amount": float(row.amount),
            "currency": cur,
            "amount_label": format_money(row.amount, cur),
            "payment_method": row.payment_method,
            "reference": row.reference,
            "notes": row.notes,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }

    def _check_expense(category: str, method: str) -> None:
        if category not in EXPENSE_CATEGORIES:
            raise HTTPException(status_code=400, detail="Choose a category")
        if method not in EXPENSE_METHODS:
            raise HTTPException(status_code=400, detail="Choose a payment method")

    @router.get("/expenses/categories")
    async def expense_categories() -> dict:
        return {"categories": list(EXPENSE_CATEGORIES), "methods": list(EXPENSE_METHODS)}

    @router.get("/expenses")
    async def list_expenses(
        organisation_id: int | None = None,
        category: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_ledger(user)
        org = await _org_for_staff(db, user, organisation_id)
        stmt = (
            select(SchoolExpense)
            .where(SchoolExpense.organisation_id == org.id)
            .order_by(SchoolExpense.expense_on.desc(), SchoolExpense.id.desc())
        )
        if category:
            stmt = stmt.where(SchoolExpense.category == category)
        rows = (await db.execute(stmt)).scalars().all()
        return [_expense_out(row) for row in rows]

    @router.post("/expenses", status_code=201)
    async def create_expense(
        payload: ExpenseBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_ledger(user)
        org = await _org_for_staff(db, user, organisation_id)
        _check_expense(payload.category, payload.payment_method)
        row = SchoolExpense(
            organisation_id=org.id,
            expense_no=f"EXP-{org.id}-{secrets.token_hex(3).upper()}",
            expense_on=payload.expense_on,
            category=payload.category,
            payee=payload.payee.strip(),
            description=payload.description.strip(),
            amount=payload.amount,
            currency=normalize_currency(getattr(org, "currency", None)),
            payment_method=payload.payment_method,
            reference=(payload.reference or "").strip() or None,
            notes=(payload.notes or "").strip() or None,
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _expense_out(row)

    @router.patch("/expenses/{expense_id}")
    async def update_expense(
        expense_id: int,
        payload: ExpensePatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_ledger(user)
        org = await _org_for_staff(db, user, None)
        row = await db.get(SchoolExpense, expense_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Expense not found")
        data = payload.model_dump(exclude_unset=True)
        category = data.get("category", row.category)
        method = data.get("payment_method", row.payment_method)
        _check_expense(category, method)
        for key, value in data.items():
            if isinstance(value, str):
                value = value.strip()
                if key in ("reference", "notes") and value == "":
                    value = None
            setattr(row, key, value)
        await db.commit()
        await db.refresh(row)
        return _expense_out(row)

    @router.delete("/expenses/{expense_id}", status_code=204)
    async def delete_expense(
        expense_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> None:
        _require_ledger(user)
        org = await _org_for_staff(db, user, None)
        row = await db.get(SchoolExpense, expense_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Expense not found")
        await db.delete(row)
        await db.commit()


register_module(
    ModuleSpec(
        code="fees",
        name="School Fees",
        description="School fee invoices and online payments",
        default_enabled=True,
        register=register,
    )
)
