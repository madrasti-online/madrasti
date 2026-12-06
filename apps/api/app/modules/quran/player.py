"""Shared Quran player payload: local text/words + live verified reciter timing."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranReciter, QuranWord
from app.modules.quran import library as library_mod
from app.modules.quran import qf_client
from app.modules.quran import settings_service as qsettings


async def play_chapter(
    db: AsyncSession,
    *,
    chapter_number: int,
    reciter_db_id: int | None = None,
) -> dict[str, Any]:
    """Build a player payload for one Surah with optional word-level sync."""
    cfg = await qsettings.get_config(db)
    chapter = await library_mod.get_chapter(db, chapter_number)
    if not chapter:
        raise RuntimeError(f"Chapter {chapter_number} not in local library — run Content Sync first")

    reciter = await _resolve_reciter(db, reciter_db_id)
    audio: dict[str, Any] | None = None
    timestamps: list[dict[str, Any]] = []
    sync_ready = False

    if reciter:
        provider_id = int(reciter.provider_reciter_id)
        status, data = await qf_client.request(
            db,
            "GET",
            f"/chapter_recitations/{provider_id}/{chapter_number}",
            params={"segments": "true"},
            timeout=60.0,
        )
        audio_file = data.get("audio_file") if isinstance(data, dict) else None
        if isinstance(audio_file, dict):
            audio = {
                "audio_url": audio_file.get("audio_url"),
                "http_status": status,
            }
            raw_ts = audio_file.get("timestamps") or []
            if isinstance(raw_ts, list):
                for ts in raw_ts:
                    if not isinstance(ts, dict):
                        continue
                    segs = ts.get("segments") or []
                    timestamps.append(
                        {
                            "verse_number": ts.get("verse_number") or ts.get("ayah_number"),
                            "verse_key": ts.get("verse_key"),
                            "timestamp_from": ts.get("timestamp_from"),
                            "timestamp_to": ts.get("timestamp_to"),
                            "segments": segs if isinstance(segs, list) else [],
                        }
                    )
            sync_ready = bool(
                reciter.enabled_sync_memorisation
                and timestamps
                and any(t.get("segments") for t in timestamps)
            )

    # Attach local words per verse for highlighting
    verses_out: list[dict[str, Any]] = []
    for v in chapter.get("verses") or []:
        verse_key = str(v.get("verse_key") or "")
        words = (
            await db.execute(
                select(QuranWord)
                .where(
                    QuranWord.environment == cfg["environment"],
                    QuranWord.verse_key == verse_key,
                )
                .order_by(QuranWord.position)
            )
        ).scalars().all()
        word_payload = []
        for w in words:
            ctype = (w.char_type_name or "word").lower()
            # Skip end markers / pauses when present; keep plain word rows.
            if ctype in ("end", "rub_el_hizb", "sajdah"):
                continue
            word_payload.append(
                {
                    "position": w.position,
                    "text_uthmani": w.text_uthmani,
                    "char_type_name": w.char_type_name,
                }
            )
        verses_out.append({**v, "words": word_payload})

    return {
        "chapter": {k: chapter[k] for k in chapter if k != "verses"},
        "verses": verses_out,
        "reciter": (
            {
                "id": reciter.id,
                "provider_reciter_id": reciter.provider_reciter_id,
                "name_en": reciter.name_en,
                "name_ar": reciter.name_ar,
                "enabled_listening": reciter.enabled_listening,
                "enabled_sync_memorisation": reciter.enabled_sync_memorisation,
            }
            if reciter
            else None
        ),
        "audio": audio,
        "timestamps": timestamps,
        "word_sync_ready": sync_ready,
        "mode": "sync_memorisation" if sync_ready else ("listening" if audio else "text_only"),
    }


async def _resolve_reciter(db: AsyncSession, reciter_db_id: int | None) -> QuranReciter | None:
    if reciter_db_id:
        row = await db.get(QuranReciter, reciter_db_id)
        if not row:
            raise RuntimeError("Reciter not found")
        # Admin library preview may pass any discovered reciter; auto-enable listening.
        if not row.enabled_listening and not row.enabled_sync_memorisation:
            row.enabled_listening = True
            await db.commit()
        return row

    # Default: preferred sync-enabled, else listening-enabled, else first priority candidate.
    rows = (
        await db.execute(
            select(QuranReciter).order_by(
                QuranReciter.is_default.desc(),
                QuranReciter.enabled_sync_memorisation.desc(),
                QuranReciter.enabled_listening.desc(),
                QuranReciter.priority_candidate.desc(),
                QuranReciter.name_en,
            )
        )
    ).scalars().all()
    for r in rows:
        if r.enabled_sync_memorisation or r.enabled_listening:
            return r
    for r in rows:
        if r.priority_candidate and not r.beta:
            r.enabled_listening = True
            await db.commit()
            return r
    if rows:
        rows[0].enabled_listening = True
        await db.commit()
        return rows[0]
    return None
