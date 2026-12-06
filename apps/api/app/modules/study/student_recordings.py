"""Private storage for student read-and-record submissions (sent to the teacher, no automatic comparison).

Files live outside the public StaticFiles mount (apps/api/var/study_student_recordings/...)
and are only served through an authenticated route.
"""

from __future__ import annotations

import re
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile

_ROOT = Path(__file__).resolve().parents[3] / "var" / "study_student_recordings"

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


def root() -> Path:
    _ROOT.mkdir(parents=True, exist_ok=True)
    return _ROOT


def absolute_path(relpath: str) -> Path:
    base = root().resolve()
    path = (base / relpath).resolve()
    if not str(path).startswith(str(base)):
        raise HTTPException(status_code=400, detail="Invalid storage path")
    return path


async def save_student_recording(
    *, lesson_id: int, user_id: int, file: UploadFile
) -> tuple[str, str, int, str]:
    """Save an upload. Returns (relpath, mime, byte_size, original_filename)."""
    mime = (file.content_type or "audio/webm").split(";")[0].strip().lower()
    if mime not in ALLOWED_MIME:
        raise HTTPException(status_code=400, detail=f"Unsupported audio type: {mime}")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="تسجيل فارغ")
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=400, detail="Recording too large (max 25MB)")
    original = file.filename or "reading.webm"
    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", original)[:120]
    ext = _safe_ext(safe_name, mime)
    rel = f"{lesson_id}/{user_id}/{uuid4().hex}{ext}"
    dest = absolute_path(rel)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    return rel, mime, len(data), original
