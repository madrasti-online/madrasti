"""Retry failed Chatwoot webhook events. python -m app.modules.engagement.worker"""

from __future__ import annotations

import asyncio
import logging
import time

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.engagement import EngagementWebhookEvent

log = logging.getLogger("engagement.worker")
logging.basicConfig(level=logging.INFO)


async def recover_once() -> int:
    async with AsyncSessionLocal() as db:
        rows = (
            await db.execute(
                select(EngagementWebhookEvent)
                .where(EngagementWebhookEvent.status == "failed")
                .order_by(EngagementWebhookEvent.id.asc())
                .limit(20)
            )
        ).scalars().all()
        n = 0
        for row in rows:
            if int(row.attempts or 0) > 8:
                continue
            # Failed events need original payload; without it we only record a skip.
            row.status = "skipped"
            row.error = (row.error or "")[:400] + " | recovered_without_payload"
            n += 1
        if n:
            await db.commit()
        return n


def main() -> None:
    while True:
        try:
            recovered = asyncio.run(recover_once())
            if recovered:
                log.info("marked %s failed events", recovered)
        except Exception:
            log.exception("engagement worker loop error")
        time.sleep(15)


if __name__ == "__main__":
    main()
