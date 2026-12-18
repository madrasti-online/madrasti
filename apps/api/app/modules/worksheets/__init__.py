"""Admin Create Worksheets — batch rebrand, split, publish for student download."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import AsyncSessionLocal, get_db
from app.models import GlobalRole, User
from app.models.worksheets import WorksheetAsset, WorksheetJob
from app.modules.registry import ModuleSpec, register_module
from app.modules.worksheets import storage
from app.services.pdf_branding.assets import ensure_job_dirs, save_upload_bytes
from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.overlays import template_preview_html
from app.services.pdf_branding.pipeline import process_job_dir

log = logging.getLogger("worksheets")

MAX_PDF_BYTES = 120 * 1024 * 1024  # 120MB per file
MAX_FILES = 40


def _require_admin(user: User) -> None:
    if user.global_role != GlobalRole.platform_admin:
        raise HTTPException(status_code=403, detail="Platform admin only")


def _job_out(job: WorksheetJob, assets: list[WorksheetAsset] | None = None) -> dict:
    result = None
    if job.result_json:
        try:
            result = json.loads(job.result_json)
        except json.JSONDecodeError:
            result = None
    payload = None
    if job.payload_json:
        try:
            payload = json.loads(job.payload_json)
        except json.JSONDecodeError:
            payload = None
    data = {
        "id": job.id,
        "job_uid": job.job_uid,
        "status": job.status,
        "progress_pct": job.progress_pct,
        "progress_message": job.progress_message,
        "dry_run": bool(job.dry_run),
        "payload": payload,
        "result": result,
        "error_message": job.error_message,
        "created_at": job.created_at.isoformat() if job.created_at else None,
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }
    if assets is not None:
        data["assets"] = [_asset_out(a) for a in assets]
    return data


def _asset_out(a: WorksheetAsset) -> dict:
    return {
        "id": a.id,
        "job_id": a.job_id,
        "title": a.title,
        "title_en": a.title_en,
        "source_file": a.source_file,
        "page_index": a.page_index,
        "filename": a.filename,
        "status": a.status,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "published_at": a.published_at.isoformat() if a.published_at else None,
    }


class PublishBody(BaseModel):
    asset_ids: list[int] | None = None
    publish_all: bool = False


class CancelBody(BaseModel):
    reason: str | None = None


async def run_job(job_id: int) -> None:
    """Process a queued worksheet job (BackgroundTasks or worker)."""
    async with AsyncSessionLocal() as db:
        job = await db.get(WorksheetJob, job_id)
        if not job or job.status not in ("queued", "running"):
            return
        if job.status == "queued":
            job.status = "running"
            job.started_at = datetime.now(timezone.utc)
            job.progress_message = "Starting"
            await db.commit()

        payload = json.loads(job.payload_json or "{}")
        job_dir = Path(job.job_dir or "")
        cfg = BrandingConfig(
            header_height_pt=float(payload.get("header_height_pt") or 72),
            footer_height_pt=float(payload.get("footer_height_pt") or 48),
            use_deepseek=bool(payload.get("use_deepseek", True)),
            split_pages=bool(payload.get("split_pages", True)),
            show_stars=bool(payload.get("show_stars", True)),
            show_star_dots=bool(payload.get("show_star_dots", True)),
            dry_run_pages=int(payload.get("dry_run_pages") or 8),
            use_frame_template=bool(payload.get("use_frame_template", True)),
        )
        dry_run = bool(job.dry_run)
        last_pct = {"v": 0}

        async def bump_progress(info: dict) -> None:
            done = int(info.get("pages_done") or 0)
            total = max(int(info.get("pages_total_estimate") or 1), 1)
            pct = min(99, int(100 * done / total))
            if pct < last_pct["v"] and info.get("phase") != "completed":
                return
            last_pct["v"] = pct
            title = info.get("title") or info.get("source") or info.get("phase") or ""
            async with AsyncSessionLocal() as pdb:
                j = await pdb.get(WorksheetJob, job_id)
                if not j or j.status == "cancelled":
                    return
                j.progress_pct = pct
                j.progress_message = str(title)[:200]
                await pdb.commit()

        def on_progress(info: dict) -> None:
            log.info("job %s progress: %s", job_id, info.get("phase") or info)
            try:
                loop = asyncio.get_running_loop()
                loop.create_task(bump_progress(info))
            except RuntimeError:
                pass

        try:
            result = await process_job_dir(job_dir, cfg, dry_run=dry_run, progress=on_progress)
            # Refresh job
            job = await db.get(WorksheetJob, job_id)
            if not job:
                return
            if job.status == "cancelled":
                return

            # Persist assets (full runs only; dry-run keeps preview files without publishing)
            if not dry_run:
                for item in result.get("outputs") or []:
                    abs_path = Path(item["path"])
                    rel = storage.rel_from_absolute(abs_path)
                    db.add(
                        WorksheetAsset(
                            job_id=job.id,
                            title=item.get("title") or item.get("filename") or "Worksheet",
                            title_en=None,
                            source_file=item.get("source_file"),
                            page_index=int(item.get("page_index") or 0),
                            filename=item.get("filename") or abs_path.name,
                            rel_path=rel,
                            status="draft",
                        )
                    )

            job.status = "completed"
            job.progress_pct = 100
            job.progress_message = f"Done — {result.get('pages_processed', 0)} pages"
            job.result_json = json.dumps(result, ensure_ascii=False)
            job.finished_at = datetime.now(timezone.utc)
            await db.commit()
        except Exception as exc:  # noqa: BLE001
            log.exception("Worksheet job %s failed", job_id)
            job = await db.get(WorksheetJob, job_id)
            if job:
                job.status = "failed"
                job.error_message = str(exc)[:2000]
                job.finished_at = datetime.now(timezone.utc)
                await db.commit()


def register(router: APIRouter) -> None:
    @router.get("/template-preview")
    async def template_preview(user: User = Depends(get_current_user)) -> HTMLResponse:
        _require_admin(user)
        return HTMLResponse(template_preview_html())

    @router.get("/jobs")
    async def list_jobs(
        limit: int = 30,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        rows = (
            await db.execute(select(WorksheetJob).order_by(desc(WorksheetJob.id)).limit(min(limit, 100)))
        ).scalars().all()
        return {"items": [_job_out(j) for j in rows]}

    @router.post("/jobs")
    async def create_job(
        background: BackgroundTasks,
        files: list[UploadFile] = File(...),
        logo: UploadFile | None = File(None),
        use_deepseek: bool = Form(True),
        split_pages: bool = Form(True),
        dry_run: bool = Form(False),
        dry_run_pages: int = Form(8),
        header_height_pt: float = Form(72),
        footer_height_pt: float = Form(48),
        show_stars: bool = Form(True),
        show_star_dots: bool = Form(True),
        use_frame_template: bool = Form(True),
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        if not files:
            raise HTTPException(status_code=400, detail="Upload at least one PDF")
        if len(files) > MAX_FILES:
            raise HTTPException(status_code=400, detail=f"Max {MAX_FILES} PDFs per batch")

        job_uid = storage.new_job_uid()
        job_dir = storage.job_dir_for(job_uid)
        paths = ensure_job_dirs(job_dir)

        saved = 0
        for f in files:
            name = (f.filename or "pack.pdf").replace("\\", "/").split("/")[-1]
            if not name.lower().endswith(".pdf"):
                raise HTTPException(status_code=400, detail=f"Only PDF allowed: {name}")
            data = await f.read()
            if not data:
                continue
            if len(data) > MAX_PDF_BYTES:
                raise HTTPException(status_code=400, detail=f"PDF too large: {name}")
            save_upload_bytes(paths["source"] / name, data)
            saved += 1
        if saved == 0:
            raise HTTPException(status_code=400, detail="No PDF data received")

        if logo and logo.filename:
            logo_bytes = await logo.read()
            if logo_bytes:
                ext = Path(logo.filename).suffix.lower() or ".png"
                if ext not in (".png", ".jpg", ".jpeg", ".webp"):
                    raise HTTPException(status_code=400, detail="Logo must be PNG/JPEG/WebP")
                save_upload_bytes(job_dir / "logo.png", logo_bytes)

        payload = {
            "use_deepseek": use_deepseek,
            "split_pages": split_pages,
            "dry_run_pages": max(1, min(dry_run_pages, 30)),
            "header_height_pt": header_height_pt,
            "footer_height_pt": footer_height_pt,
            "show_stars": show_stars,
            "show_star_dots": show_star_dots,
            "use_frame_template": use_frame_template,
            "file_count": saved,
        }
        job = WorksheetJob(
            job_uid=job_uid,
            status="queued",
            progress_pct=0,
            progress_message="Queued",
            dry_run=1 if dry_run else 0,
            payload_json=json.dumps(payload),
            job_dir=str(job_dir),
            created_by_user_id=user.id,
        )
        db.add(job)
        await db.commit()
        await db.refresh(job)

        background.add_task(run_job, job.id)
        return _job_out(job)

    @router.get("/jobs/{job_id}")
    async def get_job(
        job_id: int,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        job = await db.get(WorksheetJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        assets = (
            await db.execute(select(WorksheetAsset).where(WorksheetAsset.job_id == job_id).order_by(WorksheetAsset.id))
        ).scalars().all()
        return _job_out(job, list(assets))

    @router.post("/jobs/{job_id}/cancel")
    async def cancel_job(
        job_id: int,
        body: CancelBody | None = None,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        job = await db.get(WorksheetJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        if job.status in ("completed", "failed", "cancelled"):
            return _job_out(job)
        job.status = "cancelled"
        job.progress_message = (body.reason if body else None) or "Cancelled"
        job.finished_at = datetime.now(timezone.utc)
        await db.commit()
        return _job_out(job)

    @router.get("/jobs/{job_id}/download")
    async def download_job_zip(
        job_id: int,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        _require_admin(user)
        job = await db.get(WorksheetJob, job_id)
        if not job or not job.job_dir:
            raise HTTPException(status_code=404, detail="Job not found")
        root = Path(job.job_dir)
        candidates = [
            root / "preview" / "preview.zip",
            root / "output" / "worksheets.zip",
        ]
        for z in candidates:
            if z.is_file():
                return FileResponse(z, filename=z.name, media_type="application/zip")
        raise HTTPException(status_code=404, detail="Zip not ready")

    @router.post("/jobs/{job_id}/publish")
    async def publish_job_assets(
        job_id: int,
        body: PublishBody,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        job = await db.get(WorksheetJob, job_id)
        if not job:
            raise HTTPException(status_code=404, detail="Job not found")
        q = select(WorksheetAsset).where(WorksheetAsset.job_id == job_id)
        rows = (await db.execute(q)).scalars().all()
        if body.asset_ids:
            wanted = set(body.asset_ids)
            rows = [r for r in rows if r.id in wanted]
        elif not body.publish_all:
            raise HTTPException(status_code=400, detail="Set publish_all or asset_ids")
        now = datetime.now(timezone.utc)
        for r in rows:
            r.status = "published"
            r.published_at = now
        await db.commit()
        return {"published": len(rows)}

    @router.get("/library")
    async def admin_library(
        status: str | None = None,
        limit: int = 100,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        _require_admin(user)
        q = select(WorksheetAsset).order_by(desc(WorksheetAsset.id)).limit(min(limit, 500))
        if status:
            q = q.where(WorksheetAsset.status == status)
        rows = (await db.execute(q)).scalars().all()
        return {"items": [_asset_out(r) for r in rows]}

    @router.get("/assets/{asset_id}/download")
    async def download_asset(
        asset_id: int,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ):
        asset = await db.get(WorksheetAsset, asset_id)
        if not asset:
            raise HTTPException(status_code=404, detail="Asset not found")
        is_admin = user.global_role == GlobalRole.platform_admin
        if not is_admin and asset.status != "published":
            raise HTTPException(status_code=403, detail="Not published")
        path = storage.absolute_path(asset.rel_path)
        if not path.is_file():
            raise HTTPException(status_code=404, detail="File missing")
        return FileResponse(path, filename=asset.filename, media_type="application/pdf")

    @router.get("/available")
    async def student_available(
        limit: int = 100,
        user: User = Depends(get_current_user),
        db: AsyncSession = Depends(get_db),
    ) -> dict:
        """Published worksheets for signed-in students (and other roles)."""
        rows = (
            await db.execute(
                select(WorksheetAsset)
                .where(WorksheetAsset.status == "published")
                .order_by(desc(WorksheetAsset.published_at), desc(WorksheetAsset.id))
                .limit(min(limit, 300))
            )
        ).scalars().all()
        return {"items": [_asset_out(r) for r in rows]}


register_module(
    ModuleSpec(
        code="worksheets",
        name="Worksheets",
        description="Batch rebrand and publish printable Arabic worksheets",
        default_enabled=True,
        register=register,
    )
)
