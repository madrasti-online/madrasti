from datetime import date

from app.services.billing import band_for_students, started_hours
from app.services.school_packages import catalog_by_code


def test_core_bands_follow_active_students() -> None:
    assert band_for_students(0) == ("core_100", 100)
    assert band_for_students(100) == ("core_100", 100)
    assert band_for_students(101) == ("core_200", 200)
    assert band_for_students(501) == ("core_501", None)


def test_payment_reference_is_school_letters_and_number() -> None:
    from app.services.billing import plain_payment_reference, reference_letters

    assert reference_letters("Madarasti Test 02") == "MATE"
    assert reference_letters("Al Noor") == "ALNO"
    assert plain_payment_reference("Madarasti Test 02", 5) == "MATE0005"
    assert plain_payment_reference("Madarasti Test 02", 5).isalnum()
    assert "-" not in plain_payment_reference("Madarasti Test 02", 5)
    assert plain_payment_reference("Madarasti Test 02", 5)[-4:].isdigit()


def test_this_month_bounds_cover_december() -> None:
    from app.services.billing import _this_month_bounds

    assert _this_month_bounds(date(2026, 12, 23)) == (date(2026, 12, 1), date(2026, 12, 31))
    assert _this_month_bounds(date(2027, 1, 2)) == (date(2027, 1, 1), date(2027, 1, 31))


def test_started_hour_counts_as_one() -> None:
    assert started_hours(0) == 0
    assert started_hours(1) == 1
    assert started_hours(3600) == 1
    assert started_hours(3601) == 2


def test_live_session_counts_after_eight_minutes_from_start() -> None:
    from datetime import datetime, timedelta, timezone

    from app.services.billing import billable_session_hours

    start = datetime(2026, 12, 23, 16, 0, tzinfo=timezone.utc)
    assert billable_session_hours(start, start + timedelta(minutes=7)) == 0
    assert billable_session_hours(start, start + timedelta(minutes=8)) == 1
    assert billable_session_hours(start, None, start + timedelta(minutes=8)) == 1
    assert billable_session_hours(start, None, start + timedelta(minutes=3)) == 0
    assert billable_session_hours(start, start + timedelta(minutes=61)) == 2


def test_core_cards_include_family_and_push() -> None:
    from app.services.billing import CORE_MODULE_CARDS, FREE_MODULE_CARDS

    codes = {row[0] for row in CORE_MODULE_CARDS}
    assert "students" in codes
    assert "push" in codes
    assert "mobile_app" in codes
    assert {row[0] for row in FREE_MODULE_CARDS} == {"listing", "announcements"}
    assert all(row[2].strip() for row in CORE_MODULE_CARDS)
    assert all(row[2].strip() for row in FREE_MODULE_CARDS)


def test_core_request_uses_higher_student_count() -> None:
    assert band_for_students(max(3, 150)) == ("core_200", 200)
    assert band_for_students(max(3, 80)) == ("core_100", 100)


def test_trial_reminder_marks_catch_up() -> None:
    from app.services.billing import trial_reminder_marks

    assert trial_reminder_marks(14, set()) == [14]
    assert trial_reminder_marks(10, set()) == [14]
    assert trial_reminder_marks(7, {"14"}) == [7]
    assert trial_reminder_marks(1, {"14", "7"}) == [1]
    assert trial_reminder_marks(0, set()) == []
    assert trial_reminder_marks(6, {"14", "7"}) == []


def test_bank_details_reject_login_autofill() -> None:
    from app.services.bank_wire import bank_details_problem, public_bank_details

    bad = {
        "bank_account_name": "12345678",
        "bank_name": "Lloyds",
        "bank_sort_code": "admin@example.com",
        "bank_account_number": "Secret99!",
        "bank_iban": "",
        "bank_bic": "",
    }
    assert bank_details_problem(bad)
    hidden = public_bank_details(bad, enabled=True)
    assert hidden["ready"] is False
    assert hidden["account_number"] == ""
    assert hidden["sort_code"] == ""
    good = {
        "bank_account_name": "Madrasti Ltd",
        "bank_name": "Example Bank",
        "bank_sort_code": "12-34-56",
        "bank_account_number": "12345678",
        "bank_iban": "",
        "bank_bic": "",
        "bank_instructions": "",
    }
    assert bank_details_problem(good) is None
    shown = public_bank_details(good, enabled=True)
    assert shown["ready"] is True
    assert shown["account_number"] == "12345678"


def test_school_subscribe_product_opens_selected_parts() -> None:
    import inspect

    from app.services.billing import mark_received

    source = inspect.getsource(mark_received)
    assert 'row.product_code == "school_subscribe"' in source
    assert "activate_core" in source
    assert "activate_interactive" in source

    from app.modules.ops import billing_routes
    from app.services import billing

    route = inspect.getsource(billing_routes.subscribe_school)
    assert "await db.refresh(row)" in route
    assert route.index("await db.commit()") < route.index("billing.request_out(row")
    cancel = inspect.getsource(billing.cancel_school_subscription)
    assert "cancel_at_period_end" in cancel
    assert 'row.status = "cancelled"' in cancel


def test_school_bank_transfer_email_has_reference() -> None:
    from app.services.email_catalog import BY_KEY, render

    tpl = BY_KEY["school_bank_transfer"]
    assert tpl.code_var == "reference"
    rendered = render(
        "school_bank_transfer",
        {
            "name": "Aisha",
            "school_name": "Test School",
            "amount": "£320.00",
            "reference": "MATE0005",
            "account_name": "Madrasti Ltd",
            "bank_name": "Example Bank",
            "sort_code": "12-34-56",
            "account_number": "12345678",
            "url": "https://madrasti.online/dashboard/modules",
        },
        lang="en",
    )
    assert "MATE0005" in rendered["subject"]
    assert "12345678" in rendered["html"]
    assert "MATE0005" in rendered["html"]


def test_admin_invoices_route_lists_pending_and_issued() -> None:
    import inspect

    from app.modules.ops import billing_routes
    from app.services import billing

    route = inspect.getsource(billing_routes.admin_invoices)
    assert "pending_live_invoicing" in route
    assert "admin_live_invoices" in route
    pending = inspect.getsource(billing.pending_live_invoicing)
    assert "invoices_on" in pending
    assert "live_hours_in_period" in pending


def test_public_catalog_is_yearly_core() -> None:
    catalog = catalog_by_code()
    assert catalog["free_listing"]["price_gbp"] == 0
    assert catalog["core_100"]["price_gbp"] == 99
    assert catalog["core_100"]["billing_period"] == "year"
    assert "starter_50" not in catalog
    assert date.today().year >= 2026
