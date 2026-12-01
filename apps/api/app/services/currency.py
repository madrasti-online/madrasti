"""School/tutor currency helpers — no FX. History keeps its own code."""

from __future__ import annotations

import json
from decimal import Decimal
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.platform_settings import get_raw

# Admin-selectable set (ISO 4217 lower-case for Stripe)
CURRENCY_CATALOG: list[dict[str, str]] = [
    {"code": "usd", "label": "US Dollar", "symbol": "$"},
    {"code": "cad", "label": "Canadian Dollar", "symbol": "CA$"},
    {"code": "eur", "label": "Euro", "symbol": "€"},
    {"code": "gbp", "label": "British Pound", "symbol": "£"},
    {"code": "sek", "label": "Swedish Krona", "symbol": "kr"},
    {"code": "nok", "label": "Norwegian Krone", "symbol": "kr"},
]

CURRENCY_CODES = {c["code"] for c in CURRENCY_CATALOG}
_SYMBOL = {c["code"]: c["symbol"] for c in CURRENCY_CATALOG}
DEFAULT_CURRENCY = "gbp"


def normalize_currency(raw: str | None, *, fallback: str = DEFAULT_CURRENCY) -> str:
    code = (raw or "").strip().lower()
    if code in CURRENCY_CODES:
        return code
    return fallback if fallback in CURRENCY_CODES else DEFAULT_CURRENCY


def currency_symbol(code: str | None) -> str:
    return _SYMBOL.get(normalize_currency(code), "£")


def format_money(amount: Decimal | float | int | str, currency: str | None = None) -> str:
    code = normalize_currency(currency)
    try:
        val = Decimal(str(amount)).quantize(Decimal("0.01"))
    except Exception:
        val = Decimal("0.00")
    return f"{currency_symbol(code)}{val:.2f}"


async def enabled_currencies(db: AsyncSession) -> list[dict[str, str]]:
    raw = (await get_raw(db, "payments_currencies") or "").strip()
    codes: list[str] = []
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, list):
                codes = [normalize_currency(str(x), fallback="") for x in parsed if str(x).strip()]
                codes = [c for c in codes if c in CURRENCY_CODES]
            elif isinstance(parsed, str):
                codes = [
                    normalize_currency(p, fallback="")
                    for p in parsed.replace(";", ",").split(",")
                    if p.strip()
                ]
                codes = [c for c in codes if c in CURRENCY_CODES]
        except json.JSONDecodeError:
            codes = [
                normalize_currency(p, fallback="")
                for p in raw.replace(";", ",").split(",")
                if p.strip()
            ]
            codes = [c for c in codes if c in CURRENCY_CODES]
    if not codes:
        codes = [c["code"] for c in CURRENCY_CATALOG]
    by = {c["code"]: c for c in CURRENCY_CATALOG}
    return [by[c] for c in codes if c in by]


async def default_currency(db: AsyncSession) -> str:
    raw = (await get_raw(db, "payments_currency") or "").strip()
    enabled = {c["code"] for c in await enabled_currencies(db)}
    code = normalize_currency(raw)
    if code in enabled:
        return code
    return next(iter(enabled), DEFAULT_CURRENCY)


async def resolve_allowed(db: AsyncSession, raw: str | None) -> str:
    """Normalize and ensure code is in the admin allowlist; else platform default."""
    enabled = {c["code"] for c in await enabled_currencies(db)}
    code = normalize_currency(raw, fallback="")
    if code in enabled:
        return code
    return await default_currency(db)


def catalog_public() -> list[dict[str, Any]]:
    return list(CURRENCY_CATALOG)
