"""Self Study Quran product layer (Phase 4) — D4/D5/D6/D7.

Reuses Quran Foundation personal programme + revision engine.
Does not duplicate the Quran platform. Requires active quran/complete entitlement.
Prior memorisation stays unverified until evidence is collected.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranProgramme, QuranProgrammePrior
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyQuranEvidence, SelfStudyQuranLearnerLink
from app.modules.self_study import entitlements as ss_ent
from app.modules.self_study import access as ss_access
from app.modules.self_study import framework_policy as fpolicy


async def require_ss_quran_entitlement(db: AsyncSession, learner_id: int) -> dict[str, Any]:
    """D4: server-side gate for Self Study personalised Quran memorisation."""
    if not ss_access.quran_product_enabled():
        raise HTTPException(status_code=403, detail="Self Study Quran product is disabled")
    ent = await ss_ent.entitlement_summary_for_learner(db, learner_id)
    if not ent.get("quran_access"):
        raise HTTPException(
            status_code=403,
            detail="Active Quran or Complete Self Study entitlement required",
        )
    return ent


def readiness_pathway_from_answers(answers: dict[str, Any] | None) -> str:
    a = answers or {}
    can_read = str(a.get("can_read_quran_independently") or "").lower()
    tajweed = str(a.get("tajweed_confidence") or a.get("knows_tajweed") or "").lower()
    if can_read in ("no", "not_yet"):
        return "arabic_readiness_first"
    if can_read in ("somewhat", "with_help") or tajweed in ("no", "low", "beginner"):
        return "guided_memorisation"
    return "standard_hifz"


async def get_link(db: AsyncSession, learner_id: int) -> SelfStudyQuranLearnerLink | None:
    return (
        await db.execute(
            select(SelfStudyQuranLearnerLink).where(
                SelfStudyQuranLearnerLink.learner_id == learner_id,
                SelfStudyQuranLearnerLink.status == "active",
            )
        )
    ).scalar_one_or_none()


async def ensure_programme_binding(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    goal_kind: str = "juz_amma",
    goal_chapter: int | None = None,
    goal_juz: int | None = 30,
    session_minutes: int = 15,
    days: list[int] | None = None,
    priors: list[dict[str, int]] | None = None,
    readiness_answers: dict[str, Any] | None = None,
) -> tuple[SelfStudyQuranLearnerLink, QuranProgramme]:
    """Create or reuse a dedicated personal programme for this SelfStudyLearner (D5)."""
    await require_ss_quran_entitlement(db, learner.id)
    link = await get_link(db, learner.id)
    pathway = readiness_pathway_from_answers(readiness_answers)

    if link:
        prog = await db.get(QuranProgramme, link.quran_programme_id)
        if prog is None:
            raise HTTPException(status_code=500, detail="Linked Quran programme missing")
        link.readiness_pathway = pathway
        if priors is not None:
            link.unverified_priors_json = json.dumps(priors, ensure_ascii=False)
            await _replace_priors_unverified(db, prog.id, priors)
        await db.flush()
        from app.modules.quran import revision_engine as engine

        keys = await engine.expand_goal_verse_keys(db, prog)
        await ensure_ss_learning_cards(
            db, learner_id=learner.id, programme_id=prog.id, verse_keys=keys
        )
        await ensure_ss_prior_baseline(db, link)
        return link, prog

    days_json = json.dumps(sorted({int(d) for d in (days or list(range(7))) if 0 <= int(d) <= 6}))
    prog = QuranProgramme(
        user_id=learner.user_id,
        status="active",
        level="beginner",
        goal_kind=goal_kind if goal_kind in ("surah", "juz", "juz_amma", "full") else "juz_amma",
        goal_chapter=goal_chapter,
        goal_juz=goal_juz,
        days_json=days_json,
        session_minutes=session_minutes,
        target_ayahs=5,
        new_limit=3 if pathway != "standard_hifz" else 5,
    )
    db.add(prog)
    await db.flush()

    # D6: store priors but do NOT seed as mastered
    if priors:
        await _replace_priors_unverified(db, prog.id, priors)

    from app.modules.quran import revision_engine as engine

    keys = await engine.expand_goal_verse_keys(db, prog)
    # Learner-scoped SS cards only — do not seed shared user QuranAyahMastery for SS scheduling
    link = SelfStudyQuranLearnerLink(
        learner_id=learner.id,
        quran_programme_id=prog.id,
        user_id=learner.user_id,
        status="active",
        unverified_priors_json=json.dumps(priors or [], ensure_ascii=False),
        readiness_pathway=pathway,
    )
    db.add(link)
    await db.flush()
    await ensure_ss_learning_cards(
        db, learner_id=learner.id, programme_id=prog.id, verse_keys=keys
    )
    await ensure_ss_prior_baseline(db, link)
    return link, prog


async def _replace_priors_unverified(
    db: AsyncSession, programme_id: int, priors: list[dict[str, int]]
) -> None:
    old = (
        await db.execute(
            select(QuranProgrammePrior).where(QuranProgrammePrior.programme_id == programme_id)
        )
    ).scalars().all()
    for o in old:
        await db.delete(o)
    for p in priors:
        db.add(
            QuranProgrammePrior(
                programme_id=programme_id,
                chapter_number=int(p["chapter_number"]),
                ayah_from=int(p["ayah_from"]),
                ayah_to=int(p["ayah_to"]),
            )
        )
    await db.flush()


def label_today_payload(payload: dict[str, Any], *, pathway: str | None) -> dict[str, Any]:
    """Map engine buckets to Sabaq / Sabqi / Manzil without inventing verses."""
    return {
        **payload,
        "sabaq": payload.get("new") or [],
        "sabqi": payload.get("recent") or payload.get("overdue") or [],
        "manzil": payload.get("older") or [],
        "labels": {
            "sabaq": "Sabaq — new memorisation",
            "sabqi": "Sabqi — recent revision",
            "manzil": "Manzil — older revision",
        },
        "readiness_pathway": pathway,
        "content_source": "canonical_quran_engine",
        "deepseek_content": False,
    }


def _ss_interval_days(row: SelfStudyQuranEvidence) -> int:
    try:
        meta = json.loads(row.last_result_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    try:
        return int(meta.get("interval_days") or 0)
    except (TypeError, ValueError):
        return 0


def _aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _set_ss_interval(row: SelfStudyQuranEvidence, interval_days: int, *, extra: dict[str, Any] | None = None) -> None:
    try:
        meta = json.loads(row.last_result_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    if not isinstance(meta, dict):
        meta = {}
    meta["interval_days"] = int(interval_days)
    if extra:
        meta.update(extra)
    row.last_result_json = json.dumps(meta, ensure_ascii=False)


async def ensure_ss_learning_cards(
    db: AsyncSession,
    *,
    learner_id: int,
    programme_id: int,
    verse_keys: list[str],
) -> int:
    """Ensure Self Study evidence rows exist for goal verses (learner-scoped only)."""
    created = 0
    for vk in verse_keys:
        ch_s, vs_s = vk.split(":", 1)
        row = (
            await db.execute(
                select(SelfStudyQuranEvidence).where(
                    SelfStudyQuranEvidence.learner_id == learner_id,
                    SelfStudyQuranEvidence.verse_key == vk,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = SelfStudyQuranEvidence(
                learner_id=learner_id,
                quran_programme_id=programme_id,
                verse_key=vk,
                chapter_number=int(ch_s),
                verse_number=int(vs_s),
                status="learning",
                provenance="ss_goal_seed",
                verified=False,
                occasions=0,
            )
            _set_ss_interval(row, 0)
            db.add(row)
            created += 1
    await db.flush()
    return created


async def build_ss_today_from_evidence(
    db: AsyncSession,
    *,
    learner: SelfStudyLearner,
    programme: QuranProgramme,
    link: SelfStudyQuranLearnerLink,
) -> dict[str, Any]:
    """Build Today using Self Study learner evidence + existing SRS interval rules.

    Does not read QuranAyahMastery (personal/school/tutor). Reuses revision_engine
    interval helpers and memorisation defaults only.
    """
    from app.modules.quran import memorisation_defaults as mem_defaults
    from app.modules.quran import revision_engine as engine

    defaults = await mem_defaults.get_defaults(db)
    intervals = list(defaults.get("intervals_days") or [1, 3, 7, 14, 30])
    day = datetime.now(timezone.utc).date()
    now = datetime.now(timezone.utc)

    goal_keys = await engine.expand_goal_verse_keys(db, programme)
    await ensure_ss_learning_cards(
        db, learner_id=learner.id, programme_id=programme.id, verse_keys=goal_keys
    )
    await ensure_ss_prior_baseline(db, link)

    ss_ev = await load_ss_quran_evidence(db, learner.id)
    by_key = {e.verse_key: e for e in ss_ev}
    goal_set = set(goal_keys)

    baseline: list[SelfStudyQuranEvidence] = []
    overdue: list[SelfStudyQuranEvidence] = []
    relearn: list[SelfStudyQuranEvidence] = []
    recent_due: list[SelfStudyQuranEvidence] = []
    older_due: list[SelfStudyQuranEvidence] = []
    fresh: list[SelfStudyQuranEvidence] = []

    # Baseline priors may sit outside the current goal range (e.g. Al-Fatiha on Juz Amma)
    for e in ss_ev:
        if e.status in ("unverified_prior", "baseline_due") and not e.verified:
            baseline.append(e)

    for vk in goal_keys:
        e = by_key.get(vk)
        if e is None:
            continue
        if e.status in ("unverified_prior", "baseline_due"):
            continue
        interval = _ss_interval_days(e)
        if e.status in ("needs_relearning",):
            relearn.append(e)
        elif e.status == "learning" and not e.last_result and interval <= 0 and not e.verified:
            fresh.append(e)
        elif e.status == "needs_revision" or (
            _aware(e.due_at) and _aware(e.due_at) <= now and e.status in ("recent", "needs_revision")
        ):
            recent_due.append(e)
        elif _aware(e.due_at) and _aware(e.due_at) <= now and e.status in ("older", "mastered_verified"):
            older_due.append(e)
        elif _aware(e.due_at) and _aware(e.due_at) <= now:
            overdue.append(e)
        elif e.status == "learning" and not e.verified and interval <= 0:
            fresh.append(e)

    def due_key(e: SelfStudyQuranEvidence):
        return _aware(e.due_at) or now

    baseline.sort(key=due_key)
    overdue.sort(key=due_key)
    relearn.sort(key=due_key)
    recent_due.sort(key=due_key)
    older_due.sort(key=due_key)
    fresh.sort(key=lambda e: (e.chapter_number, e.verse_number))

    due_count = len(overdue) + len(relearn) + len(recent_due) + len(older_due) + len(baseline)
    new_limit = int(programme.new_limit or defaults["new_limit"])
    if due_count >= new_limit * 2:
        new_limit = max(1, new_limit // 2)
    if relearn:
        new_limit = max(0, new_limit // 2)
    if link.readiness_pathway == "arabic_readiness_first":
        new_limit = 0

    budget = max(20, int(programme.session_minutes or defaults["session_minutes"]) * 12)
    selected: list[tuple[str, str]] = []
    used = 0

    def take(bucket: str, items: list[SelfStudyQuranEvidence], limit: int | None = None):
        nonlocal used
        n = 0
        for e in items:
            if limit is not None and n >= limit:
                break
            if any(vk == e.verse_key for _, vk in selected):
                continue
            if e.verse_key not in goal_set and bucket != "baseline":
                continue
            w = 8
            if used + w > budget and selected:
                break
            selected.append((bucket, e.verse_key))
            used += w
            n += 1

    take("baseline", baseline, 20)
    take("overdue", overdue + relearn)
    take("recent", recent_due)
    take("older", older_due)
    take("new", fresh, new_limit)

    keys = [vk for _, vk in selected]
    weights = await engine.word_weights(db, keys)
    raw = {
        "scheduled_on": day.isoformat(),
        "new": [vk for b, vk in selected if b == "new"],
        "recent": [vk for b, vk in selected if b in ("recent", "overdue")],
        "older": [vk for b, vk in selected if b == "older"],
        "overdue": [vk for b, vk in selected if b == "overdue"],
        "baseline_revision": [vk for b, vk in selected if b == "baseline"],
        "all": keys,
        "weights": weights,
        "new_limit_applied": new_limit,
        "budget_words": budget,
        "intervals_days": intervals,
        "evidence_source": "self_study_quran_evidence",
    }
    return raw


async def build_ss_quran_today(
    db: AsyncSession, learner: SelfStudyLearner
) -> dict[str, Any]:
    await require_ss_quran_entitlement(db, learner.id)
    link = await get_link(db, learner.id)
    if link is None:
        return {
            "bound": False,
            "entitled": True,
            "programme": None,
            "today": None,
            "message": "Bind a Self Study Quran programme first",
        }
    prog = await db.get(QuranProgramme, link.quran_programme_id)
    if prog is None:
        raise HTTPException(status_code=500, detail="Linked Quran programme missing")

    raw = await build_ss_today_from_evidence(db, learner=learner, programme=prog, link=link)
    today = label_today_payload(raw, pathway=link.readiness_pathway)
    today["baseline_revision"] = raw.get("baseline_revision") or []
    today["steps"] = build_hifz_steps(today)
    today["isolation"] = {
        "learner_id": learner.id,
        "programme_id": prog.id,
        "evidence_scope": "self_study_quran_evidence",
        "scheduling_source": "self_study_quran_evidence",
        "note": "New memorisation, due intervals and retention use Self Study learner evidence only — not personal/school/tutor mastery.",
    }
    ss_ev = await load_ss_quran_evidence(db, learner.id)
    unverified = []
    try:
        unverified = json.loads(link.unverified_priors_json or "[]")
    except json.JSONDecodeError:
        unverified = []
    try:
        days = json.loads(prog.days_json or "[]")
    except json.JSONDecodeError:
        days = []
    programme_safe = {
        "id": prog.id,
        "user_id": prog.user_id,
        "status": prog.status,
        "level": prog.level,
        "goal_kind": prog.goal_kind,
        "goal_chapter": prog.goal_chapter,
        "goal_juz": prog.goal_juz,
        "days": days,
        "session_minutes": prog.session_minutes,
        "target_ayahs": prog.target_ayahs,
        "new_limit": prog.new_limit,
    }
    return {
        "bound": True,
        "entitled": True,
        "link": {
            "id": link.id,
            "learner_id": link.learner_id,
            "quran_programme_id": link.quran_programme_id,
            "readiness_pathway": link.readiness_pathway,
            "unverified_priors": unverified,
            "priors_verified": False,
        },
        "programme": programme_safe,
        "today": today,
        "player_path": "/study/quran",
        "ss_evidence_count": len(ss_ev),
        "verified_count": sum(1 for e in ss_ev if e.verified),
    }


async def demote_ss_auto_mastered_priors(
    db: AsyncSession, *, dry_run: bool = True
) -> dict[str, Any]:
    """D6 audited migration: demote SS prior-seeded mastery that lacks verified assessments."""
    from app.models.quran import QuranAyahMastery, QuranRevisionEvent

    links = (await db.execute(select(SelfStudyQuranLearnerLink))).scalars().all()
    changes: list[dict[str, Any]] = []
    for link in links:
        priors = (
            await db.execute(
                select(QuranProgrammePrior).where(
                    QuranProgrammePrior.programme_id == link.quran_programme_id
                )
            )
        ).scalars().all()
        verse_keys: set[str] = set()
        for p in priors:
            for n in range(p.ayah_from, p.ayah_to + 1):
                verse_keys.add(f"{p.chapter_number}:{n}")
        if not verse_keys:
            continue
        rows = (
            await db.execute(
                select(QuranAyahMastery).where(
                    QuranAyahMastery.user_id == link.user_id,
                    QuranAyahMastery.verse_key.in_(sorted(verse_keys)),
                    QuranAyahMastery.status == "mastered",
                    QuranAyahMastery.source == "personal",
                )
            )
        ).scalars().all()
        for row in rows:
            # Preserve if any revision event exists (verified practise)
            ev = (
                await db.execute(
                    select(QuranRevisionEvent.id)
                    .where(
                        QuranRevisionEvent.user_id == link.user_id,
                        QuranRevisionEvent.verse_key == row.verse_key,
                    )
                    .limit(1)
                )
            ).scalar_one_or_none()
            if ev is not None:
                continue
            changes.append(
                {
                    "learner_id": link.learner_id,
                    "user_id": link.user_id,
                    "verse_key": row.verse_key,
                    "from_status": row.status,
                    "to_status": "new",
                }
            )
            if not dry_run:
                row.status = "new"
                row.interval_days = 0
                row.last_result = "unverified_prior"
                row.source = "self_study_unverified_prior"
        # Keep priors listed on link as unverified
        if priors and not link.unverified_priors_json:
            link.unverified_priors_json = json.dumps(
                [
                    {
                        "chapter_number": p.chapter_number,
                        "ayah_from": p.ayah_from,
                        "ayah_to": p.ayah_to,
                    }
                    for p in priors
                ],
                ensure_ascii=False,
            )
    if not dry_run:
        await db.flush()
    return {
        "dry_run": dry_run,
        "changed": len(changes),
        "items": changes[:200],
        "migrated_at": datetime.now(timezone.utc).isoformat(),
        "note": "Only Self Study linked programmes; school/tutor/personal records untouched unless linked.",
    }


async def load_ss_quran_evidence(db: AsyncSession, learner_id: int) -> list[SelfStudyQuranEvidence]:
    return list(
        (
            await db.execute(
                select(SelfStudyQuranEvidence).where(SelfStudyQuranEvidence.learner_id == learner_id)
            )
        ).scalars().all()
    )


async def _get_or_create_ss_verse(
    db: AsyncSession,
    *,
    learner_id: int,
    programme_id: int,
    verse_key: str,
    status: str = "learning",
    provenance: str = "ss_activity",
    verified: bool = False,
) -> SelfStudyQuranEvidence:
    ch_s, vs_s = verse_key.split(":", 1)
    row = (
        await db.execute(
            select(SelfStudyQuranEvidence).where(
                SelfStudyQuranEvidence.learner_id == learner_id,
                SelfStudyQuranEvidence.verse_key == verse_key,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = SelfStudyQuranEvidence(
            learner_id=learner_id,
            quran_programme_id=programme_id,
            verse_key=verse_key,
            chapter_number=int(ch_s),
            verse_number=int(vs_s),
            status=status,
            provenance=provenance,
            verified=verified,
        )
        db.add(row)
        await db.flush()
    return row


async def ensure_ss_prior_baseline(db: AsyncSession, link: SelfStudyQuranLearnerLink) -> int:
    """Seed unverified prior ranges as baseline_due — never as verified mastery."""
    policy = await fpolicy.quran_policy(db)
    if not policy.get("require_baseline_revision_for_unverified_priors", True):
        return 0
    try:
        priors = json.loads(link.unverified_priors_json or "[]")
    except json.JSONDecodeError:
        priors = []
    created = 0
    now = datetime.now(timezone.utc)
    for p in priors:
        for n in range(int(p["ayah_from"]), int(p["ayah_to"]) + 1):
            vk = f"{int(p['chapter_number'])}:{n}"
            row = await _get_or_create_ss_verse(
                db,
                learner_id=link.learner_id,
                programme_id=link.quran_programme_id,
                verse_key=vk,
                status="baseline_due",
                provenance="unverified_prior",
                verified=False,
            )
            # Upgrade goal-seeded / learning rows that match unverified priors
            if not row.verified and row.status not in ("mastered_verified", "recent", "older"):
                row.status = "baseline_due"
                row.provenance = "unverified_prior"
                row.verified = False
                row.due_at = now
                created += 1
    await db.flush()
    return created


def build_hifz_steps(today: dict[str, Any]) -> list[dict[str, Any]]:
    """Guided Daily Hifz: listen → repeat → recall → record → self-check per bucket."""
    steps: list[dict[str, Any]] = []
    order = [
        ("baseline_revision", "Baseline revision (unverified priors)"),
        ("sabaq", "Sabaq — new memorisation"),
        ("sabqi", "Sabqi — recent revision"),
        ("manzil", "Manzil — older revision"),
    ]
    for bucket, label in order:
        verses = today.get(bucket) or []
        for vk in verses:
            for phase in ("listening", "repetition", "recall", "recording", "self_check"):
                steps.append(
                    {
                        "verse_key": vk,
                        "bucket": bucket,
                        "phase": phase,
                        "label": label,
                        "player_path": f"/study/quran?verse={vk}&phase={phase}&from=self_study",
                        "verified_on_complete": phase == "self_check",
                    }
                )
    return steps


async def record_ss_quran_attempt(
    db: AsyncSession,
    learner: SelfStudyLearner,
    *,
    verse_key: str,
    phase: str,
    result: str,
    self_reported: bool = False,
) -> dict[str, Any]:
    """Record SS-scoped evidence and advance learner-scoped SRS schedule.

    Reuses revision_engine interval helpers. Never writes QuranAyahMastery.
    Self-reported practice is never verified mastery/Tajweed.
    """
    from app.modules.quran import memorisation_defaults as mem_defaults
    from app.modules.quran.revision_engine import _next_interval, _status_for_result

    await require_ss_quran_entitlement(db, learner.id)
    link = await get_link(db, learner.id)
    if link is None:
        raise HTTPException(status_code=404, detail="Quran programme not bound")
    row = await _get_or_create_ss_verse(
        db,
        learner_id=learner.id,
        programme_id=link.quran_programme_id,
        verse_key=verse_key,
    )
    now = datetime.now(timezone.utc)
    defaults = await mem_defaults.get_defaults(db)
    intervals = list(defaults.get("intervals_days") or [1, 3, 7, 14, 30])
    before_interval = _ss_interval_days(row)

    row.occasions = int(row.occasions or 0) + 1
    row.last_result = result

    if self_reported or phase != "self_check":
        row.verified = False
        if row.status not in ("mastered_verified",):
            # Keep baseline_due until a verified self-check clears it
            if row.status not in ("baseline_due", "unverified_prior"):
                row.status = "learning"
            row.provenance = "ss_self_reported" if self_reported else "ss_activity"
        _set_ss_interval(
            row,
            before_interval,
            extra={
                "phase": phase,
                "result": result,
                "self_reported": self_reported,
                "at": now.isoformat(),
            },
        )
    else:
        # Map learner result onto revision engine result vocabulary
        if result in ("remembered", "mastered", "pass"):
            eng_result = "mastered"
        elif result in ("needs_relearning", "forgot", "fail"):
            eng_result = "needs_relearning"
        elif result in ("needs_revision", "weak"):
            eng_result = "needs_revision"
        else:
            eng_result = "needs_revision"

        after_interval = _next_interval(intervals, before_interval, eng_result)
        engine_status = _status_for_result(eng_result, after_interval, intervals)
        due_after = now + timedelta(days=after_interval)

        if eng_result == "mastered":
            row.status = "mastered_verified" if after_interval >= (intervals[-1] if intervals else 30) else (
                "older" if engine_status == "older" else "recent"
            )
            if after_interval >= (intervals[-1] if intervals else 30):
                row.status = "mastered_verified"
            elif engine_status == "older":
                row.status = "older"
            else:
                row.status = "recent"
            row.verified = True
            row.provenance = "ss_self_check_verified"
        elif eng_result == "needs_relearning":
            row.status = "needs_relearning"
            row.verified = False
            row.provenance = "ss_self_check"
            due_after = now + timedelta(hours=12)
        else:
            row.status = "needs_revision"
            row.verified = False
            row.provenance = "ss_self_check"

        row.due_at = due_after
        _set_ss_interval(
            row,
            after_interval if eng_result != "needs_relearning" else intervals[0],
            extra={
                "phase": phase,
                "result": result,
                "engine_result": eng_result,
                "engine_status": engine_status,
                "interval_before": before_interval,
                "self_reported": False,
                "at": now.isoformat(),
            },
        )

    await db.flush()
    return {
        "verse_key": verse_key,
        "status": row.status,
        "verified": row.verified,
        "occasions": row.occasions,
        "due_at": row.due_at.isoformat() if row.due_at else None,
        "interval_days": _ss_interval_days(row),
        "tajweed_certified": False,
        "provenance": row.provenance,
        "schedule_scope": "self_study_quran_evidence",
    }


async def build_quran_weekly_report(db: AsyncSession, learner: SelfStudyLearner) -> dict[str, Any]:
    await require_ss_quran_entitlement(db, learner.id)
    link = await get_link(db, learner.id)
    ev = await load_ss_quran_evidence(db, learner.id)
    return {
        "learner_id": learner.id,
        "display_name": learner.display_name,
        "bound": link is not None,
        "programme_id": link.quran_programme_id if link else None,
        "readiness_pathway": link.readiness_pathway if link else None,
        "totals": {
            "verses_tracked": len(ev),
            "verified": sum(1 for e in ev if e.verified),
            "unverified_or_baseline": sum(
                1 for e in ev if e.status in ("unverified_prior", "baseline_due") or not e.verified
            ),
            "needs_revision": sum(1 for e in ev if e.status == "needs_revision"),
        },
        "sample_verified": [e.verse_key for e in ev if e.verified][:20],
        "sample_baseline_due": [e.verse_key for e in ev if e.status == "baseline_due"][:20],
        "fabricated": False,
        "tajweed_certified": False,
        "active_minutes_measured": None,
    }


async def quran_parent_guidance(
    db: AsyncSession, learner: SelfStudyLearner, *, lang: str = "en"
) -> list[dict[str, str]]:
    today = await build_ss_quran_today(db, learner)
    cards: list[dict[str, str]] = []
    t = today.get("today") or {}
    sabaq = t.get("sabaq") or []
    baseline = t.get("baseline_revision") or []
    if baseline:
        cards.append(
            {
                "id": "baseline_priors",
                "title": "مراجعة أساسية للمحفوظ غير الموثّق" if lang == "ar" else "Baseline for unverified priors",
                "body": (
                    f"ابدأ بمراجعة {len(baseline)} آية مبلغ عنها سابقًا دون اعتبارها متقنة."
                    if lang == "ar"
                    else f"Start with baseline revision of {len(baseline)} previously reported ayahs — they are not verified mastery."
                ),
            }
        )
    if sabaq:
        cards.append(
            {
                "id": "sabaq_today",
                "title": "السباق اليوم" if lang == "ar" else "Today's Sabaq",
                "body": (
                    f"الآيات الجديدة: {', '.join(sabaq[:5])}. استمع ثم كرّر ثم سجّل ثم تحقق."
                    if lang == "ar"
                    else f"New ayahs: {', '.join(sabaq[:5])}. Listen → repeat → record → self-check."
                ),
            }
        )
    cards.append(
        {
            "id": "no_tajweed_claim",
            "title": "لا شهادة تجويد تلقائية" if lang == "ar" else "No automatic Tajweed certification",
            "body": (
                "التقدم المعروض يعتمد على ممارسة موثّقة داخل الدراسة الذاتية فقط."
                if lang == "ar"
                else "Shown progress reflects Self Study verified practise only — never Tajweed certification."
            ),
        }
    )
    return cards
