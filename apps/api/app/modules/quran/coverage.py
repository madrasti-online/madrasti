"""Reciter discovery and 114-Surah word-timing coverage audit (live API)."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranJob, QuranReciter, QuranReciterCoverage
from app.modules.quran import qf_client
from app.modules.quran import settings_service as qsettings
from app.modules.quran.crypto import redact_text

# Priority candidates — matched by name/style from live discovery; IDs never assumed.
PRIORITY_PATTERNS: list[tuple[str, re.Pattern[str], re.Pattern[str] | None]] = [
    ("alafasy", re.compile(r"alafasy|afasy|العفاسي", re.I), None),
    ("muaiqly", re.compile(r"muaiqly|muaiyqly|al-?muaiqly|المعيقلي", re.I), None),
    (
        "minshawi_murattal",
        re.compile(r"minshawi|al-?minshawi|المنشاوي", re.I),
        re.compile(r"murattal|مرتل", re.I),
    ),
]

async def _verse_counts_from_api(db: AsyncSession) -> dict[int, int]:
    """Load expected verse counts from live /chapters — never invent Quran text."""
    data = await qf_client.get_json(db, "/chapters")
    chapters = data.get("chapters") if isinstance(data, dict) else None
    if not isinstance(chapters, list) or not chapters:
        raise RuntimeError("Cannot load chapter verse counts from API")
    out: dict[int, int] = {}
    for ch in chapters:
        if not isinstance(ch, dict):
            continue
        cid = ch.get("id") or ch.get("chapter_number")
        vc = ch.get("verses_count")
        if cid is None or vc is None:
            continue
        out[int(cid)] = int(vc)
    if len(out) < 2:
        raise RuntimeError("Chapter verse counts incomplete from API")
    return out


def _is_priority(name: str, style: str | None) -> tuple[bool, str | None]:
    style_s = style or ""
    for key, name_re, style_re in PRIORITY_PATTERNS:
        if not name_re.search(name or ""):
            continue
        if style_re and not style_re.search(style_s):
            continue
        return True, key
    return False, None


def _segments_complete(segments: Any) -> bool:
    if not isinstance(segments, list) or not segments:
        return False
    for seg in segments:
        if not isinstance(seg, (list, tuple)) or len(seg) < 3:
            return False
        try:
            int(seg[0])
            float(seg[1])
            float(seg[2])
        except (TypeError, ValueError):
            return False
    return True


async def discover_reciters(db: AsyncSession) -> list[dict[str, Any]]:
    cfg = await qsettings.get_config(db)
    data = await qf_client.get_json(db, "/resources/chapter_reciters", params={"language": "en"})
    reciters = data.get("reciters") if isinstance(data, dict) else None
    if not isinstance(reciters, list):
        raise RuntimeError("chapter_reciters response missing reciters array")

    # Optional Arabic names
    ar_map: dict[int, str] = {}
    try:
        data_ar = await qf_client.get_json(db, "/resources/chapter_reciters", params={"language": "ar"})
        for r in data_ar.get("reciters") or []:
            if isinstance(r, dict) and r.get("id") is not None:
                ar_map[int(r["id"])] = str(
                    (r.get("translated_name") or {}).get("name")
                    or r.get("name")
                    or ""
                )
    except Exception:
        pass

    out: list[dict[str, Any]] = []
    for r in reciters:
        if not isinstance(r, dict) or r.get("id") is None:
            continue
        rid = int(r["id"])
        name_en = str(r.get("name") or "")
        style = None
        if isinstance(r.get("style"), dict):
            style = r["style"].get("name")
        elif isinstance(r.get("style"), str):
            style = r.get("style")
        qirat = None
        if isinstance(r.get("qirat"), dict):
            qirat = r["qirat"].get("name")
        priority, pkey = _is_priority(name_en, style)
        name_ar = ar_map.get(rid) or None

        row = (
            await db.execute(
                select(QuranReciter).where(
                    QuranReciter.provider_reciter_id == rid,
                    QuranReciter.environment == cfg["environment"],
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = QuranReciter(
                provider_reciter_id=rid,
                environment=cfg["environment"],
            )
            db.add(row)
        row.person_reciter_id = int(r["reciter_id"]) if r.get("reciter_id") is not None else None
        row.name_en = name_en
        row.name_ar = name_ar
        row.style = style
        row.qirat = qirat
        row.beta = bool(r.get("beta"))
        row.priority_candidate = priority
        row.meta_json = json.dumps({"priority_key": pkey} if pkey else {}, ensure_ascii=False)
        await db.flush()
        out.append(_reciter_dict(row))
    await db.commit()
    return out


def _reciter_dict(row: QuranReciter, coverage: QuranReciterCoverage | None = None) -> dict[str, Any]:
    d: dict[str, Any] = {
        "id": row.id,
        "provider_reciter_id": row.provider_reciter_id,
        "person_reciter_id": row.person_reciter_id,
        "name_en": row.name_en,
        "name_ar": row.name_ar,
        "style": row.style,
        "qirat": row.qirat,
        "beta": row.beta,
        "environment": row.environment,
        "enabled_listening": row.enabled_listening,
        "enabled_sync_memorisation": row.enabled_sync_memorisation,
        "is_default": row.is_default,
        "priority_candidate": row.priority_candidate,
        "last_verified_at": row.last_verified_at.isoformat() if row.last_verified_at else None,
    }
    if coverage:
        d["coverage"] = {
            "surahs_available": coverage.surahs_available,
            "surahs_with_audio": coverage.surahs_with_audio,
            "verses_with_timing": coverage.verses_with_timing,
            "verses_with_complete_word_timing": coverage.verses_with_complete_word_timing,
            "verses_expected": coverage.verses_expected,
            "timing_coverage_pct": coverage.timing_coverage_pct,
            "word_timing_complete_all_114": coverage.word_timing_complete_all_114,
            "audio_available": coverage.audio_available,
            "last_audit_at": coverage.last_audit_at.isoformat() if coverage.last_audit_at else None,
            "last_audit_status": coverage.last_audit_status,
        }
    return d


async def list_reciters_with_coverage(db: AsyncSession) -> list[dict[str, Any]]:
    rows = (await db.execute(select(QuranReciter).order_by(QuranReciter.priority_candidate.desc(), QuranReciter.name_en))).scalars().all()
    out = []
    for row in rows:
        cov = (
            await db.execute(select(QuranReciterCoverage).where(QuranReciterCoverage.reciter_id == row.id))
        ).scalar_one_or_none()
        out.append(_reciter_dict(row, cov))
    return out


async def enqueue_coverage_audit(
    db: AsyncSession,
    *,
    user_id: int | None,
    reciter_db_ids: list[int] | None = None,
    priority_only: bool = True,
) -> QuranJob:
    payload = {
        "reciter_db_ids": reciter_db_ids,
        "priority_only": priority_only,
        "resume_from_surah": {},
        "cursor_reciter_index": 0,
    }
    job = QuranJob(
        job_type="coverage_audit",
        status="queued",
        payload_json=json.dumps(payload),
        created_by_user_id=user_id,
        progress_message="Queued",
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    return job


async def _set_job(db: AsyncSession, job: QuranJob, **fields: Any) -> None:
    for k, v in fields.items():
        setattr(job, k, v)
    job.updated_at = datetime.now(timezone.utc)
    await db.commit()


async def process_coverage_job(db: AsyncSession, job_id: int) -> None:
    job = await db.get(QuranJob, job_id)
    if not job or job.job_type != "coverage_audit":
        return
    if job.status in ("completed", "cancelled"):
        return
    if job.status == "paused":
        return

    await _set_job(
        db,
        job,
        status="running",
        started_at=job.started_at or datetime.now(timezone.utc),
        progress_message="Starting coverage audit",
    )

    payload = json.loads(job.payload_json or "{}")
    q = select(QuranReciter)
    if payload.get("reciter_db_ids"):
        q = q.where(QuranReciter.id.in_(payload["reciter_db_ids"]))
    elif payload.get("priority_only", True):
        q = q.where(QuranReciter.priority_candidate.is_(True))
    reciters = (await db.execute(q.order_by(QuranReciter.id))).scalars().all()
    if not reciters:
        # Discover first
        await discover_reciters(db)
        reciters = (await db.execute(q.order_by(QuranReciter.id))).scalars().all()

    if not reciters:
        await _set_job(db, job, status="failed", error_message="No reciters to audit", finished_at=datetime.now(timezone.utc))
        return

    resume: dict[str, int] = payload.get("resume_from_surah") or {}
    try:
        verse_counts = await _verse_counts_from_api(db)
    except Exception as exc:  # noqa: BLE001
        await _set_job(
            db,
            job,
            status="failed",
            error_message=redact_text(str(exc)),
            finished_at=datetime.now(timezone.utc),
        )
        return

    surah_numbers = sorted(verse_counts.keys())
    total_steps = max(len(reciters) * len(surah_numbers), 1)
    done_steps = 0
    reports: list[dict[str, Any]] = []

    for rec in reciters:
        # Refresh job for cancel/pause
        await db.refresh(job)
        if job.status == "cancelled":
            return
        if job.status == "paused":
            payload["resume_from_surah"] = resume
            job.payload_json = json.dumps(payload)
            await db.commit()
            return

        start_surah = int(resume.get(str(rec.id), surah_numbers[0] if surah_numbers else 1))
        surahs_with_audio = 0
        verses_with_timing = 0
        verses_with_word = 0
        verses_expected = sum(verse_counts.values())
        per_surah: dict[str, Any] = {}
        failed_surahs: list[int] = []
        surah_total = len(surah_numbers)

        for surah in surah_numbers:
            if surah < start_surah:
                done_steps += 1
                continue
            await db.refresh(job)
            if job.status in ("cancelled", "paused"):
                resume[str(rec.id)] = surah
                payload["resume_from_surah"] = resume
                job.payload_json = json.dumps(payload)
                job.progress_message = f"Paused at {rec.name_en} Surah {surah}"
                await db.commit()
                return

            try:
                _status, data = await qf_client.request(
                    db,
                    "GET",
                    f"/chapter_recitations/{rec.provider_reciter_id}/{surah}",
                    params={"segments": "true"},
                    timeout=45.0,
                    max_retries=4,
                )
            except qf_client.QFClientError as exc:
                failed_surahs.append(surah)
                per_surah[str(surah)] = {"ok": False, "error": redact_text(str(exc))}
                done_steps += 1
                pct = int((done_steps / total_steps) * 100)
                await _set_job(
                    db,
                    job,
                    progress_pct=pct,
                    progress_message=f"{rec.name_en}: Surah {surah}/{surah_total} (error)",
                )
                continue

            audio = data.get("audio_file") if isinstance(data, dict) else None
            url = audio.get("audio_url") if isinstance(audio, dict) else None
            timestamps = audio.get("timestamps") if isinstance(audio, dict) else None
            has_audio = bool(url and str(url).startswith("http"))
            if has_audio:
                surahs_with_audio += 1

            expected = int(verse_counts.get(surah, 0))
            timed = 0
            word_complete = 0
            if isinstance(timestamps, list):
                for ts in timestamps:
                    if not isinstance(ts, dict):
                        continue
                    if ts.get("timestamp_from") is not None and ts.get("timestamp_to") is not None:
                        timed += 1
                    if _segments_complete(ts.get("segments")):
                        word_complete += 1
            verses_with_timing += timed
            verses_with_word += word_complete
            per_surah[str(surah)] = {
                "ok": True,
                "audio": has_audio,
                "verses_timed": timed,
                "verses_word_complete": word_complete,
                "verses_expected": expected,
                "complete": word_complete >= expected and expected > 0 and has_audio,
            }
            resume[str(rec.id)] = surah + 1
            done_steps += 1
            pct = int((done_steps / total_steps) * 100)
            if surah % 5 == 0 or surah == surah_numbers[-1]:
                payload["resume_from_surah"] = resume
                job.payload_json = json.dumps(payload)
                await _set_job(
                    db,
                    job,
                    progress_pct=min(pct, 99),
                    progress_message=f"{rec.name_en}: Surah {surah}/{surah_total}",
                )

        complete_all = (
            surahs_with_audio >= surah_total
            and surah_total >= 114
            and verses_with_word >= verses_expected
            and not failed_surahs
            and all(per_surah.get(str(s), {}).get("complete") for s in surah_numbers)
        )
        pct_cov = round((verses_with_word / verses_expected) * 100, 2) if verses_expected else 0.0

        cov = (
            await db.execute(select(QuranReciterCoverage).where(QuranReciterCoverage.reciter_id == rec.id))
        ).scalar_one_or_none()
        if cov is None:
            cov = QuranReciterCoverage(reciter_id=rec.id)
            db.add(cov)
        cov.surahs_available = 114 - len(set(failed_surahs))
        cov.surahs_with_audio = surahs_with_audio
        cov.verses_with_timing = verses_with_timing
        cov.verses_with_complete_word_timing = verses_with_word
        cov.verses_expected = verses_expected
        cov.timing_coverage_pct = pct_cov
        cov.word_timing_complete_all_114 = complete_all
        cov.audio_available = surahs_with_audio > 0
        cov.last_audit_at = datetime.now(timezone.utc)
        cov.last_audit_status = "completed"
        cov.detail_json = json.dumps(
            {"failed_surahs": failed_surahs, "per_surah_summary_count": len(per_surah)},
            ensure_ascii=False,
        )
        rec.last_verified_at = datetime.now(timezone.utc)
        # Auto-disable sync memorisation if incomplete; never auto-enable
        if not complete_all:
            rec.enabled_sync_memorisation = False
        await db.commit()

        reports.append(
            {
                "reciter_id": rec.id,
                "provider_reciter_id": rec.provider_reciter_id,
                "name_en": rec.name_en,
                "name_ar": rec.name_ar,
                "style": rec.style,
                "word_timing_complete_all_114": complete_all,
                "timing_coverage_pct": pct_cov,
                "surahs_with_audio": surahs_with_audio,
                "verses_with_complete_word_timing": verses_with_word,
                "verses_expected": verses_expected,
                "failed_surahs": failed_surahs,
            }
        )
        resume[str(rec.id)] = 115

    await _set_job(
        db,
        job,
        status="completed",
        progress_pct=100,
        progress_message="Coverage audit completed",
        result_json=json.dumps({"reports": reports}, ensure_ascii=False),
        finished_at=datetime.now(timezone.utc),
        error_message=None,
    )


async def set_reciter_flags(
    db: AsyncSession,
    reciter_id: int,
    *,
    enabled_listening: bool | None = None,
    enabled_sync_memorisation: bool | None = None,
    is_default: bool | None = None,
) -> dict[str, Any]:
    row = await db.get(QuranReciter, reciter_id)
    if not row:
        raise RuntimeError("Reciter not found")
    cov = (
        await db.execute(select(QuranReciterCoverage).where(QuranReciterCoverage.reciter_id == row.id))
    ).scalar_one_or_none()

    if enabled_listening is not None:
        row.enabled_listening = enabled_listening
    if enabled_sync_memorisation is not None:
        if enabled_sync_memorisation:
            if not cov or not cov.word_timing_complete_all_114:
                raise RuntimeError(
                    "Cannot enable sync memorisation without 100% word-level timing across all 114 Surahs"
                )
        row.enabled_sync_memorisation = enabled_sync_memorisation
    if is_default is not None and is_default:
        others = (await db.execute(select(QuranReciter))).scalars().all()
        for o in others:
            o.is_default = False
        row.is_default = True
        await qsettings.upsert(db, "quran_qf_default_reciter_id", str(row.provider_reciter_id))
    await db.commit()
    return _reciter_dict(row, cov)
