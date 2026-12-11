"""Public website translation catalogs with optional DB overrides."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.i18n.catalogs import (
    completeness as file_completeness,
    load_file_catalog,
    master_keys,
    merge_override,
    validate_upload,
)
from app.i18n.public_locales import PUBLIC_LOCALES, PUBLIC_LOCALE_META, is_public_locale
from app.models.platform_setting import PlatformSetting

OVERRIDE_KEY_PREFIX = "public_i18n_override:"


def _override_key(locale: str) -> str:
    return f"{OVERRIDE_KEY_PREFIX}{locale}"


async def _get_override_row(db: AsyncSession, locale: str) -> PlatformSetting | None:
    result = await db.execute(select(PlatformSetting).where(PlatformSetting.key == _override_key(locale)))
    return result.scalar_one_or_none()


async def get_override_dict(db: AsyncSession, locale: str) -> dict[str, Any] | None:
    row = await _get_override_row(db, locale)
    if not row or not row.value:
        return None
    try:
        data = json.loads(row.value)
    except json.JSONDecodeError:
        return None
    return data if isinstance(data, dict) else None


async def get_effective_catalog(db: AsyncSession, locale: str) -> dict[str, Any]:
    if not is_public_locale(locale):
        raise ValueError(f"unsupported public locale: {locale}")
    base = load_file_catalog(locale)
    override = await get_override_dict(db, locale)
    merged = merge_override(base, override)
    merged["locale"] = locale
    merged["dir"] = PUBLIC_LOCALE_META[locale]["dir"]
    merged["source"] = "override" if override else "file"
    return merged


async def list_locales_status(db: AsyncSession) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    keys = master_keys()
    for locale in PUBLIC_LOCALES:
        catalog = await get_effective_catalog(db, locale)
        total = len(keys)
        translated = 0
        missing: list[str] = []
        for key in keys:
            entry = catalog["strings"].get(key)
            text = entry.get("text") if isinstance(entry, dict) else None
            if isinstance(text, str) and text.strip():
                translated += 1
            else:
                missing.append(key)
        override = await get_override_dict(db, locale)
        out.append(
            {
                "locale": locale,
                "nativeName": PUBLIC_LOCALE_META[locale]["nativeName"],
                "englishName": PUBLIC_LOCALE_META[locale]["englishName"],
                "dir": PUBLIC_LOCALE_META[locale]["dir"],
                "total": total,
                "translated": translated,
                "missing": missing,
                "percent": round(translated * 100.0 / total, 1) if total else 100.0,
                "has_override": bool(override),
            }
        )
    return out


async def save_locale_upload(db: AsyncSession, locale: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not is_public_locale(locale):
        raise ValueError(f"unsupported public locale: {locale}")
    cleaned = validate_upload(payload, master_keys())
    # Keep English references from the file catalog
    base = load_file_catalog(locale)
    strings: dict[str, Any] = {}
    for key, text in cleaned.items():
        en_ref = ""
        entry = base["strings"].get(key)
        if isinstance(entry, dict):
            en_ref = str(entry.get("en") or "")
        strings[key] = {"en": en_ref, "text": text}
    # Also ensure all master keys present after merge semantics: uploads may be partial
    # If partial, merge onto existing effective texts
    effective = await get_effective_catalog(db, locale)
    for key in master_keys():
        if key not in strings:
            prev = effective["strings"].get(key) or {}
            strings[key] = {
                "en": prev.get("en") if isinstance(prev, dict) else "",
                "text": prev.get("text") if isinstance(prev, dict) else "",
            }
    # Re-validate full set has no empties
    validate_upload({"strings": strings}, master_keys())
    encoded = json.dumps(
        {
            "locale": locale,
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "strings": {k: {"text": v["text"]} for k, v in strings.items()},
        },
        ensure_ascii=False,
    )
    row = await _get_override_row(db, locale)
    if row:
        row.value = encoded
    else:
        db.add(PlatformSetting(key=_override_key(locale), value=encoded))
    await db.commit()
    return await get_effective_catalog(db, locale)


async def reset_locale_override(db: AsyncSession, locale: str) -> dict[str, Any]:
    if not is_public_locale(locale):
        raise ValueError(f"unsupported public locale: {locale}")
    await db.execute(delete(PlatformSetting).where(PlatformSetting.key == _override_key(locale)))
    await db.commit()
    return await get_effective_catalog(db, locale)


def file_only_completeness(locale: str) -> dict[str, Any]:
    return file_completeness(locale)
