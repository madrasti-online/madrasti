"""Private worksheet job storage — never mounted as StaticFiles."""

from __future__ import annotations

from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException

_PRIVATE_ROOT = Path(__file__).resolve().parents[3] / "var" / "worksheet_jobs"


def private_root() -> Path:
    _PRIVATE_ROOT.mkdir(parents=True, exist_ok=True)
    return _PRIVATE_ROOT


def job_dir_for(job_uid: str) -> Path:
    path = private_root() / job_uid
    path.mkdir(parents=True, exist_ok=True)
    return path


def absolute_path(relpath: str) -> Path:
    root = private_root().resolve()
    path = (root / relpath).resolve()
    if not str(path).startswith(str(root)):
        raise HTTPException(status_code=400, detail="Invalid storage path")
    return path


def rel_from_absolute(path: Path) -> str:
    root = private_root().resolve()
    resolved = path.resolve()
    return str(resolved.relative_to(root)).replace("\\", "/")


def new_job_uid() -> str:
    return uuid4().hex
