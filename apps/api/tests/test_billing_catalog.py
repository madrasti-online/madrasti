from datetime import date

from app.services.billing import band_for_students, started_hours
from app.services.school_packages import catalog_by_code


def test_core_bands_follow_active_students() -> None:
    assert band_for_students(0) == ("core_100", 100)
    assert band_for_students(100) == ("core_100", 100)
    assert band_for_students(101) == ("core_200", 200)
    assert band_for_students(501) == ("core_501", None)


def test_started_hour_counts_as_one() -> None:
    assert started_hours(0) == 0
    assert started_hours(1) == 1
    assert started_hours(3600) == 1
    assert started_hours(3601) == 2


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


def test_public_catalog_is_yearly_core() -> None:
    catalog = catalog_by_code()
    assert catalog["free_listing"]["price_gbp"] == 0
    assert catalog["core_100"]["price_gbp"] == 99
    assert catalog["core_100"]["billing_period"] == "year"
    assert "starter_50" not in catalog
    assert date.today().year >= 2026
