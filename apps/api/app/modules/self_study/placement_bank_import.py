"""Idempotent import of placement question banks (preserve original Arabic + answer keys)."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study import PlacementBank, PlacementQuestion, PlacementQuestionVersion

BANK_CANDIDATES = [
    Path(__file__).resolve().parents[5] / "content" / "self-study" / "placement" / "madrasti-arabic-placement-v1.json",
    Path(__file__).resolve().parents[4] / "content" / "self-study" / "placement" / "madrasti-arabic-placement-v1.json",
    Path.cwd() / "content" / "self-study" / "placement" / "madrasti-arabic-placement-v1.json",
    Path.cwd().parent / "content" / "self-study" / "placement" / "madrasti-arabic-placement-v1.json",
]


def resolve_bank_path(explicit: str | Path | None = None) -> Path:
    if explicit:
        p = Path(explicit)
        if not p.is_file():
            raise FileNotFoundError(str(p))
        return p
    for p in BANK_CANDIDATES:
        if p.is_file():
            return p
    raise FileNotFoundError("madrasti-arabic-placement-v1.json not found under content/self-study/placement/")


def _content_hash(question: dict[str, Any]) -> str:
    # Hash stable educational fields only (preserve answers; ignore volatile wrappers)
    payload = {
        "id": question.get("id"),
        "age_band": question.get("age_band"),
        "skill": question.get("skill"),
        "difficulty": question.get("difficulty"),
        "type": question.get("type"),
        "prompt_ar": question.get("prompt_ar"),
        "options": question.get("options"),
        "correct_option_id": question.get("correct_option_id"),
        "explanation_ar": question.get("explanation_ar"),
        "media": question.get("media"),
        "scoring": question.get("scoring"),
        "status": question.get("status"),
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def validate_bank_json(data: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if data.get("schema_version") is None:
        errors.append("missing schema_version")
    if not data.get("bank_id"):
        errors.append("missing bank_id")
    questions = data.get("questions")
    if not isinstance(questions, list) or not questions:
        errors.append("questions must be a non-empty list")
        return errors
    ids: list[str] = []
    for i, q in enumerate(questions):
        qid = q.get("id")
        if not qid:
            errors.append(f"questions[{i}] missing id")
            continue
        ids.append(qid)
        for req in ("age_band", "skill", "difficulty", "type", "prompt_ar", "options", "correct_option_id"):
            if q.get(req) is None:
                errors.append(f"{qid}: missing {req}")
        opts = q.get("options") or []
        opt_ids = {o.get("id") for o in opts if isinstance(o, dict)}
        if q.get("correct_option_id") not in opt_ids:
            errors.append(f"{qid}: correct_option_id not in options")
        if q.get("type") == "audio_single_choice":
            media = q.get("media") or {}
            if media.get("learner_transcript_visible"):
                errors.append(f"{qid}: learner transcript must not be visible")
    dupes = [qid for qid, c in Counter(ids).items() if c > 1]
    for qid in dupes:
        errors.append(f"duplicate question id: {qid}")
    return errors


def coverage_report(questions: list[dict[str, Any]]) -> dict[str, Any]:
    usable = [
        q
        for q in questions
        if q.get("type") != "audio_single_choice"
        and q.get("status") != "blocked_audio_required"
    ]
    listening_blocked = [
        q for q in questions if q.get("skill") == "listening" or q.get("type") == "audio_single_choice"
    ]
    by_age = Counter(q.get("age_band") for q in usable)
    by_skill = Counter(q.get("skill") for q in usable)
    by_diff = Counter(q.get("difficulty") for q in usable)
    gaps: list[dict[str, Any]] = []
    for age in ("4-6", "7-9", "10-12", "13-16"):
        for skill in ("letters", "vowels", "word_decoding", "vocabulary", "reading", "grammar", "writing", "morphology", "syntax"):
            n = sum(1 for q in usable if q.get("age_band") == age and q.get("skill") == skill)
            if n < 3:
                gaps.append({"age_band": age, "skill": skill, "count": n, "minimum_desired": 3})
    gaps.append(
        {
            "age_band": "adult",
            "skill": "*",
            "count": 0,
            "minimum_desired": 1,
            "note": "No adult age-band items in bank",
        }
    )
    return {
        "total": len(questions),
        "usable_text": len(usable),
        "listening_blocked": len(listening_blocked),
        "by_age_band": dict(by_age),
        "by_skill": dict(by_skill),
        "by_difficulty": dict(by_diff),
        "coverage_gaps": gaps,
    }


async def import_placement_bank(
    db: AsyncSession,
    *,
    path: Path | None = None,
    dry_run: bool = False,
) -> dict[str, Any]:
    bank_path = resolve_bank_path(path)
    data = json.loads(bank_path.read_text(encoding="utf-8"))
    errors = validate_bank_json(data)
    if errors:
        return {"ok": False, "dry_run": dry_run, "errors": errors, "path": str(bank_path)}

    bank_id = data["bank_id"]
    questions: list[dict[str, Any]] = data["questions"]
    coverage = coverage_report(questions)

    if dry_run:
        return {
            "ok": True,
            "dry_run": True,
            "bank_id": bank_id,
            "status": data.get("status", "draft"),
            "question_count": len(questions),
            "coverage": coverage,
            "path": str(bank_path),
        }

    bank = (
        await db.execute(select(PlacementBank).where(PlacementBank.bank_id == bank_id))
    ).scalar_one_or_none()
    if bank is None:
        bank = PlacementBank(bank_id=bank_id)
        db.add(bank)

    bank.schema_version = str(data.get("schema_version") or "1.0.0")
    bank.language = data.get("language") or "ar"
    bank.subject = data.get("subject") or "arabic"
    # Never auto-publish; preserve draft until educational approval
    bank.status = "draft" if data.get("status") in (None, "draft") else "draft"
    bank.educational_approved = False
    policy = data.get("placement_policy_proposal") or {}
    bank.calibration_status = policy.get("status") or "requires_calibration"
    bank.source_path = str(bank_path)
    bank.notes_json = json.dumps(data.get("notes_ar") or [], ensure_ascii=False)
    bank.policy_json = json.dumps(policy, ensure_ascii=False)
    bank.counts_json = json.dumps(data.get("counts") or coverage, ensure_ascii=False)

    inserted = 0
    updated = 0
    unchanged = 0
    for q in questions:
        qid = q["id"]
        chash = _content_hash(q)
        audio_approved = False
        if q.get("type") == "audio_single_choice":
            media = q.get("media") or {}
            audio_approved = bool(media.get("asset_id")) and q.get("status") not in (
                "blocked_audio_required",
                "draft_review_required",
            )
        row = (
            await db.execute(
                select(PlacementQuestion).where(
                    PlacementQuestion.bank_id == bank_id,
                    PlacementQuestion.question_id == qid,
                )
            )
        ).scalar_one_or_none()
        if row is None:
            row = PlacementQuestion(
                bank_id=bank_id,
                question_id=qid,
                age_band=q["age_band"],
                skill=q["skill"],
                difficulty=int(q["difficulty"]),
                question_type=q["type"],
                status=q.get("status") or "draft_review_required",
                audio_approved=audio_approved,
                current_version=1,
                prompt_ar=q["prompt_ar"],
                options_json=json.dumps(q.get("options") or [], ensure_ascii=False),
                correct_option_id=str(q["correct_option_id"]),
                explanation_ar=q.get("explanation_ar"),
                media_json=json.dumps(q.get("media"), ensure_ascii=False) if q.get("media") is not None else None,
                scoring_json=json.dumps(q.get("scoring") or {}, ensure_ascii=False),
                content_hash=chash,
            )
            db.add(row)
            db.add(
                PlacementQuestionVersion(
                    bank_id=bank_id,
                    question_id=qid,
                    version=1,
                    payload_json=json.dumps(q, ensure_ascii=False),
                    content_hash=chash,
                )
            )
            inserted += 1
            continue

        if row.content_hash == chash:
            unchanged += 1
            continue

        new_ver = int(row.current_version or 1) + 1
        row.age_band = q["age_band"]
        row.skill = q["skill"]
        row.difficulty = int(q["difficulty"])
        row.question_type = q["type"]
        row.status = q.get("status") or row.status
        row.audio_approved = audio_approved
        row.current_version = new_ver
        row.prompt_ar = q["prompt_ar"]
        row.options_json = json.dumps(q.get("options") or [], ensure_ascii=False)
        row.correct_option_id = str(q["correct_option_id"])
        row.explanation_ar = q.get("explanation_ar")
        row.media_json = json.dumps(q.get("media"), ensure_ascii=False) if q.get("media") is not None else None
        row.scoring_json = json.dumps(q.get("scoring") or {}, ensure_ascii=False)
        row.content_hash = chash
        db.add(
            PlacementQuestionVersion(
                bank_id=bank_id,
                question_id=qid,
                version=new_ver,
                payload_json=json.dumps(q, ensure_ascii=False),
                content_hash=chash,
            )
        )
        updated += 1

    await db.flush()
    return {
        "ok": True,
        "dry_run": False,
        "bank_id": bank_id,
        "status": bank.status,
        "educational_approved": bank.educational_approved,
        "calibration_status": bank.calibration_status,
        "inserted": inserted,
        "updated": updated,
        "unchanged": unchanged,
        "question_count": len(questions),
        "coverage": coverage,
        "path": str(bank_path),
    }


def question_public_view(row: PlacementQuestion) -> dict[str, Any]:
    """Student-facing question — never expose correct answers or listening transcripts."""
    options = json.loads(row.options_json or "[]")
    media = json.loads(row.media_json) if row.media_json else None
    public_media = None
    if media and row.audio_approved:
        public_media = {
            "type": media.get("type"),
            "asset_id": media.get("asset_id"),
        }
    return {
        "id": row.question_id,
        "version": row.current_version,
        "age_band": row.age_band,
        "skill": row.skill,
        "difficulty": row.difficulty,
        "type": row.question_type,
        "prompt_ar": row.prompt_ar,
        "options": [{"id": o.get("id"), "text_ar": o.get("text_ar")} for o in options],
        "media": public_media,
    }
