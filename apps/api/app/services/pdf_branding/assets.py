"""Load job-directory assets (source PDFs, logo, optional templates)."""

from __future__ import annotations

import shutil
from pathlib import Path

from app.services.pdf_branding.config import BrandingConfig, default_logo_path

SOURCE_DIRNAME = "source"
OUTPUT_DIRNAME = "output"
PREVIEW_DIRNAME = "preview"
LOGO_NAME = "logo.png"


def ensure_job_dirs(job_dir: Path) -> dict[str, Path]:
    job_dir = Path(job_dir)
    paths = {
        "root": job_dir,
        "source": job_dir / SOURCE_DIRNAME,
        "output": job_dir / OUTPUT_DIRNAME,
        "preview": job_dir / PREVIEW_DIRNAME,
    }
    for p in paths.values():
        p.mkdir(parents=True, exist_ok=True)
    return paths


def list_source_pdfs(job_dir: Path) -> list[Path]:
    src = Path(job_dir) / SOURCE_DIRNAME
    if not src.is_dir():
        return []
    return sorted(p for p in src.iterdir() if p.suffix.lower() == ".pdf" and p.is_file())


def resolve_logo(job_dir: Path, cfg: BrandingConfig) -> Path | None:
    job_logo = Path(job_dir) / LOGO_NAME
    if job_logo.is_file():
        return job_logo
    if cfg.logo_path and Path(cfg.logo_path).is_file():
        return Path(cfg.logo_path)
    return default_logo_path()


def save_upload_bytes(dest: Path, data: bytes) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return dest


def copy_default_logo_into_job(job_dir: Path) -> Path | None:
    src = default_logo_path()
    if not src:
        return None
    dest = Path(job_dir) / LOGO_NAME
    if not dest.exists():
        shutil.copy2(src, dest)
    return dest
