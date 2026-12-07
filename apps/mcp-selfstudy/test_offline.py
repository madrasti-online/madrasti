"""Offline logic test with a fake database. Run: python test_offline.py (needs MADRASTI_API_ROOT)."""
import asyncio
import json
import os
import sys

os.environ.setdefault("MADRASTI_API_ROOT", r"C:\Madrasti-quran\apps\api")
os.environ.setdefault("MADRASTI_MCP_TOKEN", "x" * 32)
sys.path.insert(0, os.path.dirname(__file__))
import server as S  # noqa: E402

TASHKEEL_TITLE = "الحُرُوفُ العَرَبِيَّةُ"
LESSONS = [
    dict(id=1, external_id="MAD-AR-0001", slug="a", title=TASHKEEL_TITLE, description="تعرّف على الحروف", age_band="4-6",
         category="letters", proficiency=None, difficulty="easy", estimated_minutes=10, tags_json="[]", status="published",
         library_meta_json=json.dumps({"level_id": "L1", "category_id": "letters", "category_label_ar": "الحروف", "unit_ar": "وحدة",
                                       "age_min": 4, "age_max": 6, "explanation_ar": "الحرف رمز صوتي", "publication_allowed": False,
                                       "ops_secret_audit": "x", "media_approved_by": "someone@example.com", "recorder_ar": "name"}),
         linguistic_approved=1, educational_approved=1, current_version=1, published_at=None, created_at=None, updated_at=None),
    dict(id=2, external_id="MAD-AR-0002", slug="b", title="النحو", description=None, age_band="10-12", category="grammar",
         proficiency=None, difficulty="medium", estimated_minutes=15, tags_json=None, status="draft",
         library_meta_json=json.dumps({"level_id": "L4", "category_id": "grammar"}),
         linguistic_approved=0, educational_approved=0, current_version=1, published_at=None, created_at=None, updated_at=None),
]
ACTS = [
    dict(id=11, lesson_id=1, lesson_version=1, activity_type="multiple_choice", title="اختر الحرف", description=None, sequence=1,
         max_score=100, standalone_available=0, depends_on_lesson=1, estimated_minutes=3, created_at=None,
         payload_json=json.dumps({"questions": [{"id": "q1", "prompt": "أيُّ حرفٍ هذا؟", "explanation": "هذا حرفُ الباء",
                                                 "audio_url": "https://x/y.mp3"}], "audio_url": "https://x/z.mp3"})),
    dict(id=12, lesson_id=2, lesson_version=1, activity_type="parsing", title="إعراب", description=None, sequence=1,
         max_score=100, standalone_available=0, depends_on_lesson=1, estimated_minutes=3, created_at=None,
         payload_json=json.dumps({"explanation": "الفاعل مرفوع"})),
]


async def fake_rows(sql, params=()):
    s = " ".join(sql.split())
    S._guard(s, write=False)
    if s.startswith("SELECT l.id, l.external_id"):
        return [dict(r) for r in LESSONS]
    if "GROUP BY a.lesson_id" in s:
        return [dict(lesson_id=1, n=1), dict(lesson_id=2, n=1)]
    if "FROM self_study_skill_map_entries" in s:
        return [dict(lesson_id=1, skill_id="letters", approval_status="fixture", proficiency=None, activity_id=None)]
    if "FROM study_lesson_versions" in s:
        return [dict(version=1, status="published", content_json=json.dumps({"pages": [{"id": "p1", "text": "نص"}], "library_meta": {"x": 1}, "flow": []}),
                     objectives="أن يتعرف", change_note=None, created_at=None)]
    if s.startswith("SELECT a.lesson_id FROM study_activities"):
        return [dict(lesson_id=a["lesson_id"]) for a in ACTS if a["id"] == params[0]]
    if s.startswith("SELECT a.id, a.lesson_id, a.payload_json"):
        return [dict(id=a["id"], lesson_id=a["lesson_id"], payload_json=a["payload_json"]) for a in ACTS]
    if s.startswith("SELECT a.id, a.lesson_id, a.title, a.description, a.payload_json"):
        return [dict(a) for a in ACTS]
    if s.startswith("SELECT a.activity_type, a.payload_json"):
        return [dict(activity_type=a["activity_type"], payload_json=a["payload_json"]) for a in ACTS]
    if s.startswith("SELECT a.id, a.lesson_id, a.lesson_version"):
        ids = [p for p in params if isinstance(p, int)]
        want_act = ids[-1] if " AND a.id = %s" in s else None
        lids = ids[:-1] if want_act is not None else ids
        return [dict(a) for a in ACTS if a["lesson_id"] in lids and (want_act is None or a["id"] == want_act)]
    raise AssertionError("unexpected SQL: " + s[:120])


S.rows = fake_rows
ok = 0


def check(cond, msg):
    global ok
    assert cond, msg
    ok += 1


async def main():
    ov = await S.get_overview()
    check(ov["levels"] == 6 and ov["objectives"] > 10, ov)
    check(ov["lessons"]["by_status"] == {"published": 1, "draft": 1}, ov["lessons"])
    check(ov["activities"]["total"] == 2, ov["activities"])
    check(ov["explanations"]["total"] == 3, ov["explanations"])  # lesson + question + activity
    lv = await S.list_levels()
    check([i["id"] for i in lv["items"]] == S.LEVEL_IDS and lv["items"][0]["lesson_count"] == 1, "levels")
    sk = await S.list_skills(limit=1000)
    check(sk["limit"] == 100 and len(sk["items"]) <= 100, "limit capped at 100")
    check(all({"id", "band", "descriptor_ar", "descriptor_en", "prerequisite_ids"} <= set(i) for i in sk["items"]), "skill fields")
    check(len((await S.list_skills(band="foundation_1"))["items"]) > 0, "band filter")
    ls = await S.list_lessons()
    check(ls["total"] == 2, ls)
    check(ls["items"][0]["title"] == TASHKEEL_TITLE, "tashkeel intact in list")
    check((await S.list_lessons(status="draft"))["total"] == 1, "status filter")
    check((await S.list_lessons(level_id="L1"))["total"] == 1, "level filter")
    check((await S.list_lessons(level_id="foundation_1"))["total"] == 1, "band as level filter")
    check((await S.list_lessons(skill_id="letters"))["total"] == 1, "skill filter")
    check((await S.list_lessons(limit=1))["has_more"] is True, "pagination")
    for bad in ({"level_id": "L9"}, {"status": "nope"}, {"skill_id": "nope"}):
        try:
            await S.list_lessons(**bad)
            check(False, f"should reject {bad}")
        except S.SelfStudyError:
            check(True, "")
    g = await S.get_lesson(1)
    check(g["title"] == TASHKEEL_TITLE and g["activities"][0]["payload"]["questions"][0]["explanation"] == "هذا حرفُ الباء", "get_lesson")
    check("library_meta" not in g["content"], "ops meta stripped from content")
    blob = json.dumps(g, ensure_ascii=False)
    for secret in ("ops_secret_audit", "someone@example.com", "recorder_ar"):
        check(secret not in blob, f"{secret} must not leak")
    check((await S.get_lesson("MAD-AR-0002"))["id"] == 2, "by external id")
    try:
        await S.get_lesson(999)
        check(False, "out of scope lesson")
    except S.SelfStudyError:
        check(True, "")
    acts = await S.list_activities(production_status="published")
    check(acts["total"] == 1 and "payload" not in acts["items"][0], "activities list has no payload")
    check(acts["items"][0]["production_status"] == "published", "derived production_status")
    ga = await S.get_activity(11)
    check(ga["has_audio"] and ga["payload"]["questions"], "get_activity")
    sr = await S.search_content("الحروف")
    check(sr["total_matches"] >= 1, "search with plain text finds tashkeel title")
    check(any("الحُرُوفُ" in h["snippet"] for h in sr["items"]), "snippet keeps tashkeel: " + str(sr["items"][:1]))
    check((await S.search_content("حرف الباء"))["total_matches"] >= 1, "activity explanation search")
    ex = await S.list_explanations()
    check(ex["total"] == 3 and all("body_ar" not in e for e in ex["items"]), "explanations list is brief")
    check((await S.list_explanations(lesson_id=2))["total"] == 1, "explanations by lesson")
    check((await S.list_explanations(skill_id="letters"))["total"] == 2, "explanations by skill")
    ge = await S.get_explanation("question:11:0")
    check(ge["body_ar"] == "هذا حرفُ الباء", "get_explanation")
    sc = await S.get_content_schema()
    check({"lesson", "activity", "explanation"} <= set(sc["schemas"]) and "parsing" in sc["activity_payload_keys"], "schema")
    # guard
    for sql in ("SELECT * FROM users", "SELECT * FROM self_study_learners", "SELECT * FROM payments", "SELECT 1 FROM study_lessons JOIN orders ON 1"):
        try:
            S._guard(sql, write=False)
            check(False, "guard should reject: " + sql)
        except S.SelfStudyError:
            check(True, "")
    names = [x.name for x in await S.mcp.list_tools()]
    check(S.WRITES is False, "explanation drafts stay off unless enabled")
    for need in ("create_lesson", "update_lesson", "set_lesson_pages", "add_lesson_activity", "save_recording", "generate_speech", "get_overview",
                 "upload_lesson_image", "list_media_assets", "upload_media_asset", "update_media_asset",
                 "list_audio_clips", "upload_audio_clip", "get_speech_settings", "list_elevenlabs_voices"):
        check(need in names, need)
    for need in ("register_lesson_in_library", "update_library_meta", "add_recording_jobs", "delete_draft_lesson"):
        check(need in names, need)
    old = [{"key": "cover", "kind": "cover"}, {"key": "page:p1", "kind": "page", "page_id": "p1", "title": "x"},
           {"key": "activity:5", "kind": "activity", "activity_id": 5}, {"key": "activity:9", "kind": "activity", "activity_id": 9},
           {"key": "results", "kind": "results"}]
    fl = S._flow_for_pages(old, [{"id": "p1"}, {"id": "p2"}], [{"id": 9, "sequence": 1}, {"id": 5, "sequence": 0}, {"id": 12, "sequence": 0}])
    check([s["key"] for s in fl] == ["cover", "page:p1", "page:p2", "activity:5", "activity:9", "activity:12", "results"], [s["key"] for s in fl])
    fl = S._flow_for_pages([], [{"id": "p1"}], [{"id": 3}])
    check([s["key"] for s in fl] == ["page:p1", "activity:3", "results"], "flow without cover")
    try:
        S._lib_body(None, None, None, None, None, {"status": "published"})
        check(False, "library body must reject unknown keys")
    except S.SelfStudyError:
        check(True, "")
    for bad in ("delete_media_asset", "delete_audio_clip", "delete_lesson"):
        check(bad not in names, "no " + bad)
    # SSRF guard
    for url in ("http://example.com/a.png", "https://127.0.0.1/a.png", "https://localhost/a.png", "https://10.0.0.5/a.png", "https://169.254.169.254/x"):
        try:
            S._fetch_url_sync(url, 1000, ("image/",))
            check(False, "ssrf should reject " + url)
        except S.SelfStudyError:
            check(True, "")
    check(S._strip_secrets({"api_key_masked": "x", "configured": True, "a": {"secret_x": 1, "k": 2}}) == {"configured": True, "a": {"k": 2}}, "strip secrets")
    check("school" not in " ".join(names), names)
    print(f"OK: {ok} checks")


asyncio.run(main())
