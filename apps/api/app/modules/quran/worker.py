"""Quran background worker — coverage audits and queued jobs.

Run: python -m app.modules.quran.worker
"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.quran import QuranJob
from app.modules.quran import coverage as coverage_mod
from app.modules.quran.crypto import redact_text

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("quran.worker")


async def process_one() -> bool:
    async with AsyncSessionLocal() as db:
        job = (
            await db.execute(
                select(QuranJob)
                .where(QuranJob.status == "queued")
                .order_by(QuranJob.id)
                .limit(1)
            )
        ).scalar_one_or_none()
        if not job:
            return False
        job_id = job.id
        job_type = job.job_type
    try:
        if job_type == "coverage_audit":
            async with AsyncSessionLocal() as db:
                await coverage_mod.process_coverage_job(db, job_id)
        else:
            async with AsyncSessionLocal() as db:
                j = await db.get(QuranJob, job_id)
                if j:
                    j.status = "failed"
                    j.error_message = f"Unknown job type: {job_type}"
                    await db.commit()
    except Exception as exc:  # noqa: BLE001
        log.exception("Job %s failed: %s", job_id, redact_text(str(exc)))
        async with AsyncSessionLocal() as db:
            j = await db.get(QuranJob, job_id)
            if j:
                j.status = "failed"
                j.error_message = redact_text(str(exc))
                await db.commit()
    return True


async def loop(poll_seconds: float = 3.0) -> None:
    log.info("Quran worker started")
    while True:
        worked = await process_one()
        if not worked:
            await asyncio.sleep(poll_seconds)


if __name__ == "__main__":
    asyncio.run(loop())
