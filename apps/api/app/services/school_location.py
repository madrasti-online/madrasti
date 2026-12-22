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
