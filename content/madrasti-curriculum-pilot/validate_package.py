"""Validate package structure and cross-file integrity; not a pedagogical or application test."""
import json, pathlib, collections, hashlib
P=pathlib.Path(__file__).resolve().parent
R=lambda n:json.loads((P/n).read_text(encoding="utf-8"))
B=R("batches/batch-001.json"); A=B["activities"]; C=R("exercise-catalog.json")["activities"]; cats=R("categories.json"); skills={s["id"] for s in R("skills.json")}; levels={x["id"] for x in R("levels.json")}; sources={x["id"]:x for x in R("sources.json")}
assert len(C)==800 and len({x["id"] for x in C})==800 and len({x["title_ar"] for x in C})==800
assert len(A)==50 and [x["id"] for x in A]==[x["id"] for x in C[:50]]
assert sum(len(x["questions"]) for x in A)==250
assert collections.Counter(x["batch"] for x in C)=={i:50 for i in range(1,17)}
assert collections.Counter(x["production_status"] for x in C)=={"authored_draft":50,"planned_not_authored":750}
assert collections.Counter(x["category_id"] for x in C)=={x["id"]:x["target_activities"] for x in cats}
assert all(x["skill_id"] in skills and x["level_id"] in levels and not x["publication_allowed"] for x in C+A)
assert all(not x["grade_mappings"] for x in A+C)
assert all(x["source_context"] and x["objectives_ar"] for x in C+A)
for x in C+A:
 for e in x.get("source_context",[])+x.get("source_evidence",[]):
  assert e["source_id"] in sources and e["pdf_page"] in sources[e["source_id"]]["reviewed_pages"],e
qids=[];au=[];ims=[]
for x in A:
 assert len(x["questions"])==5 and x["review_gates"]["publication"]=="blocked"
 aid={j["id"] for j in x["recording_jobs"]}
 for q in x["questions"]:
  qids.append(q["id"]); assert q["prompt"] and q["feedback"]
  if "audio_job_id" in q:assert q["audio_job_id"] in aid
  if q["kind"]=="multiple_choice":
   ids=[o["id"] for o in q["options"]]; assert len(ids)==len(set(ids)) and len(q["correct_option_ids"])==1 and set(q["correct_option_ids"])<=set(ids)
  if "tokens" in q:assert len({t["id"] for t in q["tokens"]})==len(q["tokens"]) and set(q["correct_token_ids"])=={t["id"] for t in q["tokens"]}
  if "rubric" in q:assert q["model_answer"] and q["rubric"] and q["grading"]=="teacher_review"
 for j in x["recording_jobs"]:
  au.append(j["id"]);assert j["text"] and j["source"]=="human_recorder_only" and j["recording_status"]=="not_recorded"
  assert j["script_sha256"]==hashlib.sha256(j["text"].encode()).hexdigest()
  if j["visibility"]=="audio_only_before_answer":assert j["student_word_highlight_before_answer"] is False and x["audio_required"]
 for j in x["image_jobs"]:ims.append(j["id"]);assert j["brief_ar"] and j["status"]=="not_generated"
 if x["audio_required"]:assert any(j["required_for_activity"] for j in x["recording_jobs"])
assert len(qids)==len(set(qids))==250
assert len(au)==len(set(au))==138
assert len(ims)==len(set(ims))==31
assert au==[x["id"] for x in R("recording-queue-batch-001.json")["jobs"]]
assert ims==[x["id"] for x in R("image-queue-batch-001.json")["jobs"]]
assert all(len(x["activity_ids"])==50 for x in R("batch-plan.json")["batches"])
try:
 import jsonschema
 jsonschema.Draft202012Validator(R("content-schema.json")).validate(B)
 print("PASS: JSON Schema draft 2020-12")
except ImportError:print("SKIP: jsonschema dependency absent")
print("PASS: 800 unique catalog IDs/titles; 16 batches; 50 authored drafts; 750 planned")
print("PASS: 250 question/task records; 138 recording tasks; 31 image requests; IDs and references consistent")
print("PASS: categories total 800; no published records or assumed grade mapping; audio script hashes valid")
print("NOT TESTED: Arabic pedagogy and vocalization, exact grade alignment, live importer, real audio alignment, media generation, app/browser behavior")
