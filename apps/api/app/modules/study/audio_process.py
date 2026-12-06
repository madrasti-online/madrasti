"""Human audio processing for Run 01 — preserve natural speech.

Rules:
- Keep immutable raw master.
- Derived copy may only gently normalize and trim *unnecessary edge* silence.
- Do NOT cut internal pauses, alter speed/pitch, or strip grammatical endings cues.
- If ffmpeg/pydub unavailable, return pending status without inventing processed audio.
"""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any


def ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None


def process_human_recording(
    raw_path: Path,
    *,
    out_path: Path | None = None,
    edge_silence_sec: float = 0.35,
) -> dict[str, Any]:
    """Produce a derived file next to raw, or report blocker.

    Uses ffmpeg silenceremove only at start/end (two-pass edge trim pattern).
    """
    if not raw_path.is_file():
        return {"ok": False, "status": "missing_raw", "detail": str(raw_path)}
    if not ffmpeg_available():
        return {
            "ok": False,
            "status": "processing_pending",
            "detail": "ffmpeg not installed — raw preserved; install ffmpeg to enable edge-trim/normalize",
            "raw_path": str(raw_path),
        }

    dest = out_path or raw_path.with_name(raw_path.stem + ".processed" + raw_path.suffix)
    # Edge silence only: reverse → remove leading silence → reverse → remove leading (= trailing of original)
    # Then light loudnorm. No atempo/asetrate (no speed/pitch change).
    af = (
        f"silenceremove=start_periods=1:start_silence={edge_silence_sec}:start_threshold=-40dB,"
        f"areverse,"
        f"silenceremove=start_periods=1:start_silence={edge_silence_sec}:start_threshold=-40dB,"
        f"areverse,"
        f"loudnorm=I=-16:TP=-1.5:LRA=11"
    )
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(raw_path),
        "-af",
        af,
        str(dest),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except Exception as e:
        return {"ok": False, "status": "processing_failed", "detail": str(e), "raw_path": str(raw_path)}
    if proc.returncode != 0 or not dest.is_file():
        return {
            "ok": False,
            "status": "processing_failed",
            "detail": (proc.stderr or proc.stdout or "ffmpeg failed")[-500:],
            "raw_path": str(raw_path),
        }
    return {
        "ok": True,
        "status": "processed",
        "raw_path": str(raw_path),
        "processed_path": str(dest),
        "notes": [
            "edge_silence_trim_only",
            "loudnorm_applied",
            "no_speed_or_pitch_change",
            "internal_pauses_preserved_by_policy",
            "alignment_requires_human_verification",
        ],
    }
