"""Complete one real assessment via API and write an HTML preview of public_report."""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from pathlib import Path

API = os.environ.get("SS_API", "http://127.0.0.1:8000/api/v1/modules/self_study")
OUT = Path(os.environ.get("SS_OUT", r"C:\Madrasti\docs\_tmp_placement_result_preview.html"))


def post(path: str, body: dict) -> dict:
    req = urllib.request.Request(
        f"{API}{path}",
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        return json.loads(resp.read().decode())


ANSWERS = {
    "learner_kind": "child",
    "age_years": 5,
    "adult_acknowledged": "yes",
    "country_code": "GB",
    "preferred_language": "en",
    "previous_arabic_experience": "none",
    "main_home_language": "english",
    "mother_speaks_arabic": "no",
    "father_speaks_arabic": "no",
    "others_speak_arabic": "no",
    "hear_arabic_frequency": "never",
    "speak_arabic_frequency": "never",
    "understands_conversations": "no",
    "arabic_variety": "unsure",
    "instruction_language": "en",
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
    "studies_independently": "no",
    "adult_assistance_available": "yes",
    "assistant_speaks_arabic": "no",
    "assistant_reads_writes_arabic": "no",
    "assistance_frequency": "most_sessions",
    "learning_goals": ["reading", "vocabulary"],
    "study_days": ["mon", "wed", "fri"],
    "session_minutes": "15",
    "learning_pace": "gentle",
}


def main() -> None:
    start = post("/assessment/start", {"subject": "arabic"})
    token = start["session_token"]
    screen = start.get("screen")
    data = None
    for _ in range(30):
        if not screen:
            break
        payload = {}
        for field in screen.get("fields") or []:
            fid = field["id"]
            if fid in ANSWERS:
                payload[fid] = ANSWERS[fid]
            elif field.get("type") == "multi_choice":
                payload[fid] = ANSWERS.get(fid) or [field["options"][0]["id"]]
            elif field.get("options"):
                payload[fid] = field["options"][0]["id"]
            elif field.get("type") == "number":
                payload[fid] = 5
            else:
                payload[fid] = "x"
        data = post(
            "/assessment/questionnaire/answer",
            {"session_token": token, "screen_id": screen["id"], "answers": payload},
        )
        if data.get("phase") == "completed":
            break
        if data.get("phase") == "assessing":
            q = data.get("question")
            for _i in range(40):
                if not q:
                    break
                opts = q.get("options") or []
                # mostly wrong for beginner demo
                choice = opts[-1]["id"] if opts else None
                data = post(
                    "/assessment/answer",
                    {
                        "session_token": token,
                        "question_id": q["id"],
                        "selected_option_id": choice,
                    },
                )
                if data.get("phase") == "completed":
                    break
                q = data.get("question")
            break
        screen = data.get("screen")

    result = (data or {}).get("result") or {}
    pub = result.get("public_report") or {}
    claim = (data or {}).get("claim_token")
    assert pub.get("headline_en"), json.dumps(result, ensure_ascii=False)[:800]
    assert "uncalibrated" not in (pub.get("headline_en") or "").lower()
    assert "requires calibration" not in json.dumps(pub).lower()
    assert "save token" not in json.dumps(pub).lower()
    assert claim

    def lis(title, rows, key_en="label_en", key_reason=None):
        if not rows:
            return ""
        items = []
        for r in rows:
            if key_reason:
                items.append(f"<li>{r.get(key_reason) or r.get(key_en)}</li>")
            else:
                extra = ""
                if r.get("total"):
                    extra = f" — {r.get('correct')}/{r.get('total')}"
                items.append(f"<li><strong>{r.get(key_en)}</strong>{extra}</li>")
        return f"<h2>{title}</h2><ul>{''.join(items)}</ul>"

    topics = [{"label_en": t.get("en")} for t in (pub.get("suggested_next_topics") or [])]
    html = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><title>Placement result preview</title>
<style>
body{{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 20px;color:#1A353F;background:#F4FBFC}}
h1{{font-size:1.6rem}} h2{{font-size:1.15rem;margin-top:1.6rem}}
.muted{{color:#5a6b73}} .box{{border:1px solid #cfe0e4;border-radius:12px;padding:16px;background:#fff;margin-top:1.5rem}}
.btn{{display:inline-block;background:#11818F;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;margin-right:8px}}
</style></head><body>
<p class="muted">Provisional planning result</p>
<h1>{pub.get('headline_en')}</h1>
<p>{pub.get('summary_en')}</p>
<p class="muted">{pub.get('assessment_summary_en')}</p>
{lis('Strengths in this test', pub.get('strengths') or [])}
{lis('Areas to improve', pub.get('areas_to_improve') or [])}
{lis('Limited evidence', pub.get('limited_evidence') or [], key_reason='reason_en')}
{lis('Skills not assessed in this test', pub.get('not_assessed') or [], key_reason='reason_en')}
{lis('Recommended learning focus', pub.get('recommended_learning_focus') or [])}
{lis('Suggested next learning topics', topics)}

<h2>Suggested weekly schedule</h2>
<p>{(pub.get('suggested_weekly_schedule') or {}).get('session_minutes')} minutes · days: {', '.join((pub.get('suggested_weekly_schedule') or {}).get('days') or [])}</p>
<p class="muted">{pub.get('disclaimer_en')}</p>
<div class="box">
<p><strong>Save your result and start a personalised learning plan</strong></p>
<p class="muted">Register or sign in to link this result without repeating the assessment.</p>
<a class="btn" href="#">Register to save results</a>
<a class="btn" style="background:#fff;color:#11818F;border:1px solid #11818F" href="#">Sign in</a>
</div>
<!-- claim token present server-side but intentionally not shown: {bool(claim)} -->
<script type="application/json" id="raw">{json.dumps({'code': (result.get('recommended_starting_level') or {}).get('code'), 'items': result.get('items_administered'), 'claim': bool(claim)}, ensure_ascii=False)}</script>
</body></html>"""
    OUT.write_text(html, encoding="utf-8")
    print(json.dumps({
        "out": str(OUT),
        "headline": pub.get("headline_en"),
        "code": (result.get("recommended_starting_level") or {}).get("code"),
        "items": result.get("items_administered"),
        "strengths": len(pub.get("strengths") or []),
        "improve": len(pub.get("areas_to_improve") or []),
        "not_assessed": len(pub.get("not_assessed") or []),
        "claim": bool(claim),
    }, indent=2))


if __name__ == "__main__":
    main()
