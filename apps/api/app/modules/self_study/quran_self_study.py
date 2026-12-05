"""Self Study Quran product layer (Phase 4) — D4/D5/D6/D7.

Reuses Quran Foundation personal programme + revision engine.
Does not duplicate the Quran platform. Requires active quran/complete entitlement.
Prior memorisation stays unverified until evidence is collected.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.quran import QuranProgramme, QuranProgrammePrior
from app.models.self_study import SelfStudyLearner
from app.models.self_study_curriculum import SelfStudyQuranLearnerLink
from app.modules.self_study import entitlements as ss_ent
from app.modules.self_study import access as ss_access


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
    await engine.ensure_learning_cards(db, user_id=learner.user_id, verse_keys=keys)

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

    from app.modules.quran import revision_engine as engine

    # Re-load to avoid async lazy-load / MissingGreenlet on server_default columns
    prog = await db.get(QuranProgramme, link.quran_programme_id)
    if prog is None:
        raise HTTPException(status_code=500, detail="Linked Quran programme missing")
    raw = await engine.build_today_payload(db, user_id=learner.user_id, programme=prog)
    today = label_today_payload(raw, pathway=link.readiness_pathway)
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
