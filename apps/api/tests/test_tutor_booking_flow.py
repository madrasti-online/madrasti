from app.services.tutor_booking_flow import AWAITING_PAYMENT, SEAT_STATUSES, booking_pay_url


def test_awaiting_payment_holds_a_seat() -> None:
    assert AWAITING_PAYMENT in SEAT_STATUSES
    assert "Confirmed" in SEAT_STATUSES
    assert "Pending" not in SEAT_STATUSES


def test_payment_link_points_at_platform_pay_page(monkeypatch) -> None:
    from app.services import tutor_booking_flow

    monkeypatch.setattr(tutor_booking_flow.settings, "hub_public_url", "https://madrasti.online/")
    assert booking_pay_url(42) == "https://madrasti.online/booking/pay?id=42"
