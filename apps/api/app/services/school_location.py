"""School postcode and map coordinates."""

from __future__ import annotations

import json
from decimal import Decimal, InvalidOperation
from typing import Any


def details_dict(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def school_postcode(details_json: str | None) -> str | None:
    details = details_dict(details_json)
    for key in ("postcode", "postal_code", "zip", "zip_code"):
        value = str(details.get(key) or "").strip()
        if value:
            return value[:20]
    return None


def clean_postcode(value: str | None) -> str | None:
    text = " ".join(str(value or "").split())
    return text[:20] or None


def clean_company_text(value: str | None, limit: int) -> str | None:
    text = " ".join(str(value or "").split())
    return text[:limit] or None


def school_company(details_json: str | None) -> dict[str, str | None]:
    details = details_dict(details_json)
    return {
        "company_registered_name": clean_company_text(details.get("company_registered_name"), 200),
        "company_number": clean_company_text(details.get("company_number"), 40),
        "ico_number": clean_company_text(details.get("ico_number"), 40),
    }


def school_is_trusted(approval_status: str | None, details_json: str | None) -> bool:
    return (approval_status or "") == "approved" and bool(school_company(details_json)["ico_number"])


def apply_company_details(details: dict[str, Any], payload: dict[str, Any]) -> None:
    limits = {
        "company_registered_name": 200,
        "company_number": 40,
        "ico_number": 40,
    }
    for key, limit in limits.items():
        if key not in payload:
            continue
        cleaned = clean_company_text(payload.get(key) if isinstance(payload.get(key), str) or payload.get(key) is None else str(payload.get(key)), limit)
        if cleaned:
            details[key] = cleaned
        else:
            details.pop(key, None)


def clean_coordinate(value: Any, *, latitude: bool) -> Decimal | None:
    if value is None or value == "":
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError("Latitude and longitude must be numbers") from exc
    limit = Decimal("90") if latitude else Decimal("180")
    if number < -limit or number > limit:
        label = "Latitude" if latitude else "Longitude"
        raise ValueError(f"{label} must be between -{limit} and {limit}")
    return number.quantize(Decimal("0.0000001"))
