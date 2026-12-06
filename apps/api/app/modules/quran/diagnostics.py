"""Live Quran Foundation API diagnostics — real HTTP only, no mocks."""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any, Callable, Awaitable

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranDiagnosticResult, QuranDiagnosticRun
from app.modules.quran import qf_client
from app.modules.quran import settings_service as qsettings
from app.modules.quran.crypto import redact_text

TestFn = Callable[[AsyncSession, dict[str, Any]], Awaitable[dict[str, Any]]]

# Mandatory tests shown independently in admin UI
DIAGNOSTIC_TESTS: list[tuple[str, str]] = [
    ("authentication", "Authentication"),
    ("production_access", "Production access (114 Surahs)"),
    ("uthmani_text", "Quran text (Uthmani)"),
    ("verse_retrieval", "Verse retrieval"),
    ("word_retrieval", "Word retrieval"),
    ("reciter_discovery", "Reciter discovery"),
    ("chapter_audio", "Chapter audio"),
    ("verse_timing", "Verse timing"),
    ("word_timing", "Word timing"),
    ("content_sync", "Content Sync"),
    ("error_handling", "Error handling"),
]


def _result(
    status: str,
    *,
    detail: str = "",
    http_status: int | None = None,
    duration_ms: int | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "status": status,
        "detail": redact_text(detail),
        "http_status": http_status,
        "duration_ms": duration_ms,
    }
    if extra:
        out["extra"] = extra
    return out


async def _test_authentication(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        qf_client.clear_token_cache()
        token = await qf_client.fetch_access_token(db, force=True)
        ms = int((time.perf_counter() - t0) * 1000)
        if not token or len(token) < 10:
            return _result("failed", detail="No access token returned", duration_ms=ms)
        cfg = await qsettings.get_config(db)
        meta = qf_client.token_meta(cfg["environment"])
        granted = str(meta.get("granted_scope") or "")
        ctx["token_ok"] = True
        ctx["granted_scope"] = granted
        # Do not commit settings here — mid-run commits expire diagnostic ORM rows (MissingGreenlet).
        return _result(
            "passed",
            detail=f"Valid access token obtained; granted_scope={granted or '(empty)'}",
            duration_ms=ms,
            http_status=200,
            extra={"granted_scope": granted, "requested_scope": qf_client.CONTENT_SCOPES},
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_production_access(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    cfg = await qsettings.get_config(db)
    try:
        status, data = await qf_client.request(db, "GET", "/chapters")
        ms = int((time.perf_counter() - t0) * 1000)
        chapters = data.get("chapters") if isinstance(data, dict) else None
        if not isinstance(chapters, list):
            return _result("failed", detail="Unexpected chapters response", http_status=status, duration_ms=ms)
        count = len(chapters)
        ctx["chapter_count"] = count
        ctx["chapters"] = chapters
        if cfg["environment"] == "prelive":
            if count >= 2:
                return _result(
                    "partially_supported",
                    detail=f"Prelive returned {count} chapter(s); full 114 Surahs require Production",
                    http_status=status,
                    duration_ms=ms,
                    extra={"chapter_count": count},
                )
            return _result("failed", detail=f"Prelive chapter count unexpected: {count}", http_status=status, duration_ms=ms)
        if count >= 114:
            return _result(
                "passed",
                detail=f"Access to {count} Surahs",
                http_status=status,
                duration_ms=ms,
                extra={"chapter_count": count},
            )
        return _result(
            "failed",
            detail=f"Expected 114 Surahs in Production, got {count}",
            http_status=status,
            duration_ms=ms,
            extra={"chapter_count": count},
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_uthmani_text(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        # Uthmani verse text via verses endpoint (Surah 1)
        status, data = await qf_client.request(
            db,
            "GET",
            "/quran/verses/uthmani",
            params={"chapter_number": 1},
        )
        ms = int((time.perf_counter() - t0) * 1000)
        verses = data.get("verses") if isinstance(data, dict) else None
        if not isinstance(verses, list) or not verses:
            return _result("failed", detail="No Uthmani verses returned", http_status=status, duration_ms=ms)
        sample = verses[0]
        text = sample.get("text_uthmani") or sample.get("text") or ""
        if not text or not any("\u0600" <= ch <= "\u06FF" for ch in text):
            return _result("failed", detail="Uthmani text missing Arabic characters", http_status=status, duration_ms=ms)
        ctx["uthmani_sample_len"] = len(text)
        return _result(
            "passed",
            detail=f"Valid Uthmani text for Surah 1 ({len(verses)} verses)",
            http_status=status,
            duration_ms=ms,
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_verse_retrieval(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        status, data = await qf_client.request(db, "GET", "/verses/by_key/1:1")
        ms = int((time.perf_counter() - t0) * 1000)
        verse = data.get("verse") if isinstance(data, dict) else None
        if not isinstance(verse, dict):
            return _result("failed", detail="Verse payload missing", http_status=status, duration_ms=ms)
        key = str(verse.get("verse_key") or "")
        verse_number = verse.get("verse_number")
        # Content API v4 may omit chapter_id; accept chapter_id, chapter_number, or verse_key prefix.
        chapter_id = verse.get("chapter_id")
        if chapter_id is None:
            chapter_id = verse.get("chapter_number")
        if chapter_id is None and ":" in key:
            try:
                chapter_id = int(key.split(":", 1)[0])
            except ValueError:
                chapter_id = None
        if key != "1:1" or int(chapter_id or 0) != 1 or int(verse_number or 0) != 1:
            return _result(
                "failed",
                detail=f"Unexpected identifiers key={key} chapter={chapter_id} verse={verse_number}",
                http_status=status,
                duration_ms=ms,
            )
        ctx["verse_ok"] = True
        return _result("passed", detail="Surah/Ayah identifiers correct for 1:1", http_status=status, duration_ms=ms)
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_word_retrieval(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        status, data = await qf_client.request(
            db,
            "GET",
            "/verses/by_key/1:1",
            params={"words": "true"},
        )
        ms = int((time.perf_counter() - t0) * 1000)
        verse = data.get("verse") if isinstance(data, dict) else None
        words = verse.get("words") if isinstance(verse, dict) else None
        if not isinstance(words, list) or not words:
            return _result("failed", detail="No words returned for 1:1", http_status=status, duration_ms=ms)
        positions = [w.get("position") for w in words if isinstance(w, dict)]
        if not positions or any(p is None for p in positions):
            return _result("failed", detail="Word positions missing", http_status=status, duration_ms=ms)
        ctx["word_count_1_1"] = len(words)
        return _result(
            "passed",
            detail=f"{len(words)} words with positions for 1:1",
            http_status=status,
            duration_ms=ms,
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_reciter_discovery(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        status, data = await qf_client.request(db, "GET", "/resources/chapter_reciters")
        ms = int((time.perf_counter() - t0) * 1000)
        reciters = data.get("reciters") if isinstance(data, dict) else None
        if not isinstance(reciters, list) or not reciters:
            return _result("failed", detail="No chapter reciters returned", http_status=status, duration_ms=ms)
        ctx["reciters"] = reciters
        names = [str(r.get("name") or "") for r in reciters if isinstance(r, dict)]
        return _result(
            "passed",
            detail=f"Discovered {len(reciters)} chapter reciter(s)",
            http_status=status,
            duration_ms=ms,
            extra={"sample_names": names[:8]},
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


def _pick_reciter_id(ctx: dict[str, Any]) -> int | None:
    reciters = ctx.get("reciters") or []
    if not reciters:
        return None
    # Prefer non-beta
    for r in reciters:
        if isinstance(r, dict) and not r.get("beta") and r.get("id") is not None:
            return int(r["id"])
    r0 = reciters[0]
    return int(r0["id"]) if isinstance(r0, dict) and r0.get("id") is not None else None


async def _test_chapter_audio(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    rid = _pick_reciter_id(ctx)
    if rid is None:
        return _result("not_tested", detail="No reciter available from discovery")
    try:
        status, data = await qf_client.request(db, "GET", f"/chapter_recitations/{rid}/1")
        ms = int((time.perf_counter() - t0) * 1000)
        audio = data.get("audio_file") if isinstance(data, dict) else None
        url = audio.get("audio_url") if isinstance(audio, dict) else None
        if not url or not str(url).startswith("http"):
            return _result("failed", detail="Missing playable audio URL", http_status=status, duration_ms=ms)
        ctx["sample_reciter_id"] = rid
        ctx["sample_audio_url"] = url
        # HEAD/GET probe without downloading whole file
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                head = await client.head(url)
                if head.status_code >= 400:
                    get = await client.get(url, headers={"Range": "bytes=0-64"})
                    ok = get.status_code < 400
                    probe_status = get.status_code
                else:
                    ok = True
                    probe_status = head.status_code
        except httpx.HTTPError as exc:
            return _result(
                "partially_supported",
                detail=f"Audio URL present but probe failed: {redact_text(str(exc))}",
                http_status=status,
                duration_ms=ms,
            )
        if not ok:
            return _result(
                "failed",
                detail=f"Audio URL not fetchable (HTTP {probe_status})",
                http_status=status,
                duration_ms=ms,
            )
        return _result(
            "passed",
            detail=f"Playable chapter audio URL for reciter {rid} Surah 1",
            http_status=status,
            duration_ms=ms,
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_verse_timing(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    rid = ctx.get("sample_reciter_id") or _pick_reciter_id(ctx)
    if rid is None:
        return _result("not_tested", detail="No reciter available")
    try:
        status, data = await qf_client.request(
            db,
            "GET",
            f"/chapter_recitations/{rid}/1",
            params={"segments": "true"},
        )
        ms = int((time.perf_counter() - t0) * 1000)
        audio = data.get("audio_file") if isinstance(data, dict) else None
        timestamps = audio.get("timestamps") if isinstance(audio, dict) else None
        if not isinstance(timestamps, list) or not timestamps:
            return _result(
                "partially_supported",
                detail="No verse timestamps for sample reciter/Surah 1",
                http_status=status,
                duration_ms=ms,
            )
        first = timestamps[0]
        if first.get("timestamp_from") is None or first.get("timestamp_to") is None:
            return _result("failed", detail="timestamp_from/to missing", http_status=status, duration_ms=ms)
        ctx["sample_timestamps"] = timestamps
        return _result(
            "passed",
            detail=f"{len(timestamps)} verse timing entries for Surah 1",
            http_status=status,
            duration_ms=ms,
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_word_timing(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    timestamps = ctx.get("sample_timestamps")
    rid = ctx.get("sample_reciter_id") or _pick_reciter_id(ctx)
    if timestamps is None and rid is not None:
        try:
            _status, data = await qf_client.request(
                db,
                "GET",
                f"/chapter_recitations/{rid}/1",
                params={"segments": "true"},
            )
            audio = data.get("audio_file") if isinstance(data, dict) else None
            timestamps = audio.get("timestamps") if isinstance(audio, dict) else None
        except qf_client.QFClientError as exc:
            ms = int((time.perf_counter() - t0) * 1000)
            return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)
    ms = int((time.perf_counter() - t0) * 1000)
    if not isinstance(timestamps, list) or not timestamps:
        return _result("not_tested", detail="No timestamps to inspect for word segments", duration_ms=ms)
    complete_verses = 0
    for ts in timestamps:
        segs = ts.get("segments") if isinstance(ts, dict) else None
        if not isinstance(segs, list) or not segs:
            continue
        valid = 0
        for seg in segs:
            if isinstance(seg, (list, tuple)) and len(seg) >= 3:
                try:
                    int(seg[0])
                    float(seg[1])
                    float(seg[2])
                    valid += 1
                except (TypeError, ValueError):
                    continue
        if valid > 0:
            complete_verses += 1
    if complete_verses == 0:
        return _result(
            "partially_supported",
            detail="Verse timestamps present but no valid word-level segments [index,start,end]",
            duration_ms=ms,
        )
    return _result(
        "passed",
        detail=f"Word-level segments on {complete_verses}/{len(timestamps)} timed verses (Surah 1 sample)",
        duration_ms=ms,
    )


async def _test_content_sync(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        status, data = await qf_client.request(
            db,
            "GET",
            "/resources/sync",
            params={"bootstrap": "true", "resources": "quran_core:1", "per_page": 10},
            timeout=60.0,
        )
        ms = int((time.perf_counter() - t0) * 1000)
        if not isinstance(data, dict):
            return _result("failed", detail="Unexpected sync response", http_status=status, duration_ms=ms)
        mutations = data.get("sync") or data.get("mutations") or data.get("sync.mutations")
        # Response shape: { sync: { mutations, next_sync_token, has_more, ... } } or flat
        sync_block = data.get("sync") if isinstance(data.get("sync"), dict) else data
        mutations = sync_block.get("mutations") if isinstance(sync_block, dict) else None
        token = sync_block.get("next_sync_token") if isinstance(sync_block, dict) else None
        has_more = sync_block.get("has_more") if isinstance(sync_block, dict) else None
        if mutations is None and not token:
            # Some envelopes nest differently — accept presence of snapshot-like fields
            if "snapshot_url" in json.dumps(data) or "RESOURCE_CREATE" in json.dumps(data):
                ctx["sync_probe"] = data
                return _result("passed", detail="Content Sync bootstrap responded with resource changes", http_status=status, duration_ms=ms)
            return _result(
                "partially_supported",
                detail="Sync endpoint responded but mutation/token fields not recognised",
                http_status=status,
                duration_ms=ms,
            )
        ctx["sync_probe"] = {"mutation_count": len(mutations or []), "has_more": has_more, "has_token": bool(token)}
        return _result(
            "passed",
            detail=f"Bootstrap sync OK (mutations={len(mutations or [])}, has_more={has_more})",
            http_status=status,
            duration_ms=ms,
        )
    except qf_client.QFClientError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        return _result("failed", detail=str(exc), http_status=exc.http_status, duration_ms=ms)


async def _test_error_handling(db: AsyncSession, ctx: dict[str, Any]) -> dict[str, Any]:
    """Verify invalid credentials fail cleanly; timeout path uses short client."""
    t0 = time.perf_counter()
    details: list[str] = []
    # Invalid credentials
    cfg = await qsettings.get_config(db)
    hosts = qf_client.hosts_for(cfg["environment"])
    try:
        async with httpx.AsyncClient(timeout=15.0, headers={"User-Agent": qf_client.USER_AGENT}) as client:
            res = await client.post(
                f"{hosts['oauth']}/oauth2/token",
                data={"grant_type": "client_credentials", "scope": qf_client.CONTENT_SCOPES},
                auth=("invalid-client-id", "invalid-client-secret"),
                headers={
                    "Content-Type": "application/x-www-form-urlencoded",
                    "User-Agent": qf_client.USER_AGENT,
                },
            )
        if res.status_code in (400, 401, 403):
            details.append(f"invalid credentials → HTTP {res.status_code}")
        else:
            return _result(
                "failed",
                detail=f"Invalid credentials returned unexpected HTTP {res.status_code}",
                duration_ms=int((time.perf_counter() - t0) * 1000),
            )
    except httpx.HTTPError as exc:
        return _result("failed", detail=f"Invalid-cred probe network error: {redact_text(str(exc))}")

    # Timeout handling: absurdly low timeout against content API
    try:
        token = await qf_client.fetch_access_token(db)
        async with httpx.AsyncClient(timeout=0.001, headers={"User-Agent": qf_client.USER_AGENT}) as client:
            await client.get(
                f"{hosts['content_base']}/chapters",
                headers={
                    "x-auth-token": token,
                    "x-client-id": cfg["client_id"] or "x",
                    "User-Agent": qf_client.USER_AGENT,
                },
            )
        details.append("timeout probe did not time out (environment too fast)")
        # Still acceptable — rate-limit path is hard to force without abusing API
        status = "partially_supported"
    except httpx.TimeoutException:
        details.append("timeout raised as expected")
        status = "passed"
    except Exception as exc:
        details.append(f"timeout probe: {redact_text(str(exc))}")
        status = "partially_supported"

    details.append("rate-limit handling implemented in client (429 backoff); not forced in live probe")
    ms = int((time.perf_counter() - t0) * 1000)
    return _result(status, detail="; ".join(details), duration_ms=ms)


TEST_IMPL: dict[str, TestFn] = {
    "authentication": _test_authentication,
    "production_access": _test_production_access,
    "uthmani_text": _test_uthmani_text,
    "verse_retrieval": _test_verse_retrieval,
    "word_retrieval": _test_word_retrieval,
    "reciter_discovery": _test_reciter_discovery,
    "chapter_audio": _test_chapter_audio,
    "verse_timing": _test_verse_timing,
    "word_timing": _test_word_timing,
    "content_sync": _test_content_sync,
    "error_handling": _test_error_handling,
}


def _mandatory_passed(results: dict[str, dict[str, Any]], environment: str) -> bool:
    """Never mark integration healthy if mandatory tests failed."""
    required = [
        "authentication",
        "uthmani_text",
        "verse_retrieval",
        "word_retrieval",
        "reciter_discovery",
        "chapter_audio",
        "verse_timing",
        "word_timing",
        "content_sync",
        "error_handling",
    ]
    for key in required:
        st = (results.get(key) or {}).get("status")
        if st not in ("passed", "partially_supported"):
            return False
        # error_handling may be partially_supported
    prod = (results.get("production_access") or {}).get("status")
    if environment == "production":
        return prod == "passed"
    # Prelive cannot satisfy full 114 — integration not "healthy" for school enablement
    return False


async def run_diagnostics(db: AsyncSession, *, user_id: int | None, connection_only: bool = False) -> dict[str, Any]:
    cfg = await qsettings.get_config(db)
    if not cfg.get("client_id") or not cfg.get("client_secret"):
        raise RuntimeError("Enter Client ID and Client Secret before running diagnostics")
    if not cfg.get("credentials_key_configured") and not cfg.get("client_secret"):
        raise RuntimeError("QURAN_QF_CREDENTIALS_KEY is required")

    started_at = datetime.now(timezone.utc)
    run = QuranDiagnosticRun(
        environment=cfg["environment"],
        triggered_by_user_id=user_id,
        status="running",
        overall_ok=False,
        started_at=started_at,
    )
    db.add(run)
    await db.flush()
    run_id = int(run.id)
    run_env = str(cfg["environment"])

    ctx: dict[str, Any] = {}
    results: dict[str, dict[str, Any]] = {}
    keys = ["authentication"] if connection_only else [k for k, _ in DIAGNOSTIC_TESTS]

    for key in keys:
        label = dict(DIAGNOSTIC_TESTS).get(key, key)
        fn = TEST_IMPL[key]
        try:
            outcome = await fn(db, ctx)
        except Exception as exc:  # noqa: BLE001
            outcome = _result("failed", detail=redact_text(str(exc)))
        results[key] = outcome
        db.add(
            QuranDiagnosticResult(
                run_id=run.id,
                test_key=key,
                test_label=label,
                status=outcome["status"],
                http_status=outcome.get("http_status"),
                duration_ms=outcome.get("duration_ms"),
                detail=outcome.get("detail"),
                executed_at=datetime.now(timezone.utc),
            )
        )
        await db.flush()

    # Fill not_tested for skipped when connection_only
    if connection_only:
        for key, label in DIAGNOSTIC_TESTS:
            if key in results:
                continue
            results[key] = _result("not_tested", detail="Not run (connection test only)")
            db.add(
                QuranDiagnosticResult(
                    run_id=run.id,
                    test_key=key,
                    test_label=label,
                    status="not_tested",
                    detail="Not run (connection test only)",
                    executed_at=datetime.now(timezone.utc),
                )
            )

    overall = _mandatory_passed(results, cfg["environment"]) if not connection_only else (
        (results.get("authentication") or {}).get("status") == "passed"
    )
    finished_at = datetime.now(timezone.utc)
    run.status = "completed"
    run.overall_ok = overall
    run.finished_at = finished_at
    run.summary_json = json.dumps(
        {"overall_ok": overall, "environment": cfg["environment"], "connection_only": connection_only},
        ensure_ascii=False,
    )
    await db.flush()
    payload = {
        "id": run_id,
        "environment": run_env,
        "status": "completed",
        "overall_ok": bool(overall),
        "started_at": started_at.isoformat(),
        "finished_at": finished_at.isoformat(),
        "tests": _serialize_tests(results),
    }
    await db.commit()

    if connection_only:
        if overall:
            await qsettings.set_connection_ok(db)
        # Do not change integration_status on connection-only
    else:
        if overall:
            await qsettings.set_integration_status(db, "healthy", "")
            await qsettings.set_connection_ok(db)
        else:
            failed = [k for k, v in results.items() if v.get("status") == "failed"]
            await qsettings.set_integration_status(
                db,
                "unhealthy",
                f"Failed tests: {', '.join(failed)}" if failed else "Mandatory diagnostics incomplete",
            )
            # Force-disable enable flags when unhealthy
            await qsettings.upsert(db, "quran_qf_enabled", "false")
            await qsettings.upsert(db, "quran_qf_schools_enabled", "false")
            await db.commit()

    return payload


def _serialize_tests(results: dict[str, dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    tests_out: list[dict[str, Any]] = []
    for key, label in DIAGNOSTIC_TESTS:
        r = (results or {}).get(key) or {"status": "not_tested"}
        tests_out.append(
            {
                "key": key,
                "label": label,
                "status": r.get("status"),
                "http_status": r.get("http_status"),
                "duration_ms": r.get("duration_ms"),
                "detail": r.get("detail"),
                "extra": r.get("extra"),
            }
        )
    return tests_out


def serialize_run(run: QuranDiagnosticRun, results: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    started = run.started_at
    finished = run.finished_at
    return {
        "id": int(run.id),
        "environment": str(run.environment),
        "status": str(run.status),
        "overall_ok": bool(run.overall_ok),
        "started_at": started.isoformat() if started else None,
        "finished_at": finished.isoformat() if finished else None,
        "tests": _serialize_tests(results),
    }


async def latest_run(db: AsyncSession) -> dict[str, Any] | None:
    run = (
        await db.execute(select(QuranDiagnosticRun).order_by(QuranDiagnosticRun.id.desc()).limit(1))
    ).scalar_one_or_none()
    if not run:
        return None
    # Materialize columns while the async session is active
    _ = (run.id, run.environment, run.status, run.overall_ok, run.started_at, run.finished_at)
    rows = (
        await db.execute(select(QuranDiagnosticResult).where(QuranDiagnosticResult.run_id == run.id))
    ).scalars().all()
    results = {
        r.test_key: {
            "status": r.status,
            "http_status": r.http_status,
            "duration_ms": r.duration_ms,
            "detail": r.detail,
        }
        for r in rows
    }
    return serialize_run(run, results)
