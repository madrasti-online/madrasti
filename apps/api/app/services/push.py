"""Expo push helper — best-effort; failures never block booking/meeting create."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any


def send_expo_push(*, tokens: list[str], title: str, body: str, data: dict[str, Any] | None = None) -> dict:
    tokens = [t.strip() for t in tokens if t and t.strip()]
    if not tokens:
        return {"ok": True, "sent": 0}
    messages = [
        {
            "to": t,
            "sound": "default",
            "title": title,
            "body": body,
            "data": data or {},
        }
        for t in tokens
    ]
    req = urllib.request.Request(
        "https://exp.host/--/api/v2/push/send",
        data=json.dumps(messages).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return {"ok": True, "sent": len(tokens), "response": raw[:500]}
    except urllib.error.URLError as exc:
        return {"ok": False, "error": str(exc)}
