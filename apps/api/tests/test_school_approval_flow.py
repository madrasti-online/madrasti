from types import SimpleNamespace

from app.core.management_access import school_approval_status, school_in_setup
from app.services.email_catalog import render


def test_new_school_is_not_in_setup_until_approved() -> None:
    org = SimpleNamespace(approval_status="draft", is_listed=False, published_at=None)
    assert school_approval_status(org) == "draft"
    assert school_in_setup(org) is False


def test_approved_unpublished_school_can_set_up_classes() -> None:
    org = SimpleNamespace(approval_status="approved", is_listed=False, published_at=None)
    assert school_in_setup(org) is True


def test_published_or_blocked_school_is_not_in_setup() -> None:
    published = SimpleNamespace(approval_status="approved", is_listed=True, published_at="2026-01-01")
    blocked = SimpleNamespace(approval_status="approved", is_listed=False, published_at="2026-01-01")
    assert school_in_setup(published) is False
    assert school_in_setup(blocked) is False


def test_school_welcome_explains_admin_approval() -> None:
    msg = render(
        "school_welcome",
        {
            "name": "Aisha Rahman",
            "email": "aisha@example.com",
            "school_name": "Al-Noor Quran School",
            "action_url": "https://madrasti.online/dashboard/settings",
        },
    )
    assert "not public" in msg["text"].lower()
    assert "admin will review" in msg["text"].lower()
    assert "الموافقة" in msg["html"]
    assert 'dir="rtl"' in msg["html"]
    assert "madrasti-logo.png?v=4" in msg["html"]
    assert "madrasti-logo-white.png" not in msg["html"]
    assert "max-width:580px" in msg["html"]
    assert "email-icons/fallback" not in msg["html"]


def test_school_approved_explains_setup_publish_and_unpublish() -> None:
    msg = render(
        "school_approved",
        {
            "name": "Aisha Rahman",
            "email": "aisha@example.com",
            "school_name": "Al-Noor Quran School",
            "action_url": "https://madrasti.online/dashboard",
        },
    )
    text = msg["text"].lower()
    assert "subjects and days" in text
    assert "publish" in text
    assert "unpublish" in text
    assert "إلغاء نشر" in msg["html"]
    assert "madrasti-logo.png?v=4" in msg["html"]
    assert "madrasti-logo-white.png" not in msg["html"]
    assert "max-width:580px" in msg["html"]
    assert "email-icons/fallback" not in msg["html"]
    assert 'dir="rtl"' in msg["html"]
