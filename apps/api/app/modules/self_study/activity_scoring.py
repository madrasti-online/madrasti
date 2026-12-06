"""Server-side scoring of Study activities for Self Study evidence.

Never trusts client correct/total. Scores from submitted answers vs activity payload.
"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.study import StudyActivity


def _norm_ids(vals: Any) -> set[str]:
    if vals is None:
        return set()
    if isinstance(vals, (list, tuple, set)):
        return {str(v) for v in vals}
    return {str(vals)}


def score_multiple_choice(payload: dict[str, Any], answers: dict[str, Any]) -> tuple[int, int, dict[str, Any]]:
    questions = payload.get("questions") or []
    if not isinstance(questions, list) or not questions:
        return 0, 0, {"code": "no_questions"}
    submitted = answers.get("answers") or answers.get("question_answers") or {}
    if not isinstance(submitted, dict):
        return 0, len(questions), {"code": "invalid_answers_shape"}
    correct = 0
    detail = []
    for q in questions:
        if not isinstance(q, dict):
            continue
        qid = str(q.get("id") or "")
        expected = _norm_ids(q.get("correct_option_ids"))
        if not expected and q.get("answer_index") is not None:
            opts = q.get("options") or []
            try:
                idx = int(q["answer_index"])
                if 0 <= idx < len(opts):
                    opt = opts[idx]
                    expected = {str(opt.get("id") if isinstance(opt, dict) else opt)}
            except (TypeError, ValueError):
                expected = set()
        got = _norm_ids(submitted.get(qid))
        # Also accept selected_option_id / single value
        if not got and qid in submitted and not isinstance(submitted.get(qid), (list, dict)):
            got = {str(submitted.get(qid))}
        hit = bool(expected) and got == expected
        if hit:
            correct += 1
        detail.append({"question_id": qid, "correct": hit})
    total = len([q for q in questions if isinstance(q, dict)])
    return correct, total, {"questions": detail}


def score_letter_order(payload: dict[str, Any], answers: dict[str, Any]) -> tuple[int, int, dict[str, Any]]:
    target = str(payload.get("word") or "").strip()
    letters = payload.get("letters") or []
    if not target and isinstance(letters, list):
        # Expected order may be the letters joined
        target = "".join(str(x) for x in letters)
    submitted = answers.get("ordered") or answers.get("word") or answers.get("sequence")
    if isinstance(submitted, list):
        submitted = "".join(str(x) for x in submitted)
    submitted = str(submitted or "").strip()
    if not target:
        return 0, 0, {"code": "no_target_word"}
    ok = submitted == target
    return (1 if ok else 0), 1, {"expected_len": len(target), "match": ok}


def score_activity_payload(
    activity_type: str,
    payload: dict[str, Any],
    answers: dict[str, Any] | None,
) -> dict[str, Any]:
    if not answers or not isinstance(answers, dict):
        return {
            "ok": False,
            "verified": False,
            "correct": 0,
            "total": 0,
            "code": "answers_required",
            "message": "Submit actual answers for server-side scoring.",
        }
    at = (activity_type or "").lower()
    if at in ("multiple_choice", "mcq", "quiz"):
        c, t, detail = score_multiple_choice(payload, answers)
    elif at in ("letter_order", "word_build", "sentence_order", "order"):
        c, t, detail = score_letter_order(payload, answers)
    else:
        # Unsupported interactive type — mark practised-only / unverified numeric score
        return {
            "ok": True,
            "verified": False,
            "correct": 0,
            "total": 0,
            "code": "unsupported_activity_type_for_auto_score",
            "activity_type": activity_type,
            "practised_only": True,
        }
    if t <= 0:
        return {
            "ok": False,
            "verified": False,
            "correct": 0,
            "total": 0,
            "code": "unscorable_payload",
            "detail": detail,
        }
    return {
        "ok": True,
        "verified": True,
        "correct": c,
        "total": t,
        "accuracy": c / t if t else 0.0,
        "detail": detail,
    }


async def score_study_activity(
    db: AsyncSession,
    activity_id: int,
    answers: dict[str, Any] | None,
) -> dict[str, Any]:
    act = await db.get(StudyActivity, activity_id)
    if act is None:
        return {"ok": False, "verified": False, "code": "activity_not_found", "correct": 0, "total": 0}
    try:
        payload = json.loads(act.payload_json or "{}")
    except json.JSONDecodeError:
        payload = {}
    if not isinstance(payload, dict):
        payload = {}
    result = score_activity_payload(act.activity_type, payload, answers)
    result["activity_id"] = act.id
    result["activity_type"] = act.activity_type
    result["lesson_id"] = act.lesson_id
    return result
