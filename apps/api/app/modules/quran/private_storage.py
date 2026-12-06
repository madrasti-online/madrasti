"""Private Quran recording storage — never mounted as StaticFiles."""

from __future__ import annotations

import re
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile

# Outside public StaticFiles mount (apps/api/uploads) — auth-gated only
# apps/api/var/quran_recordings/...
_PRIVATE_ROOT = Path(__file__).resolve().parents[3] / "var" / "quran_recordings"

ALLOWED_MIME = {
    "audio/webm",
    "audio/ogg",
    "audio/mpeg",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/x-caf",
    "audio/wav",
    "audio/x-wav",
    "video/webm",  # MediaRecorder often labels webm this way
}
MAX_BYTES = 25 * 1024 * 1024
MAX_DURATION_MS = 15 * 60 * 1000  # 15 minutes


def private_root() -> Path:
    _PRIVATE_ROOT.mkdir(parents=True, exist_ok=True)
    return _PRIVATE_ROOT


def absolute_path(relpath: str) -> Path:
    root = private_root().resolve()
    path = (root / relpath).resolve()
    if not str(path).startswith(str(root)):
        raise HTTPException(status_code=400, detail="Invalid storage path")
    return path


def _safe_ext(filename: str | None, mime: str) -> str:
    name = (filename or "").lower()
    for ext in (".webm", ".ogg", ".mp3", ".m4a", ".wav"):
        if name.endswith(ext):
            return ext
    if "ogg" in mime:
        return ".ogg"
    if "mpeg" in mime or "mp3" in mime:
        return ".mp3"
    if "mp4" in mime or "m4a" in mime:
        return ".m4a"
    if "wav" in mime:
        return ".wav"
    return ".webm"


async def save_recording_upload(
    *,
    organisation_id: int,
    assignment_id: int,
    student_id: int,
    file: UploadFile,
    duration_ms: int | None = None,
) -> tuple[str, str, int, str]:
    """Save upload under private tree. Returns (relpath, mime, byte_size, original_filename)."""
    mime = (file.content_type or "audio/webm").split(";")[0].strip().lower()
    if mime not in ALLOWED_MIME:
        raise HTTPException(status_code=400, detail=f"Unsupported audio type: {mime}")
    if duration_ms is not None and (duration_ms < 0 or duration_ms > MAX_DURATION_MS):
        raise HTTPException(status_code=400, detail="Recording duration out of allowed range")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty recording")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="Recording too large (max 25MB)")

    original = file.filename or "recording.webm"
    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", original)[:120]
    ext = _safe_ext(safe_name, mime)
    rel = f"{organisation_id}/{assignment_id}/{student_id}/{uuid4().hex}{ext}"
    dest = absolute_path(rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return rel, mime, len(data), original
