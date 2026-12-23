"""Student-centred school fees: bill a class/semester or chosen students, mark paid offline, cancel, remind."""

from __future__ import annotations

import json
import secrets
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import AcademicSemester, ClassGroup, FeeInvoice, StudentProfile, User
from app.modules.fees import _invoice_out
from app.modules.school_tools.common import (
    Ctx,
    active_enrollments,
    currency,
    hub,
    money,
    notify,
    semesters_for_org,
    staff_ctx,
    users_by_email,
)
from app.modules.school_tools.models import FeeInvoiceMeta
from app.services.email_catalog import send_template

OPEN = ("Due", "Overdue", "Awaiting wire")


class CreateInvoicesBody(BaseModel):
    mode: Literal["students", "class"] = "students"
    student_ids: list[int] = Field(default_factory=list, max_length=1000)
    class_id: int | None = None
    semester_id: int | None = None
    use_class_fee: bool = True
    amount: Decimal | None = Field(default=None, ge=0)
    description: str | None = Field(default=None, max_length=500)
    due_on: date | None = None
    notes: str | None = Field(default=None, max_length=2000)
    send_email: bool = True


class MarkPaidBody(BaseModel):
    method: Literal["cash", "bank_transfer", "card", "cheque", "other"] = "cash"
    reference: str | None = Field(default=None, max_length=200)
    paid_on: date | None = None
    notes: str | None = Field(default=None, max_length=500)


class CancelBody(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class EditInvoiceBody(BaseModel):
    description: str | None = Field(default=None, min_length=1, max_length=500)
    amount: Decimal | None = Field(default=None, gt=0)
    due_on: date | None = None
    notes: str | None = Field(default=None, max_length=2000)


def _class_fees(c: ClassGroup | None) -> list[float]:
    if c is None or not c.semester_fees_json:
        return []
    try:
        raw = json.loads(c.semester_fees_json)
    except (TypeError, ValueError):
        return []
    out = []
    for v in raw if isinstance(raw, list) else []:
        try:
            out.append(float(v or 0))
        except (TypeError, ValueError):
            out.append(0.0)
    return out


async def _next_numbers(db: AsyncSession, org_id: int) -> int:
    nos = (await db.execute(select(FeeInvoice.invoice_no).where(FeeInvoice.organisation_id == org_id))).scalars().all()
    top = 1000
    prefix = f"INV-{org_id}-"
    for n in nos:
        if n and n.startswith(prefix):
            try:
                top = max(top, int(n[len(prefix):]))
            except ValueError:
                continue
    return max(top, 1000 + len(nos)) + 1


def _receipt(inv: FeeInvoice) -> str:
    return f"RCP-{inv.organisation_id}-{inv.id}-{int(datetime.now(timezone.utc).timestamp()) % 100000}"


async def _invoice(db: AsyncSession, ctx: Ctx, invoice_id: int) -> FeeInvoice:
    inv = await db.get(FeeInvoice, invoice_id)
    if inv is None or inv.organisation_id != ctx.org.id:
        raise HTTPException(status_code=404, detail="Invoice not found")
    return inv


async def _meta(db: AsyncSession, invoice_id: int) -> FeeInvoiceMeta:
    m = (await db.execute(select(FeeInvoiceMeta).where(FeeInvoiceMeta.invoice_id == invoice_id))).scalar_one_or_none()
    if m is None:
        m = FeeInvoiceMeta(invoice_id=invoice_id, reminders_sent=0)
        db.add(m)
        await db.flush()
    return m


def _net(inv: FeeInvoice) -> float:
    return max(0.0, float(inv.amount_gbp or 0) - float(inv.discount_amount or 0))


async def _send_reminder(db: AsyncSession, ctx: Ctx, inv: FeeInvoice, parent: User | None) -> bool:
    label = money(ctx.org, _net(inv))
    due = inv.due_on.strftime("%d %b %Y") if inv.due_on else "now"
    overdue = bool(inv.due_on and inv.due_on < date.today())
    title = f"{'Overdue' if overdue else 'Reminder'}: {inv.invoice_no} — {label}"
    body = f"{inv.description} for {inv.student_name or inv.family_name}. Due {due}."
    notify(db, parent.id if parent else None, title=title, body=body, kind="fee_reminder")
    sent = bool(
        send_template(
            "fee_overdue" if overdue else "fee_reminder",
            inv.payer_email,
            name=inv.family_name,
            school_name=ctx.org.name,
            invoice_no=inv.invoice_no,
            student_name=inv.student_name or "",
            description=inv.description,
            amount=label,
            due_on=due,
            pay_url=hub("/dashboard/payments"),
        ).get("ok")
    )
    m = await _meta(db, inv.id)
    m.reminders_sent = int(m.reminders_sent or 0) + 1
    m.last_reminded_at = datetime.now(timezone.utc)
    return sent


def register_money(router: APIRouter) -> None:
    @router.get("/fees")
    async def fees_board(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        org = ctx.org
        invoices = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org.id).order_by(FeeInvoice.created_at.desc()))
        ).scalars().all()
        metas = {
            m.invoice_id: m
            for m in (
                await db.execute(select(FeeInvoiceMeta).where(FeeInvoiceMeta.invoice_id.in_([i.id for i in invoices] or [0])))
            ).scalars().all()
        }
        classes = (
            await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == org.id).order_by(ClassGroup.name))
        ).scalars().all()
        cmap = {c.id: c for c in classes}
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id).order_by(StudentProfile.full_name))
        ).scalars().all()
        smap = {s.id: s for s in students}
        enrolled = await active_enrollments(db, org.id)
        semesters = await semesters_for_org(db, org.id)
        sem_map = {s["id"]: s for s in semesters}
        accounts = await users_by_email(db, {(i.payer_email or "").lower() for i in invoices})
        today = date.today()
        rows = []
        for inv in invoices:
            out = _invoice_out(inv, org.name)
            m = metas.get(inv.id)
            st = smap.get(inv.student_id) if inv.student_id else None
            cls = cmap.get(m.class_group_id) if m and m.class_group_id else (enrolled.get(st.id) if st else None)
            sem = sem_map.get(m.semester_id) if m and m.semester_id else None
            out.update(
                {
                    "student_id": inv.student_id,
                    "class_id": cls.id if cls else None,
                    "class_name": cls.name if cls else None,
                    "semester_id": sem["id"] if sem else None,
                    "semester_name": f"{sem['name']} · {sem['year_label']}" if sem else None,
                    "reminders_sent": int(m.reminders_sent or 0) if m else 0,
                    "last_reminded_at": m.last_reminded_at.isoformat() if m and m.last_reminded_at else None,
                    "parent_on_app": (inv.payer_email or "").lower() in accounts,
                    "gross_label": money(org, float(inv.amount_gbp or 0)),
                    "discount_label": money(org, float(inv.discount_amount or 0)) if inv.discount_amount else None,
                    "refund_label": money(org, float(inv.refund_amount or 0)) if inv.refund_amount else None,
                    "issued_on": inv.created_at.date().isoformat() if inv.created_at else None,
                    "days_overdue": (today - inv.due_on).days if out["status"] == "Overdue" and inv.due_on else 0,
                }
            )
            rows.append(out)
        open_rows = [i for i in invoices if i.status in OPEN]
        overdue = [i for i in invoices if i.status in ("Due", "Overdue") and i.due_on and i.due_on < today]
        paid = [i for i in invoices if i.status == "Paid"]
        this_month = [i for i in paid if i.paid_at and i.paid_at.year == today.year and i.paid_at.month == today.month]
        return {
            "currency": currency(org),
            "invoices": rows,
            "summary": {
                "open_label": money(org, sum(_net(i) for i in open_rows)),
                "open_count": len(open_rows),
                "overdue_label": money(org, sum(_net(i) for i in overdue)),
                "overdue_count": len(overdue),
                "paid_label": money(org, sum(_net(i) - float(i.refund_amount or 0) for i in paid)),
                "paid_count": len(paid),
                "month_label": money(org, sum(_net(i) for i in this_month)),
            },
            "classes": [
                {
                    "id": c.id,
                    "name": c.name,
                    "year_label": c.year_label,
                    "fees": _class_fees(c),
                    "student_count": sum(1 for v in enrolled.values() if v.id == c.id),
                }
                for c in classes
            ],
            "semesters": semesters,
            "students": [
                {
                    "id": s.id,
                    "name": s.full_name,
                    "class_id": enrolled[s.id].id if s.id in enrolled else None,
                    "class_name": enrolled[s.id].name if s.id in enrolled else None,
                    "guardian_name": s.guardian_name,
                    "guardian_email": (s.guardian_email or "").lower() or None,
                }
                for s in students
                if s.status == "Active"
            ],
        }

    @router.post("/fees/invoices", status_code=201)
    async def create_invoices(body: CreateInvoicesBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        org = ctx.org
        enrolled = await active_enrollments(db, org.id)
        if body.mode == "class":
            if not body.class_id:
                raise HTTPException(status_code=400, detail="Choose a class")
            cls = await db.get(ClassGroup, body.class_id)
            if cls is None or cls.organisation_id != org.id:
                raise HTTPException(status_code=404, detail="Class not found")
            ids = [sid for sid, c in enrolled.items() if c.id == cls.id]
        else:
            ids = list(dict.fromkeys(body.student_ids))
        if not ids:
            raise HTTPException(status_code=400, detail="No students to invoice")
        students = (
            await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == org.id, StudentProfile.id.in_(ids)))
        ).scalars().all()
        sem = None
        if body.semester_id:
            sem = await db.get(AcademicSemester, body.semester_id)
            if sem is None:
                raise HTTPException(status_code=404, detail="Semester not found")
        accounts = await users_by_email(db, {(s.guardian_email or "").lower() for s in students})
        next_no = await _next_numbers(db, org.id)
        batch = secrets.token_hex(6)
        created: list[FeeInvoice] = []
        skipped: list[dict[str, Any]] = []
        for s in students:
            email = (s.guardian_email or "").strip().lower()
            if not email:
                skipped.append({"id": s.id, "name": s.full_name, "reason": "no_parent_email"})
                continue
            cls = enrolled.get(s.id)
            amount: float | None = None
            if body.use_class_fee and sem is not None and cls is not None:
                fees = _class_fees(cls)
                idx = max(0, int(sem.sort_order or 1) - 1)
                if idx < len(fees) and fees[idx] > 0:
                    amount = fees[idx]
            if amount is None and body.amount is not None and body.amount > 0:
                amount = float(body.amount)
            if amount is None:
                skipped.append({"id": s.id, "name": s.full_name, "reason": "no_amount"})
                continue
            desc = (body.description or "").strip() or (
                f"{sem.name} fees" + (f" — {cls.name}" if cls else "") if sem else "School fees"
            )
            inv = FeeInvoice(
                organisation_id=org.id,
                invoice_no=f"INV-{org.id}-{next_no}",
                family_name=(s.guardian_name or s.last_name or s.full_name)[:200],
                payer_email=email,
                student_name=s.full_name,
                student_id=s.id,
                description=desc[:500],
                amount_gbp=Decimal(str(round(amount, 2))),
                currency=currency(org),
                due_on=body.due_on or (sem.start_date if sem and sem.start_date and sem.start_date > date.today() else None),
                status="Due",
                notes=(body.notes or "").strip() or None,
            )
            next_no += 1
            db.add(inv)
            await db.flush()
            db.add(
                FeeInvoiceMeta(
                    invoice_id=inv.id,
                    class_group_id=cls.id if cls else None,
                    semester_id=sem.id if sem else None,
                    batch_ref=batch,
                    reminders_sent=0,
                )
            )
            created.append(inv)
            parent = accounts.get(email)
            label = money(org, amount)
            from app.modules.school_tools.common import notify_and_push

            await notify_and_push(db, parent.id if parent else None, title=f"New invoice {inv.invoice_no} — {label}", body=f"{desc} for {s.full_name}", kind="fee_invoice")
            if body.send_email:
                due = inv.due_on.strftime("%d %b %Y") if inv.due_on else "On receipt"
                send_template(
                    "fee_invoice",
                    email,
                    name=inv.family_name,
                    school_name=org.name,
                    invoice_no=inv.invoice_no,
                    student_name=s.full_name,
                    class_name=cls.name if cls else "",
                    semester=sem.name if sem else "",
                    description=desc,
                    amount=label,
                    due_on=due,
                    message=inv.notes or "",
                    pay_url=hub("/dashboard/payments"),
                )
        await db.commit()
        return {
            "ok": True,
            "created": len(created),
            "total_label": money(org, sum(float(i.amount_gbp) for i in created)),
            "batch_ref": batch,
            "skipped": skipped,
        }

    @router.patch("/fees/invoices/{invoice_id}")
    async def edit_invoice(
        invoice_id: int, body: EditInvoiceBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        inv = await _invoice(db, ctx, invoice_id)
        if inv.status not in OPEN:
            raise HTTPException(status_code=400, detail="Only unpaid invoices can be edited")
        data = body.model_dump(exclude_unset=True)
        if data.get("description"):
            inv.description = data["description"].strip()
        if data.get("amount") is not None:
            inv.amount_gbp = data["amount"]
        if "due_on" in data:
            inv.due_on = data["due_on"]
        if "notes" in data:
            inv.notes = (data["notes"] or "").strip() or None
        await db.commit()
        return _invoice_out(inv, ctx.org.name)

    @router.post("/fees/invoices/{invoice_id}/mark-paid")
    async def mark_paid(
        invoice_id: int, body: MarkPaidBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        inv = await _invoice(db, ctx, invoice_id)
        if inv.status not in OPEN:
            raise HTTPException(status_code=400, detail=f"Invoice is {inv.status}")
        when = datetime.combine(body.paid_on, datetime.now(timezone.utc).time(), tzinfo=timezone.utc) if body.paid_on else datetime.now(timezone.utc)
        inv.payment_provider = body.method
        inv.payment_ref = (body.reference or "").strip() or f"recorded by {user.full_name or user.email}"
        from app.modules.fees import finalize_fee_paid

        await finalize_fee_paid(db, inv, ctx.org, body.method)
        inv.status = "Paid"
        if body.notes:
            inv.notes = ((inv.notes or "") + "\n" + body.notes.strip()).strip()
        inv.paid_at = when
        if not inv.receipt_no:
            inv.receipt_no = _receipt(inv)
        parent = (await users_by_email(db, {(inv.payer_email or "").lower()})).get((inv.payer_email or "").lower())
        label = money(ctx.org, _net(inv))
        notify(db, parent.id if parent else None, title=f"Payment received — {inv.invoice_no}", body=f"{label} · receipt {inv.receipt_no}", kind="fee_paid")
        send_template(
            "fee_receipt",
            inv.payer_email,
            name=inv.family_name,
            school_name=ctx.org.name,
            receipt_no=inv.receipt_no,
            invoice_no=inv.invoice_no,
            student_name=inv.student_name or "",
            description=inv.description,
            amount=label,
            method=body.method.replace("_", " ").capitalize(),
            paid_on=when.strftime("%d %b %Y"),
            url=hub("/dashboard/payments"),
        )
        await db.commit()
        return _invoice_out(inv, ctx.org.name)

    @router.post("/fees/invoices/{invoice_id}/cancel")
    async def cancel_invoice(
        invoice_id: int, body: CancelBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
    ) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        inv = await _invoice(db, ctx, invoice_id)
        if inv.status not in OPEN:
            raise HTTPException(status_code=400, detail=f"Invoice is {inv.status}")
        inv.status = "Cancelled"
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        note = f"Cancelled {stamp} by {user.full_name or user.email}" + (f": {body.reason.strip()}" if body.reason else "")
        inv.notes = ((inv.notes or "") + "\n" + note).strip()
        await db.commit()
        return _invoice_out(inv, ctx.org.name)

    @router.post("/fees/invoices/{invoice_id}/remind")
    async def remind_invoice(invoice_id: int, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        inv = await _invoice(db, ctx, invoice_id)
        if inv.status not in ("Due", "Overdue"):
            raise HTTPException(status_code=400, detail=f"Invoice is {inv.status}")
        parent = (await users_by_email(db, {(inv.payer_email or "").lower()})).get((inv.payer_email or "").lower())
        emailed = await _send_reminder(db, ctx, inv, parent)
        await db.commit()
        return {"ok": True, "emailed": emailed, "in_app": parent is not None}

    @router.post("/fees/remind-overdue")
    async def remind_overdue(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="fees")
        ctx.require_fees()
        from app.services.school_packages import require_school_module

        await require_school_module(db, ctx.org, "fees")
        today = date.today()
        rows = (
            await db.execute(
                select(FeeInvoice).where(
                    FeeInvoice.organisation_id == ctx.org.id,
                    FeeInvoice.status.in_(["Due", "Overdue"]),
                    FeeInvoice.due_on.is_not(None),
                    FeeInvoice.due_on < today,
                )
            )
        ).scalars().all()
        accounts = await users_by_email(db, {(i.payer_email or "").lower() for i in rows})
        for inv in rows:
            parent = accounts.get((inv.payer_email or "").lower())
            await _send_reminder(db, ctx, inv, parent)
            from app.modules.school_tools.common import notify_and_push

            await notify_and_push(
                db,
                parent.id if parent else None,
                title=f"Invoice overdue — {inv.invoice_no}",
                body=inv.description or inv.invoice_no,
                kind="fee_overdue",
            )
        await db.commit()
        return {"ok": True, "reminded": len(rows)}
