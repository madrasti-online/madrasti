"""SEO external integrations — status only until credentials + OAuth are configured."""

from __future__ import annotations

import json
from typing import Any

SECRET_KEYS = {
    "gsc_refresh_token",
    "gsc_client_secret",
    "bing_api_key",
    "dataforseo_login",
    "dataforseo_password",
}


def parse_integrations_json(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def mask_integrations(data: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in data.items():
        if k in SECRET_KEYS and v:
            s = str(v)
            out[k] = ("*" * max(0, len(s) - 4)) + s[-4:] if len(s) > 4 else "****"
            out[f"{k}_set"] = True
        else:
            out[k] = v
    return out


def connection_status(
    *,
    gsc_verification: str | None,
    bing_verification: str | None,
    indexnow_key: str | None,
    integrations_raw: str | None,
) -> dict[str, Any]:
    integ = parse_integrations_json(integrations_raw)

    def _status(connected: bool, setup: str) -> dict[str, Any]:
        return {
            "status": "connected" if connected else "not_connected",
            "label": "Connected" if connected else "Setup required",
            "setup": setup,
        }

    gsc_api = bool(integ.get("gsc_refresh_token") or integ.get("gsc_client_secret"))
    bing_api = bool(integ.get("bing_api_key"))
    dfs = bool(integ.get("dataforseo_login") and integ.get("dataforseo_password"))

    return {
        "google_search_console": {
            **_status(
                gsc_api,
                "Add Google OAuth client + refresh token under Integrations & Settings. Meta verification tag alone is not the Search Analytics API.",
            ),
            "meta_verification_set": bool((gsc_verification or "").strip()),
            "api_connected": gsc_api,
            "property": integ.get("gsc_property") or None,
        },
        "bing_webmaster": {
            **_status(
                bing_api,
                "Add Bing Webmaster API key under Integrations & Settings.",
            ),
            "meta_verification_set": bool((bing_verification or "").strip()),
            "api_connected": bing_api,
        },
        "indexnow": {
            **_status(
                bool((indexnow_key or "").strip()),
                "Generate and save an IndexNow key, then confirm /{key}.txt is public on madrasti.online.",
            ),
            "endpoints": [
                "https://api.indexnow.org/indexnow",
                "https://www.bing.com/indexnow",
                "https://yandex.com/indexnow",
            ],
        },
        "dataforseo": {
            **_status(
                dfs,
                "Add DataForSEO login + password under Integrations & Settings. Calls stay server-side with spending limits.",
            ),
            "api_connected": dfs,
            "monthly_spend_limit_usd": integ.get("dataforseo_monthly_spend_limit_usd"),
        },
        "deepseek_seo_assist": {
            "status": "uses_study_provider",
            "label": "Uses Learning Studio DeepSeek settings when connected",
            "setup": "Configure DeepSeek under Learning Studio AI providers for AI SEO recommendations.",
        },
    }


def merge_integrations_update(existing_raw: str | None, patch: dict[str, Any]) -> str:
    current = parse_integrations_json(existing_raw)
    for k, v in patch.items():
        if v is None:
            continue
        if isinstance(v, str) and v.strip() == "":
            current.pop(k, None)
            continue
        # Ignore masked values re-posted from the UI
        if k in SECRET_KEYS and isinstance(v, str) and set(v.replace(v[-4:] if len(v) > 4 else "", "")) <= {"*"}:
            continue
        if k in SECRET_KEYS and isinstance(v, str) and "*" in v and v.endswith(str(current.get(k, ""))[-4:]):
            continue
        current[k] = v
    return json.dumps(current)
