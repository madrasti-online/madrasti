"""Tutor class booking: request, tutor approval, platform payment, then registration."""

from __future__ import annotations

from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import AppNotification, TutorBooking, TutorOffering, TutorProfile, User
from app.models.billing import BankTransferRequest
from app.services.billing import (
    bank_details,
    booking_payment_received,
    create_request,
    request_out,
    require_bank_ready,
)
from app.services.email_catalog import send_template

AWAITING_PAYMENT = "AwaitingPayment"
SEAT_STATUSES = ("Confirmed", AWAITING_PAYMENT)


def booking_pay_url(booking_id: int) -> str:
    return f"{settings.hub_public_url.rstrip('/')}/booking/pay?id={int(booking_id)}"


async def seats_taken(db: AsyncSession, offering_id: int, *, exclude_booking_id: int | None = None) -> int:
    stmt = select(func.count()).select_from(TutorBooking).where(
        TutorBooking.offering_id == offering_id,
        TutorBooking.status.in_(SEAT_STATUSES),
    )
    if exclude_booking_id is not None:
        stmt = stmt.where(TutorBooking.id != exclude_booking_id)
    return int((await db.execute(stmt)).scalar_one() or 0)


async def payment_for_booking(db: AsyncSession, booking_id: int) -> BankTransferRequest | None:
    return (
        await db.execute(
            select(BankTransferRequest)
            .where(BankTransferRequest.booking_id == booking_id)
            .order_by(BankTransferRequest.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def parent_payment_payload(db: AsyncSession, booking: TutorBooking) -> dict | None:
    row = await payment_for_booking(db, booking.id)
    if row is None:
        return None
    bank = await bank_details(db) if row.status == "awaiting" else None
    payload = request_out(row, bank=bank)
    payload["pay_url"] = booking_pay_url(booking.id)
    payload["booking_status"] = booking.status
    return payload


async def cancel_open_payment(db: AsyncSession, booking_id: int) -> None:
    row = await payment_for_booking(db, booking_id)
    if row is not None and row.status == "awaiting":
        row.status = "cancelled"


async def _parent_user(db: AsyncSession, booking: TutorBooking) -> User | None:
    if booking.parent_user_id:
        user = await db.get(User, booking.parent_user_id)
        if user is not None:
            return user
    email = (booking.parent_email or "").strip().lower()
    if not email:
        return None
    return (await db.execute(select(User).where(func.lower(User.email) == email))).scalar_one_or_none()


async def notify_tutor_new_request(db: AsyncSession, booking: TutorBooking, offering: TutorOffering) -> None:
    tutor = await db.get(TutorProfile, offering.tutor_profile_id)
    if tutor is None:
        return
    db.add(
        AppNotification(
            user_id=tutor.user_id,
            title="New class request",
            body=f"{booking.student_name} requested {offering.title}.",
            kind="booking_request",
            read=False,
        )
    )


async def issue_payment_link(
    db: AsyncSession,
    *,
    booking: TutorBooking,
    offering: TutorOffering,
    payer: User,
) -> dict:
    try:
        await require_bank_ready(db)
    except HTTPException as exc:
        if exc.status_code == 503:
            raise HTTPException(
                status_code=503,
                detail="Platform bank transfer is not ready. Admin must add Madrasti bank details.",
            ) from exc
        raise
    price = Decimal(str(offering.price_gbp or 0))
    row = await create_request(
        db,
        product_code="tutor_booking",
        amount=price,
        payer=payer,
        booking_id=booking.id,
        meta={
            "booking_id": booking.id,
            "offering_id": offering.id,
            "student_name": booking.student_name,
            "class_name": offering.title,
        },
    )
    pay_url = booking_pay_url(booking.id)
    parent = await _parent_user(db, booking)
    uid = booking.parent_user_id or (parent.id if parent else None)
    send_template(
        "booking_payment_link",
        booking.parent_email,
        student_name=booking.student_name,
        class_name=offering.title,
        amount=f"£{float(price):.2f}",
        payment_reference=row.payment_reference,
        pay_url=pay_url,
        booking_id=str(booking.id),
    )
    if uid:
        db.add(
            AppNotification(
                user_id=uid,
                title="Pay to join the class",
                body=f"{booking.student_name} · {offering.title} · {row.payment_reference}",
                kind="booking_payment",
                read=False,
            )
        )
    return request_out(row, bank=await bank_details(db)) | {"pay_url": pay_url}


async def confirm_registered_booking(
    db: AsyncSession,
    booking: TutorBooking,
    offering: TutorOffering | None,
) -> None:
    booking.status = "Confirmed"
    title = offering.title if offering else "class"
    tutor = await db.get(TutorProfile, offering.tutor_profile_id) if offering is not None else None
    parent = await _parent_user(db, booking)
    uid = booking.parent_user_id or (parent.id if parent else None)
    if uid:
        db.add(
            AppNotification(
                user_id=uid,
                title="Registered in class",
                body=f"{booking.student_name} is registered for {title}.",
                kind="booking_approved",
                read=False,
            )
        )
    send_template(
        "class_added",
        booking.parent_email,
        student_name=booking.student_name,
        class_name=title,
        tutor_name=(tutor.display_name if tutor else "") or "Tutor",
        url=f"{settings.hub_public_url.rstrip('/')}/dashboard",
    )
    if tutor is not None:
        db.add(
            AppNotification(
                user_id=tutor.user_id,
                title="Student registered",
                body=f"{booking.student_name} is registered for {title} after payment confirmation.",
                kind="booking_approved",
                read=False,
            )
        )


async def confirm_paid_booking(db: AsyncSession, request: BankTransferRequest) -> None:
    if not request.booking_id:
        return
    booking = await db.get(TutorBooking, request.booking_id)
    if booking is None or booking.status in ("Cancelled", "Declined"):
        return
    offering = await db.get(TutorOffering, booking.offering_id)
    if offering is not None and offering.capacity is not None:
        taken = await seats_taken(db, offering.id, exclude_booking_id=booking.id)
        if taken >= int(offering.capacity) and booking.status != "Confirmed":
            raise HTTPException(status_code=400, detail="Class is at capacity")
    await confirm_registered_booking(db, booking, offering)


async def reopen_after_rejected_payment(db: AsyncSession, request: BankTransferRequest) -> None:
    if not request.booking_id:
        return
    booking = await db.get(TutorBooking, request.booking_id)
    if booking is None or booking.status != AWAITING_PAYMENT:
        return
    booking.status = "Pending"
    parent = await _parent_user(db, booking)
    uid = booking.parent_user_id or (parent.id if parent else None)
    if uid:
        db.add(
            AppNotification(
                user_id=uid,
                title="Payment not confirmed",
                body="The class payment was not confirmed. The tutor can approve again when you are ready.",
                kind="booking_payment",
                read=False,
            )
        )


async def approve_booking_for_payment_or_register(
    db: AsyncSession,
    *,
    booking: TutorBooking,
    offering: TutorOffering,
    tutor_profile_id: int,
) -> dict:
    """Tutor approval: free or prepaid seats register now; paid seats wait for platform payment."""
    from app.services.tutor_credits import consume_hour_for_booking

    if offering.capacity is not None and booking.status not in SEAT_STATUSES:
        taken = await seats_taken(db, offering.id, exclude_booking_id=booking.id)
        if taken >= int(offering.capacity):
            raise HTTPException(status_code=400, detail="Class is at capacity")

    price = Decimal(str(offering.price_gbp or 0))
    hour_ok = await consume_hour_for_booking(
        db,
        booking_id=booking.id,
        tutor_profile_id=tutor_profile_id,
        parent_user_id=booking.parent_user_id,
    )
    paid = await booking_payment_received(db, booking.id)
    if price <= 0 or hour_ok or paid:
        await confirm_registered_booking(db, booking, offering)
        return {"status": booking.status, "payment": None}

    payer = await _parent_user(db, booking)
    if payer is None:
        raise HTTPException(status_code=400, detail="Parent account is required before a payment link can be sent")
    booking.status = AWAITING_PAYMENT
    payment = await issue_payment_link(db, booking=booking, offering=offering, payer=payer)
    return {"status": booking.status, "payment": payment}
