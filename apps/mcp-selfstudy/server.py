"""Madrasti Self Study content MCP server (remote, streamable HTTP).

Separate from every other MCP/server. It exposes Self Study *content* only:
levels, skills/objectives, the MAD-AR lesson library, its activities and explanations.

Hard limits (enforced in code, not by convention):
  * Only these tables are ever touched: study_lessons, study_activities,
    study_lesson_versions, self_study_skill_map_entries. A guard rejects any other table.
    Learners, parents, schools, homework, tutors, payments and users are unreachable.
  * Only lessons whose external_id starts with MAD-AR- are visible.
  * Phase 1 reads run in a READ ONLY database session.
  * Phase 2 (draft writes) is OFF unless MADRASTI_MCP_ENABLE_WRITES=1. Even then it only writes
    to three new tables, always status="draft", publication_allowed=0, and logs every write.

Environment:
  MADRASTI_MCP_TOKEN          required, >= 24 chars. Clients send "Authorization: Bearer <token>".
  MADRASTI_MCP_PORT           default 8026 (binds 127.0.0.1; put HTTPS in front)
  MADRASTI_API_ROOT           default /www/madrasti/apps/api  (read for the skills/levels definitions)
  MADRASTI_ENV_FILE           default <API_ROOT>/.env  (only DATABASE_URL is read)
  MADRASTI_DATABASE_URL       optional override of DATABASE_URL
  MADRASTI_MCP_ENABLE_WRITES  1 to enable Phase 2 draft tools
"""

from __future__ import annotations

import asyncio
import base64
import contextvars
import hmac
import importlib.util
import ipaddress
import json
import os
import re
import socket
import subprocess
import sys
import time
import types
import urllib.parse
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any

import pymysql
import pymysql.cursors
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

API_ROOT = Path(os.environ.get("MADRASTI_API_ROOT", "/www/madrasti/apps/api"))
ENV_FILE = Path(os.environ.get("MADRASTI_ENV_FILE", str(API_ROOT / ".env")))
WRITES = os.environ.get("MADRASTI_MCP_ENABLE_WRITES", "").strip().lower() in ("1", "true", "yes")
MAX_LIMIT = 100
DEFAULT_LIMIT = 25
SCOPE_SQL = "l.external_id LIKE 'MAD-AR-%%'"  # %% because pymysql always formats
LESSON_STATUSES = ("draft", "review", "approved", "published", "archived")

READ_TABLES = {"study_lessons", "study_activities", "study_lesson_versions", "self_study_skill_map_entries"}
WRITE_TABLES = {"self_study_explanations", "self_study_activity_drafts", "self_study_mcp_audit"}
_TABLE_REF = re.compile(r"\b(?:from|join|into|update|table(?:\s+if\s+not\s+exists)?)\s+`?([a-z_][a-z0-9_]*)`?", re.I)

caller_var: contextvars.ContextVar[str] = contextvars.ContextVar("caller", default="unknown")


class SelfStudyError(ToolError):
    """Readable error returned to the AI."""


# ----------------------------------------------------------------- framework data
# Levels, bands, skills and objectives are defined in the API source. They are loaded
# from those files so this server never carries a stale copy.


def _load_framework() -> tuple[Any, Any, Any]:
    base = API_ROOT / "app" / "modules" / "self_study"
    for name in ("app", "app.modules", "app.modules.self_study"):
        if name not in sys.modules:
            stub = types.ModuleType(name)
            stub.__path__ = []  # type: ignore[attr-defined]
            sys.modules[name] = stub

    def load(mod: str) -> Any:
        spec = importlib.util.spec_from_file_location(f"app.modules.self_study.{mod}", base / f"{mod}.py")
        if spec is None or spec.loader is None:
            raise RuntimeError(f"cannot load {mod} from {base}")
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        setattr(sys.modules["app.modules.self_study"], mod, module)
        return module

    pmap = load("proficiency_mapping")
    tax = load("skills_taxonomy")
    graph = load("objective_graph")
    return pmap, tax, graph


PMAP, TAX, GRAPH = _load_framework()
LEVEL_IDS = list(PMAP.LEVEL_TO_BAND.keys())


# ----------------------------------------------------------------- helpers


def _jsonable(v: Any) -> Any:
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return int(v) if v == v.to_integral_value() else float(v)
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    if isinstance(v, dict):
        return {k: _jsonable(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_jsonable(x) for x in v]
    return v


def _loads(raw: Any, default: Any) -> Any:
    if raw is None or raw == "":
        return default
    if isinstance(raw, (dict, list)):
        return raw
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return default


def _page(items: list, limit: int, offset: int) -> dict:
    limit = max(1, min(int(limit), MAX_LIMIT))
    offset = max(0, int(offset))
    total = len(items)
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "has_more": offset + limit < total,
        "items": items[offset : offset + limit],
    }


# ----------------------------------------------------------------- database


def _db_params() -> dict:
    url = os.environ.get("MADRASTI_DATABASE_URL", "").strip()
    if not url:
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("DATABASE_URL="):
                url = line.strip().split("=", 1)[1].strip().strip("'\"")
                break
    if not url:
        raise RuntimeError("DATABASE_URL not found")
    u = urllib.parse.urlparse(re.sub(r"\+(aiomysql|pymysql|asyncmy)", "", url))
    return {
        "host": u.hostname,
        "port": u.port or 3306,
        "user": urllib.parse.unquote(u.username or ""),
        "password": urllib.parse.unquote(u.password or ""),
        "database": u.path.lstrip("/"),
    }


def _guard(sql: str, *, write: bool) -> None:
    """Reject any SQL that names a table outside the Self Study content allow-list."""
    allowed = READ_TABLES | (WRITE_TABLES if WRITES else set())
    for table in _TABLE_REF.findall(sql):
        if table.lower() not in allowed:
            raise SelfStudyError(f"table not allowed for this server: {table}")


def _connect(*, write: bool = False):
    if write and not WRITES:
        raise SelfStudyError("writes are disabled on this server")
    conn = pymysql.connect(
        **_db_params(),
        charset="utf8mb4",
        autocommit=not write,
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=8,
        read_timeout=30,
    )
    if not write:
        with conn.cursor() as cur:
            cur.execute("SET SESSION TRANSACTION READ ONLY")
    return conn


def _query(sql: str, params: tuple = ()) -> list[dict]:
    _guard(sql, write=False)
    conn = _connect()
    try:
        with conn.cursor() as cur:
            cur.execute(sql, params)
            return list(cur.fetchall())
    finally:
        conn.close()


async def rows(sql: str, params: tuple = ()) -> list[dict]:
    return await asyncio.to_thread(_query, sql, params)


# ----------------------------------------------------------------- content model


LESSON_COLS = (
    "l.id, l.external_id, l.slug, l.title, l.description, l.age_band, l.category, l.proficiency, "
    "l.difficulty, l.estimated_minutes, l.tags_json, l.status, l.library_meta_json, "
    "l.linguistic_approved, l.educational_approved, l.current_version, l.published_at, l.created_at, l.updated_at"
)

# Only these library_meta keys are exposed. Operational/audit keys (ops_*, approver names,
# recorder names, ...) are deliberately left out.
META_LIST_KEYS = (
    "level_id", "category_id", "category_label_ar", "unit_ar", "topic", "age_min", "age_max",
    "content_type", "interaction_type", "audio_required", "audio_availability", "publication_allowed",
)
META_DETAIL_KEYS = META_LIST_KEYS + (
    "topics", "age_is_advisory", "objectives_ar", "prerequisite_skills_ar", "keywords_ar",
    "primary_skill", "secondary_skills", "review_gates", "instruction_ar", "passage_ar",
    "explanation_ar", "text_display", "revision", "batch", "curriculum_reference",
)

_SNAP: dict[str, Any] = {"t": 0.0, "data": None}
_SNAP_LOCK = asyncio.Lock()
SNAP_TTL = 20.0


async def _snapshot() -> dict:
    async with _SNAP_LOCK:
        if _SNAP["data"] is not None and time.monotonic() - _SNAP["t"] < SNAP_TTL:
            return _SNAP["data"]
        lessons = await rows(f"SELECT {LESSON_COLS} FROM study_lessons l WHERE {SCOPE_SQL} ORDER BY l.id", ())
        counts = await rows(
            "SELECT a.lesson_id, COUNT(*) AS n FROM study_activities a "
            f"JOIN study_lessons l ON l.id = a.lesson_id WHERE {SCOPE_SQL} GROUP BY a.lesson_id",
            (),
        )
        smap = await rows(
            "SELECT m.lesson_id, m.skill_id, m.approval_status, m.proficiency, m.activity_id "
            "FROM self_study_skill_map_entries m "
            f"JOIN study_lessons l ON l.id = m.lesson_id WHERE {SCOPE_SQL}",
            (),
        )
        act_count = {int(r["lesson_id"]): int(r["n"]) for r in counts}
        skill_map: dict[int, list[dict]] = {}
        for m in smap:
            skill_map.setdefault(int(m["lesson_id"]), []).append(
                {"skill_id": m["skill_id"], "approval_status": m["approval_status"], "proficiency": m["proficiency"]}
            )
        recs = [_lesson_record(r, act_count, skill_map) for r in lessons]
        data = {
            "raw": {int(r["id"]): r for r in lessons},
            "records": recs,
            "by_id": {r["id"]: r for r in recs},
            "by_ext": {r["external_id"]: r for r in recs},
            "act_count": act_count,
            "skill_map": skill_map,
        }
        _SNAP.update(t=time.monotonic(), data=data)
        return data


def _lesson_record(r: dict, act_count: dict[int, int], skill_map: dict[int, list[dict]]) -> dict:
    meta = _loads(r.get("library_meta_json"), {})
    level = meta.get("level_id") if isinstance(meta.get("level_id"), str) else None
    band = PMAP.LEVEL_TO_BAND.get(level or "")
    cat = meta.get("category_id") if isinstance(meta.get("category_id"), str) else None
    skills = list(TAX.map_category_to_skills(cat)) if cat else []
    primary = meta.get("primary_skill")
    if isinstance(primary, dict) and primary.get("id") and primary["id"] not in skills:
        skills.append(str(primary["id"]))
    objectives = [
        o["id"] for o in GRAPH.all_objectives() if cat and cat in (o.get("category_ids") or []) and o.get("band") == band
    ]
    lid = int(r["id"])
    rec = {
        "id": lid,
        "external_id": r["external_id"],
        "title": r["title"],
        "status": r["status"],
        "level_id": level,
        "band": band,
        "age_band": r["age_band"],
        "category_id": cat,
        "difficulty": r["difficulty"],
        "estimated_minutes": r["estimated_minutes"] or meta.get("estimated_minutes"),
        "skill_ids": skills,
        "objective_ids": objectives,
        "skill_map": skill_map.get(lid, []),
        "activity_count": act_count.get(lid, 0),
        "linguistic_approved": bool(r["linguistic_approved"]),
        "educational_approved": bool(r["educational_approved"]),
        "publication_allowed": bool(meta.get("publication_allowed")) if "publication_allowed" in meta else False,
        "version": r["current_version"],
        "updated_at": r["updated_at"],
    }
    for k in META_LIST_KEYS:
        if k in meta and k not in rec:
            rec[k] = meta[k]
    return _jsonable(rec)


def _check_level(level_id: str | None) -> None:
    if level_id and level_id not in LEVEL_IDS and level_id not in PMAP.BAND_ORDER:
        raise SelfStudyError(f"unknown level_id '{level_id}'. Use one of {LEVEL_IDS} or a band id {PMAP.BAND_ORDER}")


def _check_status(status: str | None, what: str = "status") -> None:
    if status and status not in LESSON_STATUSES:
        raise SelfStudyError(f"unknown {what} '{status}'. Use one of {list(LESSON_STATUSES)}")


def _known_skill_ids(snap: dict) -> set[str]:
    ids = set(TAX.SKILLS) | {o["id"] for o in GRAPH.all_objectives()}
    for entries in snap["skill_map"].values():
        ids.update(e["skill_id"] for e in entries)
    return ids


def _check_skill(skill_id: str | None, snap: dict) -> None:
    if skill_id and skill_id not in _known_skill_ids(snap):
        raise SelfStudyError(f"unknown skill_id '{skill_id}'. Call list_skills to see valid ids.")


def _lesson_matches(rec: dict, *, level_id=None, skill_id=None, status=None, category_id=None) -> bool:
    if status and rec["status"] != status:
        return False
    if level_id and rec.get("level_id") != level_id and rec.get("band") != level_id:
        return False
    if category_id and rec.get("category_id") != category_id:
        return False
    if skill_id:
        in_map = any(e["skill_id"] == skill_id for e in rec["skill_map"])
        if skill_id not in rec["skill_ids"] and skill_id not in rec["objective_ids"] and not in_map:
            return False
    return True


def _resolve_lesson(snap: dict, lesson_id: int | str) -> dict:
    rec = None
    if isinstance(lesson_id, str) and lesson_id.upper().startswith("MAD-AR-"):
        rec = snap["by_ext"].get(lesson_id.upper())
    else:
        try:
            rec = snap["by_id"].get(int(lesson_id))
        except (TypeError, ValueError):
            rec = None
    if rec is None:
        raise SelfStudyError(f"lesson {lesson_id} not found in the Self Study library")
    return rec


async def _lesson_any(snap: dict, lesson_id: int | str) -> tuple[dict, dict]:
    """Like _resolve_lesson, but also finds lessons that are not (yet) in the library, so work
    saved with create_lesson / set_lesson_pages can always be read back. Returns (record, raw row)."""
    try:
        rec = _resolve_lesson(snap, lesson_id)
        return rec, snap["raw"][rec["id"]]
    except SelfStudyError:
        pass
    if isinstance(lesson_id, str) and lesson_id.upper().startswith("MAD-AR-"):
        found = await rows(f"SELECT {LESSON_COLS} FROM study_lessons l WHERE l.external_id = %s", (lesson_id.upper(),))
    else:
        try:
            found = await rows(f"SELECT {LESSON_COLS} FROM study_lessons l WHERE l.id = %s", (int(lesson_id),))
        except (TypeError, ValueError):
            found = []
    if not found:
        raise SelfStudyError(f"lesson {lesson_id} not found")
    raw = found[0]
    lid = int(raw["id"])
    n = await rows("SELECT COUNT(*) AS n FROM study_activities WHERE lesson_id = %s", (lid,))
    rec = _lesson_record(raw, {lid: int(n[0]["n"]) if n else 0}, {})
    rec["in_library"] = str(raw.get("external_id") or "").startswith("MAD-AR-")
    return rec, raw


# ----------------------------------------------------------------- text search helpers

_MARKS = re.compile("[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
_FOLD = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"})


def _norm(text: str) -> str:
    return _MARKS.sub("", text).translate(_FOLD).lower()


def _norm_map(text: str) -> tuple[str, list[int]]:
    out: list[str] = []
    idx: list[int] = []
    for i, ch in enumerate(text):
        if _MARKS.match(ch):
            continue
        piece = ch.translate(_FOLD).lower()
        out.append(piece)
        idx.extend([i] * len(piece))
    return "".join(out), idx


def _strings(node: Any, out: list[str]) -> None:
    if isinstance(node, str):
        s = node.strip()
        if s and not s.startswith(("http://", "https://", "/")) and not re.fullmatch(r"[A-Za-z0-9_\-:.]{1,64}", s):
            out.append(s)
    elif isinstance(node, dict):
        for k, v in node.items():
            if isinstance(k, str) and any(x in k.lower() for x in ("url", "path", "sha", "clip_id", "job_id", "_id")):
                continue
            _strings(v, out)
    elif isinstance(node, list):
        for v in node:
            _strings(v, out)


def _snippet(original: str, norm_q: str) -> str:
    norm, idx = _norm_map(original)
    pos = norm.find(norm_q)
    if pos < 0:
        return original[:120]
    start = idx[pos]
    end = idx[min(pos + len(norm_q) - 1, len(idx) - 1)] + 1
    a, b = max(0, start - 40), min(len(original), end + 80)
    return ("…" if a else "") + original[a:b] + ("…" if b < len(original) else "")


# ----------------------------------------------------------------- explanations (embedded + drafts)


def _explanations_from_activity(act: dict, lesson: dict) -> list[dict]:
    payload = _loads(act.get("payload_json"), {})
    out: list[dict] = []
    if not isinstance(payload, dict):
        return out
    base = {
        "lesson_id": lesson["id"],
        "lesson_external_id": lesson["external_id"],
        "activity_id": int(act["id"]),
        "skill_ids": lesson["skill_ids"],
        "objective_ids": lesson["objective_ids"],
        "level_id": lesson.get("level_id"),
        "status": lesson["status"],
        "publication_allowed": lesson["publication_allowed"],
        "source": "embedded",
    }
    top = payload.get("explanation")
    if isinstance(top, str) and top.strip():
        out.append({**base, "id": f"activity:{act['id']}", "kind": "activity_explanation", "body_ar": top})
    for i, q in enumerate(payload.get("questions") or []):
        if isinstance(q, dict) and isinstance(q.get("explanation"), str) and q["explanation"].strip():
            out.append(
                {
                    **base,
                    "id": f"question:{act['id']}:{i}",
                    "kind": "question_explanation",
                    "question_id": q.get("id"),
                    "question_prompt": q.get("prompt") if isinstance(q.get("prompt"), str) else None,
                    "body_ar": q["explanation"],
                }
            )
    return out


def _explanation_from_lesson(lesson: dict, raw: dict) -> dict | None:
    meta = _loads(raw.get("library_meta_json"), {})
    body = meta.get("explanation_ar")
    if not (isinstance(body, str) and body.strip()):
        return None
    return {
        "id": f"lesson:{lesson['id']}",
        "kind": "lesson_explanation",
        "lesson_id": lesson["id"],
        "lesson_external_id": lesson["external_id"],
        "activity_id": None,
        "skill_ids": lesson["skill_ids"],
        "objective_ids": lesson["objective_ids"],
        "level_id": lesson.get("level_id"),
        "status": lesson["status"],
        "publication_allowed": lesson["publication_allowed"],
        "source": "embedded",
        "body_ar": body,
    }


async def _all_explanations(snap: dict) -> list[dict]:
    out: list[dict] = []
    for lid, raw in snap["raw"].items():
        e = _explanation_from_lesson(snap["by_id"][lid], raw)
        if e:
            out.append(e)
    acts = await rows(
        "SELECT a.id, a.lesson_id, a.payload_json FROM study_activities a "
        f"JOIN study_lessons l ON l.id = a.lesson_id WHERE {SCOPE_SQL} ORDER BY a.lesson_id, a.sequence, a.id",
        (),
    )
    for a in acts:
        lesson = snap["by_id"].get(int(a["lesson_id"]))
        if lesson:
            out.extend(_explanations_from_activity(a, lesson))
    if WRITES:
        out.extend(await _draft_explanations())
    return out


def _brief(e: dict) -> dict:
    body = e.get("body_ar") or ""
    return {**{k: v for k, v in e.items() if k not in ("body_ar", "body_en", "examples_ar", "common_mistake_ar", "check_question")},
            "preview_ar": body[:160] + ("…" if len(body) > 160 else "")}


# ----------------------------------------------------------------- server


mcp = MCPServer(
    "madrasti-self-study",
    instructions=(
        "Read-only access to the Madrasti Self Study content library (Arabic): levels, skills and "
        "objectives, lessons, activities and explanations. Only content is exposed: no learners, "
        "schools, homework or payments. Arabic text keeps its tashkeel; never strip or rewrite it. "
        "Lists are paginated (limit max 100). Statuses: draft, review, approved, published, archived. "
        "You can also create and edit lessons, replace their pages, add activities, and save a "
        "recording onto a recorder job. You have no microphone: save_recording needs audio the user "
        "already gave you. generate_speech spends money only when confirm_spend is true and uses "
        "ElevenLabs when the studio has a key and voice saved (get_speech_settings). Images: "
        "upload_lesson_image gives a url for a page image_url or a lesson cover_url; the media "
        "library (list/upload/update_media_asset) and the audio library (list_audio_clips, "
        "upload_audio_clip) can be searched and added to. Nothing is deleted from here. "
        "Publishing still goes through the library rule: a lesson must be approved (معتمد — جاهز للنشر) first. "
        "Do not change school distribution."
    ),
)


@mcp.tool()
async def get_overview() -> dict:
    """Counts of levels, skills/objectives, lessons, activities and explanations, by status."""
    snap = await _snapshot()
    recs = snap["records"]
    by_status: dict[str, int] = {}
    by_level: dict[str, int] = {}
    by_cat: dict[str, int] = {}
    act_by_status: dict[str, int] = {}
    for r in recs:
        by_status[r["status"]] = by_status.get(r["status"], 0) + 1
        by_level[str(r.get("level_id"))] = by_level.get(str(r.get("level_id")), 0) + 1
        by_cat[str(r.get("category_id"))] = by_cat.get(str(r.get("category_id")), 0) + 1
        act_by_status[r["status"]] = act_by_status.get(r["status"], 0) + r["activity_count"]
    expl = await _all_explanations(snap)
    expl_by_status: dict[str, int] = {}
    expl_by_kind: dict[str, int] = {}
    for e in expl:
        expl_by_status[e["status"]] = expl_by_status.get(e["status"], 0) + 1
        expl_by_kind[e["kind"]] = expl_by_kind.get(e["kind"], 0) + 1
    smap: dict[str, int] = {}
    for entries in snap["skill_map"].values():
        for e in entries:
            smap[e["approval_status"]] = smap.get(e["approval_status"], 0) + 1
    return {
        "levels": len(LEVEL_IDS),
        "bands": len(PMAP.BAND_ORDER),
        "skills": len(TAX.SKILLS),
        "objectives": len(GRAPH.all_objectives()),
        "objective_graph_version": GRAPH.GRAPH_VERSION,
        "lessons": {"total": len(recs), "by_status": by_status, "by_level": by_level, "by_category": by_cat},
        "activities": {"total": sum(snap["act_count"].values()), "by_production_status": act_by_status},
        "explanations": {"total": len(expl), "by_status": expl_by_status, "by_kind": expl_by_kind},
        "skill_map_entries": {"total": sum(smap.values()), "by_approval_status": smap},
        "writes_enabled": WRITES,
        "note": "activity production_status follows its lesson status; explanations are embedded in lessons/activities until drafts exist.",
    }


@mcp.tool()
async def list_levels() -> dict:
    """Self Study levels (L1-L6) with their proficiency band, Arabic/English descriptors and lesson counts."""
    snap = await _snapshot()
    items = []
    for lid in LEVEL_IDS:
        band = PMAP.LEVEL_TO_BAND[lid]
        info = PMAP.FRAMEWORK_BANDS.get(band, {})
        recs = [r for r in snap["records"] if r.get("level_id") == lid]
        mins = [r["age_min"] for r in recs if isinstance(r.get("age_min"), int)]
        maxs = [r["age_max"] for r in recs if isinstance(r.get("age_max"), int)]
        by_status: dict[str, int] = {}
        for r in recs:
            by_status[r["status"]] = by_status.get(r["status"], 0) + 1
        items.append(
            {
                "id": lid,
                "band": band,
                "order": int(info.get("order", 0)),
                "descriptor_ar": info.get("ar"),
                "descriptor_en": info.get("en"),
                "age_range_observed": [min(mins), max(maxs)] if mins and maxs else None,
                "proficiency_strings": [k for k, v in PMAP.PROFICIENCY_STRING_TO_BAND.items() if v == band],
                "placement_codes": [k for k, v in PMAP.PLACEMENT_CODE_TO_BAND.items() if v == band],
                "lesson_count": len(recs),
                "lessons_by_status": by_status,
            }
        )
    return {
        "mapping_version": PMAP.MAPPING_VERSION,
        "status": "provisional_pending_educator_approval",
        "note": "Level-to-band is a design bridge, not an accreditation claim.",
        "items": items,
    }


@mcp.tool()
async def list_skills(
    band: str | None = None, skill: str | None = None, limit: int = DEFAULT_LIMIT, offset: int = 0
) -> dict:
    """Skill-graph objectives: id, skill, band, descriptor_ar/en, prerequisite ids, categories,
    mastery criteria. Optional filters: band (e.g. foundation_1) and skill (e.g. letters)."""
    if band and band not in PMAP.BAND_ORDER:
        raise SelfStudyError(f"unknown band '{band}'. Use one of {PMAP.BAND_ORDER}")
    if skill and skill not in TAX.SKILLS:
        raise SelfStudyError(f"unknown skill '{skill}'. Use one of {list(TAX.SKILLS)}")
    items = []
    for o in GRAPH.all_objectives():
        if band and o["band"] != band:
            continue
        if skill and o["skill"] != skill:
            continue
        items.append(
            {
                "id": o["id"],
                "skill": o["skill"],
                "band": o["band"],
                "descriptor_ar": o["title_ar"],
                "descriptor_en": o["title_en"],
                "prerequisite_ids": o["prerequisite_ids"],
                "category_ids": o["category_ids"],
                "evidence_types": o["evidence_types"],
                "mastery_criteria": o["mastery_criteria"],
                "requires_adult_assistance": o["requires_adult_assistance"],
                "requires_audio": o["requires_audio"],
            }
        )
    result = _page(items, limit, offset)
    result["graph_version"] = GRAPH.GRAPH_VERSION
    result["status"] = "provisional_pending_educator_approval"
    if offset == 0:
        result["taxonomy_skills"] = [
            {"id": k, "descriptor_ar": v["ar"], "descriptor_en": v["en"], "prerequisite_skill_ids": TAX.PREREQUISITES.get(k, [])}
            for k, v in TAX.SKILLS.items()
        ]
    return result


@mcp.tool()
async def list_lessons(
    level_id: str | None = None,
    skill_id: str | None = None,
    status: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
    outside_library: bool = False,
) -> dict:
    """List Self Study lessons. level_id: L1-L6 or a band id. skill_id: a taxonomy skill (letters)
    or an objective id (OBJ-...). status: draft|review|approved|published|archived.
    outside_library=true lists the studio lessons that have no MAD-AR code yet (for example
    drafts saved before library registration); fix them with register_lesson_in_library."""
    _check_level(level_id)
    _check_status(status)
    if outside_library:
        found = await rows(
            f"SELECT {LESSON_COLS} FROM study_lessons l "
            "WHERE (l.external_id IS NULL OR l.external_id NOT LIKE 'MAD-AR-%%') ORDER BY l.id",
            (),
        )
        counts = await rows(
            "SELECT a.lesson_id, COUNT(*) AS n FROM study_activities a GROUP BY a.lesson_id", ()
        )
        n_by = {int(c["lesson_id"]): int(c["n"]) for c in counts}
        recs = []
        for r in found:
            rec = _lesson_record(r, n_by, {})
            rec["in_library"] = False
            recs.append(rec)
        return _page([r for r in recs if not status or r["status"] == status], limit, offset)
    snap = await _snapshot()
    _check_skill(skill_id, snap)
    items = [r for r in snap["records"] if _lesson_matches(r, level_id=level_id, skill_id=skill_id, status=status)]
    return _page(items, limit, offset)


async def _activity_records(
    snap: dict, lesson_ids: list[int], *, with_payload: bool, activity_id: int | None = None,
    extra: dict[int, dict] | None = None,
) -> list[dict]:
    """Activities of the given lessons. extra holds lesson records that are not in the snapshot."""
    if not lesson_ids:
        return []
    marks = ",".join(["%s"] * len(lesson_ids))
    cols = "a.id, a.lesson_id, a.lesson_version, a.activity_type, a.title, a.description, a.sequence, a.max_score, a.standalone_available, a.depends_on_lesson, a.estimated_minutes, a.created_at"
    if with_payload:
        cols += ", a.payload_json"
    sql = f"SELECT {cols} FROM study_activities a WHERE a.lesson_id IN ({marks})"
    params: tuple = tuple(lesson_ids)
    if activity_id is not None:
        sql += " AND a.id = %s"
        params = params + (activity_id,)
    sql += " ORDER BY a.lesson_id, a.sequence, a.id"
    out = []
    for a in await rows(sql, params):
        lesson = snap["by_id"].get(int(a["lesson_id"])) or (extra or {}).get(int(a["lesson_id"]))
        if not lesson:
            continue
        rec = {
            "id": int(a["id"]),
            "lesson_id": lesson["id"],
            "lesson_external_id": lesson["external_id"],
            "title": a["title"],
            "activity_type": a["activity_type"],
            "description": a["description"],
            "sequence": a["sequence"],
            "max_score": a["max_score"],
            "estimated_minutes": a["estimated_minutes"],
            "standalone_available": bool(a["standalone_available"]),
            "depends_on_lesson": bool(a["depends_on_lesson"]),
            "production_status": lesson["status"],
            "publication_allowed": lesson["publication_allowed"],
            "level_id": lesson.get("level_id"),
            "band": lesson.get("band"),
            "category_id": lesson.get("category_id"),
            "skill_ids": lesson["skill_ids"],
            "objective_ids": lesson["objective_ids"],
            "lesson_version": a["lesson_version"],
        }
        if with_payload:
            payload = _loads(a["payload_json"], {})
            rec["payload"] = payload
            rec["has_audio"] = bool(
                isinstance(payload, dict)
                and (payload.get("audio_url") or payload.get("reference_audio_url") or payload.get("audio_clip_id"))
            )
        out.append(_jsonable(rec))
    return out


@mcp.tool()
async def get_lesson(lesson_id: int | str) -> dict:
    """Full lesson: metadata, learning objectives, pages/flow of the current version, skill-map
    entries and all activities with their payloads. lesson_id is the numeric id or MAD-AR-xxxx.
    Works for every lesson, including drafts that are not in the library yet (in_library=false):
    use it to check work right after create_lesson, set_lesson_pages or add_lesson_activity."""
    snap = await _snapshot()
    rec, raw = await _lesson_any(snap, lesson_id)
    rec.setdefault("in_library", True)
    meta = _loads(raw.get("library_meta_json"), {})
    ver = await rows(
        "SELECT v.version, v.status, v.content_json, v.objectives, v.change_note, v.created_at "
        "FROM study_lesson_versions v "
        "WHERE v.lesson_id = %s AND v.version = %s",
        (rec["id"], raw["current_version"]),
    )
    content = _loads(ver[0]["content_json"], {}) if ver else {}
    if isinstance(content, dict):
        content = {k: v for k, v in content.items() if k != "library_meta"}
    detail = {k: meta[k] for k in META_DETAIL_KEYS if k in meta}
    return _jsonable(
        {
            **rec,
            "slug": raw["slug"],
            "description": raw["description"],
            "tags": _loads(raw["tags_json"], []),
            "meta": detail,
            "objectives_text": ver[0]["objectives"] if ver else None,
            "version_info": (
                {"version": ver[0]["version"], "status": ver[0]["status"], "change_note": ver[0]["change_note"], "created_at": ver[0]["created_at"]}
                if ver
                else None
            ),
            "content": content,
            "activities": await _activity_records(snap, [rec["id"]], with_payload=True, extra={rec["id"]: rec}),
        }
    )


@mcp.tool()
async def list_activities(
    level_id: str | None = None,
    category_id: str | None = None,
    skill_id: str | None = None,
    production_status: str | None = None,
    lesson_id: int | str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict:
    """List activities (without payload; use get_activity for it). lesson_id (id or MAD-AR code)
    limits it to one lesson. production_status follows the parent lesson:
    draft|review|approved|published|archived."""
    _check_level(level_id)
    _check_status(production_status, "production_status")
    snap = await _snapshot()
    _check_skill(skill_id, snap)
    extra: dict[int, dict] = {}
    if lesson_id is not None:
        rec, _raw = await _lesson_any(snap, lesson_id)  # also lessons outside the library
        extra[rec["id"]] = rec
        pool = [rec]
    else:
        pool = snap["records"]
    ids = [
        r["id"]
        for r in pool
        if _lesson_matches(r, level_id=level_id, skill_id=skill_id, status=production_status, category_id=category_id)
    ]
    items = await _activity_records(snap, ids, with_payload=False, extra=extra)
    return _page(items, limit, offset)


@mcp.tool()
async def get_activity(activity_id: int) -> dict:
    """One activity with its full payload (questions, options, answers, audio references)."""
    snap = await _snapshot()
    found = await rows("SELECT a.lesson_id FROM study_activities a WHERE a.id = %s", (int(activity_id),))
    if not found:
        raise SelfStudyError(f"activity {activity_id} not found")
    rec, _raw = await _lesson_any(snap, int(found[0]["lesson_id"]))
    recs = await _activity_records(
        snap, [rec["id"]], with_payload=True, activity_id=int(activity_id), extra={rec["id"]: rec}
    )
    if not recs:
        raise SelfStudyError(f"activity {activity_id} not found")
    return recs[0]


@mcp.tool()
async def search_content(query: str, limit: int = DEFAULT_LIMIT) -> dict:
    """Search lessons, activities and explanations by Arabic or English text. Matching ignores
    tashkeel and alef/ya/ta-marbuta variants; results keep the original text with tashkeel."""
    q = (query or "").strip()
    if len(q) < 2:
        raise SelfStudyError("query must be at least 2 characters")
    limit = max(1, min(int(limit), MAX_LIMIT))
    tokens = [t for t in _norm(q).split() if t]
    if not tokens:
        raise SelfStudyError("query has no searchable text")
    nq = " ".join(tokens)
    snap = await _snapshot()
    hits: list[dict] = []

    def consider(kind: str, ident: Any, lesson: dict, fields: list[tuple[str, str, int]]) -> None:
        score = 0
        best: tuple[int, str] | None = None
        blob_all = " ".join(_norm(t) for _, t, _ in fields)
        if not all(tok in blob_all for tok in tokens):
            return
        for fname, text, weight in fields:
            n = _norm(text)
            if nq in n:
                w = weight * 3
            elif all(tok in n for tok in tokens):
                w = weight * 2
            elif any(tok in n for tok in tokens):
                w = weight
            else:
                continue
            score += w
            if best is None or w > best[0]:
                best = (w, text)
        if best:
            hits.append(
                {
                    "type": kind,
                    "id": ident,
                    "lesson_id": lesson["id"],
                    "lesson_external_id": lesson["external_id"],
                    "status": lesson["status"],
                    "level_id": lesson.get("level_id"),
                    "score": score,
                    "snippet": _snippet(best[1], nq if nq in _norm(best[1]) else tokens[0]),
                }
            )

    for lid, raw in snap["raw"].items():
        lesson = snap["by_id"][lid]
        meta = _loads(raw.get("library_meta_json"), {})
        fields = [("title", str(raw["title"] or ""), 10), ("description", str(raw["description"] or ""), 4)]
        for key, weight in (("unit_ar", 3), ("topic", 3), ("passage_ar", 2), ("instruction_ar", 2), ("explanation_ar", 3)):
            if isinstance(meta.get(key), str):
                fields.append((key, meta[key], weight))
        for key in ("objectives_ar", "keywords_ar"):
            if isinstance(meta.get(key), list):
                fields.append((key, " | ".join(str(x) for x in meta[key]), 3))
        consider("lesson", lid, lesson, [f for f in fields if f[1]])

    acts = await rows(
        "SELECT a.id, a.lesson_id, a.title, a.description, a.payload_json FROM study_activities a "
        f"JOIN study_lessons l ON l.id = a.lesson_id WHERE {SCOPE_SQL} ORDER BY a.id",
        (),
    )
    for a in acts:
        lesson = snap["by_id"].get(int(a["lesson_id"]))
        if not lesson:
            continue
        texts: list[str] = []
        _strings(_loads(a["payload_json"], {}), texts)
        fields = [("title", str(a["title"] or ""), 8), ("description", str(a["description"] or ""), 3)]
        if texts:
            fields.append(("content", " | ".join(texts), 2))
        consider("activity", int(a["id"]), lesson, [f for f in fields if f[1]])

    hits.sort(key=lambda h: (-h["score"], h["id"] if isinstance(h["id"], int) else 0))
    return {"query": q, "total_matches": len(hits), "limit": limit, "items": hits[:limit]}


@mcp.tool()
async def list_explanations(
    skill_id: str | None = None,
    lesson_id: int | str | None = None,
    status: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict:
    """List explanations (without full body). They are embedded in lessons, activities and
    questions today; ids look like lesson:12, activity:34, question:34:2 (and draft:7 for drafts).
    status follows the lesson (or the draft's own status)."""
    _check_status(status)
    snap = await _snapshot()
    _check_skill(skill_id, snap)
    wanted_lesson = _resolve_lesson(snap, lesson_id)["id"] if lesson_id is not None else None
    items = []
    for e in await _all_explanations(snap):
        if status and e["status"] != status:
            continue
        if wanted_lesson is not None and wanted_lesson not in (e.get("lesson_ids") or [e.get("lesson_id")]):
            continue
        if skill_id and skill_id != e.get("skill_id") and skill_id not in e.get("skill_ids", []) and skill_id not in e.get("objective_ids", []):
            continue
        items.append(_brief(e))
    return _page(_jsonable(items), limit, offset)


@mcp.tool()
async def get_explanation(explanation_id: str) -> dict:
    """One explanation with its full text. explanation_id: lesson:<id>, activity:<id>, question:<activity_id>:<n> or draft:<id>."""
    snap = await _snapshot()
    for e in await _all_explanations(snap):
        if e["id"] == explanation_id:
            return _jsonable(e)
    raise SelfStudyError(f"explanation '{explanation_id}' not found")


@mcp.tool()
async def get_content_schema() -> dict:
    """JSON Schemas for the lesson, activity and explanation records this server returns, plus the
    payload keys actually used by each activity type in the library."""
    snap = await _snapshot()
    acts = await rows(
        "SELECT a.activity_type, a.payload_json FROM study_activities a "
        f"JOIN study_lessons l ON l.id = a.lesson_id WHERE {SCOPE_SQL}",
        (),
    )
    observed: dict[str, dict[str, int]] = {}
    for a in acts:
        p = _loads(a["payload_json"], {})
        if isinstance(p, dict):
            bucket = observed.setdefault(a["activity_type"], {})
            for k in p:
                bucket[k] = bucket.get(k, 0) + 1
    S = "string"
    nullable = lambda t: [t, "null"]  # noqa: E731
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "level_ids": LEVEL_IDS,
        "bands": PMAP.BAND_ORDER,
        "statuses": list(LESSON_STATUSES),
        "skill_ids": list(TAX.SKILLS),
        "category_ids": sorted({r["category_id"] for r in snap["records"] if r.get("category_id")}),
        "schemas": {
            "lesson": {
                "type": "object",
                "required": ["id", "external_id", "title", "status"],
                "properties": {
                    "id": {"type": "integer"},
                    "external_id": {"type": S, "pattern": "^MAD-AR-"},
                    "title": {"type": S, "description": "Arabic, keep tashkeel"},
                    "status": {"enum": list(LESSON_STATUSES)},
                    "level_id": {"type": nullable(S), "enum": LEVEL_IDS + [None]},
                    "band": {"type": nullable(S)},
                    "age_band": {"type": S},
                    "category_id": {"type": nullable(S)},
                    "difficulty": {"type": nullable(S)},
                    "estimated_minutes": {"type": nullable("integer")},
                    "skill_ids": {"type": "array", "items": {"type": S}},
                    "objective_ids": {"type": "array", "items": {"type": S}},
                    "skill_map": {"type": "array", "items": {"type": "object", "properties": {"skill_id": {"type": S}, "approval_status": {"type": S}}}},
                    "activity_count": {"type": "integer"},
                    "linguistic_approved": {"type": "boolean"},
                    "educational_approved": {"type": "boolean"},
                    "publication_allowed": {"type": "boolean"},
                    "content": {"type": "object", "description": "get_lesson only: pages[], flow[], images, player_mode, locale, direction"},
                    "activities": {"type": "array", "items": {"$ref": "#/schemas/activity"}, "description": "get_lesson only"},
                },
            },
            "activity": {
                "type": "object",
                "required": ["id", "lesson_id", "activity_type", "title", "production_status"],
                "properties": {
                    "id": {"type": "integer"},
                    "lesson_id": {"type": "integer"},
                    "activity_type": {"enum": sorted(observed)},
                    "title": {"type": S},
                    "description": {"type": nullable(S)},
                    "sequence": {"type": "integer"},
                    "max_score": {"type": "integer"},
                    "production_status": {"enum": list(LESSON_STATUSES), "description": "follows the parent lesson status"},
                    "publication_allowed": {"type": "boolean"},
                    "payload": {"type": "object", "description": "get_activity / get_lesson only; keys per type in activity_payload_keys"},
                },
            },
            "explanation": {
                "type": "object",
                "required": ["id", "kind", "lesson_id", "status", "body_ar"],
                "properties": {
                    "id": {"type": S, "pattern": "^(lesson|activity|question|draft):"},
                    "kind": {"enum": ["lesson_explanation", "activity_explanation", "question_explanation", "draft"]},
                    "lesson_id": {"type": nullable("integer")},
                    "activity_id": {"type": nullable("integer")},
                    "skill_ids": {"type": "array", "items": {"type": S}},
                    "status": {"enum": list(LESSON_STATUSES)},
                    "publication_allowed": {"type": "boolean"},
                    "source": {"enum": ["embedded", "draft"]},
                    "body_ar": {"type": S},
                    "body_en": {"type": nullable(S)},
                    "examples_ar": {"type": "array", "items": {"type": S}},
                    "common_mistake_ar": {"type": nullable(S)},
                    "check_question": {"type": nullable(S)},
                },
            },
            "objective": {
                "type": "object",
                "properties": {
                    "id": {"type": S, "pattern": "^OBJ-"},
                    "skill": {"type": S},
                    "band": {"enum": PMAP.BAND_ORDER},
                    "descriptor_ar": {"type": S},
                    "descriptor_en": {"type": S},
                    "prerequisite_ids": {"type": "array", "items": {"type": S}},
                },
            },
        },
        "activity_payload_keys": {t: dict(sorted(k.items(), key=lambda kv: -kv[1])) for t, k in sorted(observed.items())},
        "writes_enabled": WRITES,
    }


# ----------------------------------------------------------------- Phase 2: draft-only writes (OFF by default)

DDL = (
    """CREATE TABLE IF NOT EXISTS self_study_explanations (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        skill_id VARCHAR(120) NOT NULL,
        lesson_ids_json TEXT NOT NULL,
        body_ar MEDIUMTEXT NOT NULL,
        body_en MEDIUMTEXT NULL,
        examples_ar_json MEDIUMTEXT NULL,
        common_mistake_ar TEXT NULL,
        check_question TEXT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'draft',
        publication_allowed TINYINT(1) NOT NULL DEFAULT 0,
        created_by VARCHAR(190) NOT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        KEY ix_ss_expl_skill (skill_id)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE IF NOT EXISTS self_study_activity_drafts (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        lesson_id BIGINT NULL,
        skill_id VARCHAR(120) NULL,
        title VARCHAR(300) NOT NULL,
        activity_type VARCHAR(64) NOT NULL,
        description TEXT NULL,
        payload_json MEDIUMTEXT NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'draft',
        publication_allowed TINYINT(1) NOT NULL DEFAULT 0,
        created_by VARCHAR(190) NOT NULL,
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL,
        KEY ix_ss_actdraft_lesson (lesson_id)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
    """CREATE TABLE IF NOT EXISTS self_study_mcp_audit (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        ts DATETIME NOT NULL,
        caller VARCHAR(190) NOT NULL,
        tool VARCHAR(64) NOT NULL,
        target_type VARCHAR(32) NOT NULL,
        target_id BIGINT NULL,
        detail_json MEDIUMTEXT NULL
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci""",
)

FORBIDDEN_FIELDS = {"id", "status", "publication_allowed", "created_by", "created_at", "updated_at"}
EXPL_FIELDS = {"skill_id", "lesson_ids", "body_ar", "body_en", "examples_ar", "common_mistake_ar", "check_question"}
ACT_FIELDS = {"lesson_id", "skill_id", "title", "activity_type", "description", "payload"}
MAX_TEXT = 20000


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _write(fn):
    conn = _connect(write=True)
    try:
        result = fn(conn)
        conn.commit()
        return result
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _exec(conn, sql: str, params: tuple = ()):
    _guard(sql, write=True)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.lastrowid, cur.rowcount


def _audit(conn, tool: str, target_type: str, target_id: int | None, detail: dict) -> None:
    _exec(
        conn,
        "INSERT INTO self_study_mcp_audit (ts, caller, tool, target_type, target_id, detail_json) VALUES (%s,%s,%s,%s,%s,%s)",
        (_now(), caller_var.get()[:190], tool, target_type, target_id, json.dumps(detail, ensure_ascii=False)[:60000]),
    )


def _text(name: str, value: Any, *, required: bool = False) -> str | None:
    if value is None or value == "":
        if required:
            raise SelfStudyError(f"{name} is required")
        return None
    if not isinstance(value, str):
        raise SelfStudyError(f"{name} must be text")
    if len(value) > MAX_TEXT:
        raise SelfStudyError(f"{name} is longer than {MAX_TEXT} characters")
    return value


def _reject_forbidden(fields: dict, allowed: set[str]) -> None:
    bad = sorted(set(fields) & FORBIDDEN_FIELDS)
    if bad:
        raise SelfStudyError(f"these fields cannot be set: {bad}. Drafts are always status=draft, publication_allowed=false.")
    unknown = sorted(set(fields) - allowed)
    if unknown:
        raise SelfStudyError(f"unknown fields: {unknown}. Allowed: {sorted(allowed)}")


async def _validate_lessons(snap: dict, lesson_ids: list) -> list[int]:
    out = []
    for lid in lesson_ids:
        out.append(_resolve_lesson(snap, lid)["id"])
    return out


async def _draft_explanations() -> list[dict]:
    try:
        recs = await rows("SELECT * FROM self_study_explanations ORDER BY id", ())
    except Exception:
        return []
    out = []
    for r in recs:
        out.append(
            {
                "id": f"draft:{r['id']}",
                "kind": "draft",
                "lesson_id": None,
                "lesson_ids": _loads(r["lesson_ids_json"], []),
                "activity_id": None,
                "skill_id": r["skill_id"],
                "skill_ids": [r["skill_id"]],
                "objective_ids": [],
                "status": r["status"],
                "publication_allowed": bool(r["publication_allowed"]),
                "source": "draft",
                "body_ar": r["body_ar"],
                "body_en": r["body_en"],
                "examples_ar": _loads(r["examples_ar_json"], []),
                "common_mistake_ar": r["common_mistake_ar"],
                "check_question": r["check_question"],
                "created_by": r["created_by"],
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
        )
    return out


if WRITES:
    # Draft tables are only readable by this server when writes are enabled (see _guard).

    @mcp.tool()
    async def create_explanation_draft(
        skill_id: str,
        lesson_ids: list[int | str],
        body_ar: str,
        body_en: str | None = None,
        examples_ar: list[str] | None = None,
        common_mistake_ar: str | None = None,
        check_question: str | None = None,
    ) -> dict:
        """Save a NEW explanation as a draft (status=draft, publication_allowed=false). It is never shown to learners."""
        snap = await _snapshot()
        _check_skill(skill_id, snap)
        lids = await _validate_lessons(snap, lesson_ids)
        body_ar = _text("body_ar", body_ar, required=True)
        examples = [str(_text("example", x, required=True)) for x in (examples_ar or [])][:20]
        now = _now()

        def run(conn):
            new_id, _ = _exec(
                conn,
                "INSERT INTO self_study_explanations (skill_id, lesson_ids_json, body_ar, body_en, examples_ar_json, "
                "common_mistake_ar, check_question, status, publication_allowed, created_by, created_at, updated_at) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s,'draft',0,%s,%s,%s)",
                (skill_id, json.dumps(lids), body_ar, _text("body_en", body_en), json.dumps(examples, ensure_ascii=False),
                 _text("common_mistake_ar", common_mistake_ar), _text("check_question", check_question),
                 caller_var.get()[:190], now, now),
            )
            _audit(conn, "create_explanation_draft", "explanation", new_id, {"skill_id": skill_id, "lesson_ids": lids})
            return new_id

        new_id = await asyncio.to_thread(_write, run)
        return {"id": f"draft:{new_id}", "status": "draft", "publication_allowed": False}

    @mcp.tool()
    async def update_explanation_draft(id: int | str, fields: dict[str, Any]) -> dict:
        """Edit a draft explanation. Allowed fields: skill_id, lesson_ids, body_ar, body_en, examples_ar,
        common_mistake_ar, check_question. Status and publication flags cannot be changed."""
        _reject_forbidden(fields, EXPL_FIELDS)
        did = int(str(id).replace("draft:", ""))
        snap = await _snapshot()
        sets: list[str] = []
        vals: list[Any] = []
        if "skill_id" in fields:
            _check_skill(fields["skill_id"], snap)
            sets.append("skill_id=%s"); vals.append(fields["skill_id"])
        if "lesson_ids" in fields:
            sets.append("lesson_ids_json=%s"); vals.append(json.dumps(await _validate_lessons(snap, fields["lesson_ids"])))
        if "body_ar" in fields:
            sets.append("body_ar=%s"); vals.append(_text("body_ar", fields["body_ar"], required=True))
        for name in ("body_en", "common_mistake_ar", "check_question"):
            if name in fields:
                sets.append(f"{name}=%s"); vals.append(_text(name, fields[name]))
        if "examples_ar" in fields:
            sets.append("examples_ar_json=%s")
            vals.append(json.dumps([str(_text("example", x, required=True)) for x in (fields["examples_ar"] or [])][:20], ensure_ascii=False))
        if not sets:
            raise SelfStudyError("nothing to update")

        def run(conn):
            _, n = _exec(conn, f"UPDATE self_study_explanations SET {', '.join(sets)}, updated_at=%s WHERE id=%s AND status='draft'", tuple(vals) + (_now(), did))
            if not n:
                raise SelfStudyError(f"draft {did} not found")
            _audit(conn, "update_explanation_draft", "explanation", did, {"fields": sorted(fields)})

        await asyncio.to_thread(_write, run)
        return {"id": f"draft:{did}", "status": "draft", "publication_allowed": False}

    @mcp.tool()
    async def create_activity_draft(
        title: str,
        activity_type: str,
        payload: dict[str, Any],
        lesson_id: int | str | None = None,
        skill_id: str | None = None,
        description: str | None = None,
    ) -> dict:
        """Save a NEW activity as a draft in the separate draft store (it does not enter the lesson library)."""
        snap = await _snapshot()
        if skill_id:
            _check_skill(skill_id, snap)
        lid = _resolve_lesson(snap, lesson_id)["id"] if lesson_id is not None else None
        if not isinstance(payload, dict) or len(json.dumps(payload, ensure_ascii=False)) > 200000:
            raise SelfStudyError("payload must be an object under 200 KB")
        now = _now()

        def run(conn):
            new_id, _ = _exec(
                conn,
                "INSERT INTO self_study_activity_drafts (lesson_id, skill_id, title, activity_type, description, payload_json, "
                "status, publication_allowed, created_by, created_at, updated_at) VALUES (%s,%s,%s,%s,%s,%s,'draft',0,%s,%s,%s)",
                (lid, skill_id, _text("title", title, required=True)[:300], _text("activity_type", activity_type, required=True)[:64],
                 _text("description", description), json.dumps(payload, ensure_ascii=False), caller_var.get()[:190], now, now),
            )
            _audit(conn, "create_activity_draft", "activity", new_id, {"lesson_id": lid, "skill_id": skill_id, "activity_type": activity_type})
            return new_id

        new_id = await asyncio.to_thread(_write, run)
        return {"id": f"activity_draft:{new_id}", "status": "draft", "publication_allowed": False}

    @mcp.tool()
    async def update_activity_draft(id: int | str, fields: dict[str, Any]) -> dict:
        """Edit a draft activity. Allowed fields: lesson_id, skill_id, title, activity_type, description, payload."""
        _reject_forbidden(fields, ACT_FIELDS)
        did = int(str(id).replace("activity_draft:", ""))
        snap = await _snapshot()
        sets: list[str] = []
        vals: list[Any] = []
        if "lesson_id" in fields:
            sets.append("lesson_id=%s"); vals.append(_resolve_lesson(snap, fields["lesson_id"])["id"] if fields["lesson_id"] is not None else None)
        if "skill_id" in fields:
            if fields["skill_id"]:
                _check_skill(fields["skill_id"], snap)
            sets.append("skill_id=%s"); vals.append(fields["skill_id"])
        if "title" in fields:
            sets.append("title=%s"); vals.append(_text("title", fields["title"], required=True)[:300])
        if "activity_type" in fields:
            sets.append("activity_type=%s"); vals.append(_text("activity_type", fields["activity_type"], required=True)[:64])
        if "description" in fields:
            sets.append("description=%s"); vals.append(_text("description", fields["description"]))
        if "payload" in fields:
            if not isinstance(fields["payload"], dict) or len(json.dumps(fields["payload"], ensure_ascii=False)) > 200000:
                raise SelfStudyError("payload must be an object under 200 KB")
            sets.append("payload_json=%s"); vals.append(json.dumps(fields["payload"], ensure_ascii=False))
        if not sets:
            raise SelfStudyError("nothing to update")

        def run(conn):
            _, n = _exec(conn, f"UPDATE self_study_activity_drafts SET {', '.join(sets)}, updated_at=%s WHERE id=%s AND status='draft'", tuple(vals) + (_now(), did))
            if not n:
                raise SelfStudyError(f"activity draft {did} not found")
            _audit(conn, "update_activity_draft", "activity", did, {"fields": sorted(fields)})

        await asyncio.to_thread(_write, run)
        return {"id": f"activity_draft:{did}", "status": "draft", "publication_allowed": False}

    def _ensure_tables() -> None:
        conn = _connect(write=True)
        try:
            for ddl in DDL:
                _exec(conn, ddl)
            conn.commit()
        finally:
            conn.close()

    _ensure_tables()


# ----------------------------------------------------------------- lesson library writes
# These call the live study API (the same one the studio uses), so its checks still apply:
# drafts, duplicate detection, and "approve before publish". School distribution is not exposed.

STUDIO = os.environ.get("MADRASTI_STUDIO_API", "http://127.0.0.1:8010/api/v1/modules/study").rstrip("/")
_TOKEN: dict[str, Any] = {"value": "", "until": 0.0}


def _mint_studio_token() -> str:
    uid = os.environ.get("MADRASTI_MINT_USER_ID", "").strip()
    if not uid:
        raise SelfStudyError("MADRASTI_MINT_USER_ID is not set on the server")
    now = time.monotonic()
    if _TOKEN["value"] and now < _TOKEN["until"]:
        return _TOKEN["value"]
    script = (
        "import os\n"
        "os.chdir('/www/madrasti/apps/api')\n"
        "from app.core.security import create_token\n"
        "print(create_token(subject=os.environ['MADRASTI_MINT_USER_ID'], token_type='access'), end='')\n"
    )
    proc = subprocess.run(
        ["/www/madrasti/apps/api/.venv/bin/python", "-c", script],
        env={**os.environ, "MADRASTI_MINT_USER_ID": uid},
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise SelfStudyError("could not sign in to the lesson library")
    _TOKEN["value"] = proc.stdout.strip()
    _TOKEN["until"] = now + 20 * 60
    return _TOKEN["value"]


def _studio_sync(method: str, path: str, *, body: Any = None, params: dict | None = None, files: dict | None = None) -> Any:
    import httpx2 as httpx

    headers = {"Authorization": f"Bearer {_mint_studio_token()}"}
    with httpx.Client(base_url=STUDIO, timeout=120.0) as client:
        response = client.request(method, path, headers=headers, json=body, params=params, files=files)
    if response.status_code >= 400:
        try:
            detail = response.json().get("detail", response.text)
        except Exception:
            detail = response.text
        raise SelfStudyError(f"{method} {path} -> {response.status_code}: {str(detail)[:500]}")
    if method != "GET":
        _audit_studio(method, path, params)
    return response.json() if response.content else {}


def _audit_studio(method: str, path: str, params: dict | None) -> None:
    if not WRITES:
        return
    m = re.search(r"/(lessons|activities|assets|audio-library|recorder/jobs|media)/?([\w-]*)", path)
    target = m.group(1) if m else "studio"
    tid = int(m.group(2)) if m and m.group(2).isdigit() else None
    try:
        conn = _connect(write=True)
        try:
            _audit(conn, f"studio {method}", target, tid, {"path": path, "params": params or {}})
            conn.commit()
        finally:
            conn.close()
    except Exception as exc:
        print(f"audit failed for {method} {path}: {exc}", file=sys.stderr)


async def studio(method: str, path: str, *, body: Any = None, params: dict | None = None, files: dict | None = None) -> Any:
    result = await asyncio.to_thread(_studio_sync, method, path, body=body, params=params, files=files)
    _SNAP["t"] = 0.0
    return result


LEVEL_AGE = {"L1": "4-6", "L2": "4-6", "L3": "7-9", "L4": "10-12", "L5": "13-16", "L6": "13-16"}
LIBRARY_FIELDS = (
    "unit_ar", "topic", "topics", "objectives_ar", "prerequisite_skills_ar", "keywords_ar",
    "instruction_ar", "explanation_ar", "passage_ar", "primary_skill_id", "primary_skill_title_ar",
    "secondary_skill_ids", "content_type", "interaction_type", "text_display", "age_min", "age_max",
    "audio_required", "learner_profile",
)


def _lib_body(level_id: str | None, category_id: str | None, external_id: str | None,
              difficulty: str | None, estimated_minutes: int | None, fields: dict[str, Any] | None) -> dict:
    body: dict[str, Any] = {}
    for key, val in (fields or {}).items():
        if key not in LIBRARY_FIELDS:
            raise SelfStudyError(f"unknown library field '{key}'. Allowed: {list(LIBRARY_FIELDS)}")
        if val is not None:
            body[key] = val
    for key, val in (("level_id", level_id), ("category_id", category_id), ("external_id", external_id),
                     ("difficulty", difficulty), ("estimated_minutes", estimated_minutes)):
        if val is not None:
            body[key] = val
    return body


@mcp.tool()
async def create_lesson(
    title: str,
    pages: list[dict[str, Any]],
    level_id: str | None = None,
    category_id: str | None = None,
    age_band: str | None = None,
    category: str | None = None,
    objectives: str | None = None,
    description: str | None = None,
    difficulty: str | None = None,
    estimated_minutes: int | None = None,
    library: dict[str, Any] | None = None,
    external_id: str | None = None,
    register_in_library: bool = True,
) -> dict:
    """Create a new draft lesson and, by default, register it in the Self Study library in the
    same call (MAD-AR code, level, band, library meta, one slide per page and per activity).
    level_id is L1-L6; category_id is a library category id (letters, grammar, morphology,
    spelling, reading, stories, vocabulary, syntax, writing, rhetoric, literature, listening,
    assessment). age_band and category are derived from them when omitted. library holds the
    library meta: unit_ar, topic, topics, objectives_ar, prerequisite_skills_ar, keywords_ar,
    instruction_ar, explanation_ar, passage_ar, primary_skill_id, secondary_skill_ids,
    content_type, interaction_type, text_display, age_min, age_max, audio_required.
    external_id is normally left empty: the library gives the next free code from MAD-AR-0801
    (0001-0800 are reserved for the curriculum catalog). Add activities afterwards with
    add_lesson_activity; their question ids get the MAD-AR code. Keep Arabic tashkeel as given."""
    if level_id and level_id not in LEVEL_AGE:
        raise SelfStudyError("level_id must be L1-L6")
    age = age_band or LEVEL_AGE.get(level_id or "")
    if age not in ("4-6", "7-9", "10-12", "13-16"):
        raise SelfStudyError("give level_id (L1-L6) or age_band (4-6, 7-9, 10-12, 13-16)")
    if register_in_library and not (level_id and category_id):
        raise SelfStudyError("level_id and category_id are needed to register in the library "
                             "(or set register_in_library=false)")
    lib = _lib_body(level_id, category_id, external_id, difficulty, estimated_minutes, library)
    payload = {
        "title": title, "age_band": age, "category": category or category_id, "pages": pages,
        "objectives": objectives or "\n".join(lib.get("objectives_ar") or []) or None,
        "description": description or lib.get("instruction_ar"), "difficulty": difficulty,
        "estimated_minutes": estimated_minutes,
    }
    if not payload["category"]:
        raise SelfStudyError("give category_id or category")
    made = await studio("POST", "/lessons", body={k: v for k, v in payload.items() if v is not None})
    if not register_in_library:
        return made
    reg = await studio("POST", f"/lessons/{int(made['id'])}/library-register", body=lib)
    return {**made, "library": reg}


@mcp.tool()
async def register_lesson_in_library(
    lesson_id: int,
    level_id: str | None = None,
    category_id: str | None = None,
    library: dict[str, Any] | None = None,
    external_id: str | None = None,
    difficulty: str | None = None,
    estimated_minutes: int | None = None,
    rebuild_flow: bool = False,
    change_code: bool = False,
) -> dict:
    """Put an existing draft lesson into the Self Study library, or repair one already in it:
    MAD-AR code (next free from MAD-AR-0801 unless external_id is given), level, band, library
    meta (same keys as create_lesson library), sequential player (explanation and each question
    on their own slides) and MAD-AR question ids for provisional ones such as L339-Q01.
    Safe to run again: it keeps the code and slide order, adds new activities to the flow and
    renumbers new provisional question ids. level_id and category_id are needed the first time;
    send them again to change the level or category later.
    Repairs: rebuild_flow=true rebuilds the slide order from the pages and the activities'
    sequence (page slides, one slide per activity, results, no cover). change_code=true with
    external_id replaces the lesson's current MAD-AR code (draft or review only, refused if a
    recording job already has work); question ids and recording job ids are renamed to the new
    code. A lesson that already sits on a MAD-AR-0001..0800 catalog code keeps it. With
    change_code=true external_id may also be a FREE catalog code (0001..0800) that has an entry
    in the curriculum plan (exercise-catalog.json): level, category and age are then taken from
    that plan entry (a conflicting level_id/category_id is refused). Approved or published
    lessons are refused."""
    body = _lib_body(level_id, category_id, external_id, difficulty, estimated_minutes, library)
    if rebuild_flow:
        body["rebuild_flow"] = True
    if change_code:
        body["change_code"] = True
    return await studio("POST", f"/lessons/{int(lesson_id)}/library-register", body=body)


@mcp.tool()
async def update_library_meta(
    lesson_id: int,
    library: dict[str, Any] | None = None,
    level_id: str | None = None,
    category_id: str | None = None,
) -> dict:
    """Edit the library meta of a registered lesson, e.g. explanation_ar (the text the recording
    queue shows), instruction_ar, objectives_ar, unit_ar, topic, keywords_ar, primary_skill_id.
    Keys as in create_lesson library. Not for published lessons."""
    body = _lib_body(level_id, category_id, None, None, None, library)
    if not body:
        raise SelfStudyError("nothing to update")
    return await studio("PATCH", f"/lessons/{int(lesson_id)}/library-meta", body=body)


@mcp.tool()
async def add_recording_jobs(lesson_id: int, jobs: list[dict[str, Any]]) -> dict:
    """Add human recording jobs to a registered lesson; they appear in the recorder queue for a
    person to record (bare letters and letter sounds always go here, never to TTS). Each job:
    text (exact Arabic with tashkeel), optional mode (isolated, connected, stopping), card_label_ar,
    recording_note_ar, target_ref, visibility. Ids are given as <MAD-AR code>-AUnn."""
    if not jobs:
        raise SelfStudyError("jobs is empty")
    return await studio("PATCH", f"/lessons/{int(lesson_id)}/library-meta", body={"add_recording_jobs": jobs})


@mcp.tool()
async def delete_draft_lesson(lesson_id: int, confirm: bool = False) -> dict:
    """Delete a test draft lesson with its activities and versions (or archive it instead with
    set_lesson_status status=archived; nothing here publishes or approves). Only draft or archived
    lessons that were never published, approved or sent to schools, and that no learner,
    homework or school curriculum uses. Curriculum catalog lessons (MAD-AR-0001..0800) are
    never deleted. Without confirm=true it only shows what would go."""
    return await studio("DELETE", f"/lessons/{int(lesson_id)}", params={"confirm": "true" if confirm else "false"})


@mcp.tool()
async def update_lesson(
    lesson_id: int,
    title: str | None = None,
    description: str | None = None,
    category: str | None = None,
    age_band: str | None = None,
    difficulty: str | None = None,
    objectives: str | None = None,
    estimated_minutes: int | None = None,
    cover_url: str | None = None,
) -> dict:
    """Edit a lesson's title, description, category, age band, difficulty, objectives or cover image.
    cover_url is a url returned by upload_lesson_image. This does not publish the lesson and does
    not change school distribution."""
    payload = {
        "title": title, "description": description, "category": category, "age_band": age_band,
        "difficulty": difficulty, "objectives": objectives, "estimated_minutes": estimated_minutes,
        "cover_url": cover_url,
    }
    body = {k: v for k, v in payload.items() if v is not None}
    if not body:
        raise SelfStudyError("nothing to update")
    return await studio("PATCH", f"/lessons/{int(lesson_id)}", body=body)


@mcp.tool()
async def set_lesson_pages(
    lesson_id: int,
    pages: list[dict[str, Any]],
    flow: list[dict[str, Any]] | None = None,
    change_note: str | None = None,
) -> dict:
    """Replace the pages of a lesson. Get the lesson first, edit, and send the whole page list back.
    To attach sound, put the clip url on the page as audio_url. Page fields are stored as sent;
    image metadata in content.images (id, role, source, studio_brief_ar, alt_ar) is kept for
    images that stay. Without flow, the current slide order is kept: page slides follow the new
    page order, activities keep their order, and no cover slide is added unless one was there.
    change_note is saved only when given."""
    if not pages:
        raise SelfStudyError("pages is empty")
    if flow is None:
        current = await studio("GET", f"/lessons/{int(lesson_id)}")
        flow = _flow_for_pages(current.get("flow") or [], pages, current.get("activities") or [])
    body: dict[str, Any] = {"pages": pages, "flow": flow}
    if change_note:
        body["change_note"] = change_note
    return await studio("PUT", f"/lessons/{int(lesson_id)}/flow", body=body)


def _flow_for_pages(old: list[dict], pages: list[dict], activities: list[dict]) -> list[dict]:
    page_steps = []
    for i, p in enumerate(pages):
        if not isinstance(p, dict) or p.get("student_hidden") is True:
            continue
        pid = str(p.get("id") or f"p{i + 1}")
        prev = next((s for s in old if s.get("kind") == "page" and str(s.get("page_id")) == pid), None)
        page_steps.append(prev or {"key": f"page:{pid}", "kind": "page", "page_id": pid, "required": True,
                                   "title": f"صفحة القصة {len(page_steps) + 1}"})
    act_ids = {int(a["id"]) for a in activities if isinstance(a, dict) and a.get("id") is not None}
    out: list[dict] = []
    placed = False
    for s in old:
        kind = s.get("kind")
        if kind == "page":
            if not placed:
                out.extend(page_steps)
                placed = True
            continue
        if kind == "results":
            continue
        if kind == "activity" and int(s.get("activity_id") or 0) not in act_ids:
            continue
        out.append(s)
    if not placed:
        first_act = next((i for i, s in enumerate(out) if s.get("kind") == "activity"), len(out))
        out[first_act:first_act] = page_steps
    seen = {int(s.get("activity_id")) for s in out if s.get("kind") == "activity"}
    for a in sorted((a for a in activities if int(a.get("id") or 0) not in seen),
                    key=lambda a: (a.get("sequence") or 0, a.get("id"))):
        out.append({"key": f"activity:{a['id']}", "kind": "activity", "activity_id": int(a["id"]),
                    "activity_type": a.get("activity_type") or "", "engine": a.get("engine") or "custom",
                    "required": True, "title": a.get("title") or "نشاط"})
    out.append({"key": "results", "kind": "results", "required": False, "title": "النتائج"})
    return out


async def _refresh_library(lesson_id: int) -> dict | None:
    """For registered lessons: MAD-AR question ids and a flow that includes new activities."""
    rows = await asyncio.to_thread(
        _query, "SELECT external_id FROM study_lessons WHERE id=%s", (int(lesson_id),)
    )
    if rows and str(rows[0].get("external_id") or "").startswith("MAD-AR-"):
        return await studio("POST", f"/lessons/{int(lesson_id)}/library-register", body={})
    return None


@mcp.tool()
async def add_lesson_activity(
    lesson_id: int,
    title: str,
    activity_type: str,
    payload: dict[str, Any],
    description: str | None = None,
    sequence: int = 0,
    max_score: int = 100,
) -> dict:
    """Add a game or question activity to a lesson; it becomes its own slide after the pages.
    payload is the activity content (questions, options, answers). In a library lesson,
    question ids can be left out: they are set to <MAD-AR code>-Qnn."""
    made = await studio(
        "POST", f"/lessons/{int(lesson_id)}/activities",
        body={
            "title": title, "activity_type": activity_type, "engine": "custom", "payload": payload,
            "description": description, "sequence": sequence, "max_score": max_score,
        },
    )
    lib = await _refresh_library(int(lesson_id))
    return {**made, "library": lib} if lib else made


@mcp.tool()
async def update_lesson_activity(
    activity_id: int,
    title: str,
    activity_type: str,
    payload: dict[str, Any],
    description: str | None = None,
    sequence: int = 0,
    max_score: int = 100,
) -> dict:
    """Replace an existing activity's title, type and payload."""
    made = await studio(
        "PATCH", f"/activities/{int(activity_id)}",
        body={
            "title": title, "activity_type": activity_type, "engine": "custom", "payload": payload,
            "description": description, "sequence": sequence, "max_score": max_score,
        },
    )
    lid = made.get("lesson_id") if isinstance(made, dict) else None
    lib = await _refresh_library(int(lid)) if lid else None
    return {**made, "library": lib} if lib else made


@mcp.tool()
async def set_lesson_status(lesson_id: int, status: str, note: str | None = None) -> dict:
    """Move a lesson between draft, review, approved, published and archived.
    approved means معتمد — جاهز للنشر. published is refused by the library until the lesson is approved.
    This tool cannot skip that rule."""
    if status not in LESSON_STATUSES:
        raise SelfStudyError(f"status must be one of {list(LESSON_STATUSES)}")
    return await studio(
        "POST", f"/lessons/{int(lesson_id)}/status",
        body={"status": status, "change_note": note or "status via MCP"},
    )


@mcp.tool()
async def list_recording_jobs(bucket: str | None = None) -> dict:
    """Recording work still needed for the lesson library. bucket: listening, texts or words.
    Without a bucket, returns the three queues and how many are left."""
    if bucket and bucket not in ("listening", "texts", "words"):
        raise SelfStudyError("bucket must be listening, texts or words")
    if not bucket:
        return await studio("GET", "/recorder/home")
    return await studio("GET", f"/recorder/bucket/{bucket}")


@mcp.tool()
async def get_recording_job(job_id: str) -> dict:
    """One recording job: the text to read and whether a clip already exists."""
    return await studio("GET", f"/recorder/jobs/{job_id}")


@mcp.tool()
async def save_recording(job_id: str, audio_base64: str, filename: str = "take.webm") -> dict:
    """Save a recording onto a recorder job. audio_base64 is the audio file the user supplied
    (webm, m4a, mp3 or wav), base64-encoded. This server has no microphone of its own."""
    try:
        raw = base64.b64decode(audio_base64, validate=True)
    except Exception as exc:
        raise SelfStudyError("audio_base64 is not valid base64") from exc
    if not raw:
        raise SelfStudyError("audio file is empty")
    if len(raw) > 15 * 1024 * 1024:
        raise SelfStudyError("audio file is larger than 15 MB")
    safe = re.sub(r"[^A-Za-z0-9._-]", "", filename) or "take.webm"
    return await studio(
        "POST", f"/recorder/jobs/{job_id}/save",
        files={"file": (safe, raw, "application/octet-stream")},
    )


@mcp.tool()
async def generate_speech(
    text_vocalised: str,
    confirm_spend: bool = False,
    title_ar: str | None = None,
    category: str = "القراءة",
    voice_id: str | None = None,
) -> dict:
    """Make speech audio with the studio voice. The studio uses ElevenLabs once an ElevenLabs
    key and voice are saved in its AI settings, otherwise DeepInfra (see get_speech_settings).
    voice_id picks another voice for this one clip (see list_elevenlabs_voices) without changing
    the studio default. Costs money, so the first call only returns the price. Call again with
    confirm_spend=true only after the user agrees. Human recording is preferred for lessons
    marked no-TTS. The clip url can be put on a lesson page as audio_url."""
    body: dict[str, Any] = {
        "text_vocalised": text_vocalised,
        "title_ar": title_ar or text_vocalised[:80],
        "category": category,
        "confirm_spend": confirm_spend,
    }
    if voice_id:
        body["voice_id"] = voice_id
    return await studio("POST", "/audio-lab/generate", body=body)


def _strip_secrets(value: Any) -> Any:
    """Remove anything key-like (even masked) before returning provider settings."""
    if isinstance(value, dict):
        return {
            k: _strip_secrets(v) for k, v in value.items()
            if not re.search(r"key|secret|token|password", str(k), re.I) or str(k).endswith("configured")
        }
    if isinstance(value, list):
        return [_strip_secrets(v) for v in value]
    return value


@mcp.tool()
async def get_speech_settings() -> dict:
    """Which voice provider the studio will use (ElevenLabs or DeepInfra), whether ElevenLabs is
    configured, and the selected voice and model. Never returns API keys."""
    data = await studio("GET", "/providers/settings")
    out = _strip_secrets(data)
    keep = {"tts_provider": out.get("tts_provider")}
    for name in ("elevenlabs", "deepinfra"):
        if isinstance(out.get(name), dict):
            keep[name] = {
                k: v for k, v in out[name].items()
                if k in ("configured", "tts_enabled", "tts_model", "tts_voice_id", "tts_voice_name", "tts_output_format")
            }
    return keep


@mcp.tool()
async def list_elevenlabs_voices() -> dict:
    """ElevenLabs voices available to the studio account. Needs the ElevenLabs key to be saved
    in the studio AI settings first."""
    return await studio("GET", "/providers/elevenlabs/voices")


# ---------------------------------------------------------- media + audio library

MAX_IMAGE_BYTES = 12 * 1024 * 1024
MAX_AUDIO_BYTES = 15 * 1024 * 1024


def _decode_b64(data: str, label: str, limit: int) -> bytes:
    try:
        raw = base64.b64decode(data, validate=True)
    except Exception as exc:
        raise SelfStudyError(f"{label} is not valid base64") from exc
    if not raw:
        raise SelfStudyError(f"{label} is empty")
    if len(raw) > limit:
        raise SelfStudyError(f"{label} is larger than {limit // (1024 * 1024)} MB")
    return raw


def _public_host_check(host: str) -> None:
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except OSError as exc:
        raise SelfStudyError(f"cannot resolve {host}") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved
                or ip.is_multicast or ip.is_unspecified):
            raise SelfStudyError("that address is not a public web address")


def _fetch_url_sync(url: str, limit: int, kinds: tuple[str, ...]) -> tuple[bytes, str, str]:
    """Download a public https file. Returns (bytes, content_type, filename)."""
    import httpx2 as httpx

    current = url
    with httpx.Client(timeout=25.0, follow_redirects=False) as client:
        for _ in range(4):
            parsed = urllib.parse.urlparse(current)
            if parsed.scheme != "https" or not parsed.hostname:
                raise SelfStudyError("only https urls are accepted")
            if parsed.username or parsed.password:
                raise SelfStudyError("urls with credentials are not accepted")
            _public_host_check(parsed.hostname)
            with client.stream("GET", current, headers={"User-Agent": "madrasti-mcp/1"}) as resp:
                if resp.status_code in (301, 302, 303, 307, 308):
                    current = urllib.parse.urljoin(current, resp.headers.get("location", ""))
                    continue
                if resp.status_code != 200:
                    raise SelfStudyError(f"download failed with status {resp.status_code}")
                ctype = resp.headers.get("content-type", "").split(";")[0].strip().lower()
                if not any(ctype.startswith(k) for k in kinds):
                    raise SelfStudyError(f"unexpected file type {ctype or 'unknown'}")
                buf = bytearray()
                for chunk in resp.iter_bytes():
                    buf.extend(chunk)
                    if len(buf) > limit:
                        raise SelfStudyError(f"file is larger than {limit // (1024 * 1024)} MB")
                name = os.path.basename(parsed.path) or "download"
                return bytes(buf), ctype, name
    raise SelfStudyError("too many redirects")


async def _file_from(source_b64: str | None, source_url: str | None, filename: str | None,
                     kinds: tuple[str, ...], limit: int, label: str, default_name: str) -> tuple[str, bytes, str]:
    if bool(source_b64) == bool(source_url):
        raise SelfStudyError(f"give either {label}_base64 or {label}_url, not both")
    if source_url:
        raw, ctype, name = await asyncio.to_thread(_fetch_url_sync, source_url, limit, kinds)
    else:
        raw = _decode_b64(source_b64 or "", f"{label}_base64", limit)
        ctype, name = "application/octet-stream", default_name
    safe = re.sub(r"[^A-Za-z0-9._-]", "", filename or name) or default_name
    if "." not in safe:
        safe += {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif",
                 "image/svg+xml": ".svg", "audio/mpeg": ".mp3", "audio/wav": ".wav",
                 "audio/x-wav": ".wav", "audio/mp4": ".m4a", "audio/webm": ".webm"}.get(ctype, "")
    return safe, raw, ctype


@mcp.tool()
async def upload_lesson_image(
    image_url: str | None = None,
    image_base64: str | None = None,
    role: str = "page",
    title: str | None = None,
    filename: str | None = None,
) -> dict:
    """Upload an image for use in a lesson. Give image_url (public https link, easiest) or
    image_base64 (small files only). role is page, cover, icon or thumb and decides how the image
    is optimised. Returns the url to put on a page as image_url, or on a lesson with
    update_lesson cover_url. Max 12 MB."""
    name, raw, ctype = await _file_from(
        image_base64, image_url, filename, ("image/",), MAX_IMAGE_BYTES, "image", "image.png",
    )
    params = {"kind": "image", "role": role}
    if title:
        params["title"] = title
    return await studio(
        "POST", "/media/upload", params=params,
        files={"file": (name, raw, ctype if ctype.startswith("image/") else "image/png")},
    )


@mcp.tool()
async def list_media_categories() -> dict:
    """Categories used by the media (asset) library."""
    return await studio("GET", "/assets/categories")


@mcp.tool()
async def list_media_assets(
    q: str | None = None,
    category: str | None = None,
    kind: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """Search the media library (images, icons, characters). q matches Arabic or English name,
    keywords and tags. limit is capped at 100."""
    params: dict[str, Any] = {"limit": max(1, min(int(limit), MAX_LIMIT)), "offset": max(0, int(offset))}
    for key, val in (("q", q), ("category", category), ("kind", kind)):
        if val:
            params[key] = val
    return await studio("GET", "/assets", params=params)


@mcp.tool()
async def get_media_asset(asset_id: int) -> dict:
    """One media library item with its url and metadata."""
    return await studio("GET", f"/assets/{int(asset_id)}")


@mcp.tool()
async def upload_media_asset(
    name_ar: str,
    category: str,
    image_url: str | None = None,
    image_base64: str | None = None,
    kind: str = "icon",
    role: str = "page",
    filename: str | None = None,
) -> dict:
    """Add an image to the media library under a category (see list_media_categories). Give
    image_url (public https link) or image_base64. Duplicates are detected by the library.
    Max 12 MB."""
    name, raw, ctype = await _file_from(
        image_base64, image_url, filename, ("image/",), MAX_IMAGE_BYTES, "image", "image.png",
    )
    return await studio(
        "POST", "/assets/upload",
        params={"name_ar": name_ar, "category": category, "kind": kind, "role": role},
        files={"file": (name, raw, ctype if ctype.startswith("image/") else "image/png")},
    )


@mcp.tool()
async def update_media_asset(
    asset_id: int,
    name_ar: str | None = None,
    category: str | None = None,
    subcategory: str | None = None,
    tags: list[str] | None = None,
    keywords_ar: str | None = None,
    status: str | None = None,
) -> dict:
    """Rename, re-categorise or tag a media library item. status may be active or archived.
    Items cannot be deleted from here."""
    if status is not None and status not in ("active", "archived"):
        raise SelfStudyError("status must be active or archived")
    payload = {
        "name_ar": name_ar, "category": category, "subcategory": subcategory,
        "tags": tags, "keywords_ar": keywords_ar, "status": status,
    }
    body = {k: v for k, v in payload.items() if v is not None}
    if not body:
        raise SelfStudyError("nothing to update")
    return await studio("PATCH", f"/assets/{int(asset_id)}", body=body)


@mcp.tool()
async def list_audio_clips(
    q: str | None = None,
    category: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    """Search the newest 200 clips in the audio library (human recordings and generated speech).
    q matches the Arabic text or title. Each clip has a url that can be used as audio_url on a
    lesson page."""
    params: dict[str, Any] = {}
    if q:
        params["q"] = q
    if category:
        params["category"] = category
    data = await studio("GET", "/audio-library", params=params)
    items = data.get("items", [])
    lim = max(1, min(int(limit), MAX_LIMIT))
    off = max(0, int(offset))
    return {"total": len(items), "offset": off, "limit": lim, "items": items[off:off + lim]}


@mcp.tool()
async def upload_audio_clip(
    title_ar: str,
    text_vocalised: str,
    audio_url: str | None = None,
    audio_base64: str | None = None,
    category: str = "القراءة",
    purpose: str | None = None,
    filename: str | None = None,
) -> dict:
    """Add a human-recorded audio file to the audio library. text_vocalised is the exact
    Arabic text spoken, with tashkeel. Give audio_url (public https link) or audio_base64.
    Max 15 MB. The clip starts unreviewed."""
    name, raw, ctype = await _file_from(
        audio_base64, audio_url, filename, ("audio/", "video/webm", "application/octet-stream"),
        MAX_AUDIO_BYTES, "audio", "clip.mp3",
    )
    params = {"title_ar": title_ar, "text_vocalised": text_vocalised, "category": category}
    if purpose:
        params["purpose"] = purpose
    return await studio("POST", "/audio-library/upload", params=params, files={"file": (name, raw, ctype)})


# ----------------------------------------------------------------- HTTP, auth


class BearerGate:
    """ASGI gate: every HTTP request needs the static bearer token, otherwise 401."""

    def __init__(self, app: Any, token: str) -> None:
        self.app = app
        self.token = token.encode("utf-8")

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] == "http":
            headers = {k.lower(): v for k, v in scope.get("headers", [])}
            got = headers.get(b"authorization", b"").decode("latin-1")
            ok = got.startswith("Bearer ") and hmac.compare_digest(got[7:].strip().encode("utf-8"), self.token)
            if not ok:
                body = b'{"error":"unauthorized"}'
                await send(
                    {
                        "type": "http.response.start",
                        "status": 401,
                        "headers": [
                            (b"content-type", b"application/json"),
                            (b"www-authenticate", b'Bearer realm="madrasti-self-study"'),
                            (b"content-length", str(len(body)).encode()),
                        ],
                    }
                )
                await send({"type": "http.response.body", "body": body})
                return
            ip = (headers.get(b"x-forwarded-for") or headers.get(b"x-real-ip") or b"").decode("latin-1").split(",")[0].strip()
            client = scope.get("client")
            name = headers.get(b"x-mcp-client", b"").decode("latin-1").strip()[:60]
            caller_var.set(f"{name or 'mcp'}@{ip or (client[0] if client else 'unknown')}")
        await self.app(scope, receive, send)


def build_app() -> Any:
    from mcp.server.transport_security import TransportSecuritySettings

    token = os.environ.get("MADRASTI_MCP_TOKEN", "").strip()
    if len(token) < 24:
        raise SystemExit("MADRASTI_MCP_TOKEN must be set (at least 24 characters)")
    inner = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        stateless_http=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )
    return BearerGate(inner, token)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        build_app(),
        host="127.0.0.1",
        port=int(os.environ.get("MADRASTI_MCP_PORT", "8026")),
        log_level="info",
        proxy_headers=False,
    )
