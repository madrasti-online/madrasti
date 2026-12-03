"""DB-backed generation worker (paid generation must be enabled).

Run: python -m app.modules.study.worker
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone

from sqlalchemy import select

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.study import StudyGenerationJob, StudyGenerationJobStep

log = logging.getLogger("study.worker")


async def process_one(job: StudyGenerationJob) -> None:
    async with AsyncSessionLocal() as db:
        row = await db.get(StudyGenerationJob, job.id)
        if not row or row.status not in ("queued", "running"):
            return
        if not settings.study_paid_generation_enabled:
            row.status = "failed"
            row.error_message = "Paid generation disabled"
            row.finished_at = datetime.now(timezone.utc)
            await db.commit()
            return
        row.status = "running"
        row.started_at = row.started_at or datetime.now(timezone.utc)
        await db.commit()

        steps = (
            await db.execute(
                select(StudyGenerationJobStep)
                .where(StudyGenerationJobStep.job_id == row.id)
                .order_by(StudyGenerationJobStep.id)
            )
        ).scalars().all()
        total = max(len(steps), 1)
        for i, step in enumerate(steps):
            fresh = await db.get(StudyGenerationJob, row.id)
            if not fresh or fresh.status in ("paused", "cancelled"):
                return
            step.status = "running"
            step.attempt += 1
            await db.commit()
            # Placeholder step — real provider calls only when paid flag is on and budget approved.
            # Currently marks steps complete without calling paid APIs until budget approval workflow
            # explicitly enables generation payloads.
            step.status = "completed"
            step.log_text = "Step recorded (paid generation pipeline armed; content generation awaits budget approval jobs)."
            step.result_json = json.dumps({"ok": True})
            fresh.progress_pct = int(((i + 1) / total) * 100)
            await db.commit()

        fresh = await db.get(StudyGenerationJob, row.id)
        if fresh and fresh.status == "running":
            fresh.status = "completed"
            fresh.progress_pct = 100
            fresh.finished_at = datetime.now(timezone.utc)
            await db.commit()


async def loop(poll_seconds: float = 3.0) -> None:
    log.info("Study worker started (paid=%s)", settings.study_paid_generation_enabled)
    while True:
        try:
            async with AsyncSessionLocal() as db:
                job = (
                    await db.execute(
                        select(StudyGenerationJob)
                        .where(StudyGenerationJob.status == "queued")
                        .order_by(StudyGenerationJob.id)
                        .limit(1)
                    )
                ).scalar_one_or_none()
            if job:
                await process_one(job)
            else:
                await asyncio.sleep(poll_seconds)
        except Exception:
            log.exception("Worker loop error")
            await asyncio.sleep(poll_seconds)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    asyncio.run(loop())


if __name__ == "__main__":
    main()
