"""SEO admin payload helpers — no external API calls."""

from app.services.seo_integrations import connection_status, merge_integrations_update, parse_integrations_json
from app.services.seo_locales import PRIORITY_MARKETS, locales_admin_payload


def test_priority_markets_twelve():
    assert len(PRIORITY_MARKETS) == 12
    assert "ur" in PRIORITY_MARKETS
    assert "nb" in PRIORITY_MARKETS


def test_locales_admin_payload_lists_all():
    payload = locales_admin_payload(None)
    assert len(payload["all"]) == 24
    assert payload["all"][0]["code"] == "ar"


def test_connection_status_not_connected_without_secrets():
    status = connection_status(
        gsc_verification="abc",
        bing_verification=None,
        indexnow_key=None,
        integrations_raw=None,
    )
    assert status["google_search_console"]["status"] == "not_connected"
    assert status["google_search_console"]["meta_verification_set"] is True
    assert status["indexnow"]["status"] == "not_connected"
    assert status["dataforseo"]["status"] == "not_connected"


def test_merge_integrations_keeps_existing_secret():
    raw = merge_integrations_update(None, {"dataforseo_login": "user", "dataforseo_password": "secret"})
    data = parse_integrations_json(raw)
    assert data["dataforseo_password"] == "secret"
    # Masked re-post should not wipe
    masked = merge_integrations_update(raw, {"dataforseo_password": "****cret"})
    assert parse_integrations_json(masked)["dataforseo_password"] == "secret"
