"""Public locale enable/disable + default / x-default for SEO & sitemaps."""

from __future__ import annotations

import json
from typing import Any

from app.i18n.public_locales import DEFAULT_PUBLIC_LOCALE, PUBLIC_LOCALES, PUBLIC_LOCALE_META

PRIORITY_MARKETS = [
    "en",
    "ar",
    "de",
    "fr",
    "nl",
    "sv",
    "es",
    "it",
    "da",
    "nb",
    "tr",
    "ur",
]


def default_locales_config() -> dict[str, Any]:
    return {
        "enabled": list(PUBLIC_LOCALES),
        "default": DEFAULT_PUBLIC_LOCALE,
        "x_default": DEFAULT_PUBLIC_LOCALE,
        "priority": list(PRIORITY_MARKETS),
    }


def parse_locales_json(raw: str | None) -> dict[str, Any]:
    cfg = default_locales_config()
    if not raw:
        return cfg
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return cfg
    if not isinstance(data, dict):
        return cfg
    enabled = [c for c in (data.get("enabled") or []) if c in PUBLIC_LOCALES]
    if enabled:
        cfg["enabled"] = enabled
    default = data.get("default")
    if default in PUBLIC_LOCALES:
        cfg["default"] = default
    x_default = data.get("x_default")
    if x_default in PUBLIC_LOCALES:
        cfg["x_default"] = x_default
    priority = [c for c in (data.get("priority") or []) if c in PUBLIC_LOCALES]
    if priority:
        cfg["priority"] = priority
    # Default must stay enabled
    if cfg["default"] not in cfg["enabled"]:
        cfg["enabled"] = [cfg["default"], *cfg["enabled"]]
    if cfg["x_default"] not in cfg["enabled"]:
        cfg["x_default"] = cfg["default"]
    return cfg


def enabled_locales(raw: str | None) -> list[str]:
    return list(parse_locales_json(raw)["enabled"])


def locales_admin_payload(raw: str | None) -> dict[str, Any]:
    cfg = parse_locales_json(raw)
    return {
        **cfg,
        "all": [
            {
                "code": code,
                "nativeName": PUBLIC_LOCALE_META[code]["nativeName"],
                "englishName": PUBLIC_LOCALE_META[code]["englishName"],
                "dir": PUBLIC_LOCALE_META[code]["dir"],
                "enabled": code in cfg["enabled"],
                "priority": code in cfg["priority"],
            }
            for code in PUBLIC_LOCALES
        ],
        "catalog_note": "JSON catalogs exist for all 24 languages under apps/api/app/data/i18n/public/ and hub mirrors.",
    }
