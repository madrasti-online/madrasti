"""Seed the PRIVATE pilot lesson «حَرْفُ الْبَاءِ» (H5P Course Presentation) and its test student.

Idempotent and non-destructive: it only inserts missing rows / refreshes the pilot's own rows.
It never touches other lessons, never publishes, never approves, never deletes.

What it does
  1. (optional, ``--restore-fixtures``) restores the two linked central-library lessons from the
     locked baseline snapshot **only when they are absent** (ids, activities and versions preserved).
     Needed on a fresh local DB; on a DB that already has the library it does nothing.
  2. creates/refreshes the pilot lesson (draft, approvals false, not school-distributed) with one
     H5P activity pointing at the unpacked package in ``apps/hub/public/h5p-content/pilot-letter-ba``.
     The human-recording jobs (recorder: «محمود», no TTS) are stored in ``library_meta.recording_jobs``
     so the existing recorder queue picks them up.
  3. makes the pilot reachable **only** by ``student@madrasti.online`` through the existing Self Study
     area (learner + active ``arabic`` subscription + one session for today).
     The user is created only if missing (local dev password documented in seed_mobile_demo.py).

Local use:
  .venv\\Scripts\\python.exe apps/api/scripts/pilot_h5p_ba/seed_pilot.py --restore-fixtures
Refuses to run against a non-local database unless ``--allow-remote`` is given.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
API_ROOT = HERE.parents[1]
REPO = API_ROOT.parents[1]
sys.path.insert(0, str(API_ROOT))
sys.path.insert(0, str(HERE))

import spec as S  # noqa: E402

from sqlalchemy import select  # noqa: E402

SNAPSHOT = REPO / "content" / "baselines" / "mad-ar-reference-2026-12-04" / "mad_ar_lessons_snapshot.json"
STUDENT_EMAIL = "student@madrasti.online"
LOCAL_DEV_PASSWORD = "Password123!"  # same documented local-dev password as seed_mobile_demo.py
PACKAGE_URL_DIR = f"/h5p-content/{S.PACKAGE_DIR}"


def _norm(text: str) -> str:
    import unicodedata
    import re

    t = unicodedata.normalize("NFC", text or "").replace("\u0640", "")
    return re.sub(r"\s+", " ", t).strip()


def group_key(text: str, mode: str) -> str:
    """Same recipe as recorder_routes._group_key (kept in sync by a test in verify step)."""
    return hashlib.sha256(f"{_norm(text)}|{mode or 'continuous'}".encode("utf-8")).hexdigest()[:24]


def recording_jobs(lesson_title: str) -> list[dict]:
    jobs = []
    for i, slot in enumerate(S.AUDIO_SLOTS, start=1):
        isolated = slot["mode"] == "isolated"
        jobs.append(
            {
                "id": f"{S.PILOT_EXTERNAL_ID}-AU{i:02d}",
                "text": slot["text"],
                "mode": slot["mode"],
                "visibility": "optional_playback",
                "recording_status": "queued_for_human",
                "alignment_status": "not_started",
                "text_revision": 1,
                "target_ref": f"h5p_slot:{slot['slot']}",
                "card_label_ar": slot["text"],
                "script_status": "pending_human_vocalization_approval",
                "source": "human_recorder_only",
                "ai_tts_forbidden": True,
                "required_for_activity": False,
                "must_review_before_recording": True,
                "review_required": True,
                "review_reason": "ops_force_human_letter_or_demo_cue",
                "human_letter_cue_kind": "isolated_letter_or_syllable" if isolated else "continuous_script",
                "recording_note_ar": S.RECORDER_NOTE_ISOLATED if isolated else S.RECORDER_NOTE_CONTINUOUS,
                "recorder_ar": S.RECORDER_NAME_AR,
                "pilot_slot": slot["slot"],
                "script_sha256": hashlib.sha256(_norm(slot["text"]).encode("utf-8")).hexdigest(),
                "publish_audio_button_only_if_approved": True,
                "activity_title_ar": lesson_title,
            }
        )
    return jobs


def assert_local(allow_remote: bool) -> None:
    from app.core.config import settings

    url = settings.database_url
    local = any(h in url for h in ("@127.0.0.1", "@localhost", "@[::1]"))
    if not local and not allow_remote:
        raise SystemExit("Refusing: DATABASE_URL is not local. Pass --allow-remote only after review.")


async def restore_fixture_lessons(db, ext_ids: list[str]) -> dict[str, int]:
    """Insert snapshot lessons that are missing (never overwrites an existing lesson)."""
    from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion

    snap = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    by_ext = {l["external_id"]: l for l in snap["lessons"]}
    out: dict[str, int] = {}
    for ext in ext_ids:
        row = (await db.execute(select(StudyLesson).where(StudyLesson.external_id == ext))).scalar_one_or_none()
        if row is not None:
            out[ext] = int(row.id)
            continue
        src = by_ext.get(ext)
        if src is None:
            raise SystemExit(f"{ext} not found in baseline snapshot")
        lesson = StudyLesson(
            id=int(src["id"]),
            slug=src["slug"],
            title=src["title"],
            description=src.get("description"),
            age_band=src["age_band"],
            category=src["category"],
            proficiency=src.get("proficiency"),
            difficulty=src.get("difficulty"),
            estimated_minutes=src.get("estimated_minutes"),
            tags_json=json.dumps(src.get("tags") or [], ensure_ascii=False),
            status=src.get("status") or "draft",
            school_distributed=bool(src.get("school_distributed")),
            external_id=ext,
            external_revision=src.get("external_revision"),
            library_meta_json=json.dumps(src.get("library_meta") or {}, ensure_ascii=False),
            linguistic_approved=bool(src.get("linguistic_approved")),
            educational_approved=bool(src.get("educational_approved")),
            current_version=int(src.get("current_version") or 1),
            cover_url=src.get("cover_url"),
        )
        db.add(lesson)
        await db.flush()
        db.add(
            StudyLessonVersion(
                lesson_id=lesson.id,
                version=lesson.current_version,
                status=src.get("version_status") or "draft",
                content_json=json.dumps(src.get("content") or {}, ensure_ascii=False),
                objectives=src.get("objectives"),
                change_note="restored from locked MAD-AR baseline snapshot (local fixture)",
            )
        )
        for a in src.get("activities") or []:
            db.add(
                StudyActivity(
                    id=int(a["id"]),
                    lesson_id=lesson.id,
                    lesson_version=lesson.current_version,
                    activity_type=a["activity_type"],
                    title=a["title"],
                    description=a.get("description"),
                    engine=a.get("engine") or "custom",
                    payload_json=json.dumps(a.get("payload") or {}, ensure_ascii=False),
                    h5p_package_path=a.get("h5p_package_path"),
                    max_score=int(a.get("max_score") or 100),
                    sequence=int(a.get("sequence") or 0),
                    standalone_available=bool(a.get("standalone_available")),
                    depends_on_lesson=bool(a.get("depends_on_lesson", True)),
                    estimated_minutes=a.get("estimated_minutes"),
                )
            )
        await db.flush()
        out[ext] = int(lesson.id)
        print(f"  restored fixture {ext} -> lesson id {lesson.id}")
    return out


async def ensure_pilot_lesson(db, practice: dict[str, int]) -> int:
    from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion

    primary_ext = S.PRIMARY_LINKED_EXTERNAL_ID
    primary = await db.get(StudyLesson, practice[primary_ext])
    library_meta = {
        "pilot": {
            "kind": "h5p_course_presentation",
            "private": True,
            "audience": [STUDENT_EMAIL],
            "linked_library_external_ids": list(practice.keys()),
            "note_ar": "درس تجريبي خاص — لا يُنشر ولا يُوزَّع على المدارس.",
        },
        "recording_jobs": recording_jobs(S.PILOT_TITLE),
        "no_tts": True,
        "recorder_ar": S.RECORDER_NAME_AR,
    }
    content = {
        "locale": "ar",
        "direction": "rtl",
        "player_mode": "h5p_course",
        "pages": [],
        "images": [],
        "pilot": {"package": PACKAGE_URL_DIR, "slides": [s["title"] for s in S.SLIDES.values()]},
    }
    row = (await db.execute(select(StudyLesson).where(StudyLesson.slug == S.PILOT_SLUG))).scalar_one_or_none()
    if row is None:
        row = StudyLesson(
            slug=S.PILOT_SLUG,
            title=S.PILOT_TITLE,
            description="درس تفاعلي تجريبي (شرائح تفاعلية) — مسار خاص للاختبار.",
            age_band=primary.age_band,
            category=primary.category,
            difficulty="easy",
            estimated_minutes=8,
            tags_json=json.dumps(["pilot", "الباء", "letters"], ensure_ascii=False),
            status="draft",
            school_distributed=False,
            external_id=S.PILOT_EXTERNAL_ID,
            external_revision=1,
            library_meta_json=json.dumps(library_meta, ensure_ascii=False),
            linguistic_approved=False,
            educational_approved=False,
            current_version=1,
            cover_url=primary.cover_url,
        )
        db.add(row)
        await db.flush()
        db.add(
            StudyLessonVersion(
                lesson_id=row.id,
                version=1,
                status="draft",
                content_json=json.dumps(content, ensure_ascii=False),
                objectives="يتعرّف الطفل إلى حرف الباء وأشكاله وحركاته القصيرة وكتابته.",
                change_note="private H5P Course Presentation pilot",
            )
        )
        print(f"  created pilot lesson id {row.id}")
    else:
        # refresh the pilot's own metadata only; keep status / approvals as they are
        row.title = S.PILOT_TITLE
        row.library_meta_json = json.dumps(library_meta, ensure_ascii=False)
        ver = (
            await db.execute(
                select(StudyLessonVersion).where(
                    StudyLessonVersion.lesson_id == row.id, StudyLessonVersion.version == row.current_version
                )
            )
        ).scalar_one_or_none()
        if ver is not None:
            ver.content_json = json.dumps(content, ensure_ascii=False)
        print(f"  refreshed pilot lesson id {row.id}")

    payload = {
        "slide_count": len(S.SLIDES),
        "custom_css": f"{PACKAGE_URL_DIR}/pilot.css",
        "practice": {
            "lesson_id": practice[primary_ext],
            "lesson_ids": list(practice.values()),
            "external_id": primary_ext,
        },
        "pilot": True,
    }
    act = (
        await db.execute(
            select(StudyActivity).where(StudyActivity.lesson_id == row.id, StudyActivity.engine == "h5p")
        )
    ).scalar_one_or_none()
    if act is None:
        db.add(
            StudyActivity(
                lesson_id=row.id,
                lesson_version=row.current_version,
                activity_type="h5p_course_presentation",
                title=S.PILOT_TITLE,
                description="H5P Course Presentation",
                engine="h5p",
                payload_json=json.dumps(payload, ensure_ascii=False),
                h5p_package_path=PACKAGE_URL_DIR,
                max_score=100,
                sequence=1,
                standalone_available=False,
                depends_on_lesson=True,
                estimated_minutes=8,
            )
        )
    else:
        act.payload_json = json.dumps(payload, ensure_ascii=False)
        act.h5p_package_path = PACKAGE_URL_DIR
    await db.flush()
    return int(row.id)


async def ensure_student(
    db, pilot_id: int, practice: dict[str, int], with_school_membership: bool, live: bool = False
) -> None:
    from app.core.security import hash_password
    from app.models import GlobalRole, Membership, MembershipRole, Organisation, User
    from app.models.self_study import SelfStudyLearner, SelfStudyPlan, SelfStudySubscription
    from app.models.self_study_curriculum import SelfStudySession

    user = (await db.execute(select(User).where(User.email == STUDENT_EMAIL))).scalar_one_or_none()
    if user is None and live:
        raise SystemExit(f"--live: {STUDENT_EMAIL} does not exist; refusing to create an account with a known password.")
    if user is None:
        user = User(
            email=STUDENT_EMAIL,
            full_name="طالب تجريبي",
            password_hash=hash_password(LOCAL_DEV_PASSWORD),
            is_active=True,
            global_role=GlobalRole.user,
            preferred_language="ar",
        )
        db.add(user)
        await db.flush()
        print(f"  created user {STUDENT_EMAIL} (local dev password)")
    if with_school_membership:
        org = (await db.execute(select(Organisation).order_by(Organisation.id).limit(1))).scalar_one_or_none()
        if org is not None:
            m = (
                await db.execute(
                    select(Membership).where(
                        Membership.user_id == user.id,
                        Membership.organisation_id == org.id,
                        Membership.role == MembershipRole.student,
                    )
                )
            ).scalar_one_or_none()
            if m is None:
                db.add(Membership(user_id=user.id, organisation_id=org.id, role=MembershipRole.student))

    learner = (await db.execute(select(SelfStudyLearner).where(SelfStudyLearner.user_id == user.id))).scalar_one_or_none()
    if learner is None and live:
        raise SystemExit("--live: the test student has no Self Study learner profile; create it in the app first.")
    if learner is None:
        learner = SelfStudyLearner(
            user_id=user.id,
            display_name="طالب تجريبي",
            learner_kind="child",
            age_years=6,
            age_band="4-6",
            preferred_language="ar",
            parental_consent_at=datetime.now(timezone.utc),
            status="active",
        )
        db.add(learner)
        await db.flush()
        print(f"  created self-study learner id {learner.id}")

    plan = (await db.execute(select(SelfStudyPlan).where(SelfStudyPlan.code == "arabic"))).scalar_one_or_none()
    if plan is None:
        # live DBs may only have test plans: reuse an existing arabic-scope plan, never create one
        plan = (
            await db.execute(
                select(SelfStudyPlan)
                .where(SelfStudyPlan.product_scope == "arabic")
                .order_by(SelfStudyPlan.is_active.desc(), SelfStudyPlan.id)
                .limit(1)
            )
        ).scalar_one_or_none()
    if plan is None:
        raise SystemExit("No arabic-scope Self Study plan exists — run the Self Study seed first.")
    today = date.today()
    sub = (
        await db.execute(
            select(SelfStudySubscription).where(
                SelfStudySubscription.learner_id == learner.id,
                SelfStudySubscription.product_scope == "arabic",
                SelfStudySubscription.status == "active",
            )
        )
    ).scalar_one_or_none()
    if sub is None:
        db.add(
            SelfStudySubscription(
                learner_id=learner.id,
                plan_id=plan.id,
                product_scope="arabic",
                status="active",
                starts_on=today - timedelta(days=1),
                renews_on=today + timedelta(days=30 if live else 365),
                payment_provider="pilot_fixture",
                meta_json=json.dumps({"pilot": True, "note": "no real payment; remove after the pilot"}),
            )
        )
    else:
        sub.renews_on = max(sub.renews_on or today, today + timedelta(days=30))

    objectives = {
        "lesson_ids": [pilot_id, *practice.values()],
        "activities": [{"lesson_id": pilot_id, "title": S.PILOT_TITLE}],
        "estimated_minutes": 8,
        "why_ar": "درس تفاعلي تجريبي لتعلّم حرف الباء.",
        "pilot": True,
    }
    sess = (
        await db.execute(
            select(SelfStudySession).where(
                SelfStudySession.learner_id == learner.id, SelfStudySession.lesson_id == pilot_id
            )
        )
    ).scalar_one_or_none()
    if sess is None:
        db.add(
            SelfStudySession(
                learner_id=learner.id,
                scheduled_on=today,
                session_kind="lesson",
                status="upcoming",
                lesson_id=pilot_id,
                objectives_json=json.dumps(objectives, ensure_ascii=False),
                sequence_index=0,
            )
        )
        print("  created today's self-study session")
    else:
        sess.scheduled_on = today
        sess.status = "upcoming"
        sess.objectives_json = json.dumps(objectives, ensure_ascii=False)
    await db.flush()


async def main(args: argparse.Namespace) -> None:
    assert_local(args.allow_remote)
    import app.modules  # noqa: F401  (register models)
    from app.db.session import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        if args.restore_fixtures:
            practice = await restore_fixture_lessons(db, S.LINKED_LIBRARY_EXTERNAL_IDS)
        else:
            from app.models.study import StudyLesson

            practice = {}
            for ext in S.LINKED_LIBRARY_EXTERNAL_IDS:
                r = (await db.execute(select(StudyLesson).where(StudyLesson.external_id == ext))).scalar_one_or_none()
                if r is None:
                    raise SystemExit(f"{ext} missing — rerun with --restore-fixtures (local only)")
                practice[ext] = int(r.id)
        pilot_id = await ensure_pilot_lesson(db, practice)
        await ensure_student(
            db,
            pilot_id,
            practice,
            with_school_membership=not (args.no_school_membership or args.live),
            live=args.live,
        )
        if args.dry_run:
            await db.rollback()
            print("DRY RUN: nothing was written (rolled back).")
        else:
            await db.commit()
    print(f"OK pilot_lesson_id={pilot_id} linked={practice}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--restore-fixtures", action="store_true")
    ap.add_argument("--allow-remote", action="store_true")
    ap.add_argument("--no-school-membership", action="store_true")
    ap.add_argument(
        "--live",
        action="store_true",
        help="production-safe mode: no fixtures, never creates the user/learner/plan, 30-day pilot subscription",
    )
    ap.add_argument("--dry-run", action="store_true", help="run everything, then roll back")
    a = ap.parse_args()
    if a.live and a.restore_fixtures:
        raise SystemExit("--live and --restore-fixtures are mutually exclusive")
    asyncio.run(main(a))
