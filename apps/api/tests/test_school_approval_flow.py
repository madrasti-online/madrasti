from types import SimpleNamespace

from app.core.management_access import school_approval_status, school_in_setup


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
