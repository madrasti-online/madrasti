"""Load Madrasti Chatwoot tokens from /tmp/madrasti_cw_out.json into encrypted settings."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.session import AsyncSessionLocal
from app.modules.engagement import settings as eng_settings


async def main() -> None:
    data = json.loads(Path("/tmp/madrasti_cw_out.json").read_text(encoding="utf-8"))
    async with AsyncSessionLocal() as db:
        current = await eng_settings.get_private(db)
        channels = current.get("channels") or {}
        website = dict(channels.get("website") or {})
        website.update({"enabled": True, "ai_mode": "approval", "inbox_id": str(data["inbox_id"])})
        await eng_settings.save(
            db,
            {
                "base_url": "https://chat.menasim.com",
                "account_id": str(data["account_id"]),
                "api_access_token": data["api_token"],
                "agent_bot_secret": data["bot_token"],
                "integration_enabled": True,
                "ai_global_enabled": True,
                "emergency_stop": False,
                "website_inbox_id": str(data["inbox_id"]),
                "website_token": data["website_token"],
                "channels": {"website": website},
            },
        )
    print("seeded_account", data["account_id"], "inbox", data["inbox_id"])


if __name__ == "__main__":
    asyncio.run(main())
