"""Public website i18n catalogs (file-backed, with optional DB overrides).

Catalog files live in ``app/data/i18n/public/{locale}.json`` and share the
exact same string keys as ``en.json`` (the master catalog).
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Iterable, Mapping

from app.i18n.public_locales import PUBLIC_LOCALE_SET

DATA_DIR: Path = Path(__file__).resolve().parent.parent / "data" / "i18n" / "public"
MASTER_LOCALE = "en"


def _catalog_path(locale: str) -> Path:
    if locale not in PUBLIC_LOCALE_SET:
        raise ValueError(f"unsupported public locale: {locale!r}")
    return DATA_DIR / f"{locale}.json"


def load_file_catalog(locale: str) -> dict[str, Any]:
    """Load ``{locale}.json``. Raises ValueError for unknown locales, FileNotFoundError if missing."""
    path = _catalog_path(locale)
    with path.open("r", encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict) or not isinstance(data.get("strings"), dict):
        raise ValueError(f"invalid catalog file: {path.name}")
    return data


def master_keys() -> list[str]:
    """Ordered list of string keys defined by ``en.json``."""
    return list(load_file_catalog(MASTER_LOCALE)["strings"].keys())


def completeness(locale: str) -> dict[str, Any]:
    """Return ``{total, translated, missing, percent}`` for a locale vs. the master keys."""
    keys = master_keys()
    strings = load_file_catalog(locale)["strings"]
    total = len(keys)
    translated = 0
    for key in keys:
        entry = strings.get(key)
        text = entry.get("text") if isinstance(entry, dict) else None
        if isinstance(text, str) and text.strip():
            translated += 1
    missing = total - translated
    percent = round(translated * 100.0 / total, 1) if total else 100.0
    return {"total": total, "translated": translated, "missing": missing, "percent": percent}


def _override_text(value: Any) -> str | None:
    if isinstance(value, Mapping):
        value = value.get("text")
    if isinstance(value, str) and value.strip():
        return value
    return None


def merge_override(
    file_catalog: Mapping[str, Any],
    db_override: Mapping[str, Any] | None,
) -> dict[str, Any]:
    """Return a copy of ``file_catalog`` with DB overrides applied.

    ``db_override`` maps key -> text (or key -> ``{"text": ...}``, or a full
    ``{"strings": {...}}`` payload). Empty values and unknown keys are ignored,
    so an override can never remove or add keys.
    """
    merged = copy.deepcopy(dict(file_catalog))
    strings = merged.setdefault("strings", {})
    if not db_override:
        return merged
    overrides = db_override.get("strings", db_override) if isinstance(db_override, Mapping) else {}
    for key, value in overrides.items():
        text = _override_text(value)
        if text is None or key not in strings:
            continue
        entry = strings[key]
        if isinstance(entry, dict):
            entry["text"] = text
        else:
            strings[key] = {"en": str(entry), "text": text}
    return merged


def validate_upload(payload: Mapping[str, Any], master_keys: Iterable[str]) -> dict[str, str]:
    """Validate an uploaded translation payload.

    Accepts ``{"strings": {key: text | {"text": text}}}`` or a flat ``{key: text}`` map.
    Returns a normalized ``{key: text}`` dict. Raises ValueError on unknown keys,
    empty text or malformed payloads.
    """
    if not isinstance(payload, Mapping):
        raise ValueError("payload must be an object")
    strings = payload.get("strings", payload)
    if not isinstance(strings, Mapping):
        raise ValueError("'strings' must be an object")
    allowed = set(master_keys)
    unknown = sorted(k for k in strings if k not in allowed)
    if unknown:
        raise ValueError(f"unknown keys: {', '.join(unknown)}")
    cleaned: dict[str, str] = {}
    empty: list[str] = []
    for key, value in strings.items():
        text = value.get("text") if isinstance(value, Mapping) else value
        if not isinstance(text, str) or not text.strip():
            empty.append(key)
            continue
        cleaned[key] = text.strip()
    if empty:
        raise ValueError(f"empty text for keys: {', '.join(sorted(empty))}")
    return cleaned
