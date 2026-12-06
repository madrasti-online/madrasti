"""Content Sync: bootstrap / incremental sync + quran_core:1 materialisation."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranChapter, QuranJob, QuranSyncState, QuranVerse, QuranWord
from app.modules.quran import qf_client
from app.modules.quran import settings_service as qsettings
from app.modules.quran.crypto import redact_text

DEFAULT_FILTER = "quran_core:1"
BATCH = 500


async def _get_or_create_state(db: AsyncSession, environment: str, resources_filter: str) -> QuranSyncState:
    row = (
        await db.execute(
            select(QuranSyncState).where(
                QuranSyncState.environment == environment,
                QuranSyncState.resources_filter == resources_filter,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = QuranSyncState(environment=environment, resources_filter=resources_filter)
        db.add(row)
        await db.flush()
    return row


def _abs_content_url(environment: str, path: str) -> str:
    hosts = qf_client.hosts_for(environment)
    if path.startswith("http://") or path.startswith("https://"):
        return path
    if path.startswith("/api/v4/"):
        return hosts["content_prefix"] + path
    if path.startswith("/content/"):
        return hosts["gateway"] + path
    return hosts["content_base"].rstrip("/") + "/" + path.lstrip("/")


def _record_type(rec: dict[str, Any]) -> str:
    return str(rec.get("record_type") or "").strip().lower()


def _chapter_row(env: str, rec: dict[str, Any]) -> dict[str, Any]:
    provider_id = int(rec.get("id") or rec.get("chapter_number") or 0)
    chapter_number = int(rec.get("chapter_number") or provider_id)
    translated = rec.get("translated_name") if isinstance(rec.get("translated_name"), dict) else {}
    return {
        "environment": env,
        "provider_id": provider_id,
        "chapter_number": chapter_number,
        "name_arabic": str(rec.get("name_arabic") or ""),
        "name_simple": str(rec.get("name_simple") or translated.get("name") or ""),
        "name_complex": str(rec.get("name_complex") or "") or None,
        "revelation_place": str(rec.get("revelation_place") or "") or None,
        "verses_count": int(rec.get("verses_count") or 0),
        "bismillah_pre": bool(rec.get("bismillah_pre", True)),
        "meta_json": json.dumps(
            {k: rec.get(k) for k in ("pages", "revelation_order") if k in rec},
            ensure_ascii=False,
        ),
    }


def _verse_row(env: str, rec: dict[str, Any]) -> dict[str, Any]:
    provider_id = int(rec["id"])
    verse_key = str(rec.get("verse_key") or "")
    chapter_number = int(rec.get("chapter_id") or rec.get("chapter_number") or (verse_key.split(":")[0] if ":" in verse_key else 0))
    verse_number = int(rec.get("verse_number") or (verse_key.split(":")[1] if ":" in verse_key else 0))
    return {
        "environment": env,
        "provider_id": provider_id,
        "chapter_number": chapter_number,
        "verse_number": verse_number,
        "verse_index": int(rec["verse_index"]) if rec.get("verse_index") is not None else None,
        "verse_key": verse_key,
        "text_uthmani": str(rec.get("text_uthmani") or ""),
        "meta_json": None,
    }


def _word_row(env: str, rec: dict[str, Any]) -> dict[str, Any]:
    verse_key = str(rec.get("verse_key") or "")
    chapter_number = int(rec.get("chapter_id") or rec.get("chapter_number") or (verse_key.split(":")[0] if ":" in verse_key else 0))
    imlaei = str(rec.get("text_imlaei") or "")
    tajweed = str(rec.get("text_uthmani_tajweed") or "")
    plain = str(rec.get("text_uthmani") or "")
    # Prefer plain scripts for player highlight; tajweed often includes HTML <rule> markup.
    text_uthmani = imlaei or plain or tajweed
    return {
        "environment": env,
        "provider_id": int(rec["id"]),
        "verse_provider_id": int(rec.get("verse_id") or 0),
        "chapter_number": chapter_number,
        "verse_key": verse_key,
        "position": int(rec.get("position") or 0),
        "location": str(rec.get("location") or "") or None,
        "char_type_name": str(rec.get("char_type_name") or "") or None,
        "text_uthmani": text_uthmani,
        "text_imlaei": imlaei or None,
        "text_indopak_nastaleeq": str(rec.get("text_indopak_nastaleeq") or rec.get("text_indopak") or "") or None,
        "meta_json": None,
    }


async def _replace_core_snapshot(db: AsyncSession, environment: str, records: list[Any]) -> dict[str, int]:
    chapters: list[dict[str, Any]] = []
    verses: list[dict[str, Any]] = []
    words: list[dict[str, Any]] = []
    for rec in records:
        if not isinstance(rec, dict):
            continue
        rt = _record_type(rec)
        if rt == "chapter":
            chapters.append(_chapter_row(environment, rec))
        elif rt == "verse":
            verses.append(_verse_row(environment, rec))
        elif rt == "word":
            words.append(_word_row(environment, rec))
        # juz/hizb/rub ignored for Phase 2 player/library browse

    await db.execute(delete(QuranWord).where(QuranWord.environment == environment))
    await db.execute(delete(QuranVerse).where(QuranVerse.environment == environment))
    await db.execute(delete(QuranChapter).where(QuranChapter.environment == environment))
    await db.flush()

    async def _bulk(model: type, rows: list[dict[str, Any]]) -> None:
        for i in range(0, len(rows), BATCH):
            chunk = rows[i : i + BATCH]
            db.add_all([model(**row) for row in chunk])
            await db.flush()

    await _bulk(QuranChapter, chapters)
    await _bulk(QuranVerse, verses)
    await _bulk(QuranWord, words)
    await db.commit()
    return {"chapters": len(chapters), "verses": len(verses), "words": len(words)}


async def _apply_row_mutation(db: AsyncSession, environment: str, mutation: dict[str, Any]) -> None:
    mtype = str(mutation.get("type") or mutation.get("mutation_type") or "").upper()
    data = mutation.get("data") if isinstance(mutation.get("data"), dict) else None
    record_type = str(mutation.get("record_type") or (data or {}).get("record_type") or "").lower()
    record_key = mutation.get("record_key")
    if record_key is None and data and data.get("id") is not None:
        record_key = str(data["id"])
    if not record_type or record_key is None:
        return
    try:
        provider_id = int(record_key)
    except (TypeError, ValueError):
        return

    model_map = {"chapter": QuranChapter, "verse": QuranVerse, "word": QuranWord}
    model = model_map.get(record_type)
    if not model:
        return

    if mtype in ("ROW_DELETE",):
        await db.execute(
            delete(model).where(model.environment == environment, model.provider_id == provider_id)  # type: ignore[attr-defined]
        )
        return

    if not data:
        return
    if record_type == "chapter":
        row_data = _chapter_row(environment, data)
        existing = (
            await db.execute(
                select(QuranChapter).where(
                    QuranChapter.environment == environment,
                    QuranChapter.provider_id == provider_id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(QuranChapter(**row_data))
        else:
            for k, v in row_data.items():
                setattr(existing, k, v)
    elif record_type == "verse":
        row_data = _verse_row(environment, data)
        existing = (
            await db.execute(
                select(QuranVerse).where(
                    QuranVerse.environment == environment,
                    QuranVerse.provider_id == provider_id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(QuranVerse(**row_data))
        else:
            for k, v in row_data.items():
                setattr(existing, k, v)
    elif record_type == "word":
        row_data = _word_row(environment, data)
        existing = (
            await db.execute(
                select(QuranWord).where(
                    QuranWord.environment == environment,
                    QuranWord.provider_id == provider_id,
                )
            )
        ).scalar_one_or_none()
        if existing is None:
            db.add(QuranWord(**row_data))
        else:
            for k, v in row_data.items():
                setattr(existing, k, v)


async def _materialise_snapshot(db: AsyncSession, environment: str, snapshot_url: str) -> dict[str, Any]:
    snap_abs = _abs_content_url(environment, snapshot_url)
    _status, snap = await qf_client.request(db, "GET", "", absolute_url=snap_abs, timeout=180.0)
    if not isinstance(snap, dict):
        raise RuntimeError("Unexpected snapshot response")
    records = snap.get("records")
    if not isinstance(records, list):
        raise RuntimeError("Snapshot missing records array")
    counts = await _replace_core_snapshot(db, environment, records)
    return {
        "resource_group": snap.get("resource_group"),
        "resource_id": snap.get("resource_id"),
        "record_count": len(records),
        **counts,
    }


async def run_library_sync(db: AsyncSession, *, user_id: int | None = None) -> dict[str, Any]:
    """Bootstrap or incremental Content Sync and materialise quran_core into local tables."""
    cfg = await qsettings.get_config(db)
    if not cfg.get("client_id") or not cfg.get("client_secret"):
        raise RuntimeError("Configure Client ID/Secret before sync")
    if cfg.get("integration_status") != "healthy":
        raise RuntimeError("Run Production diagnostics successfully before library sync")

    job = QuranJob(
        job_type="library_sync",
        status="running",
        created_by_user_id=user_id,
        progress_message="Starting Content Sync",
        started_at=datetime.now(timezone.utc),
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)

    state = await _get_or_create_state(db, cfg["environment"], DEFAULT_FILTER)
    state.last_sync_status = "running"
    await db.commit()

    try:
        pages = 0
        mutations_total = 0
        snapshot_urls: list[str] = []
        next_token: str | None = None
        bootstrap = not bool(state.sync_token)
        params: dict[str, Any] = {"resources": DEFAULT_FILTER, "per_page": 50}
        if bootstrap:
            params["bootstrap"] = "true"
        else:
            params["sync_token"] = state.sync_token
        url_path = "/resources/sync"
        absolute: str | None = None

        while True:
            status, data = await qf_client.request(
                db,
                "GET",
                url_path if absolute is None else "",
                params=params if absolute is None else None,
                absolute_url=absolute,
                timeout=90.0,
            )
            if not isinstance(data, dict):
                raise RuntimeError("Unexpected sync response")
            sync_block = data.get("sync") if isinstance(data.get("sync"), dict) else data
            mutations = sync_block.get("mutations") or []
            mutations_total += len(mutations)
            for m in mutations:
                if not isinstance(m, dict):
                    continue
                mtype = str(m.get("type") or m.get("mutation_type") or "").upper()
                if m.get("snapshot_url") and mtype in (
                    "RESOURCE_CREATE",
                    "RESOURCE_INVALIDATE",
                    "RESOURCE_UPDATE",
                    "",
                ):
                    snapshot_urls.append(str(m["snapshot_url"]))
                elif mtype.startswith("ROW_"):
                    await _apply_row_mutation(db, cfg["environment"], m)
            pages += 1
            has_more = bool(sync_block.get("has_more"))
            next_page = sync_block.get("next_page_url")
            next_token = sync_block.get("next_sync_token") or next_token
            job.progress_pct = min(40, pages * 5)
            job.progress_message = f"Sync page {pages} (mutations={mutations_total})"
            await db.commit()
            if not has_more or not next_page:
                break
            absolute = None
            url_path = str(next_page)
            params = {}
            if str(next_page).startswith("http"):
                absolute = str(next_page)
            else:
                if not url_path.startswith("/"):
                    url_path = "/" + url_path
                absolute = _abs_content_url(cfg["environment"], url_path)

        # Deduplicate snapshot URLs while preserving order
        seen: set[str] = set()
        unique_snaps: list[str] = []
        for u in snapshot_urls:
            if u not in seen:
                seen.add(u)
                unique_snaps.append(u)

        snapshot_meta: dict[str, Any] = {}
        for idx, snap_path in enumerate(unique_snaps):
            job.progress_pct = 40 + int(50 * (idx + 1) / max(1, len(unique_snaps)))
            job.progress_message = f"Materialising snapshot {idx + 1}/{len(unique_snaps)}"
            await db.commit()
            snapshot_meta = await _materialise_snapshot(db, cfg["environment"], snap_path)

        # Always ensure local library exists — Phase 1 may have stored a token without materialising rows.
        from app.modules.quran import library as library_mod

        stats = await library_mod.library_stats(db)
        if not stats.get("ready"):
            job.progress_message = "Fetching full quran_core:1 snapshot"
            job.progress_pct = 70
            await db.commit()
            snapshot_meta = await _materialise_snapshot(
                db,
                cfg["environment"],
                "/api/v4/resources/snapshots/quran_core/1",
            )
            stats = await library_mod.library_stats(db)

        now = datetime.now(timezone.utc)
        if next_token:
            state.sync_token = next_token
        if bootstrap:
            state.last_bootstrap_at = now
        state.last_sync_at = now
        state.last_sync_status = "ok"
        state.last_error = None
        state.next_scheduled_at = now + timedelta(hours=24)
        state.meta_json = json.dumps(
            {
                "pages": pages,
                "mutations": mutations_total,
                "snapshot": snapshot_meta,
                "library": stats,
                "bootstrap": bootstrap,
            },
            ensure_ascii=False,
        )
        job.status = "completed"
        job.progress_pct = 100
        job.progress_message = (
            f"Library sync OK — {stats.get('chapters')} chapters / "
            f"{stats.get('verses')} verses / {stats.get('words')} words"
        )
        job.result_json = state.meta_json
        job.finished_at = now
        await db.commit()
        await qsettings.set_sync_timestamps(db, ok=True)
        return {
            "ok": True,
            "bootstrap": bootstrap,
            "pages": pages,
            "mutations": mutations_total,
            "snapshot": snapshot_meta,
            "library": stats,
            "has_sync_token": bool(state.sync_token),
            "next_scheduled_at": state.next_scheduled_at.isoformat() if state.next_scheduled_at else None,
            "job_id": job.id,
        }
    except Exception as exc:  # noqa: BLE001
        err = redact_text(str(exc))
        state.last_sync_status = "failed"
        state.last_error = err
        job.status = "failed"
        job.error_message = err
        job.finished_at = datetime.now(timezone.utc)
        await db.commit()
        await qsettings.set_sync_timestamps(db, ok=False, error=err)
        raise RuntimeError(err) from exc


# Back-compat name used by Phase 1 routes
async def run_bootstrap_sync(db: AsyncSession, *, user_id: int | None = None) -> dict[str, Any]:
    return await run_library_sync(db, user_id=user_id)


async def sync_status(db: AsyncSession) -> dict[str, Any]:
    cfg = await qsettings.get_config(db)
    row = (
        await db.execute(
            select(QuranSyncState).where(
                QuranSyncState.environment == cfg["environment"],
                QuranSyncState.resources_filter == DEFAULT_FILTER,
            )
        )
    ).scalar_one_or_none()
    from app.modules.quran import library as library_mod

    stats = await library_mod.library_stats(db)
    if not row:
        return {
            "environment": cfg["environment"],
            "resources_filter": DEFAULT_FILTER,
            "status": "never",
            "has_sync_token": False,
            "library": stats,
        }
    return {
        "environment": row.environment,
        "resources_filter": row.resources_filter,
        "status": row.last_sync_status,
        "has_sync_token": bool(row.sync_token),
        "last_bootstrap_at": row.last_bootstrap_at.isoformat() if row.last_bootstrap_at else None,
        "last_sync_at": row.last_sync_at.isoformat() if row.last_sync_at else None,
        "next_scheduled_at": row.next_scheduled_at.isoformat() if row.next_scheduled_at else None,
        "last_error": row.last_error,
        "meta": json.loads(row.meta_json) if row.meta_json else None,
        "library": stats,
    }
