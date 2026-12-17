"""Worksheet branding background worker.

Run: python -m app.modules.worksheets.worker
"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.worksheets import WorksheetJob
from app.modules.worksheets import run_job

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("worksheets.worker")


async def process_one() -> bool:
    async with AsyncSessionLocal() as db:
        job = (
            await db.execute(
                select(WorksheetJob).where(WorksheetJob.status == "queued").order_by(WorksheetJob.id).limit(1)
            )
        ).scalar_one_or_none()
        if not job:
            return False
        job_id = job.id
    await run_job(job_id)
    return True


async def loop(poll_seconds: float = 3.0) -> None:
    log.info("Worksheet worker started")
    while True:
        worked = await process_one()
        if not worked:
            await asyncio.sleep(poll_seconds)


if __name__ == "__main__":
    asyncio.run(loop())
