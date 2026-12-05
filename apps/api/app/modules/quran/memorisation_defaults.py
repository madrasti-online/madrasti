"""Platform memorisation defaults (educational intervals — not religious)."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.quran import settings_service as qsettings

KEY = "quran_memorisation_defaults"

DEFAULTS: dict[str, Any] = {
    "intervals_days": [1, 3, 7, 14, 30],
    "session_minutes": 15,
    "default_repetitions": 3,
    "new_limit": 5,
    "max_catchup_days": 2,
    "default_target_ayahs": 5,
}


async def get_defaults(db: AsyncSession) -> dict[str, Any]:
    raw = await qsettings.get_raw(db, KEY)
    if not raw:
        return dict(DEFAULTS)
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return dict(DEFAULTS)
    out = dict(DEFAULTS)
    if isinstance(data, dict):
        out.update({k: data[k] for k in DEFAULTS if k in data})
    # sanitize intervals
    intervals = out.get("intervals_days") or DEFAULTS["intervals_days"]
    if not isinstance(intervals, list) or not intervals:
        intervals = DEFAULTS["intervals_days"]
    out["intervals_days"] = [int(x) for x in intervals if int(x) > 0]
    out["session_minutes"] = max(5, min(120, int(out.get("session_minutes") or 15)))
    out["default_repetitions"] = max(1, min(20, int(out.get("default_repetitions") or 3)))
    out["new_limit"] = max(1, min(40, int(out.get("new_limit") or 5)))
    out["max_catchup_days"] = max(0, min(7, int(out.get("max_catchup_days") or 2)))
    out["default_target_ayahs"] = max(1, min(40, int(out.get("default_target_ayahs") or 5)))
    return out


async def put_defaults(db: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
    cur = await get_defaults(db)
    for k in DEFAULTS:
        if k in payload and payload[k] is not None:
            cur[k] = payload[k]
    await qsettings.upsert(db, KEY, json.dumps(cur, ensure_ascii=False))
    await db.commit()
    return await get_defaults(db)
