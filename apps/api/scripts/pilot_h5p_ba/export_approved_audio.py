"""Export APPROVED human recordings (recorded by «محمود») for the pilot's audio slots.

Reads the existing human-recording library (study_audio_clips, provider='human', status='approved')
using the SAME group key the recorder queue uses, so a clip recorded once for «بَ» / «بِ» / «بُ»
(or the intro script) is reused here — nothing is recorded twice and nothing is synthesised.

Slots without an approved clip are simply omitted: the H5P package then shows NO playback control.

Run where the DB + clip files live, then rebuild the package:
  python apps/api/scripts/pilot_h5p_ba/export_approved_audio.py --out .tmp/h5p-pilot/audio
  python apps/api/scripts/pilot_h5p_ba/build_package.py --audio-manifest .tmp/h5p-pilot/audio/manifest.json
"""
from __future__ import annotations

import argparse
import asyncio
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
API_ROOT = HERE.parents[1]
sys.path.insert(0, str(API_ROOT))
sys.path.insert(0, str(HERE))

import spec as S  # noqa: E402


async def main(out: Path) -> int:
    import app.modules  # noqa: F401
    from sqlalchemy import select

    from app.db.session import AsyncSessionLocal
    from app.models.study import StudyAudioClip
    from app.modules.study.recorder_routes import PURPOSE_PREFIX, _group_key

    out.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, str] = {}
    async with AsyncSessionLocal() as db:
        for slot in S.AUDIO_SLOTS:
            purpose = f"{PURPOSE_PREFIX}{_group_key(slot['text'], slot['mode'])}"[:64]
            rows = (
                await db.execute(
                    select(StudyAudioClip).where(
                        StudyAudioClip.purpose == purpose,
                        StudyAudioClip.provider == "human",
                        StudyAudioClip.status == "approved",
                    )
                )
            ).scalars().all()
            if not rows:
                print(f"  {slot['slot']:10s} no approved human clip yet -> no audio control")
                continue
            clip = max(rows, key=lambda r: int(r.version or 1))
            src = Path(clip.file_path)
            if not src.is_file():
                print(f"  {slot['slot']:10s} approved clip #{clip.id} but file missing: {src}")
                continue
            dest = out / f"{slot['slot']}{src.suffix.lower()}"
            shutil.copyfile(src, dest)
            manifest[slot["slot"]] = str(dest)
            print(f"  {slot['slot']:10s} approved clip #{clip.id} -> {dest.name}")
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"manifest: {out / 'manifest.json'}  ({len(manifest)} approved slot(s))")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(API_ROOT.parents[1] / ".tmp" / "h5p-pilot" / "audio"))
    raise SystemExit(asyncio.run(main(Path(ap.parse_args().out))))
