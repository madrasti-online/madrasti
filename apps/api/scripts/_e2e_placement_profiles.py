"""HTTP E2E: complete questionnaire + assessment for several profiles; print public_report."""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

API = os.environ.get("SS_API", "http://127.0.0.1:8000/api/v1/modules/self_study")


def post(path: str, body: dict) -> dict:
    req = urllib.request.Request(
        f"{API}{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get(path: str) -> dict:
    with urllib.request.urlopen(f"{API}{path}", timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


# Minimal screen answer builders based on questionnaire field ids
PROFILES: dict[str, dict[str, Any]] = {
    "young_beginner_non_ar": {
        "learner_kind": "child",
        "age_years": 5,
        "country_code": "GB",
        "home_language": "english",
        "parents_speak_arabic": "no",
        "arabic_exposure": "none",
        "previous_arabic_experience": "none",
        "can_recognise_letters": "no",
        "can_recognise_letter_positions": "no",
        "can_understand_vowels": "no",
        "can_read_words": "no",
        "can_read_sentences": "no",
        "can_understand_stories": "no",
        "can_write_letters_words": "no",
        "can_understand_spoken": "no",
        "can_speak_independently": "no",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "no",
        "studies_independently": "no",
        "learning_goals": ["reading", "vocabulary"],
        "learning_pace": "gentle",
        "session_minutes": "15",
        "study_days": ["mon", "wed"],
        "answer_mode": "mostly_wrong",
    },
    "home_ar_weak_reading": {
        "learner_kind": "child",
        "age_years": 8,
        "country_code": "GB",
        "home_language": "arabic",
        "parents_speak_arabic": "yes",
        "arabic_exposure": "daily_home",
        "previous_arabic_experience": "informal",
        "can_recognise_letters": "yes",
        "can_recognise_letter_positions": "yes",
        "can_understand_vowels": "somewhat",
        "can_read_words": "somewhat",
        "can_read_sentences": "no",
        "can_understand_stories": "yes",
        "can_write_letters_words": "somewhat",
        "can_understand_spoken": "yes",
        "can_speak_independently": "yes",
        "can_understand_basic_grammar": "no",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "yes",
        "studies_independently": "no",
        "learning_goals": ["reading"],
        "learning_pace": "steady",
        "session_minutes": "20",
        "study_days": ["tue", "thu"],
        "answer_mode": "mixed",
    },
    "advanced_correct": {
        "learner_kind": "child",
        "age_years": 14,
        "country_code": "SA",
        "home_language": "arabic",
        "parents_speak_arabic": "yes",
        "arabic_exposure": "daily_home",
        "previous_arabic_experience": "regular",
        "can_recognise_letters": "yes",
        "can_recognise_letter_positions": "yes",
        "can_understand_vowels": "yes",
        "can_read_words": "yes",
        "can_read_sentences": "yes",
        "can_understand_stories": "yes",
        "can_write_letters_words": "yes",
        "can_understand_spoken": "yes",
        "can_speak_independently": "yes",
        "can_understand_basic_grammar": "yes",
        "adult_assistance_available": "yes",
        "assistant_speaks_arabic": "yes",
        "studies_independently": "yes",
        "learning_goals": ["grammar"],
        "learning_pace": "intensive",
        "session_minutes": "30",
        "study_days": ["mon", "tue", "wed"],
        "answer_mode": "all_correct",
    },
}


def run_profile(name: str, answers: dict[str, Any]) -> dict:
    mode = answers.pop("answer_mode", "mixed")
    start = post("/assessment/start", {"subject": "arabic"})
    token = start["session_token"]
    screen = start.get("screen")
    # Feed questionnaire screen-by-screen
    safety = 0
    while screen and safety < 40:
        safety += 1
        payload = {}
        for field in screen.get("fields") or []:
            fid = field["id"]
            if fid in answers:
                payload[fid] = answers[fid]
            elif field.get("type") == "multi_choice":
                payload[fid] = []
            elif field.get("type") == "number":
                payload[fid] = answers.get("age_years") or 8
            elif field.get("options"):
                payload[fid] = field["options"][0]["id"]
            else:
                payload[fid] = "n/a"
        data = post(
            "/assessment/questionnaire/answer",
            {"session_token": token, "screen_id": screen["id"], "answers": payload},
        )
        if data.get("phase") == "completed":
            return summarize(name, data)
        if data.get("phase") == "assessing":
            return finish_assessment(name, token, data.get("question"), mode)
        screen = data.get("screen")
    raise RuntimeError(f"{name}: questionnaire did not finish")


def finish_assessment(name: str, token: str, question: dict | None, mode: str) -> dict:
    q = question
    n = 0
    while q and n < 40:
        n += 1
        opts = q.get("options") or []
        if mode == "all_correct":
            # Client does not know correct — pick first; server scores. For true correct we'd need admin.
            # Use option index cycling; for all_correct we approximate by trying all options via separate sims.
            # Here: pick first option always (performance varies). Better: use engine unit tests for correctness.
            choice = opts[0]["id"] if opts else None
        elif mode == "mostly_wrong":
            choice = opts[-1]["id"] if opts else None
        else:
            choice = opts[n % max(len(opts), 1)]["id"] if opts else None
        data = post(
            "/assessment/answer",
            {"session_token": token, "question_id": q["id"], "selected_option_id": choice},
        )
        if data.get("phase") == "completed":
            return summarize(name, data)
        q = data.get("question")
    raise RuntimeError(f"{name}: assessment did not complete")


def summarize(name: str, data: dict) -> dict:
    result = data.get("result") or {}
    pub = result.get("public_report") or {}
    level = result.get("recommended_starting_level") or {}
    out = {
        "profile": name,
        "items": result.get("items_administered"),
        "headline_en": pub.get("headline_en") or level.get("label_en"),
        "code": level.get("code"),
        "strengths": [s.get("label_en") for s in (pub.get("strengths") or [])],
        "improve": [s.get("label_en") for s in (pub.get("areas_to_improve") or [])],
        "not_assessed_sample": [s.get("reason_en") for s in (pub.get("not_assessed") or [])[:3]],
        "has_claim_token": bool(data.get("claim_token")),
        "shows_calibration_in_public": "calibration" in json.dumps(pub).lower(),
        "focus": [s.get("label_en") for s in (pub.get("recommended_learning_focus") or [])],
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return out


def main() -> None:
    st = get("/assessment/public-status")
    if not st.get("public_assessment_enabled"):
        print("public assessment disabled", st)
        sys.exit(1)
    for name, ans in PROFILES.items():
        try:
            run_profile(name, dict(ans))
        except urllib.error.HTTPError as e:
            print(name, "HTTP", e.code, e.read()[:300])
            raise
        print("---")


if __name__ == "__main__":
    main()
