from app.services.school_modules import FREE_PAGES, MODULE_DEFAULTS, PAGE_MODULE, clean_teaching


def test_paid_modules_do_not_share_pages() -> None:
    pages = [page for row in MODULE_DEFAULTS for page in row["pages"]]
    assert len(pages) == len(set(pages))
    assert "announcements" in FREE_PAGES
    assert "campaigns" not in FREE_PAGES
    assert PAGE_MODULE["ilOverview"] == "interactive_learning"
    assert PAGE_MODULE["classes"] == "classes"
    assert PAGE_MODULE["finance"] == "fees"
    assert PAGE_MODULE["safeguarding"] == "safeguarding"
    assert PAGE_MODULE["campaigns"] == "marketing"


def test_teaching_keeps_admin_subjects_and_days() -> None:
    cleaned = clean_teaching(
        [
            {"subject_code": "arabic", "days": ["Mon", "wed", "nope"]},
            {"subject_code": "unknown", "days": ["fri"]},
            {"subject_code": "quran", "days": ["sat"]},
        ],
        {"arabic", "quran"},
    )
    assert cleaned == [
        {"subject_code": "arabic", "days": ["mon", "wed"]},
        {"subject_code": "quran", "days": ["sat"]},
    ]
