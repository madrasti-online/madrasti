"""Madrasti MCP server.

Lets an AI client (Cursor, Claude, ...) work with the Madrasti lesson library and
self-study data through the normal Madrasti HTTP API, using a real user login.

Safety rules built in:
  * The AI can create / edit DRAFT lessons and send them to REVIEW.
  * It can never approve or publish. Humans do that in the studio.
  * Set MADRASTI_MCP_READONLY=1 to remove every write tool.

Config (environment variables, never stored in the repo):
  MADRASTI_API_BASE   default https://api.madrasti.online/api/v1
  MADRASTI_EMAIL      account on the study allow-list (STUDY_TEST_ACCOUNT_EMAILS)
  MADRASTI_PASSWORD
  MADRASTI_TOKEN      optional access token instead of email/password
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any

import httpx
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError

API_BASE = os.environ.get("MADRASTI_API_BASE", "https://api.madrasti.online/api/v1").rstrip("/")
READONLY = os.environ.get("MADRASTI_MCP_READONLY", "").strip().lower() in ("1", "true", "yes")
STUDY = "/modules/study"
SELF = "/modules/self_study"

mcp = MCPServer(
    "madrasti",
    instructions=(
        "Madrasti lesson library and self-study tools. Lessons are Arabic-first, for children. "
        "You may create and edit draft lessons and send them to review, and you may build, "
        "activate and schedule a learner's self-study curriculum. You cannot approve or "
        "publish a lesson: a human does that in the studio. "
        "Always call check_duplicates before create_lesson_draft, and never invent Quran text, "
        "hadith or audio: use only content the user supplied or that already exists in the library."
    ),
)


class MadrastiError(ToolError):
    """Shown to the AI as a readable tool error."""


class _Client:
    def __init__(self) -> None:
        self._token: str | None = os.environ.get("MADRASTI_TOKEN") or None
        self._http = httpx.AsyncClient(base_url=API_BASE, timeout=60.0, follow_redirects=True)

    async def _login(self) -> None:
        email = os.environ.get("MADRASTI_EMAIL")
        password = os.environ.get("MADRASTI_PASSWORD")
        if not email or not password:
            raise MadrastiError(
                "Not signed in. Set MADRASTI_EMAIL and MADRASTI_PASSWORD (or MADRASTI_TOKEN) "
                "in the MCP server environment."
            )
        r = await self._http.post("/auth/login", json={"email": email, "password": password})
        if r.status_code != 200:
            raise MadrastiError(f"Login failed ({r.status_code}): {r.text[:200]}")
        self._token = r.json()["access_token"]

    def _mint(self) -> str:
        """Fresh access token for the service user. Only used when this process runs on the API server."""
        user_id = os.environ.get("MADRASTI_MINT_USER_ID", "").strip()
        api_root = os.environ.get("MADRASTI_API_ROOT", "/www/madrasti/apps/api")
        if api_root not in sys.path:
            sys.path.insert(0, api_root)
        from app.core.security import create_token

        return create_token(subject=user_id, token_type="access")

    async def request(self, method: str, path: str, *, params: dict | None = None, body: Any = None) -> Any:
        if os.environ.get("MADRASTI_MINT_USER_ID"):
            self._token = self._mint()
        elif not self._token:
            await self._login()
        clean = {k: v for k, v in (params or {}).items() if v is not None}
        for attempt in (1, 2):
            r = await self._http.request(
                method,
                path,
                params=clean,
                json=body,
                headers={"Authorization": f"Bearer {self._token}"},
            )
            if r.status_code == 401 and attempt == 1 and os.environ.get("MADRASTI_EMAIL"):
                await self._login()
                continue
            break
        if r.status_code >= 400:
            try:
                detail = r.json().get("detail", r.text)
            except Exception:
                detail = r.text
            raise MadrastiError(f"{method} {path} -> {r.status_code}: {str(detail)[:500]}")
        return r.json() if r.content else {}


api = _Client()


def _slim_lesson(x: dict) -> dict:
    keys = (
        "id", "slug", "title", "category", "age_band", "status", "current_version", "difficulty",
        "proficiency", "estimated_minutes", "page_count", "activity_count", "school_distributed",
        "linguistic_approved", "educational_approved", "updated_at",
    )
    return {k: x.get(k) for k in keys if k in x}


# --------------------------------------------------------------------- read tools


@mcp.tool()
async def list_lessons(
    status: str | None = None, age_band: str | None = None, search: str | None = None, limit: int = 100
) -> dict:
    """List lessons in the library. status: draft|review|approved|published|archived.
    `search` filters by title text (client-side)."""
    rows = await api.request("GET", f"{STUDY}/lessons", params={"status": status, "age_band": age_band, "limit": 1000})
    if search:
        s = search.strip().lower()
        rows = [r for r in rows if s in str(r.get("title", "")).lower() or s in str(r.get("slug", "")).lower()]
    by_status: dict[str, int] = {}
    for r in rows:
        by_status[r.get("status", "?")] = by_status.get(r.get("status", "?"), 0) + 1
    return {"total": len(rows), "by_status": by_status, "lessons": [_slim_lesson(r) for r in rows[: max(1, min(limit, 500))]]}


@mcp.tool()
async def get_lesson(lesson_id: int) -> dict:
    """Full lesson: metadata, current-version pages/content, activities and approvals."""
    return await api.request("GET", f"{STUDY}/lessons/{lesson_id}")


@mcp.tool()
async def get_lesson_by_slug(slug: str) -> dict:
    """Same as get_lesson but looks the lesson up by slug."""
    return await api.request("GET", f"{STUDY}/lessons/by-slug/{slug}")


@mcp.tool()
async def library_gaps() -> dict:
    """What is still missing: per-lesson completion report (visual pages, games, audio gaps)."""
    return await api.request("GET", f"{STUDY}/lessons-completion/report")


@mcp.tool()
async def library_inventory(q: str | None = None, category_id: str | None = None, level_id: str | None = None,
                            unit: str | None = None, topic: str | None = None) -> dict:
    """Curriculum-pack inventory: which planned lessons exist, with filters."""
    return await api.request(
        "GET", f"{STUDY}/library/inventory",
        params={"q": q, "category_id": category_id, "level_id": level_id, "unit": unit, "topic": topic},
    )


@mcp.tool()
async def recording_queue() -> dict:
    """Audio still waiting to be recorded."""
    return await api.request("GET", f"{STUDY}/library/recording-queue")


@mcp.tool()
async def image_queue() -> dict:
    """Illustrations still waiting to be generated."""
    return await api.request("GET", f"{STUDY}/library/image-queue")


@mcp.tool()
async def list_curriculum_plan(age_band: str | None = None, status: str | None = None) -> list:
    """Studio lesson plan (what we intend to build). Not the self-study curriculum."""
    return await api.request("GET", f"{STUDY}/curriculum", params={"age_band": age_band, "status": status})


@mcp.tool()
async def list_self_study_curricula(learner_id: int | None = None, limit: int = 50) -> dict:
    """Self-study curricula across learners: id, status, item count, skill mix. Admin."""
    return await api.request("GET", f"{SELF}/admin/curricula", params={"learner_id": learner_id, "limit": limit})


@mcp.tool()
async def get_self_study_curriculum(curriculum_id: int) -> dict:
    """One self-study curriculum with its lesson items, goals and coverage gaps."""
    return await api.request("GET", f"{SELF}/admin/curricula/{curriculum_id}")


@mcp.tool()
async def get_learner_curriculum(learner_id: int) -> dict:
    """The latest self-study curriculum for one learner."""
    return await api.request("GET", f"{SELF}/learners/{learner_id}/curriculum")


@mcp.tool()
async def learner_today(learner_id: int) -> dict:
    """What that learner should study today."""
    return await api.request("GET", f"{SELF}/learners/{learner_id}/today")


@mcp.tool()
async def learner_sessions(learner_id: int) -> dict:
    """Scheduled self-study sessions for one learner."""
    return await api.request("GET", f"{SELF}/learners/{learner_id}/sessions")


@mcp.tool()
async def self_study_content_inventory() -> dict:
    """Approved lesson inventory the self-study curriculum is allowed to use."""
    return await api.request("GET", f"{SELF}/admin/content-inventory")


@mcp.tool()
async def check_duplicates(text: str, exclude_lesson_id: int | None = None) -> dict:
    """Check whether a lesson idea/title/text already exists. Call before creating a lesson."""
    return await api.request(
        "POST", f"{STUDY}/duplicates/check",
        body={"text": text, "source_type": "lesson", "exclude_source_id": str(exclude_lesson_id) if exclude_lesson_id else None},
    )


# ------------------------------------------------------------- self-study tools


@mcp.tool()
async def self_study_status() -> dict:
    """Self-study module status and feature flags."""
    return await api.request("GET", f"{SELF}/status")


@mcp.tool()
async def self_study_plans() -> Any:
    """Self-study plans / contexts available to learners."""
    return {
        "plans": await api.request("GET", f"{SELF}/plans"),
        "contexts": await api.request("GET", f"{SELF}/contexts"),
    }


@mcp.tool()
async def my_learner_profile() -> dict:
    """The signed-in account's own self-study learner profile."""
    return await api.request("GET", f"{SELF}/learners/me")


@mcp.tool()
async def child_study_guide(learner_id: int) -> dict:
    """Parent view: study guide for one linked child."""
    return await api.request("GET", f"{SELF}/parent/children/{learner_id}/guide")


@mcp.tool()
async def child_weekly_report(learner_id: int) -> dict:
    """Parent view: weekly progress report for one linked child."""
    return await api.request("GET", f"{SELF}/parent/children/{learner_id}/weekly-report")


# ------------------------------------------------------------------ write tools

if not READONLY:

    @mcp.tool()
    async def create_lesson_draft(
        title: str,
        age_band: str,
        category: str,
        pages: list[dict[str, Any]],
        objectives: str | None = None,
        description: str | None = None,
        difficulty: str | None = None,
        proficiency: str | None = None,
        estimated_minutes: int | None = None,
        tags: list[str] | None = None,
        curriculum_entry_id: int | None = None,
    ) -> dict:
        """Create a NEW lesson as a draft. `pages` follows the existing lesson page format:
        use get_lesson on a similar published lesson as the template. Run check_duplicates first."""
        body = {
            "title": title, "age_band": age_band, "category": category, "pages": pages,
            "objectives": objectives, "description": description, "difficulty": difficulty,
            "proficiency": proficiency, "estimated_minutes": estimated_minutes, "tags": tags,
            "curriculum_entry_id": curriculum_entry_id,
        }
        return await api.request("POST", f"{STUDY}/lessons", body={k: v for k, v in body.items() if v is not None})

    @mcp.tool()
    async def update_lesson_meta(
        lesson_id: int,
        title: str | None = None,
        description: str | None = None,
        category: str | None = None,
        age_band: str | None = None,
        difficulty: str | None = None,
        proficiency: str | None = None,
        estimated_minutes: int | None = None,
        tags: list[str] | None = None,
        objectives: str | None = None,
    ) -> dict:
        """Edit lesson metadata. Does not touch status, approvals or school distribution."""
        body = {k: v for k, v in {
            "title": title, "description": description, "category": category, "age_band": age_band,
            "difficulty": difficulty, "proficiency": proficiency, "estimated_minutes": estimated_minutes,
            "tags": tags, "objectives": objectives,
        }.items() if v is not None}
        if not body:
            raise MadrastiError("Nothing to update.")
        return await api.request("PATCH", f"{STUDY}/lessons/{lesson_id}", body=body)

    @mcp.tool()
    async def set_lesson_pages(
        lesson_id: int, pages: list[dict[str, Any]], flow: list[dict[str, Any]] | None = None, change_note: str | None = None
    ) -> dict:
        """Replace the pages (and optionally the flow) of a lesson. Only for lessons that are
        not published; get_lesson first, edit, and send the whole list back."""
        lesson = await api.request("GET", f"{STUDY}/lessons/{lesson_id}")
        if lesson.get("status") in ("published", "approved"):
            raise MadrastiError(
                f"Lesson {lesson_id} is {lesson.get('status')}. Ask a human to unpublish it, "
                "or create a new version in the studio."
            )
        return await api.request(
            "PUT", f"{STUDY}/lessons/{lesson_id}/flow",
            body={"flow": flow or [], "pages": pages, "change_note": change_note or "MCP edit"},
        )

    @mcp.tool()
    async def add_lesson_activity(
        lesson_id: int,
        title: str,
        activity_type: str,
        payload: dict[str, Any],
        description: str | None = None,
        max_score: int = 100,
        sequence: int = 0,
        standalone_available: bool = False,
    ) -> dict:
        """Add a game/activity to a non-published lesson (engine is always 'custom')."""
        lesson = await api.request("GET", f"{STUDY}/lessons/{lesson_id}")
        if lesson.get("status") in ("published", "approved"):
            raise MadrastiError(f"Lesson {lesson_id} is {lesson.get('status')}; edit is blocked.")
        return await api.request(
            "POST", f"{STUDY}/lessons/{lesson_id}/activities",
            body={
                "title": title, "activity_type": activity_type, "engine": "custom", "payload": payload,
                "description": description, "max_score": max_score, "sequence": sequence,
                "standalone_available": standalone_available,
            },
        )

    @mcp.tool()
    async def generate_learner_curriculum(learner_id: int, activate: bool = False, use_deepseek: bool = False) -> dict:
        """Build a self-study curriculum for one learner from approved lessons. Stays a draft unless activate=true."""
        return await api.request(
            "POST", f"{SELF}/learners/{learner_id}/curriculum/generate",
            body={"use_deepseek": use_deepseek, "activate": activate},
        )

    @mcp.tool()
    async def activate_learner_curriculum(learner_id: int) -> dict:
        """Make the learner's latest draft self-study curriculum the active one."""
        return await api.request("POST", f"{SELF}/learners/{learner_id}/curriculum/activate")

    @mcp.tool()
    async def set_learner_schedule(
        learner_id: int,
        study_days: list[str],
        session_minutes: int = 20,
        pace: str = "steady",
        timezone: str = "Asia/Riyadh",
    ) -> dict:
        """Set which days a learner studies. study_days use mon,tue,wed,thu,fri,sat,sun."""
        bad = [d for d in study_days if d not in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")]
        if bad:
            raise MadrastiError("Unknown day codes: " + ", ".join(bad))
        return await api.request(
            "PUT", f"{SELF}/learners/{learner_id}/schedule",
            body={"study_days": study_days, "session_minutes": session_minutes, "pace": pace, "timezone": timezone},
        )

    @mcp.tool()
    async def materialise_learner_schedule(learner_id: int) -> dict:
        """Turn the active self-study curriculum plus the schedule into upcoming sessions."""
        return await api.request("POST", f"{SELF}/learners/{learner_id}/schedule/materialise")

    @mcp.tool()
    async def send_lesson_to_review(lesson_id: int, note: str | None = None) -> dict:
        """Move a draft lesson to 'review' so a human can approve it. This is the furthest the
        AI can take a lesson: approving and publishing are human-only."""
        return await api.request(
            "POST", f"{STUDY}/lessons/{lesson_id}/status",
            body={"status": "review", "change_note": note or "Sent to review via MCP", "force": False},
        )


# ------------------------------------------------------------------ prompts


@mcp.prompt()
def continue_library() -> str:
    """Find what to build next in the lesson library."""
    return (
        "Use library_gaps, library_inventory and list_curriculum_plan to find the most valuable "
        "next lessons (planned but missing, or incomplete). Summarise in a short table, recommend "
        "3 to build, and ask me which to start. Do not create anything until I choose."
    )


@mcp.prompt()
def build_lesson(topic: str, age_band: str, category: str) -> str:
    """Draft a new lesson in the library's existing format."""
    return (
        f"Build a draft lesson: topic «{topic}», age band {age_band}, category {category}.\n"
        "1. check_duplicates with the topic. Stop and tell me if it already exists.\n"
        "2. list_lessons (status=published, same category) and get_lesson on the closest one: copy its page format exactly.\n"
        "3. Write the pages in clear Arabic for children. Do not invent Quran verses, hadith or audio.\n"
        "4. create_lesson_draft, then show me what you created. Do not send to review until I say so."
    )


@mcp.prompt()
def self_study_helper(learner_id: int) -> str:
    """Explain a child's self-study progress and suggest next steps for the parent."""
    return (
        f"Use child_study_guide and child_weekly_report for learner {learner_id}. Explain progress "
        "to the parent in simple Arabic, point out weak areas, and suggest the next 3 library "
        "lessons (list_lessons status=published) that match the child's age band."
    )


@mcp.resource("madrasti://lesson/{lesson_id}")
async def lesson_resource(lesson_id: int) -> str:
    """A lesson as JSON."""
    return json.dumps(await api.request("GET", f"{STUDY}/lessons/{lesson_id}"), ensure_ascii=False, indent=2)


def _serve_http() -> None:
    """Streamable HTTP on the API machine. A bearer token is required."""
    import uvicorn
    from mcp.server.transport_security import TransportSecuritySettings
    from starlette.middleware.base import BaseHTTPMiddleware
    from starlette.responses import JSONResponse

    token = os.environ.get("MADRASTI_MCP_HTTP_TOKEN", "").strip()
    app = mcp.streamable_http_app(
        streamable_http_path="/mcp",
        stateless_http=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False),
    )

    class Gate(BaseHTTPMiddleware):
        async def dispatch(self, request, call_next):
            if request.url.path.startswith("/mcp"):
                if not token or request.headers.get("authorization") != f"Bearer {token}":
                    return JSONResponse({"error": "unauthorized"}, status_code=401)
            return await call_next(request)

    app.add_middleware(Gate)
    port = int(os.environ.get("MADRASTI_MCP_PORT", "8025"))
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    if os.environ.get("MADRASTI_MCP_HTTP", "").strip() in ("1", "true", "yes"):
        _serve_http()
    else:
        mcp.run("stdio")
