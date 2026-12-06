"""Hidden listening transcripts must not reach students; audio-dependent MCQs keep their audio link.

Run: python apps/api/scripts/test_student_listening_privacy.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

API = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(API))

from app.modules.study.curriculum_batch_import import (  # noqa: E402
    question_to_payload,
    sanitize_content_for_student,
    sanitize_library_meta_for_student,
    strip_student_payload,
)

PACK = API.parents[1] / "content" / "madrasti-curriculum-pilot" / "batches" / "batch-006-part-01.json"
SECRET = "تُعْلِنُ الْمَدْرَسَةُ"


def main() -> int:
    batch = json.loads(PACK.read_text(encoding="utf-8"))
    acts = {a["id"]: a for a in batch["activities"]}
    fails: list[str] = []

    # 1) audio link survives import for audio-dependent MCQs, absent for ordinary MCQs
    audio_q = acts["MAD-AR-0257"]["questions"][0]
    _, pl = question_to_payload(audio_q)
    if pl.get("audio_job_id") != "MAD-AR-0257-AU01" or not pl.get("audio_required"):
        fails.append("audio link lost on listening MCQ")
    blk = pl["questions"][0]
    if blk.get("audio_job_id") != "MAD-AR-0257-AU01" or not blk.get("audio_required"):
        fails.append("audio link lost on listening MCQ block")
    for flag in ("audio_only_before_answer", "student_transcript_visibility"):
        if flag in blk or flag in pl:
            fails.append(f"{flag} must not be set on question (it hides the prompt in the player)")
    plain_q = acts["MAD-AR-0258"]["questions"][0]
    _, pl2 = question_to_payload(plain_q)
    if "audio_job_id" in pl2 or "audio_required" in pl2["questions"][0]:
        fails.append("non-audio MCQ must not get audio fields")
    stripped = strip_student_payload(pl)
    if stripped.get("audio_job_id") != "MAD-AR-0257-AU01":
        fails.append("strip_student_payload must keep audio_job_id")
    if "answer_index" in json.dumps(stripped) or "correct_option_ids" in json.dumps(stripped):
        fails.append("answer keys leaked in stripped payload")

    # 2) student library_meta hides hidden transcripts but keeps playback/ids
    for lid in ("MAD-AR-0257", "MAD-AR-0270"):
        a = acts[lid]
        meta = {
            "passage_ar": a.get("passage_ar"),
            "recording_text_preparation": a.get("recording_text_preparation"),
            "recording_jobs": a["recording_jobs"],
            "instruction_ar": a["instruction_ar"],
        }
        safe = sanitize_library_meta_for_student(meta)
        blob = json.dumps(safe, ensure_ascii=False)
        for j in a["recording_jobs"]:
            if j["visibility"] == "audio_only_before_answer" and j["text"] in blob:
                fails.append(f"{lid}: hidden script leaked ({j['id']})")
        hidden = [j for j in safe["recording_jobs"] if j.get("visibility") == "audio_only_before_answer"]
        if len(hidden) != 5 or any("text" in j or "script_sha256" in j for j in hidden):
            fails.append(f"{lid}: hidden jobs not stripped correctly")
        if any(not j.get("id") or not j.get("target_ref") for j in hidden):
            fails.append(f"{lid}: hidden jobs lost id/target_ref")
        shown = [j for j in safe["recording_jobs"] if j.get("visibility") == "optional_playback"]
        if any("text" not in j for j in shown):
            fails.append(f"{lid}: visible (optional_playback) jobs must keep their text for narration")
        if "passage_ar" in safe or "recording_text_preparation" in safe:
            fails.append(f"{lid}: passage/recording prep leaked")
    if SECRET not in json.dumps(acts["MAD-AR-0257"]["recording_jobs"], ensure_ascii=False):
        fails.append("test premise broken: secret not in source")

    # 3) pages marked after_submission_only lose recording_script_ar / word_timings
    content = {
        "pages": [
            {"id": "p1", "text": "instr", "recording_script_ar": SECRET, "word_timings": [{"w": "x"}],
             "student_transcript_visibility": "after_submission_only"},
            {"id": "p2", "text": "visible", "recording_script_ar": "visible script", "word_timings": [{"w": "y"}]},
        ],
        "library_meta": {"passage_ar": "p", "recording_jobs": acts["MAD-AR-0257"]["recording_jobs"]},
    }
    out = sanitize_content_for_student(content)
    p1, p2 = out["pages"]
    if "recording_script_ar" in p1 or "word_timings" in p1:
        fails.append("hidden page transcript leaked")
    if p2.get("recording_script_ar") != "visible script" or not p2.get("word_timings"):
        fails.append("normal page must keep narration data")
    if SECRET in json.dumps(out, ensure_ascii=False):
        fails.append("secret leaked via content")
    # stored data untouched
    if content["pages"][0].get("recording_script_ar") != SECRET:
        fails.append("sanitizer mutated its input")

    if fails:
        print("FAIL")
        for f in fails:
            print(" -", f)
        return 1
    print("OK: listening privacy + audio link checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
