"""Register studio-made lessons in the Self Study library, edit their library meta, and remove
test drafts.

A library lesson is one with ``external_id`` MAD-AR-dddd, ``library_meta_json`` and a
sequential player content block, exactly as ``curriculum_batch_import`` writes them. Codes
MAD-AR-0001..0800 belong to the curriculum pack catalog (a later batch import of the same
code would refresh that lesson), so codes handed out here start at MAD-AR-0801. A draft or review lesson can be moved onto a FREE
catalog code only with change_code=true and only when that code has a curriculum plan entry
(exercise-catalog.json); level, category and age then come from that plan entry.
"""

from __future__ import annotations

import json
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import User
from app.models.study import StudyActivity, StudyLesson, StudyLessonVersion
from app.modules.study.access import require_study_admin
from app.modules.study.curriculum_batch_import import CATEGORY_LABELS, LEVEL_TO_AGE, resolve_pack_root
from app.modules.study.lesson_flow import build_default_flow, ensure_flow, parse_content

CATALOG_MAX = 800
LEVEL_IDS = ("L1", "L2", "L3", "L4", "L5", "L6")
_CODE_RE = re.compile(r"^MAD-AR-(\d{4})$")
_PROVISIONAL_QID = re.compile(r"^(?:L\d+|MAD-AR-[\w-]+?)-Q(\d+)$")
EDITABLE_META = (
    "unit_ar", "topic", "topics", "objectives_ar", "prerequisite_skills_ar", "keywords_ar",
    "instruction_ar", "explanation_ar", "passage_ar", "text_display", "content_type",
    "interaction_type", "age_min", "age_max", "audio_required", "learner_profile",
)
JOB_KEYS = (
    "text", "mode", "target_ref", "card_label_ar", "recording_note_ar", "visibility",
    "required_for_activity", "bucket",
)


class LibraryRegisterIn(BaseModel):
    level_id: str | None = None
    category_id: str | None = None
    external_id: str | None = None
    unit_ar: str | None = None
    topic: str | None = None
    topics: list[str] = Field(default_factory=list)
    objectives_ar: list[str] = Field(default_factory=list)
    prerequisite_skills_ar: list[str] = Field(default_factory=list)
    keywords_ar: list[str] = Field(default_factory=list)
    instruction_ar: str | None = None
    explanation_ar: str | None = None
    passage_ar: str | None = None
    primary_skill_id: str | None = None
    primary_skill_title_ar: str | None = None
    secondary_skill_ids: list[str] = Field(default_factory=list)
    content_type: str | None = "exercise"
    interaction_type: str | None = "practice"
    text_display: str | None = None
    difficulty: str | None = None
    estimated_minutes: int | None = None
    age_min: int | None = None
    age_max: int | None = None
    audio_required: bool = False
    learner_profile: str | None = None
    # Repair options for lessons that are already registered.
    rebuild_flow: bool = False  # rebuild the slide order from pages and activities (no cover)
    change_code: bool = False  # allow external_id to replace the lesson's current MAD-AR code (draft only)


class LibraryMetaPatch(BaseModel):
    level_id: str | None = None
    category_id: str | None = None
    primary_skill_id: str | None = None
    primary_skill_title_ar: str | None = None
    secondary_skill_ids: list[str] | None = None
    unit_ar: str | None = None
    topic: str | None = None
    topics: list[str] | None = None
    objectives_ar: list[str] | None = None
    prerequisite_skills_ar: list[str] | None = None
    keywords_ar: list[str] | None = None
    instruction_ar: str | None = None
    explanation_ar: str | None = None
    passage_ar: str | None = None
    text_display: str | None = None
    content_type: str | None = None
    interaction_type: str | None = None
    age_min: int | None = None
    age_max: int | None = None
    audio_required: bool | None = None
    learner_profile: str | None = None
    add_recording_jobs: list[dict[str, Any]] | None = None


async def _next_code(db: AsyncSession) -> str:
    rows = (
        await db.execute(select(StudyLesson.external_id).where(StudyLesson.external_id.like("MAD-AR-%")))
    ).scalars().all()
    nums = [int(m.group(1)) for e in rows if e and (m := _CODE_RE.match(e))]
    return f"MAD-AR-{max([CATALOG_MAX, *nums]) + 1:04d}"


_PLAN_CACHE: dict[str, dict[str, Any]] | None = None


def _plan_entries() -> dict[str, dict[str, Any]]:
    """Curriculum catalog plan (exercise-catalog.json): MAD-AR-dddd -> plan entry."""
    global _PLAN_CACHE
    if _PLAN_CACHE is None:
        path = resolve_pack_root() / "exercise-catalog.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise HTTPException(500, f"Curriculum catalog plan could not be read: {exc}") from exc
        _PLAN_CACHE = {
            str(a["id"]): a for a in data.get("activities", []) if isinstance(a, dict) and a.get("id")
        }
    return _PLAN_CACHE


def _is_catalog_code(code: str | None) -> bool:
    m = _CODE_RE.match(code or "")
    return bool(m) and 1 <= int(m.group(1)) <= CATALOG_MAX  # type: ignore[union-attr]


def _plan_entry(code: str) -> dict[str, Any]:
    entry = _plan_entries().get(code)
    if not entry:
        raise HTTPException(400, f"{code} has no entry in the curriculum catalog plan")
    return entry


async def _check_new_code(
    db: AsyncSession, lesson: StudyLesson, external_id: str, change_code: bool = False
) -> str:
    m = _CODE_RE.match(external_id)
    if not m:
        raise HTTPException(400, "external_id must look like MAD-AR-0801")
    if int(m.group(1)) <= CATALOG_MAX:
        if not change_code:
            raise HTTPException(
                400,
                f"MAD-AR-0001..{CATALOG_MAX:04d} are reserved for the curriculum catalog; "
                "send change_code=true to give a draft lesson a free catalog code from the plan, "
                "or leave external_id empty",
            )
        if lesson.status not in ("draft", "review"):
            raise HTTPException(400, "A catalog code can only be assigned while the lesson is draft or review")
        _plan_entry(external_id)  # must exist in the plan
    taken = (
        await db.execute(select(StudyLesson.id).where(StudyLesson.external_id == external_id))
    ).scalar_one_or_none()
    if taken and taken != lesson.id:
        raise HTTPException(409, f"{external_id} is already used by lesson {taken}")
    return external_id


def _apply_plan_to_body(body: "LibraryRegisterIn", code: str) -> dict[str, Any]:
    """A lesson on a catalog code takes level, category and age from the plan entry. Values the
    caller sends that disagree with the plan are refused instead of silently overridden."""
    plan = _plan_entry(code)
    for field in ("level_id", "category_id"):
        given = getattr(body, field)
        if given and given != plan.get(field):
            raise HTTPException(400, f"{code} is planned as {field}={plan.get(field)}; got {given}")
        setattr(body, field, plan.get(field))
    for field in ("age_min", "age_max"):
        given = getattr(body, field)
        if given is not None and given != plan.get(field):
            raise HTTPException(400, f"{code} is planned as {field}={plan.get(field)}; got {given}")
        if plan.get(field) is not None:
            setattr(body, field, int(plan[field]))
    return plan


def _swap_prefix(value: Any, old: str, new: str) -> Any:
    if isinstance(value, str) and (value == old or value.startswith(old + "-")):
        return new + value[len(old):]
    return value


def _recode_meta(meta: dict[str, Any], old: str, new: str) -> None:
    """Move recording job ids (<code>-AUnn) to the new code. Refused once any job was recorded,
    because the recorded clips are linked by job id."""
    jobs = meta.get("recording_jobs") if isinstance(meta.get("recording_jobs"), list) else []
    for job in jobs:
        if not isinstance(job, dict):
            continue
        recorded = any(job.get(k) for k in ("audio_url", "clip_id", "audio_clip_id", "recorded_audio_url")) or (
            str(job.get("recording_status") or "queued_for_human") != "queued_for_human"
        )
        if recorded:
            raise HTTPException(400, f"Recording job {job.get('id')} already has work on it; the code cannot be changed")
    for job in jobs:
        if isinstance(job, dict):
            job["id"] = _swap_prefix(job.get("id"), old, new)
    meta["external_id"] = new


def _recode_activities(acts: list[StudyActivity], old: str, new: str) -> None:
    """Question ids <old>-Qnn become <new>-Qnn."""
    for act in acts:
        try:
            payload = json.loads(act.payload_json or "{}")
        except json.JSONDecodeError:
            continue
        touched = False
        if isinstance(payload, dict) and isinstance(payload.get("questions"), list):
            for q in payload["questions"]:
                if isinstance(q, dict):
                    nid = _swap_prefix(q.get("id"), old, new)
                    if nid != q.get("id"):
                        q["id"] = nid
                        touched = True
        if touched:
            act.payload_json = json.dumps(payload, ensure_ascii=False)
        act.description = _swap_prefix(act.description, old, new)


async def _current_version(db: AsyncSession, lesson: StudyLesson) -> StudyLessonVersion:
    ver = (
        await db.execute(
            select(StudyLessonVersion).where(
                StudyLessonVersion.lesson_id == lesson.id,
                StudyLessonVersion.version == (lesson.current_version or 1),
            )
        )
    ).scalar_one_or_none()
    if not ver:
        raise HTTPException(404, "Lesson version not found")
    return ver


async def _lesson_activities(db: AsyncSession, lesson: StudyLesson) -> list[StudyActivity]:
    return list(
        (
            await db.execute(
                select(StudyActivity)
                .where(StudyActivity.lesson_id == lesson.id)
                .order_by(StudyActivity.sequence, StudyActivity.id)
            )
        ).scalars().all()
    )


def _renumber_questions(acts: list[StudyActivity], code: str) -> int:
    """Give provisional question ids (L339-Q03, missing) the lesson code: MAD-AR-0801-Q03.
    A provisional number is kept when free; otherwise, and for missing ids, the next free one."""
    own = re.compile(rf"^{re.escape(code)}-Q(\d+)$")
    parsed: list[tuple[StudyActivity, dict]] = []
    used: set[int] = set()
    for act in acts:
        try:
            payload = json.loads(act.payload_json or "{}")
        except json.JSONDecodeError:
            continue
        if isinstance(payload, dict) and isinstance(payload.get("questions"), list):
            parsed.append((act, payload))
            for q in payload["questions"]:
                m = own.match(str(q.get("id") or "")) if isinstance(q, dict) else None
                if m:
                    used.add(int(m.group(1)))

    def take(prefer: int | None) -> int:
        if prefer and prefer not in used:
            used.add(prefer)
            return prefer
        k = 1
        while k in used:
            k += 1
        used.add(k)
        return k

    changed = 0
    for act, payload in parsed:
        touched = False
        for q in payload["questions"]:
            if not isinstance(q, dict):
                continue
            old = str(q.get("id") or "")
            if own.match(old):
                continue
            m = _PROVISIONAL_QID.match(old) if old else None
            if old and not m:
                continue
            new = f"{code}-Q{take(int(m.group(1)) if m else None):02d}"
            q["id"] = new
            if (act.description or "") in ("", old):
                act.description = new
            touched = True
            changed += 1
        if touched:
            act.payload_json = json.dumps(payload, ensure_ascii=False)
    return changed


def _flow_keep_order(
    content: dict[str, Any], acts: list[StudyActivity], rebuild: bool = False
) -> list[dict[str, Any]]:
    """Library flow: page steps, one step per activity, results. No cover step.
    An existing order is kept; stale steps are dropped and missing pages/activities added.
    With rebuild=True the order is rebuilt from the pages and the activities' sequence."""
    pages = content.get("pages") if isinstance(content.get("pages"), list) else []
    existing = content.get("flow")
    if rebuild or not (isinstance(existing, list) and existing):
        return build_default_flow(pages=pages, activities=acts, has_cover=False)
    flow = [s for s in ensure_flow(content, activities=acts, cover_url=None) if s.get("kind") != "cover"]
    present = {str(s.get("page_id")) for s in flow if s.get("kind") == "page"}
    missing = [
        s for s in build_default_flow(pages=pages, activities=[], has_cover=False)
        if s.get("kind") == "page" and str(s.get("page_id")) not in present
    ]
    if missing:
        last_page = max((i for i, s in enumerate(flow) if s.get("kind") == "page"), default=-1)
        flow[last_page + 1:last_page + 1] = missing
    return flow


def _apply_meta(meta: dict[str, Any], body: BaseModel) -> None:
    data = body.model_dump(exclude_unset=True)
    for key in EDITABLE_META:
        if key in data and data[key] is not None:
            meta[key] = data[key]
    if data.get("level_id"):
        meta["level_id"] = data["level_id"]
    if data.get("category_id"):
        meta["category_id"] = data["category_id"]
        meta["category_label_ar"] = CATEGORY_LABELS.get(data["category_id"], data["category_id"])
    if data.get("primary_skill_id"):
        meta["primary_skill"] = {
            "id": data["primary_skill_id"],
            "title_ar": data.get("primary_skill_title_ar") or meta.get("unit_ar"),
        }
    if data.get("secondary_skill_ids") is not None:
        meta["secondary_skills"] = [{"id": s, "title_ar": None} for s in data["secondary_skill_ids"]]
    if "audio_required" in data and data["audio_required"] is not None:
        meta["audio_availability"] = (
            "required" if data["audio_required"] else ("optional" if meta.get("recording_jobs") else "none")
        )


def _check_level_category(level_id: str | None, category_id: str | None) -> None:
    if level_id is not None and level_id not in LEVEL_IDS:
        raise HTTPException(400, f"level_id must be one of {list(LEVEL_IDS)}")
    if category_id is not None and category_id not in CATEGORY_LABELS:
        raise HTTPException(400, f"category_id must be one of {sorted(CATEGORY_LABELS)}")


def _sync_version_content(
    ver: StudyLessonVersion, meta: dict[str, Any], acts: list[StudyActivity], rebuild_flow: bool = False
) -> dict:
    content = parse_content(ver.content_json)
    content.pop("schemaVersion", None)
    content.setdefault("images", [])
    content["locale"] = "ar"
    content["direction"] = "rtl"
    content["player_mode"] = "sequential"
    content["library_meta"] = meta
    content.setdefault("curriculum_pack", "madrasti-studio")
    content["flow"] = _flow_keep_order(content, acts, rebuild_flow)
    ver.content_json = json.dumps(content, ensure_ascii=False)
    return content


def _summary(lesson: StudyLesson, meta: dict[str, Any], content: dict[str, Any], renumbered: int) -> dict:
    return {
        "id": lesson.id,
        "external_id": lesson.external_id,
        "status": lesson.status,
        "level_id": meta.get("level_id"),
        "category_id": meta.get("category_id"),
        "age_band": lesson.age_band,
        "category": lesson.category,
        "player_mode": content.get("player_mode"),
        "flow": [s.get("key") for s in content.get("flow") or []],
        "questions_renumbered": renumbered,
        "recording_jobs": len(meta.get("recording_jobs") or []),
    }


def register_library_register_routes(router: APIRouter) -> None:
    @router.post("/lessons/{lesson_id}/library-register")
    async def library_register(
        lesson_id: int,
        body: LibraryRegisterIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Put a studio lesson into the Self Study library as a draft MAD-AR lesson."""
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(404, "Lesson not found")
        if lesson.status in ("approved", "published"):
            raise HTTPException(400, "Approved or published lessons cannot be re-registered")
        _check_level_category(body.level_id, body.category_id)

        old_code: str | None = None
        if lesson.external_id and _CODE_RE.match(lesson.external_id):
            code = lesson.external_id
            if body.external_id and body.external_id != code:
                if not body.change_code:
                    raise HTTPException(
                        400, f"lesson already has code {code}; send change_code=true to replace it (draft only)"
                    )
                if _is_catalog_code(code):
                    raise HTTPException(400, "Curriculum catalog codes cannot be changed")
                if lesson.status not in ("draft", "review"):
                    raise HTTPException(400, "The code can only be changed while the lesson is draft or review")
                old_code = code
                code = await _check_new_code(db, lesson, body.external_id, body.change_code)
        elif body.external_id:
            code = await _check_new_code(db, lesson, body.external_id, body.change_code)
        else:
            code = await _next_code(db)

        # A catalog code (only reachable with change_code=true) takes level/category/age from the plan.
        plan_entry: dict[str, Any] | None = None
        if body.change_code and body.external_id == code and code != lesson.external_id and _is_catalog_code(code):
            plan_entry = _apply_plan_to_body(body, code)

        try:
            meta = json.loads(lesson.library_meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        if not isinstance(meta, dict):
            meta = {}
        if old_code:
            _recode_meta(meta, old_code, code)
        meta.setdefault("revision", 1)
        meta.setdefault("batch", 0)
        meta.setdefault("recording_jobs", [])
        meta.setdefault("image_jobs", [])
        meta.setdefault("review_gates", {})
        meta.setdefault("recording_text_preparation", [])
        meta.setdefault("curriculum_reference", {"mapping_status": "studio_authored", "source_context": []})
        meta.setdefault("age_is_advisory", True)
        meta["external_id"] = code
        meta["publication_allowed"] = False
        meta["content_pipeline"] = {**(meta.get("content_pipeline") or {}), "source": "studio_mcp"}
        _apply_meta(meta, body)
        if plan_entry is not None:
            meta["age_min"] = plan_entry.get("age_min")
            if plan_entry.get("age_max") is None:
                meta.pop("age_max", None)  # open-ended band such as 15+
            else:
                meta["age_max"] = plan_entry["age_max"]
            meta["catalog_plan_code"] = code
        level_id = meta.get("level_id")
        category_id = meta.get("category_id")
        if level_id not in LEVEL_IDS or category_id not in CATEGORY_LABELS:
            raise HTTPException(400, "level_id (L1-L6) and category_id are required the first time")
        meta["difficulty"] = body.difficulty or meta.get("difficulty") or lesson.difficulty
        meta["estimated_minutes"] = body.estimated_minutes or meta.get("estimated_minutes") or lesson.estimated_minutes
        meta.setdefault("text_display", "paragraph")
        if not meta.get("topic"):
            meta["topic"] = (body.topics or [None])[0] or meta.get("unit_ar")

        lesson.external_id = code
        lesson.external_revision = int(meta.get("revision") or 1)
        lesson.age_band = LEVEL_TO_AGE.get(level_id, lesson.age_band)
        lesson.category = CATEGORY_LABELS.get(category_id, lesson.category)
        if body.difficulty:
            lesson.difficulty = body.difficulty
        if body.estimated_minutes:
            lesson.estimated_minutes = body.estimated_minutes
        if not lesson.description and body.instruction_ar:
            lesson.description = body.instruction_ar
        tags = list(dict.fromkeys([
            *(meta.get("keywords_ar") or []), *(meta.get("topics") or []), category_id, level_id, meta.get("unit_ar") or "",
        ]))
        lesson.tags_json = json.dumps([t for t in tags if t], ensure_ascii=False)
        lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)
        lesson.school_distributed = False

        ver = await _current_version(db, lesson)
        acts = await _lesson_activities(db, lesson)
        if old_code:
            _recode_activities(acts, old_code, code)
        renumbered = _renumber_questions(acts, code)
        content = _sync_version_content(ver, meta, acts, body.rebuild_flow)
        if body.objectives_ar and not (ver.objectives or "").strip():
            ver.objectives = "\n".join(body.objectives_ar)
        out = _summary(lesson, meta, content, renumbered)
        await db.commit()
        return out

    @router.patch("/lessons/{lesson_id}/library-meta")
    async def library_meta_patch(
        lesson_id: int,
        body: LibraryMetaPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Edit library meta (explanation_ar, objectives, level, ...) and add recording jobs."""
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(404, "Lesson not found")
        if not (lesson.external_id or "").startswith("MAD-AR-"):
            raise HTTPException(400, "Register the lesson in the library first")
        if lesson.status == "published":
            raise HTTPException(400, "Published lessons are not edited here; move it back to draft first")
        _check_level_category(body.level_id, body.category_id)
        try:
            meta = json.loads(lesson.library_meta_json or "{}")
        except json.JSONDecodeError:
            meta = {}
        _apply_meta(meta, body)
        added: list[str] = []
        if body.add_recording_jobs:
            jobs = meta.get("recording_jobs") if isinstance(meta.get("recording_jobs"), list) else []
            used = {str(j.get("id")) for j in jobs if isinstance(j, dict)}
            n = len(jobs)
            for raw in body.add_recording_jobs:
                txt = str(raw.get("text") or "").strip()
                if not txt:
                    raise HTTPException(400, "each recording job needs text")
                n += 1
                jid = f"{lesson.external_id}-AU{n:02d}"
                while jid in used:
                    n += 1
                    jid = f"{lesson.external_id}-AU{n:02d}"
                used.add(jid)
                job = {k: raw[k] for k in JOB_KEYS if k in raw}
                job.update(
                    {
                        "id": jid,
                        "text": txt,
                        "mode": raw.get("mode") or "isolated",
                        "card_label_ar": raw.get("card_label_ar") or txt,
                        "visibility": raw.get("visibility") or "optional_playback",
                        "target_ref": raw.get("target_ref") or "lexical_audio_card",
                        "recording_status": "queued_for_human",
                        "alignment_status": "not_started",
                        "text_revision": 1,
                        "script_status": "ready_to_record_human_only",
                        "source": "human_recorder_only",
                        "must_review_before_recording": True,
                        "publish_audio_button_only_if_approved": True,
                        "review_required": True,
                        "review_reason": "added_via_studio_mcp",
                    }
                )
                jobs.append(job)
                added.append(jid)
            meta["recording_jobs"] = jobs
            if meta.get("audio_availability") == "none":
                meta["audio_availability"] = "optional"
        if body.level_id:
            lesson.age_band = LEVEL_TO_AGE.get(body.level_id, lesson.age_band)
        if body.category_id:
            lesson.category = CATEGORY_LABELS.get(body.category_id, lesson.category)
        lesson.library_meta_json = json.dumps(meta, ensure_ascii=False)
        ver = await _current_version(db, lesson)
        content = parse_content(ver.content_json)
        content["library_meta"] = meta
        ver.content_json = json.dumps(content, ensure_ascii=False)
        out = _summary(lesson, meta, content, 0)
        out["added_recording_jobs"] = added
        await db.commit()
        return out

    @router.delete("/lessons/{lesson_id}")
    async def delete_draft_lesson(
        lesson_id: int,
        confirm: bool = False,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        """Delete a draft/archived lesson that nobody has used. Anything else is refused."""
        lesson = await db.get(StudyLesson, lesson_id)
        if not lesson:
            raise HTTPException(404, "Lesson not found")
        if lesson.status not in ("draft", "archived") or lesson.published_at is not None:
            raise HTTPException(400, "Only draft or archived lessons that were never published can be deleted")
        if lesson.school_distributed or lesson.linguistic_approved or lesson.educational_approved:
            raise HTTPException(400, "Lesson is school-distributed or approved; archive it instead")
        if lesson.external_id:
            m = _CODE_RE.match(lesson.external_id)
            if not m or int(m.group(1)) <= CATALOG_MAX:
                raise HTTPException(400, "Curriculum catalog lessons cannot be deleted here; archive it instead")
        lid = int(lesson.id)
        blockers: dict[str, int] = {}
        for table, col in (
            ("study_attempts", "lesson_id"),
            ("study_progress", "lesson_id"),
            ("study_assignments", "lesson_id"),
            ("homework_assignments", "study_lesson_id"),
            ("self_study_sessions", "lesson_id"),
        ):
            n = (await db.execute(text(f"SELECT COUNT(*) FROM {table} WHERE {col} = :lid"), {"lid": lid})).scalar() or 0
            if n:
                blockers[table] = int(n)
        pattern = re.compile(rf'"lesson_id"\s*:\s*{lid}\b')
        for table, col in (("study_school_curricula", "lesson_ids_json"), ("study_assignments", "items_json")):
            rows = (
                await db.execute(text(f"SELECT {col} FROM {table} WHERE {col} LIKE :p"), {"p": f"%{lid}%"})
            ).scalars().all()
            hits = sum(1 for r in rows if r and pattern.search(r))
            if hits:
                blockers[table] = blockers.get(table, 0) + hits
        if blockers:
            raise HTTPException(409, {"message": "Lesson is in use; archive it instead", "used_by": blockers})
        acts = await _lesson_activities(db, lesson)
        if not confirm:
            return {
                "would_delete": {"lesson_id": lid, "external_id": lesson.external_id, "title": lesson.title,
                                 "activities": [a.id for a in acts]},
                "confirm_required": True,
            }
        code = lesson.external_id
        act_ids = [int(a.id) for a in acts]
        has_drafts = (
            await db.execute(
                text(
                    "SELECT COUNT(*) FROM information_schema.TABLES "
                    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'self_study_activity_drafts'"
                )
            )
        ).scalar()
        stmts = [
            "DELETE FROM self_study_skill_map_entries WHERE lesson_id = :lid",
            "UPDATE study_generation_jobs SET lesson_id = NULL WHERE lesson_id = :lid",
            "DELETE FROM study_content_issues WHERE lesson_id = :lid",
            "DELETE FROM study_content_index WHERE source_type = 'lesson' AND source_id = :sid",
            "DELETE FROM study_activities WHERE lesson_id = :lid",
            "DELETE FROM study_lesson_versions WHERE lesson_id = :lid",
            "DELETE FROM study_lessons WHERE id = :lid",
        ]
        if has_drafts:
            stmts.insert(0, "DELETE FROM self_study_activity_drafts WHERE lesson_id = :lid")
        for stmt in stmts:
            await db.execute(text(stmt), {"lid": lid, "sid": str(lid)})
        await db.commit()
        return {"deleted": lid, "external_id": code, "activities_deleted": act_ids}
