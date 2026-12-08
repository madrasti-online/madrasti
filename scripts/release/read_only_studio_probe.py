"""Verify Studio GET handlers against one MariaDB READ ONLY snapshot. No HTTP auth/session or writes.

Run on the host via the serving venv's stdin, from apps/api. Optional argv[1]:
isolated candidate API directory containing app/. No app lifespan, migration or seed.
Only counts and status names are printed. Candidate queues must match actual member IDs.
"""
import asyncio
from collections import Counter
import json
from pathlib import Path
import sys
from types import SimpleNamespace

if len(sys.argv) > 1:
    sys.path.insert(0,sys.argv[1])

from fastapi import APIRouter
from sqlalchemy import select, text

from app.db.session import AsyncSessionLocal, engine
from app.models.study import StudyLesson
from app.models.user import GlobalRole
import app.modules.study as study


async def probe():
    if len(sys.argv)>1:
        assert Path(study.__file__).resolve().is_relative_to(Path(sys.argv[1]).resolve())
    router = APIRouter()
    study.register(router)
    routes = {r.path:r.endpoint for r in router.routes if "GET" in r.methods}
    actor = SimpleNamespace(global_role=GlobalRole.platform_admin)
    def summary(rows):
        return {"total":len(rows), "statuses":dict(sorted(Counter(r["status"] for r in rows).items()))}
    def demo(row):
        return "مختبر" in str(row.get("title") or "") or any(
            k in str(row.get("slug") or "").lower() for k in ("h5p","demo"))
    async with AsyncSessionLocal() as db:
        await db.execute(text("START TRANSACTION READ ONLY"))
        raw = (await db.execute(select(StudyLesson.id,StudyLesson.status))).mappings().all()
        studio = await routes["/lessons"](db=db,user=actor,limit=500)
        library = await routes["/library/inventory"](db=db,user=actor)
        measured = {"all":summary(raw), "studio_first_page":summary(studio),
                    "studio_excluding_demos_first_page":summary([r for r in studio if not demo(r)]),
                    "library_first_page":summary(library["items"]), "library_total":library["total"]}
        if "/studio/lesson-queue" in routes:
            nav = await routes["/studio/nav-counts"](db=db,user=actor)
            measured["queues"]={}
            assert nav["lessons_total"]==len(raw)
            for q in ("approved","published","review"):
                want = {r["id"] for r in raw if (r["status"] if r["status"] in ("approved","published") else "review")==q}
                got=await routes["/studio/lesson-queue"](db=db,user=actor,queue=q)
                assert [r["id"] for r in got]==sorted(want,reverse=True) and len(got)==nav[q],q
                measured["queues"][q]=len(got)
            if raw:
                # Exercise the actual MariaDB reader/schema, without exposing comment
                # data or creating a fixture in the serving DB.
                comments = await routes["/lessons/{lesson_id}/review-comments"](lesson_id=raw[0]["id"],db=db,user=actor)
                assert isinstance(comments,list)
                measured["comment_history_read"]="ok"
        await db.rollback()
    await engine.dispose()
    print(json.dumps(measured,sort_keys=True))


if __name__=="__main__":
    asyncio.run(probe())
