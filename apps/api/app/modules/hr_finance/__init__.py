"""HR & Finance school module — Madrasti UI, optional Frappe sync on the backend."""

from __future__ import annotations

import calendar
import json
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.core.management_access import hr_finance_status, require_hr_finance
from app.db.session import get_db
from app.models import (
    AppNotification,
    FeeCommission,
    FeeInvoice,
    FrappeSyncLog,
    GlobalRole,
    LeaveRequest,
    Membership,
    MembershipRole,
    Organisation,
    PlatformHrSettings,
    SchoolExpense,
    SchoolSupplier,
    StaffAttendanceDay,
    StaffHrProfile,
    TeacherPayAgreement,
    TeacherPayment,
    User,
)
from app.modules.registry import ModuleSpec, register_module
from app.services.currency import format_money, normalize_currency
from app.services import frappe_client

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.accountant,
    MembershipRole.teacher,
}
LEDGER_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.accountant,
}
LEAVE_MANAGE_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
}


def _can_manage_leave(user: User, org_id: int) -> bool:
    if user.global_role == GlobalRole.platform_admin:
        return True
    return any(
        m.organisation_id == org_id and m.role in LEAVE_MANAGE_ROLES for m in (user.memberships or [])
    )


async def _notify_leave(
    db: AsyncSession,
    *,
    user_id: int,
    title: str,
    body: str,
    kind: str,
) -> None:
    db.add(AppNotification(user_id=user_id, title=title[:200], body=body[:500], kind=kind, read=False))


async def _org_admins(db: AsyncSession, org_id: int) -> list[User]:
    rows = (
        await db.execute(
            select(User)
            .join(Membership, Membership.user_id == User.id)
            .where(
                Membership.organisation_id == org_id,
                Membership.role.in_(list(LEAVE_MANAGE_ROLES)),
            )
        )
    ).scalars().all()
    return list(rows)


async def _org_for_hr(
    db: AsyncSession,
    user: User,
    organisation_id: int | None = None,
    *,
    allow_export: bool = False,
) -> tuple[Organisation, dict]:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = await db.get(Organisation, organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        status = await hr_finance_status(db, org)
        return org, status
    staff = [m for m in (user.memberships or []) if m.role in STAFF_ROLES]
    if not staff:
        raise HTTPException(status_code=403, detail="School staff only")
    oid = organisation_id or staff[0].organisation_id
    if not any(m.organisation_id == oid for m in staff):
        raise HTTPException(status_code=403, detail="Not a member of this organisation")
    org = await db.get(Organisation, oid)
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    status = await require_hr_finance(db, org, allow_export=allow_export)
    return org, status


def _require_write(status: dict) -> None:
    if status.get("mode") != "open":
        raise HTTPException(status_code=403, detail="HR & Finance subscription expired. Export-only access.")


async def _log_sync(
    db: AsyncSession,
    *,
    org_id: int | None,
    action: str,
    doctype: str | None,
    remote_name: str | None,
    ok: bool,
    detail: str | None,
) -> None:
    db.add(
        FrappeSyncLog(
            organisation_id=org_id,
            action=action,
            doctype=doctype,
            remote_name=remote_name,
            ok=ok,
            detail=(detail or "")[:2000] or None,
        )
    )
    await db.commit()


async def _platform_settings(db: AsyncSession) -> PlatformHrSettings:
    row = await db.get(PlatformHrSettings, 1)
    if row is None:
        row = PlatformHrSettings(id=1, default_commission_percent=Decimal("30"), max_free_demos_per_email=2)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


class AgreementBody(BaseModel):
    teacher_user_id: int
    pay_type: str = Field(pattern="^(fixed_monthly|hourly|per_lesson)$")
    rate: Decimal = Field(gt=0)
    start_on: date
    end_on: date | None = None
    notes: str | None = None


class PaymentBody(BaseModel):
    teacher_user_id: int
    agreement_id: int | None = None
    period_label: str = Field(min_length=1, max_length=64)
    units: Decimal = Field(default=Decimal("1"), gt=0)
    amount: Decimal = Field(gt=0)
    reference: str | None = None
    notes: str | None = None


class LeaveBody(BaseModel):
    user_id: int
    leave_type: str = "Annual Leave"
    start_on: date
    end_on: date
    days: Decimal = Field(default=Decimal("1"), gt=0)
    reason: str | None = None


class HrProfileBody(BaseModel):
    user_id: int
    department: str | None = None
    designation: str | None = None
    shift_name: str | None = None
    working_hours: str | None = None
    contract_notes: str | None = None


class StaffAttendanceBody(BaseModel):
    user_id: int
    day: date
    status: str = "Present"
    notes: str | None = None


class SupplierBody(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    email: str | None = None
    phone: str | None = None
    notes: str | None = None


class GatewayBody(BaseModel):
    payment_gateway_mode: str = Field(pattern="^(platform|school)$")
    school_stripe_publishable: str | None = None
    school_stripe_secret: str | None = None
    school_paypal_client_id: str | None = None
    school_paypal_secret: str | None = None


class CommissionBody(BaseModel):
    default_commission_percent: Decimal = Field(ge=0, le=100)
    max_free_demos_per_email: int | None = Field(default=None, ge=0, le=50)
    organisation_id: int | None = None
    organisation_commission_percent: Decimal | None = Field(default=None, ge=0, le=100)
    tutor_profile_id: int | None = None
    tutor_commission_percent: Decimal | None = Field(default=None, ge=0, le=100)
    tutor_max_free_demos: int | None = Field(default=None, ge=0, le=50)


class PayMonthsBody(BaseModel):
    months: list[int] = Field(min_length=1, max_length=12)


class GeneratePayBody(BaseModel):
    year: int = Field(ge=2000, le=2100)
    month: int = Field(ge=1, le=12)


class PaymentPatchBody(BaseModel):
    units: Decimal | None = Field(default=None, gt=0)
    amount: Decimal | None = Field(default=None, gt=0)
    notes: str | None = None


DEFAULT_PAY_MONTHS = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6]  # Sep–Jun


def _pay_months(org: Organisation) -> list[int]:
    raw = getattr(org, "teacher_pay_months_json", None)
    if not raw:
        return list(DEFAULT_PAY_MONTHS)
    try:
        data = json.loads(raw)
        months = [int(x) for x in data if 1 <= int(x) <= 12]
        return sorted(set(months)) or list(DEFAULT_PAY_MONTHS)
    except (TypeError, ValueError, json.JSONDecodeError):
        return list(DEFAULT_PAY_MONTHS)


def _period_label(year: int, month: int) -> str:
    return f"{calendar.month_abbr[month]} {year}"


def _month_bounds(year: int, month: int) -> tuple[date, date]:
    last = calendar.monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last)


def register(router: APIRouter) -> None:
    @router.get("/status")
    async def module_status(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if user.global_role == GlobalRole.platform_admin and organisation_id:
            org = await db.get(Organisation, organisation_id)
        else:
            staff = [m for m in (user.memberships or []) if m.role in STAFF_ROLES]
            if not staff:
                raise HTTPException(status_code=403, detail="School staff only")
            org = await db.get(Organisation, organisation_id or staff[0].organisation_id)
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        status = await hr_finance_status(db, org)
        return {
            **status,
            "organisation_id": org.id,
            "name": org.name,
            "slug": org.slug,
            "frappe_company": getattr(org, "frappe_company", None),
            "payment_gateway_mode": getattr(org, "payment_gateway_mode", None) or "platform",
        }

    @router.get("/overview")
    async def overview(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id, allow_export=True)
        staff = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organisation_id == org.id,
                    Membership.role.in_(
                        [
                            MembershipRole.teacher,
                            MembershipRole.assistant,
                            MembershipRole.school_manager,
                            MembershipRole.accountant,
                            MembershipRole.school_admin,
                        ]
                    ),
                )
            )
        ).all()
        invoices = (
            await db.execute(select(FeeInvoice).where(FeeInvoice.organisation_id == org.id))
        ).scalars().all()
        expenses = (
            await db.execute(select(SchoolExpense).where(SchoolExpense.organisation_id == org.id))
        ).scalars().all()
        teacher_due = (
            await db.execute(
                select(func.coalesce(func.sum(TeacherPayment.amount), 0)).where(
                    TeacherPayment.organisation_id == org.id,
                    TeacherPayment.status == "Due",
                )
            )
        ).scalar_one()
        collected = sum(float(i.amount_gbp or 0) - float(getattr(i, "discount_amount", 0) or 0) for i in invoices if i.status == "Paid")
        outstanding = sum(
            float(i.amount_gbp or 0) - float(getattr(i, "discount_amount", 0) or 0)
            for i in invoices
            if i.status in ("Due", "Overdue")
        )
        spent = sum(float(e.amount or 0) for e in expenses)
        teachers = [u for m, u in staff if m.role == MembershipRole.teacher]
        return {
            "status": status,
            "currency": normalize_currency(org.currency),
            "employees": len(staff),
            "teachers": len(teachers),
            "income": round(collected, 2),
            "expenses": round(spent, 2),
            "outstanding_fees": round(outstanding, 2),
            "outstanding_teacher_pay": round(float(teacher_due or 0), 2),
            "net": round(collected - spent, 2),
            "frappe_company": getattr(org, "frappe_company", None),
        }

    # ----- Teacher pay -----
    @router.get("/teacher-agreements")
    async def list_agreements(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        rows = (
            await db.execute(
                select(TeacherPayAgreement, User)
                .join(User, User.id == TeacherPayAgreement.teacher_user_id)
                .where(TeacherPayAgreement.organisation_id == org.id)
                .order_by(TeacherPayAgreement.id.desc())
            )
        ).all()
        return [
            {
                "id": a.id,
                "teacher_user_id": a.teacher_user_id,
                "teacher_name": u.full_name,
                "teacher_email": u.email,
                "pay_type": a.pay_type,
                "rate": float(a.rate),
                "currency": a.currency,
                "start_on": a.start_on.isoformat(),
                "end_on": a.end_on.isoformat() if a.end_on else None,
                "notes": a.notes,
                "is_active": a.is_active,
            }
            for a, u in rows
        ]

    @router.post("/teacher-agreements", status_code=201)
    async def create_agreement(
        payload: AgreementBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        if not any(m.role in LEDGER_ROLES for m in (user.memberships or [])) and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="School accounts only")
        teacher = await db.get(User, payload.teacher_user_id)
        if teacher is None:
            raise HTTPException(status_code=404, detail="Teacher not found")
        row = TeacherPayAgreement(
            organisation_id=org.id,
            teacher_user_id=payload.teacher_user_id,
            pay_type=payload.pay_type,
            rate=payload.rate,
            currency=normalize_currency(org.currency),
            start_on=payload.start_on,
            end_on=payload.end_on,
            notes=(payload.notes or "").strip() or None,
            is_active=True,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "pay_type": row.pay_type, "rate": float(row.rate)}

    @router.get("/teacher-payments")
    async def list_teacher_payments(
        organisation_id: int | None = None,
        status_filter: str | None = Query(default=None, alias="status"),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        stmt = (
            select(TeacherPayment, User)
            .join(User, User.id == TeacherPayment.teacher_user_id)
            .where(TeacherPayment.organisation_id == org.id)
            .order_by(TeacherPayment.id.desc())
        )
        if status_filter:
            stmt = stmt.where(TeacherPayment.status == status_filter)
        rows = (await db.execute(stmt)).all()
        return [
            {
                "id": p.id,
                "teacher_user_id": p.teacher_user_id,
                "teacher_name": u.full_name,
                "period_label": p.period_label,
                "units": float(p.units),
                "amount": float(p.amount),
                "amount_label": format_money(p.amount, p.currency),
                "status": p.status,
                "paid_on": p.paid_on.isoformat() if p.paid_on else None,
                "reference": p.reference,
            }
            for p, u in rows
        ]

    @router.post("/teacher-payments", status_code=201)
    async def create_teacher_payment(
        payload: PaymentBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        row = TeacherPayment(
            organisation_id=org.id,
            agreement_id=payload.agreement_id,
            teacher_user_id=payload.teacher_user_id,
            period_label=payload.period_label.strip(),
            units=payload.units,
            amount=payload.amount,
            currency=normalize_currency(org.currency),
            status="Due",
            reference=(payload.reference or "").strip() or None,
            notes=(payload.notes or "").strip() or None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "amount": float(row.amount), "status": row.status}

    def _require_accounts(user: User) -> None:
        if user.global_role == GlobalRole.platform_admin:
            return
        if not any(m.role in LEDGER_ROLES for m in (user.memberships or [])):
            raise HTTPException(status_code=403, detail="School admin, manager or accountant only")

    @router.get("/teacher-pay-months")
    async def get_teacher_pay_months(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        months = _pay_months(org)
        return {
            "months": months,
            "labels": [calendar.month_name[m] for m in months],
            "default": DEFAULT_PAY_MONTHS,
        }

    @router.put("/teacher-pay-months")
    async def put_teacher_pay_months(
        payload: PayMonthsBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        _require_accounts(user)
        months = sorted({int(m) for m in payload.months if 1 <= int(m) <= 12})
        if not months:
            raise HTTPException(status_code=400, detail="Select at least one month")
        org.teacher_pay_months_json = json.dumps(months)
        await db.commit()
        return {"months": months, "labels": [calendar.month_name[m] for m in months]}

    @router.post("/teacher-payments/generate")
    async def generate_teacher_payments(
        payload: GeneratePayBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Create Due payments for active agreements in a working month. Admin/accountant then approves."""
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        _require_accounts(user)
        months = _pay_months(org)
        if payload.month not in months:
            raise HTTPException(
                status_code=400,
                detail=f"{calendar.month_name[payload.month]} is not a payment month for this school",
            )
        period = _period_label(payload.year, payload.month)
        start, end = _month_bounds(payload.year, payload.month)
        agreements = (
            await db.execute(
                select(TeacherPayAgreement).where(
                    TeacherPayAgreement.organisation_id == org.id,
                    TeacherPayAgreement.is_active.is_(True),
                )
            )
        ).scalars().all()
        created: list[dict] = []
        skipped: list[dict] = []
        for agr in agreements:
            if agr.start_on > end:
                skipped.append({"teacher_user_id": agr.teacher_user_id, "reason": "starts after month"})
                continue
            if agr.end_on and agr.end_on < start:
                skipped.append({"teacher_user_id": agr.teacher_user_id, "reason": "ended before month"})
                continue
            existing = (
                await db.execute(
                    select(TeacherPayment.id).where(
                        TeacherPayment.organisation_id == org.id,
                        TeacherPayment.teacher_user_id == agr.teacher_user_id,
                        TeacherPayment.period_label == period,
                        TeacherPayment.status != "Cancelled",
                    )
                )
            ).first()
            if existing:
                skipped.append({"teacher_user_id": agr.teacher_user_id, "reason": "already generated"})
                continue
            if agr.pay_type == "fixed_monthly":
                units = Decimal("1")
                amount = Decimal(str(agr.rate))
            else:
                # Hourly / per-lesson: draft row — set units before approve
                units = Decimal("0")
                amount = Decimal("0")
            row = TeacherPayment(
                organisation_id=org.id,
                agreement_id=agr.id,
                teacher_user_id=agr.teacher_user_id,
                period_label=period,
                units=units,
                amount=amount,
                currency=normalize_currency(agr.currency or org.currency),
                status="Due",
                notes=(
                    None
                    if agr.pay_type == "fixed_monthly"
                    else f"Enter {agr.pay_type.replace('_', ' ')} units, then approve"
                ),
            )
            db.add(row)
            await db.flush()
            created.append(
                {
                    "id": row.id,
                    "teacher_user_id": agr.teacher_user_id,
                    "period_label": period,
                    "pay_type": agr.pay_type,
                    "amount": float(amount),
                    "status": "Due",
                }
            )
        await db.commit()
        return {
            "period_label": period,
            "created": created,
            "skipped": skipped,
            "created_count": len(created),
        }

    @router.patch("/teacher-payments/{payment_id}")
    async def patch_teacher_payment(
        payment_id: int,
        payload: PaymentPatchBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, None)
        _require_write(status)
        _require_accounts(user)
        row = await db.get(TeacherPayment, payment_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Payment not found")
        if row.status != "Due":
            raise HTTPException(status_code=400, detail="Only due payments can be edited")
        if payload.units is not None:
            row.units = payload.units
            if payload.amount is None and row.agreement_id:
                agr = await db.get(TeacherPayAgreement, row.agreement_id)
                if agr and agr.pay_type in ("hourly", "per_lesson"):
                    row.amount = (Decimal(str(agr.rate)) * payload.units).quantize(Decimal("0.01"))
        if payload.amount is not None:
            row.amount = payload.amount
        if payload.notes is not None:
            row.notes = payload.notes.strip() or None
        await db.commit()
        await db.refresh(row)
        return {
            "id": row.id,
            "units": float(row.units),
            "amount": float(row.amount),
            "amount_label": format_money(row.amount, row.currency),
            "status": row.status,
        }

    @router.post("/teacher-payments/{payment_id}/mark-paid")
    async def mark_teacher_paid(
        payment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Approve a generated payment (admin / manager / accountant)."""
        org, status = await _org_for_hr(db, user, None)
        _require_write(status)
        _require_accounts(user)
        row = await db.get(TeacherPayment, payment_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Payment not found")
        if row.status != "Due":
            raise HTTPException(status_code=400, detail="Only due payments can be approved")
        if Decimal(str(row.amount or 0)) <= 0:
            raise HTTPException(status_code=400, detail="Set units/amount before approving")
        row.status = "Paid"
        row.paid_on = date.today()
        await db.commit()
        return {"id": row.id, "status": row.status, "paid_on": row.paid_on.isoformat()}

    @router.post("/teacher-payments/{payment_id}/cancel")
    async def cancel_teacher_payment(
        payment_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, None)
        _require_write(status)
        _require_accounts(user)
        row = await db.get(TeacherPayment, payment_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Payment not found")
        if row.status != "Due":
            raise HTTPException(status_code=400, detail="Only due payments can be cancelled")
        row.status = "Cancelled"
        await db.commit()
        return {"id": row.id, "status": row.status}

    # ----- Leave -----
    @router.get("/leave")
    async def list_leave(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        q = (
            select(LeaveRequest, User)
            .join(User, User.id == LeaveRequest.user_id)
            .where(LeaveRequest.organisation_id == org.id)
            .order_by(LeaveRequest.id.desc())
        )
        if not _can_manage_leave(user, org.id):
            q = q.where(LeaveRequest.user_id == user.id)
        rows = (await db.execute(q)).all()
        return [
            {
                "id": r.id,
                "user_id": r.user_id,
                "name": u.full_name,
                "leave_type": r.leave_type,
                "start_on": r.start_on.isoformat(),
                "end_on": r.end_on.isoformat(),
                "days": float(r.days),
                "reason": r.reason,
                "status": r.status,
                "frappe_name": r.frappe_name,
            }
            for r, u in rows
        ]

    @router.post("/leave", status_code=201)
    async def create_leave(
        payload: LeaveBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        target_user_id = payload.user_id
        if not _can_manage_leave(user, org.id):
            if target_user_id != user.id:
                raise HTTPException(status_code=403, detail="You can only request leave for yourself")
            target_user_id = user.id
        row = LeaveRequest(
            organisation_id=org.id,
            user_id=target_user_id,
            leave_type=payload.leave_type.strip() or "Annual Leave",
            start_on=payload.start_on,
            end_on=payload.end_on,
            days=payload.days,
            reason=(payload.reason or "").strip() or None,
            status="Pending",
        )
        db.add(row)
        await db.flush()
        requester = await db.get(User, target_user_id)
        name = (requester.full_name if requester else None) or "A staff member"
        for admin in await _org_admins(db, org.id):
            if admin.id == target_user_id:
                continue
            await _notify_leave(
                db,
                user_id=admin.id,
                title="Leave request",
                body=f"{name} requested {row.leave_type} ({row.start_on.isoformat()} – {row.end_on.isoformat()}).",
                kind="leave_request",
            )
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "status": row.status}

    @router.post("/leave/{leave_id}/decide")
    async def decide_leave(
        leave_id: int,
        approve: bool = True,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, None)
        _require_write(status)
        if not _can_manage_leave(user, org.id):
            raise HTTPException(status_code=403, detail="Only school admins or managers can decide leave")
        row = await db.get(LeaveRequest, leave_id)
        if row is None or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Leave request not found")
        row.status = "Approved" if approve else "Rejected"
        row.reviewed_by_user_id = user.id
        # Optional Frappe mirror when employee + company exist
        if approve and getattr(org, "frappe_company", None) and frappe_client.frappe_configured():
            profile = (
                await db.execute(
                    select(StaffHrProfile).where(
                        StaffHrProfile.organisation_id == org.id,
                        StaffHrProfile.user_id == row.user_id,
                    )
                )
            ).scalar_one_or_none()
            if profile and profile.frappe_employee:
                try:
                    remote = frappe_client.create_resource(
                        "Leave Application",
                        {
                            "employee": profile.frappe_employee,
                            "leave_type": row.leave_type,
                            "from_date": row.start_on.isoformat(),
                            "to_date": row.end_on.isoformat(),
                            "description": row.reason or "",
                            "company": org.frappe_company,
                        },
                    )
                    row.frappe_name = remote.get("name")
                    await _log_sync(
                        db,
                        org_id=org.id,
                        action="leave_create",
                        doctype="Leave Application",
                        remote_name=row.frappe_name,
                        ok=True,
                        detail="synced",
                    )
                except frappe_client.FrappeError as exc:
                    await _log_sync(
                        db,
                        org_id=org.id,
                        action="leave_create",
                        doctype="Leave Application",
                        remote_name=None,
                        ok=False,
                        detail=str(exc),
                    )
        decision = "approved" if approve else "rejected"
        await _notify_leave(
            db,
            user_id=row.user_id,
            title=f"Leave {decision}",
            body=f"Your {row.leave_type} request ({row.start_on.isoformat()} – {row.end_on.isoformat()}) was {decision}.",
            kind="leave_decision",
        )
        await db.commit()
        return {"id": row.id, "status": row.status, "frappe_name": row.frappe_name}

    # ----- Staff HR profiles / attendance -----
    @router.get("/staff-profiles")
    async def list_staff_profiles(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        staff = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organisation_id == org.id,
                    Membership.role.in_(list(STAFF_ROLES) + [MembershipRole.assistant]),
                )
            )
        ).all()
        profiles = {
            p.user_id: p
            for p in (
                await db.execute(select(StaffHrProfile).where(StaffHrProfile.organisation_id == org.id))
            ).scalars().all()
        }
        out = []
        for m, u in staff:
            p = profiles.get(u.id)
            out.append(
                {
                    "user_id": u.id,
                    "full_name": u.full_name,
                    "email": u.email,
                    "role": m.role.value if hasattr(m.role, "value") else str(m.role),
                    "department": p.department if p else None,
                    "designation": p.designation if p else None,
                    "shift_name": p.shift_name if p else None,
                    "working_hours": p.working_hours if p else None,
                    "contract_notes": p.contract_notes if p else None,
                    "frappe_employee": p.frappe_employee if p else None,
                }
            )
        return out

    @router.put("/staff-profiles")
    async def upsert_staff_profile(
        payload: HrProfileBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        row = (
            await db.execute(
                select(StaffHrProfile).where(
                    StaffHrProfile.organisation_id == org.id,
                    StaffHrProfile.user_id == payload.user_id,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = StaffHrProfile(organisation_id=org.id, user_id=payload.user_id)
            db.add(row)
        row.department = (payload.department or "").strip() or None
        row.designation = (payload.designation or "").strip() or None
        row.shift_name = (payload.shift_name or "").strip() or None
        row.working_hours = (payload.working_hours or "").strip() or None
        row.contract_notes = (payload.contract_notes or "").strip() or None
        await db.commit()
        return {"user_id": row.user_id, "department": row.department, "designation": row.designation}

    @router.get("/staff-attendance")
    async def list_staff_attendance(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        rows = (
            await db.execute(
                select(StaffAttendanceDay, User)
                .join(User, User.id == StaffAttendanceDay.user_id)
                .where(StaffAttendanceDay.organisation_id == org.id)
                .order_by(StaffAttendanceDay.day.desc())
                .limit(200)
            )
        ).all()
        return [
            {
                "id": r.id,
                "user_id": r.user_id,
                "name": u.full_name,
                "day": r.day.isoformat(),
                "status": r.status,
                "notes": r.notes,
            }
            for r, u in rows
        ]

    @router.post("/staff-attendance", status_code=201)
    async def mark_staff_attendance(
        payload: StaffAttendanceBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        row = StaffAttendanceDay(
            organisation_id=org.id,
            user_id=payload.user_id,
            day=payload.day,
            status=payload.status,
            notes=(payload.notes or "").strip() or None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "day": row.day.isoformat(), "status": row.status}

    # ----- Suppliers -----
    @router.get("/suppliers")
    async def list_suppliers(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        rows = (
            await db.execute(
                select(SchoolSupplier).where(SchoolSupplier.organisation_id == org.id).order_by(SchoolSupplier.name)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "name": r.name,
                "email": r.email,
                "phone": r.phone,
                "notes": r.notes,
                "frappe_supplier": r.frappe_supplier,
            }
            for r in rows
        ]

    @router.post("/suppliers", status_code=201)
    async def create_supplier(
        payload: SupplierBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        row = SchoolSupplier(
            organisation_id=org.id,
            name=payload.name.strip(),
            email=(payload.email or "").strip() or None,
            phone=(payload.phone or "").strip() or None,
            notes=(payload.notes or "").strip() or None,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return {"id": row.id, "name": row.name}

    # ----- Payment settings (school) -----
    @router.get("/payment-settings")
    async def get_payment_settings(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        return {
            "payment_gateway_mode": getattr(org, "payment_gateway_mode", None) or "platform",
            "school_stripe_publishable": getattr(org, "school_stripe_publishable", None),
            "has_school_stripe_secret": bool(getattr(org, "school_stripe_secret", None)),
            "school_paypal_client_id": getattr(org, "school_paypal_client_id", None),
            "has_school_paypal_secret": bool(getattr(org, "school_paypal_secret", None)),
            "commission_percent": float(org.commission_percent) if getattr(org, "commission_percent", None) is not None else None,
        }

    @router.put("/payment-settings")
    async def put_payment_settings(
        payload: GatewayBody,
        organisation_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        org.payment_gateway_mode = payload.payment_gateway_mode
        if payload.school_stripe_publishable is not None:
            org.school_stripe_publishable = payload.school_stripe_publishable.strip() or None
        if payload.school_stripe_secret is not None:
            org.school_stripe_secret = payload.school_stripe_secret.strip() or None
        if payload.school_paypal_client_id is not None:
            org.school_paypal_client_id = payload.school_paypal_client_id.strip() or None
        if payload.school_paypal_secret is not None:
            org.school_paypal_secret = payload.school_paypal_secret.strip() or None
        await db.commit()
        return {"payment_gateway_mode": org.payment_gateway_mode}

    # ----- Sync to Frappe -----
    @router.post("/sync/provision")
    async def sync_provision(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        if not frappe_client.frappe_configured():
            raise HTTPException(status_code=503, detail="Frappe API credentials are not configured on the server")
        try:
            company = frappe_client.ensure_company(org.id, org.name, (org.currency or "gbp").upper())
            name = company.get("name") or company.get("company_name")
            org.frappe_company = name
            await db.commit()
            await _log_sync(
                db,
                org_id=org.id,
                action="provision_company",
                doctype="Company",
                remote_name=name,
                ok=True,
                detail="ok",
            )
            return {"frappe_company": name, "abbr": company.get("abbr")}
        except frappe_client.FrappeError as exc:
            await _log_sync(
                db,
                org_id=org.id,
                action="provision_company",
                doctype="Company",
                remote_name=None,
                ok=False,
                detail=str(exc),
            )
            raise HTTPException(status_code=502, detail=str(exc)) from exc

    @router.post("/sync/employees")
    async def sync_employees(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        if not org.frappe_company:
            raise HTTPException(status_code=400, detail="Provision the school company first")
        if not frappe_client.frappe_configured():
            raise HTTPException(status_code=503, detail="Frappe API credentials are not configured on the server")
        staff = (
            await db.execute(
                select(Membership, User)
                .join(User, User.id == Membership.user_id)
                .where(
                    Membership.organisation_id == org.id,
                    Membership.role.in_([MembershipRole.teacher, MembershipRole.school_manager, MembershipRole.accountant]),
                )
            )
        ).all()
        synced = []
        errors = []
        for m, u in staff:
            profile = (
                await db.execute(
                    select(StaffHrProfile).where(
                        StaffHrProfile.organisation_id == org.id,
                        StaffHrProfile.user_id == u.id,
                    )
                )
            ).scalar_one_or_none()
            if profile is None:
                profile = StaffHrProfile(organisation_id=org.id, user_id=u.id)
                db.add(profile)
                await db.flush()
            if profile.frappe_employee:
                synced.append(profile.frappe_employee)
                continue
            first = (u.full_name or u.email or "Staff").split()[0]
            last = " ".join((u.full_name or "").split()[1:]) or first
            try:
                remote = frappe_client.create_resource(
                    "Employee",
                    {
                        "first_name": first[:140],
                        "last_name": last[:140],
                        "company": org.frappe_company,
                        "status": "Active",
                        "gender": "Other",
                        "date_of_birth": "1990-01-01",
                        "date_of_joining": date.today().isoformat(),
                        "department": profile.department,
                        "designation": profile.designation,
                    },
                )
                profile.frappe_employee = remote.get("name")
                synced.append(profile.frappe_employee)
                await _log_sync(
                    db,
                    org_id=org.id,
                    action="employee_create",
                    doctype="Employee",
                    remote_name=profile.frappe_employee,
                    ok=True,
                    detail=u.email,
                )
            except frappe_client.FrappeError as exc:
                errors.append({"email": u.email, "detail": str(exc)})
                await _log_sync(
                    db,
                    org_id=org.id,
                    action="employee_create",
                    doctype="Employee",
                    remote_name=None,
                    ok=False,
                    detail=f"{u.email}: {exc}",
                )
        await db.commit()
        return {"synced": synced, "errors": errors, "company": org.frappe_company}

    @router.post("/sync/invoices")
    async def sync_invoices(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org, status = await _org_for_hr(db, user, organisation_id)
        _require_write(status)
        if not org.frappe_company:
            raise HTTPException(status_code=400, detail="Provision the school company first")
        if not frappe_client.frappe_configured():
            raise HTTPException(status_code=503, detail="Frappe API credentials are not configured on the server")
        invoices = (
            await db.execute(
                select(FeeInvoice).where(FeeInvoice.organisation_id == org.id, FeeInvoice.status == "Paid").limit(50)
            )
        ).scalars().all()
        created = []
        errors = []
        for inv in invoices:
            try:
                # Minimal Sales Invoice — customer as school fee payer email label
                remote = frappe_client.create_resource(
                    "Sales Invoice",
                    {
                        "company": org.frappe_company,
                        "customer": inv.family_name or inv.payer_email,
                        "posting_date": (inv.paid_at.date() if inv.paid_at else date.today()).isoformat(),
                        "due_date": (inv.due_on or date.today()).isoformat(),
                        "currency": (inv.currency or "gbp").upper(),
                        "items": [
                            {
                                "item_name": (inv.description or "School fee")[:140],
                                "qty": 1,
                                "rate": float(inv.amount_gbp or 0) - float(getattr(inv, "discount_amount", 0) or 0),
                            }
                        ],
                        "remarks": f"Madrasti {inv.invoice_no}",
                    },
                )
                created.append(remote.get("name"))
                await _log_sync(
                    db,
                    org_id=org.id,
                    action="invoice_mirror",
                    doctype="Sales Invoice",
                    remote_name=remote.get("name"),
                    ok=True,
                    detail=inv.invoice_no,
                )
            except frappe_client.FrappeError as exc:
                errors.append({"invoice": inv.invoice_no, "detail": str(exc)})
                await _log_sync(
                    db,
                    org_id=org.id,
                    action="invoice_mirror",
                    doctype="Sales Invoice",
                    remote_name=None,
                    ok=False,
                    detail=f"{inv.invoice_no}: {exc}",
                )
        return {"created": created, "errors": errors}

    @router.get("/sync/logs")
    async def sync_logs(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org, _ = await _org_for_hr(db, user, organisation_id, allow_export=True)
        rows = (
            await db.execute(
                select(FrappeSyncLog)
                .where(FrappeSyncLog.organisation_id == org.id)
                .order_by(FrappeSyncLog.id.desc())
                .limit(100)
            )
        ).scalars().all()
        return [
            {
                "id": r.id,
                "action": r.action,
                "doctype": r.doctype,
                "remote_name": r.remote_name,
                "ok": r.ok,
                "detail": r.detail,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    # ----- Admin -----
    def _require_admin(user: User) -> None:
        if user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Platform admin only")

    @router.get("/admin/frappe")
    async def admin_frappe_inventory(user: User = Depends(get_current_user)) -> dict:
        _require_admin(user)
        return frappe_client.inventory()

    @router.get("/admin/commission")
    async def admin_commission_get(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        settings_row = await _platform_settings(db)
        orgs = (
            await db.execute(
                select(Organisation.id, Organisation.name, Organisation.commission_percent)
                .order_by(Organisation.name)
                .limit(500)
            )
        ).all()
        from app.models import TutorProfile

        tutors = (
            await db.execute(
                select(
                    TutorProfile.id,
                    TutorProfile.display_name,
                    TutorProfile.commission_percent,
                    TutorProfile.max_free_demos,
                )
                .order_by(TutorProfile.display_name)
                .limit(500)
            )
        ).all()
        return {
            "default_commission_percent": float(settings_row.default_commission_percent),
            "max_free_demos_per_email": int(getattr(settings_row, "max_free_demos_per_email", 2) or 2),
            "schools": [
                {
                    "id": r.id,
                    "name": r.name,
                    "commission_percent": float(r.commission_percent) if r.commission_percent is not None else None,
                }
                for r in orgs
            ],
            "tutors": [
                {
                    "id": r.id,
                    "name": r.display_name,
                    "commission_percent": float(r.commission_percent) if r.commission_percent is not None else None,
                    "max_free_demos": r.max_free_demos,
                }
                for r in tutors
            ],
        }

    @router.put("/admin/commission")
    async def admin_commission_put(
        payload: CommissionBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        settings_row = await _platform_settings(db)
        settings_row.default_commission_percent = payload.default_commission_percent
        if payload.max_free_demos_per_email is not None:
            settings_row.max_free_demos_per_email = payload.max_free_demos_per_email
        if payload.organisation_id is not None:
            org = await db.get(Organisation, payload.organisation_id)
            if org is None:
                raise HTTPException(status_code=404, detail="Organisation not found")
            org.commission_percent = payload.organisation_commission_percent
        if payload.tutor_profile_id is not None:
            from app.models import TutorProfile

            tutor = await db.get(TutorProfile, payload.tutor_profile_id)
            if tutor is None:
                raise HTTPException(status_code=404, detail="Tutor not found")
            if payload.tutor_commission_percent is not None:
                tutor.commission_percent = payload.tutor_commission_percent
            if payload.tutor_max_free_demos is not None:
                tutor.max_free_demos = payload.tutor_max_free_demos
        await db.commit()
        return {
            "default_commission_percent": float(settings_row.default_commission_percent),
            "max_free_demos_per_email": int(getattr(settings_row, "max_free_demos_per_email", 2) or 2),
        }

    @router.get("/admin/commissions")
    async def admin_commission_rows(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_admin(user)
        rows = (
            await db.execute(select(FeeCommission).order_by(FeeCommission.id.desc()).limit(200))
        ).scalars().all()
        return [
            {
                "id": r.id,
                "organisation_id": r.organisation_id,
                "invoice_id": r.invoice_id,
                "gross_amount": float(r.gross_amount),
                "commission_percent": float(r.commission_percent),
                "commission_amount": float(r.commission_amount),
                "net_amount": float(r.net_amount),
                "status": r.status,
                "settled_on": r.settled_on.isoformat() if r.settled_on else None,
            }
            for r in rows
        ]

    @router.get("/admin/monitoring")
    async def admin_monitoring(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_admin(user)
        inv = frappe_client.inventory()
        logs = (
            await db.execute(select(FrappeSyncLog).order_by(FrappeSyncLog.id.desc()).limit(50))
        ).scalars().all()
        failed = [r for r in logs if not r.ok]
        schools_with_company = (
            await db.execute(
                select(func.count()).select_from(Organisation).where(Organisation.frappe_company.is_not(None))
            )
        ).scalar_one()
        return {
            "frappe": {k: inv[k] for k in ("ok", "site", "configured", "apps", "detail") if k in inv},
            "schools_provisioned": int(schools_with_company or 0),
            "failed_operations": [
                {
                    "id": r.id,
                    "organisation_id": r.organisation_id,
                    "action": r.action,
                    "doctype": r.doctype,
                    "detail": r.detail,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in failed[:20]
            ],
            "recent_logs": [
                {
                    "id": r.id,
                    "organisation_id": r.organisation_id,
                    "action": r.action,
                    "ok": r.ok,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in logs
            ],
            "backup_status": "not available",
        }

    @router.post("/admin/expiry-reminders")
    async def admin_expiry_reminders(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        """Send 30/15/7 day HR & Finance renewal emails. Safe to run repeatedly."""
        _require_admin(user)
        from app.models import SchoolSubscription, SubscriptionPackage

        today = date.today()
        subs = (await db.execute(select(SchoolSubscription))).scalars().all()
        sent = []
        for sub in subs:
            if sub.status not in ("Active", "Trial") or not sub.renews_on:
                continue
            try:
                renews = date.fromisoformat(sub.renews_on[:10])
            except ValueError:
                continue
            days = (renews - today).days
            if days not in (30, 15, 7):
                continue
            org = await db.get(Organisation, sub.organisation_id)
            if org is None:
                continue
            pkg = await db.get(SubscriptionPackage, sub.package_id) if sub.package_id else None
            from app.core.management_access import _is_hr_finance_package

            if not _is_hr_finance_package(pkg):
                continue
            already = (getattr(org, "hr_expiry_notified", None) or "").split(",")
            mark = str(days)
            if mark in already:
                continue
            admin = (
                await db.execute(
                    select(User)
                    .join(Membership, Membership.user_id == User.id)
                    .where(
                        Membership.organisation_id == org.id,
                        Membership.role == MembershipRole.school_admin,
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if admin and admin.email:
                from app.core.config import settings as app_settings
                from app.services.email_catalog import send_template

                send_template(
                    "hr_renewal",
                    admin.email,
                    school_name=org.name,
                    days=str(days),
                    renews_on=sub.renews_on[:10],
                    url=f"{app_settings.hub_public_url.rstrip('/')}/dashboard",
                )
                sent.append({"organisation_id": org.id, "days": days, "email": admin.email})
            already.append(mark)
            org.hr_expiry_notified = ",".join(sorted(set(already), key=lambda x: int(x) if x.isdigit() else 0))
        await db.commit()
        return {"sent": sent}


register_module(
    ModuleSpec(
        code="hr_finance",
        name="HR & Finance",
        description="School HR, teacher pay, accounting views, and optional Frappe sync",
        default_enabled=True,
        register=register,
    )
)
