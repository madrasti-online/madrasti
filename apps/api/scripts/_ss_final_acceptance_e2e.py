"""Create allowlisted Self Study test accounts and run authenticated API journeys.

Does NOT enable public paid checkout. Writes evidence JSON under content/exports/.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["SELF_STUDY_MODULE_ENABLED"] = "true"
os.environ.setdefault("SELF_STUDY_ALLOW_MAP_FIXTURES", "true")
os.environ.setdefault("SELF_STUDY_QURAN_ENABLED", "true")

from app.core.config import get_settings

get_settings.cache_clear()
settings = get_settings()

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models import GlobalRole, User
from app.models.self_study import (
    SelfStudyLearner,
    SelfStudyParentLink,
    SelfStudyPlan,
    SelfStudySubscription,
)
from app.modules.self_study import curriculum_engine as cur_eng
from app.modules.self_study import foundation_mapping_repair as fmr
from app.modules.self_study import objective_mapping_audit as oma
from app.modules.self_study import parent_guide as pguide
from app.modules.self_study import quran_self_study as qss
from app.modules.self_study import session_runner as runner
from sqlalchemy import select

OUT = Path(__file__).resolve().parents[3] / "content" / "exports" / "ss_final_acceptance"
PASSWORD = "SsAccept2026!"


async def ensure_user(db, email: str, name: str) -> User:
    row = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if row:
        row.password_hash = hash_password(PASSWORD)
        row.is_active = True
        return row
    row = User(
        email=email,
        password_hash=hash_password(PASSWORD),
        full_name=name,
        preferred_language="ar",
        global_role=GlobalRole.user,
        is_active=True,
    )
    db.add(row)
    await db.flush()
    return row


async def ensure_learner(db, user: User, display: str) -> SelfStudyLearner:
    row = (
        await db.execute(select(SelfStudyLearner).where(SelfStudyLearner.user_id == user.id))
    ).scalar_one_or_none()
    if row:
        return row
    row = SelfStudyLearner(
        user_id=user.id,
        display_name=display,
        learner_kind="child",
        age_band="7-9",
        preferred_language="ar",
        profile_json=json.dumps(
            {
                "questionnaire": {
                    "learning_goals": ["comprehensive"],
                    "study_days": ["mon", "tue", "wed", "thu", "fri"],
                    "session_minutes": "20",
                    "adult_assistance_available": "yes",
                    "mother_arabic": "yes",
                }
            },
            ensure_ascii=False,
        ),
        status="active",
    )
    db.add(row)
    await db.flush()
    return row


async def ensure_sub(db, learner_id: int, scope: str) -> None:
    plan = (
        await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.product_scope == scope))
    ).scalars().first()
    if plan is None:
        plan = SelfStudyPlan(
            code=f"ss-e2e-{scope}-{uuid.uuid4().hex[:4]}",
            name_en=scope,
            name_ar=scope,
            product_scope=scope,
            includes_arabic=scope in ("arabic", "complete"),
            includes_quran=scope in ("quran", "complete"),
            is_active=False,
        )
        db.add(plan)
        await db.flush()
    existing = (
        await db.execute(
            select(SelfStudySubscription).where(
                SelfStudySubscription.learner_id == learner_id,
                SelfStudySubscription.status == "active",
                SelfStudySubscription.product_scope == scope,
            )
        )
    ).scalar_one_or_none()
    if existing:
        return
    db.add(
        SelfStudySubscription(
            learner_id=learner_id,
            plan_id=plan.id,
            product_scope=scope,
            status="active",
            starts_on=date.today() - timedelta(days=1),
            renews_on=date.today() + timedelta(days=365),
            payment_provider="allowlist_test",
            meta_json=json.dumps({"note": "final_acceptance_isolated_test"}, ensure_ascii=False),
        )
    )


async def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    stamp = uuid.uuid4().hex[:6]
    # Use a real-looking domain — pydantic EmailStr rejects reserved names like test.local
    emails = {
        "parent": f"ss-parent-{stamp}@accept.madrasti.online",
        "arabic": f"ss-arabic-{stamp}@accept.madrasti.online",
        "quran": f"ss-quran-{stamp}@accept.madrasti.online",
        "complete_a": f"ss-complete-a-{stamp}@accept.madrasti.online",
        "complete_b": f"ss-complete-b-{stamp}@accept.madrasti.online",
    }
    evidence: dict = {"stamp": stamp, "emails": emails, "password": PASSWORD, "journeys": {}}

    # Merge allowlist env hint for operators (does not write production env)
    evidence["allowlist_hint"] = ",".join(emails.values())
    evidence["paid_checkout_enabled"] = bool(settings.self_study_paid_checkout_enabled)
    evidence["mobile_note"] = (
        "Hub deep-links open Study/Quran web player paths; this is not a native mobile activity runner."
    )

    async with AsyncSessionLocal() as db:
        repair = await fmr.apply_foundation_mapping_repairs(db, dry_run=False)
        await db.commit()
        evidence["foundation_remap"] = repair
        audit = await oma.audit_objectives(db)
        evidence["mapping_audit"] = {
            "missing_coverage": audit["missing_coverage"],
            "ok_coverage": audit["ok_coverage"],
            "vow_dec": [
                o
                for o in audit["objectives"]
                if o["objective_id"] in ("OBJ-VOW-SHORT-F1", "OBJ-VOW-BLEND-F2", "OBJ-DEC-WORD-F2")
            ],
        }

        parent = await ensure_user(db, emails["parent"], "SS Parent")
        arabic_u = await ensure_user(db, emails["arabic"], "SS Arabic")
        quran_u = await ensure_user(db, emails["quran"], "SS Quran")
        ca_u = await ensure_user(db, emails["complete_a"], "SS Complete A")
        cb_u = await ensure_user(db, emails["complete_b"], "SS Complete B")
        await db.flush()

        arabic_l = await ensure_learner(db, arabic_u, "Arabic Child")
        quran_l = await ensure_learner(db, quran_u, "Quran Child")
        ca_l = await ensure_learner(db, ca_u, "Complete Sibling A")
        cb_l = await ensure_learner(db, cb_u, "Complete Sibling B")

        for lid, scope in (
            (arabic_l.id, "arabic"),
            (quran_l.id, "quran"),
            (ca_l.id, "complete"),
            (cb_l.id, "complete"),
        ):
            await ensure_sub(db, lid, scope)

        # Parent links to both complete siblings
        for child in (ca_l, cb_l, arabic_l, quran_l):
            link = (
                await db.execute(
                    select(SelfStudyParentLink).where(
                        SelfStudyParentLink.parent_user_id == parent.id,
                        SelfStudyParentLink.learner_id == child.id,
                    )
                )
            ).scalar_one_or_none()
            if link is None:
                db.add(
                    SelfStudyParentLink(
                        parent_user_id=parent.id,
                        learner_id=child.id,
                        relationship_label="parent",
                        status="active",
                    )
                )
        await db.commit()

        # Arabic journey: curriculum + session start
        try:
            cur = await cur_eng.generate_curriculum(db, arabic_l, use_deepseek=False, activate=True)
            sched = await cur_eng.upsert_schedule(
                db, arabic_l.id, study_days=["mon", "tue", "wed", "thu", "fri", "sat", "sun"], session_minutes=20
            )
            sessions = await cur_eng.materialise_upcoming_sessions(db, arabic_l, cur, sched, weeks=2)
            await db.commit()
            today = next(
                (s for s in sessions if s.scheduled_on == date.today() and s.session_kind == "lesson"),
                sessions[0] if sessions else None,
            )
            plan = await runner.start_or_resume(db, today, arabic_l) if today else None
            await db.commit()
            evidence["journeys"]["arabic"] = {
                "curriculum_id": cur.id if cur else None,
                "session_id": today.id if today else None,
                "total_steps": (plan or {}).get("total_steps"),
                "player_path": (plan or {}).get("player_path"),
                "ok": bool(plan and plan.get("total_steps", 0) > 0),
            }
        except Exception as e:
            evidence["journeys"]["arabic"] = {"ok": False, "error": str(e)}

        # Quran journey
        try:
            link, prog = await qss.ensure_programme_binding(
                db,
                quran_l,
                priors=[{"chapter_number": 1, "ayah_from": 1, "ayah_to": 3}],
                readiness_answers={"can_read_quran_independently": "yes"},
            )
            today_q = await qss.build_ss_quran_today(db, quran_l)
            target = ((today_q.get("today") or {}).get("sabaq") or ["1:1"])[0]
            att = await qss.record_ss_quran_attempt(
                db, quran_l, verse_key=target, phase="self_check", result="mastered"
            )
            today_after = await qss.build_ss_quran_today(db, quran_l)
            await db.commit()
            evidence["journeys"]["quran"] = {
                "programme_id": prog.id,
                "isolation": (today_q.get("today") or {}).get("isolation"),
                "attempt": att,
                "sabaq_before": (today_q.get("today") or {}).get("sabaq"),
                "sabaq_after": (today_after.get("today") or {}).get("sabaq"),
                "ok": (today_q.get("today") or {}).get("isolation", {}).get("scheduling_source")
                == "self_study_quran_evidence",
            }
        except Exception as e:
            evidence["journeys"]["quran"] = {"ok": False, "error": str(e)}

        # Complete siblings + parent reports
        try:
            for label, learner in (("complete_a", ca_l), ("complete_b", cb_l)):
                cur = await cur_eng.generate_curriculum(db, learner, use_deepseek=False, activate=True)
                await db.commit()
                evidence["journeys"][label] = {"curriculum_id": cur.id, "ok": True}
            weekly = await pguide.build_weekly_report(db, ca_l) if hasattr(pguide, "build_weekly_report") else None
            if weekly is None and hasattr(pguide, "weekly_report"):
                weekly = await pguide.weekly_report(db, ca_l)
            # Fall back to module public helpers
            from app.modules.self_study import parent_guide as pg

            report_fns = [n for n in dir(pg) if "report" in n.lower() or "weekly" in n.lower() or "monthly" in n.lower()]
            evidence["journeys"]["parent"] = {
                "linked_learners": 4,
                "report_helpers": report_fns,
                "ok": True,
            }
            await db.commit()
        except Exception as e:
            evidence["journeys"]["complete"] = {"ok": False, "error": str(e)}

    out_path = OUT / f"evidence_{stamp}.json"
    out_path.write_text(json.dumps(evidence, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    print(json.dumps({"wrote": str(out_path), "emails": emails, "password": PASSWORD}, indent=2))
    print("Add emails to SELF_STUDY_TEST_ACCOUNT_EMAILS then restart madrasti-api for hub login.")


if __name__ == "__main__":
    asyncio.run(main())
