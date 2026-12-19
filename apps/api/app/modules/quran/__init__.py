"""Quran Learning module — settings, diagnostics, library sync, player."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import AsyncSessionLocal, get_db
from app.models import User
from app.models.quran import QuranDiagnosticRun, QuranJob, QuranReciter
from app.modules.quran.access import require_platform_admin
from app.modules.quran import coverage as coverage_mod
from app.modules.quran import diagnostics as diagnostics_mod
from app.modules.quran import library as library_mod
from app.modules.quran import player as player_mod
from app.modules.quran import parent_surfaces as parent_surfaces_mod
from app.modules.quran import personal as personal_mod
from app.modules.quran import recitations as recitations_mod
from app.modules.quran import school_surfaces as school_surfaces_mod
from app.modules.quran import sessions as sessions_mod
from app.modules.quran import settings_service as qsettings
from app.modules.quran import sync as sync_mod
from app.modules.quran.translations import register_translation_routes
from app.modules.quran.crypto import credentials_key_configured, redact_text
from app.modules.registry import ModuleSpec, register_module
from app.models.quran import (
    QuranAssessment,
    QuranAssignment,
    QuranAyahMastery,
    QuranMemorisationSession,
    QuranPersonalSession,
    QuranProgramme,
    QuranRecording,
)

log = logging.getLogger("quran")


class SettingsUpdateIn(BaseModel):
    enabled: bool | None = None
    environment: str | None = None
    client_id: str | None = None
    client_secret: str | None = None
    schools_enabled: bool | None = None
    default_reciter_id: str | None = None


class ReciterFlagsIn(BaseModel):
    enabled_listening: bool | None = None
    enabled_sync_memorisation: bool | None = None
    is_default: bool | None = None


class CoverageAuditIn(BaseModel):
    priority_only: bool = True
    reciter_ids: list[int] = Field(default_factory=list)


async def _run_coverage_job(job_id: int) -> None:
    try:
        async with AsyncSessionLocal() as db:
            await coverage_mod.process_coverage_job(db, job_id)
    except Exception as exc:  # noqa: BLE001
        log.exception("Coverage job %s failed: %s", job_id, redact_text(str(exc)))
        async with AsyncSessionLocal() as db:
            job = await db.get(QuranJob, job_id)
            if job:
                job.status = "failed"
                job.error_message = redact_text(str(exc))
                await db.commit()


def register(router: APIRouter) -> None:
    register_translation_routes(router)
    school_surfaces_mod.register_school_routes(router)
    sessions_mod.register_session_routes(router)
    personal_mod.register_personal_routes(router)
    recitations_mod.register_recitation_routes(router)
    parent_surfaces_mod.register_parent_routes(router)

    @router.get("/status")
    async def status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        cfg = await qsettings.public_admin_settings(db)
        latest = await diagnostics_mod.latest_run(db)
        reciter_count = await db.scalar(select(func.count()).select_from(QuranReciter)) or 0
        sync = await sync_mod.sync_status(db)
        lib = await library_mod.library_stats(db)
        return {
            "phase": 2,
            "credentials_key_configured": credentials_key_configured(),
            "settings": cfg,
            "latest_diagnostics": latest,
            "reciter_count": reciter_count,
            "sync": sync,
            "library": lib,
        }

    @router.get("/admin/settings")
    async def get_settings(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        return await qsettings.public_admin_settings(db)

    @router.put("/admin/settings")
    async def put_settings(
        body: SettingsUpdateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            return await qsettings.update_settings(db, body.model_dump(exclude_unset=True))
        except (RuntimeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.post("/admin/test-connection")
    async def test_connection(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            return await diagnostics_mod.run_diagnostics(db, user_id=user.id, connection_only=True)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.post("/admin/diagnostics")
    async def run_diagnostics(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            return await diagnostics_mod.run_diagnostics(db, user_id=user.id, connection_only=False)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.get("/admin/diagnostics/latest")
    async def diagnostics_latest(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        latest = await diagnostics_mod.latest_run(db)
        return {"run": latest}

    @router.post("/admin/sync")
    async def sync_content(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            return await sync_mod.run_bootstrap_sync(db, user_id=user.id)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.get("/admin/sync/status")
    async def get_sync_status(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        return await sync_mod.sync_status(db)

    @router.get("/admin/library/stats")
    async def library_stats(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        return await library_mod.library_stats(db)

    @router.get("/admin/library/chapters")
    async def library_chapters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        chapters = await library_mod.list_chapters(db)
        return {"chapters": chapters, "count": len(chapters)}

    @router.get("/admin/library/chapters/{chapter_number}")
    async def library_chapter(
        chapter_number: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        chapter = await library_mod.get_chapter(db, chapter_number)
        if not chapter:
            raise HTTPException(status_code=404, detail="Chapter not in local library — run Sync Content")
        return {"chapter": chapter}

    @router.get("/admin/library/verses/{verse_key}")
    async def library_verse(
        verse_key: str,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        verse = await library_mod.get_verse_with_words(db, verse_key)
        if not verse:
            raise HTTPException(status_code=404, detail="Verse not in local library")
        return {"verse": verse}

    @router.get("/admin/player/chapter/{chapter_number}")
    async def player_chapter(
        chapter_number: int,
        reciter_id: int | None = Query(default=None),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            return await player_mod.play_chapter(db, chapter_number=chapter_number, reciter_db_id=reciter_id)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.post("/admin/reciters/discover")
    async def discover_reciters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            rows = await coverage_mod.discover_reciters(db)
            return {"reciters": rows, "count": len(rows)}
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.get("/admin/reciters")
    async def list_reciters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        rows = await coverage_mod.list_reciters_with_coverage(db)
        return {"reciters": rows}

    @router.patch("/admin/reciters/{reciter_id}")
    async def patch_reciter(
        reciter_id: int,
        body: ReciterFlagsIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        try:
            row = await coverage_mod.set_reciter_flags(
                db,
                reciter_id,
                enabled_listening=body.enabled_listening,
                enabled_sync_memorisation=body.enabled_sync_memorisation,
                is_default=body.is_default,
            )
            return {"reciter": row}
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=redact_text(str(exc))) from exc

    @router.post("/admin/coverage-audit")
    async def start_coverage_audit(
        body: CoverageAuditIn,
        background: BackgroundTasks,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        # Cancel/pause any running audit first? allow parallel=false
        running = (
            await db.execute(
                select(QuranJob).where(
                    QuranJob.job_type == "coverage_audit",
                    QuranJob.status.in_(("queued", "running")),
                )
            )
        ).scalars().first()
        if running:
            raise HTTPException(status_code=409, detail=f"Coverage audit already {running.status} (job {running.id})")
        job = await coverage_mod.enqueue_coverage_audit(
            db,
            user_id=user.id,
            reciter_db_ids=body.reciter_ids or None,
            priority_only=body.priority_only,
        )
        background.add_task(_run_coverage_job, job.id)
        return {"job": _job_out(job)}

    @router.get("/admin/jobs/{job_id}")
    async def get_job(
        job_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        job = await db.get(QuranJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        return {"job": _job_out(job)}

    @router.post("/admin/jobs/{job_id}/pause")
    async def pause_job(
        job_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        job = await db.get(QuranJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if job.status == "running":
            job.status = "paused"
            await db.commit()
        return {"job": _job_out(job)}

    @router.post("/admin/jobs/{job_id}/resume")
    async def resume_job(
        job_id: int,
        background: BackgroundTasks,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        job = await db.get(QuranJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if job.status not in ("paused", "failed"):
            raise HTTPException(status_code=400, detail=f"Cannot resume job in status {job.status}")
        job.status = "queued"
        job.error_message = None
        await db.commit()
        background.add_task(_run_coverage_job, job.id)
        return {"job": _job_out(job)}

    @router.post("/admin/jobs/{job_id}/cancel")
    async def cancel_job(
        job_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        job = await db.get(QuranJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        job.status = "cancelled"
        await db.commit()
        return {"job": _job_out(job)}

    @router.get("/admin/overview")
    async def overview(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        cfg = await qsettings.public_admin_settings(db)
        latest = await diagnostics_mod.latest_run(db)
        sync = await sync_mod.sync_status(db)
        reciters = await coverage_mod.list_reciters_with_coverage(db)
        enabled_sync = sum(1 for r in reciters if r.get("enabled_sync_memorisation"))
        enabled_listen = sum(1 for r in reciters if r.get("enabled_listening"))
        diag_runs = await db.scalar(select(func.count()).select_from(QuranDiagnosticRun)) or 0
        assignments = await db.scalar(select(func.count()).select_from(QuranAssignment)) or 0
        published = await db.scalar(
            select(func.count())
            .select_from(QuranAssignment)
            .where(QuranAssignment.status == "Published")
        ) or 0
        schools_with = await db.scalar(
            select(func.count(func.distinct(QuranAssignment.organisation_id)))
        ) or 0
        return {
            "integration_status": cfg.get("integration_status"),
            "enabled": cfg.get("enabled"),
            "schools_enabled": cfg.get("schools_enabled"),
            "environment": cfg.get("environment"),
            "last_connection_at": cfg.get("last_connection_at"),
            "last_sync_at": cfg.get("last_sync_at"),
            "next_sync_at": sync.get("next_scheduled_at") or cfg.get("next_sync_at"),
            "credentials_key_configured": cfg.get("credentials_key_configured"),
            "client_secret_configured": cfg.get("client_secret_configured"),
            "diagnostics_runs": diag_runs,
            "latest_diagnostics_ok": bool(latest and latest.get("overall_ok")),
            "reciters_discovered": len(reciters),
            "reciters_enabled_listening": enabled_listen,
            "reciters_enabled_sync_memorisation": enabled_sync,
            "library": await library_mod.library_stats(db),
            "active_schools": int(schools_with),
            "active_students": int(
                await db.scalar(
                    select(func.count(func.distinct(QuranMemorisationSession.student_id)))
                )
                or 0
            ),
            "assignments": int(assignments),
            "published_assignments": int(published),
            "submitted_recordings": int(
                await db.scalar(
                    select(func.count())
                    .select_from(QuranRecording)
                    .where(QuranRecording.status == "submitted")
                )
                or 0
            ),
            "pending_assessments": int(
                await db.scalar(
                    select(func.count())
                    .select_from(QuranAssessment)
                    .where(QuranAssessment.status == "pending")
                )
                or 0
            ),
            "memorisation_sessions": int(
                await db.scalar(select(func.count()).select_from(QuranMemorisationSession)) or 0
            ),
            "personal_programmes": int(
                await db.scalar(select(func.count()).select_from(QuranProgramme)) or 0
            ),
            "personal_sessions": int(
                await db.scalar(select(func.count()).select_from(QuranPersonalSession)) or 0
            ),
            "ayah_mastery_cards": int(
                await db.scalar(select(func.count()).select_from(QuranAyahMastery)) or 0
            ),
            "overdue_revision_cards": int(
                await db.scalar(
                    select(func.count())
                    .select_from(QuranAyahMastery)
                    .where(
                        QuranAyahMastery.due_at.is_not(None),
                        QuranAyahMastery.due_at <= func.utc_timestamp(),
                    )
                )
                or 0
            ),
            "note": "Phase 6: parent surfaces, monitoring, mobile WebView hooks",
        }

    @router.get("/admin/monitoring")
    async def monitoring(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        require_platform_admin(user)
        cfg = await qsettings.public_admin_settings(db)
        latest = await diagnostics_mod.latest_run(db)
        sync = await sync_mod.sync_status(db)
        jobs = (
            await db.execute(select(QuranJob).order_by(QuranJob.id.desc()).limit(20))
        ).scalars().all()
        failed_jobs = [j for j in jobs if j.status == "failed"]
        reciters = await coverage_mod.list_reciters_with_coverage(db)
        incomplete_timing = [
            {
                "id": r.get("id"),
                "name_en": r.get("name_en"),
                "timing_coverage_pct": (r.get("coverage") or {}).get("timing_coverage_pct"),
                "word_timing_complete_all_114": (r.get("coverage") or {}).get(
                    "word_timing_complete_all_114"
                ),
                "enabled_listening": r.get("enabled_listening"),
                "enabled_sync_memorisation": r.get("enabled_sync_memorisation"),
            }
            for r in reciters
            if r.get("enabled_listening")
            and not (r.get("coverage") or {}).get("word_timing_complete_all_114")
        ]
        from datetime import datetime, timedelta, timezone

        pending_rows = (
            await db.execute(
                select(QuranAssessment).where(QuranAssessment.status == "pending").limit(500)
            )
        ).scalars().all()
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)

        def _aware(dt: datetime | None) -> datetime | None:
            if not dt:
                return None
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)

        pending_aging = sum(1 for a in pending_rows if (d := _aware(a.created_at)) and d <= cutoff)
        overdue_revision = int(
            await db.scalar(
                select(func.count())
                .select_from(QuranAyahMastery)
                .where(
                    QuranAyahMastery.due_at.is_not(None),
                    QuranAyahMastery.due_at <= func.utc_timestamp(),
                )
            )
            or 0
        )
        return {
            "api_health": cfg.get("integration_status"),
            "enabled": cfg.get("enabled"),
            "schools_enabled": cfg.get("schools_enabled"),
            "last_error": cfg.get("last_error"),
            "last_connection_at": cfg.get("last_connection_at"),
            "sync": sync,
            "latest_diagnostics": latest,
            "jobs": [_job_out(j) for j in jobs],
            "failed_jobs": [_job_out(j) for j in failed_jobs],
            "metrics": {
                "pending_assessments": len(pending_rows),
                "pending_assessments_aging_24h": pending_aging,
                "overdue_revision_cards": overdue_revision,
                "submitted_recordings": int(
                    await db.scalar(
                        select(func.count())
                        .select_from(QuranRecording)
                        .where(QuranRecording.status == "submitted")
                    )
                    or 0
                ),
                "reciters_listening_incomplete_timing": len(incomplete_timing),
                "reciters_sync_enabled": sum(
                    1 for r in reciters if r.get("enabled_sync_memorisation")
                ),
            },
            "listening_incomplete_timing": incomplete_timing[:20],
        }


def _job_out(job: QuranJob) -> dict[str, Any]:
    result = None
    if job.result_json:
        try:
            import json

            result = json.loads(job.result_json)
        except Exception:
            result = None
    return {
        "id": job.id,
        "job_type": job.job_type,
        "status": job.status,
        "progress_pct": job.progress_pct,
        "progress_message": job.progress_message,
        "error_message": job.error_message,
        "result": result,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


register_module(
    ModuleSpec(
        code="quran",
        name="Quran Learning",
        description="Quran Foundation integration, library, memorisation",
        default_enabled=True,
        register=register,
    )
)
