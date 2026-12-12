"""HTTP + transaction regressions for Studio queues and private editorial notes.

Run directly (SQLite/aiosqlite). To exercise the production row locking behavior,
set STUDIO_REVIEW_TEST_MYSQL_URL to a local mysql+aiomysql URL with no database:
each test creates and removes its own randomly named disposable database.
"""

import asyncio
import json
import os
import sys
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi import APIRouter, FastAPI
from sqlalchemy import event, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import settings
from app.core.security import create_token
from app.db import session as session_module
from app.db.base import Base
from app.models import AdminAuditLog, GlobalRole, User
from app.models.study import StudyContentIssue, StudyGenerationJob, StudyLesson, StudyLessonVersion
from app.modules import study
from app.modules.study import editorial_review as editorial
from app.services.audit import AdminAuditMiddleware

BASE = "/api/v1/modules/study"
MYSQL = os.environ.get("STUDIO_REVIEW_TEST_MYSQL_URL")
CONTENT = json.dumps({"pages": [{"id": "p1", "text": "قراءة الكلمات في هذه الجملة.", "image": "/test.png"}]}, ensure_ascii=False)
META = '{"review_gates":{"media":"approved"}}'


def headers(uid):
    return {"Authorization": f"Bearer {create_token(subject=str(uid), token_type='access')}"}


def lesson(id_, status, **kw):
    return StudyLesson(id=id_, slug=f"test-{id_}", title="ورقة مراجعة", age_band="7-9", category="المفردات",
                       status=status, current_version=2, linguistic_approved=True, educational_approved=True,
                       library_meta_json=META, cover_url="/test.png", **kw)


def version(id_, status, number=2):
    return StudyLessonVersion(lesson_id=id_, version=number, status=status, content_json=CONTENT,
                              objectives="تمييز الكلمات.", change_note=f"version {number} note")


def tables_for_tests():
    names = {
        "study_lessons", "study_lesson_versions", "admin_audit_log", "study_activities", "study_content_issues",
        "study_generation_jobs", "study_assignments", "study_provider_usage", "school_subscriptions",
        "memberships", "tutor_profiles",
    }
    tables = set()

    def include(table):
        if table not in tables:
            tables.add(table)
            for fk in table.foreign_keys:
                include(fk.column.table)

    for name in names:
        include(Base.metadata.tables[name])
    return list(tables)


class StudioReviewTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        if MYSQL:
            url = make_url(MYSQL)
            if url.drivername != "mysql+aiomysql" or url.host not in ("localhost", "127.0.0.1", "::1") or url.database:
                raise ValueError("Specify a loopback mysql+aiomysql test server URL with no database")
            schema = "test_studio_review_" + uuid.uuid4().hex
            bootstrap = create_async_engine(url, isolation_level="AUTOCOMMIT")
            self.addAsyncCleanup(bootstrap.dispose)
            async with bootstrap.connect() as conn:
                await conn.execute(text(f"CREATE DATABASE `{schema}` CHARACTER SET utf8mb4"))

            async def drop_schema():
                async with bootstrap.connect() as conn:
                    await conn.execute(text(f"DROP DATABASE `{schema}`"))

            self.addAsyncCleanup(drop_schema)
            self.engine = create_async_engine(url.set(database=schema))
        else:
            self.engine = create_async_engine("sqlite+aiosqlite://")
        self.addAsyncCleanup(self.engine.dispose)
        async with self.engine.begin() as conn:
            await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=tables_for_tests()))
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        self.enterContext(patch.object(session_module, "AsyncSessionLocal", self.sessions))
        self.enterContext(patch.object(settings, "study_module_enabled", True))
        emails = ["admin@example.test", "qa@example.test", "outside@example.test", "second@example.test"]
        self.enterContext(patch.object(settings, "study_test_account_emails", ",".join(emails[i] for i in [0, 1, 3])))
        async with self.sessions.begin() as db:
            db.add_all([User(id=i, email=e, password_hash="test", full_name=f"Editor {i}",
                             global_role=GlobalRole.user if i == 2 else GlobalRole.platform_admin)
                        for i, e in enumerate(emails, start=1)])
            for i, st in enumerate(["approved", "draft", "review", "published", "archived", "legacy", "Approved"], 1):
                db.add(lesson(i, st, external_id="MAD-AR-1234" if i == 2 else None))
                await db.flush()
                db.add_all([version(i, "archived", 1), version(i, st)])
            db.add_all([StudyGenerationJob(job_uid=s, status=s) for s in ["queued", "running", "completed"]])
            db.add_all([StudyContentIssue(issue_code=s, message="test", review_status=s) for s in ["open", "edited"]])
        api = FastAPI()
        router = APIRouter()
        study.register(router)
        api.include_router(router, prefix=BASE)
        api.add_middleware(AdminAuditMiddleware)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=api),
                                        base_url="http://test", headers=headers(1))
        self.addAsyncCleanup(self.client.aclose)

    def get(self, path, **kw):
        return self.client.get(BASE + path, **kw)

    def post(self, path, body, **kw):
        return self.client.post(BASE + path, json=body, **kw)

    def comment(self, lid=1, **fields):
        return self.post(f"/lessons/{lid}/review-comments", {"comment": "editorial note", **fields})

    def history(self, lid=1):
        return self.get(f"/lessons/{lid}/review-comments")

    def status(self, value, lid=1, **fields):
        return self.post(f"/lessons/{lid}/status", {"status": value, **fields})

    async def state(self, lid=1):
        async with self.sessions() as db:
            row = await db.get(StudyLesson, lid)
            versions = (await db.scalars(select(StudyLessonVersion).where(StudyLessonVersion.lesson_id == lid)
                                         .order_by(StudyLessonVersion.version))).all()
            return (row.status, row.library_meta_json, row.current_version, row.linguistic_approved,
                    row.educational_approved, row.published_at, [(v.version, v.status, v.content_json, v.change_note)
                                                               for v in versions])

    async def test_counts_partition_full_library_without_changing_other_metrics(self):
        # Cross both old list limits. Most lessons deliberately have no MAD-AR external id.
        async with self.sessions.begin() as db:
            db.add_all([lesson(i, "draft") for i in range(10, 1011)])
        counts = (await self.get("/studio/nav-counts")).json()
        self.assertEqual(counts, {"lessons_total": 1008, "mad_ar": 1, "approved": 1, "published": 1,
                                  "review": 1006, "draft": 1002, "audio_review": 1, "silent_review": 1004,
                                  "holding": 1,
                                  "queue": 2, "quality_open": 1})
        monitor = (await self.get("/admin/monitoring")).json()
        self.assertEqual((monitor["lessons_total"], monitor["lessons_awaiting_approval"], monitor["lessons_published"]),
                         (1008, 1006, 1))
        seen = set()
        for key in ["review", "approved", "published"]:
            rows = (await self.get(f"/studio/lesson-queue?queue={key}")).json()
            ids = [row["id"] for row in rows]
            self.assertEqual(len(ids), counts[key])
            self.assertEqual(ids, sorted(set(ids), reverse=True))
            self.assertFalse(seen.intersection(ids))
            seen.update(ids)
            if key == "review":
                self.assertTrue({2, 3, 5, 6, 7}.issubset(ids))
        self.assertEqual(len(seen), counts["lessons_total"])

    async def test_append_and_return_persist_per_lesson_and_author(self):
        before = await self.state()
        first = await self.comment(comment="  أول تعليق  ", request_id="first")
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(await self.state(), before)
        body = {"comment": "ثانٍ\n" + "م" * 800, "return_to_review": True,
                "expected_queue": "approved", "request_id": "return-1"}
        url = "/lessons/1/review-comments"
        receipt = (await self.post(url, body, headers=headers(4))).json()
        self.assertEqual(set(receipt), {"id", "comment", "created_at", "author_name", "returned_to_review"})
        self.assertEqual(receipt["author_name"], "Editor 4")
        self.assertTrue(receipt["created_at"].endswith(("Z", "+00:00")))
        self.assertEqual(receipt["comment"], body["comment"])
        self.assertIs(receipt["returned_to_review"], True)
        self.assertEqual((await self.post(url, body, headers=headers(4))).json(), receipt)
        self.assertEqual((await self.post(url, {**body, "comment": "changed"}, headers=headers(4))).status_code, 409)
        self.assertEqual((await self.history()).json(), [receipt, first.json()])
        self.assertEqual((await self.history(2)).json(), [])
        now = await self.state()
        self.assertEqual(now[0], "review")
        self.assertEqual(now[1:6], before[1:6])
        self.assertEqual(now[-1], [before[-1][0], (2, "review", CONTENT, "version 2 note")])
        # A retry cannot reopen a re-approved lesson, even if its old expectation matches again.
        approved = await self.status("approved", expected_queue="review")
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertEqual((await self.post(url, body, headers=headers(4))).json(), receipt)
        self.assertEqual((await self.state())[0], "approved")
        async with self.sessions() as db:
            total = await db.scalar(select(func.count()).select_from(AdminAuditLog)
                                    .where(AdminAuditLog.path.like("%/review-comments")))
            self.assertEqual(total, 2)

    async def test_admin_only_not_a_content_field_or_publication_shortcut(self):
        url = "/lessons/1/review-comments"
        for uid in [2, 3]:  # allowlisted non-admin and non-allowlisted admin
            self.assertEqual((await self.get(url, headers=headers(uid))).status_code, 403)
            self.assertEqual((await self.post(url, {"comment": "x"}, headers=headers(uid))).status_code, 403)
        # A Studio reader retains access to the existing queue, not private comments.
        index = "/studio/lesson-queue?queue=review"
        self.assertEqual((await self.get(index, headers=headers(2))).status_code, 200)
        self.assertEqual((await self.get(index, headers=headers(3))).status_code, 403)
        self.assertEqual((await self.get(url, headers={"Authorization": ""})).status_code, 401)
        self.assertEqual((await self.history(999)).status_code, 404)
        self.assertEqual((await self.comment(lid=999)).status_code, 404)
        self.assertEqual((await self.comment(comment=" \n ")).status_code, 422)
        self.assertEqual((await self.comment(comment="x" * 4001)).status_code, 422)
        self.assertEqual((await self.comment(status="approved")).status_code, 422)
        for lid in [2, 3, 4, 5, 6, 7]:
            self.assertEqual((await self.comment(lid=lid, return_to_review=True)).status_code, 409)
            self.assertEqual((await self.history(lid)).json(), [])
        self.assertEqual((await self.comment(return_to_review=True)).status_code, 200)
        self.assertEqual((await self.status("published", force=True)).status_code, 400)
        self.assertEqual((await self.status("published", expected_queue="approved")).status_code, 409)
        self.assertEqual((await self.status("approved", lid=5)).status_code, 400)  # archived is visible, not promoted
        self.assertEqual((await self.status("approved", expected_queue="review")).status_code, 200)
        denied = await self.client.patch(BASE + "/lessons/1/approvals?educational_approved=false&expected_queue=review")
        self.assertEqual(denied.status_code, 409)
        self.assertTrue((await self.state())[4])
        await self.client.patch(BASE + "/lessons/1/approvals?educational_approved=false")
        self.assertEqual((await self.status("published", force=True)).status_code, 400)

    async def test_missing_current_version_cannot_half_return_or_drop_old_history(self):
        first = await self.comment(comment="earlier note")
        self.assertEqual(first.status_code, 200)
        async with self.sessions.begin() as db:
            row = await db.get(StudyLesson, 1)
            row.current_version = 3  # broken reference, never rewrite an older version to compensate
        before = await self.state()
        self.assertEqual((await self.comment(return_to_review=True)).status_code, 409)
        self.assertEqual(await self.state(), before)
        self.assertEqual((await self.history()).json(), [first.json()])

    async def test_failed_commit_rolls_back_both_halves_and_allows_retry(self):
        before = await self.state()

        def fail(_):
            raise RuntimeError("Injected commit failure after comment and status flushed")

        event.listen(Session, "before_commit", fail)
        try:
            with self.assertRaisesRegex(RuntimeError, "Injected commit failure"):
                await self.comment(return_to_review=True, request_id="retry")
        finally:
            event.remove(Session, "before_commit", fail)
        self.assertEqual(await self.state(), before)
        self.assertEqual((await self.history()).json(), [])
        self.assertEqual((await self.comment(return_to_review=True, request_id="retry")).status_code, 200)
        self.assertEqual(len((await self.history()).json()), 1)

    @unittest.skipUnless(MYSQL, "requires MariaDB/InnoDB row locks")
    async def test_simultaneous_retries_yield_one_durable_receipt(self):
        replies = await asyncio.wait_for(asyncio.gather(*[
            self.comment(return_to_review=True, request_id="same-key") for _ in range(4)
        ]), 15)
        for response in replies:
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json(), replies[0].json())
        self.assertEqual((await self.history()).json(), [replies[0].json()])

    async def race(self, publish_first):
        # Hold the first real row lock until the competing HTTP request has authenticated
        # (and hence started its own RR snapshot) and is about to request its lock.
        got_lock, competing, release = asyncio.Event(), asyncio.Event(), asyncio.Event()
        real_lock = editorial.locked_lesson

        async def first(*args):
            row = await real_lock(*args)
            got_lock.set()
            await asyncio.wait_for(release.wait(), 10)
            return row

        async def second(*args):
            competing.set()
            return await real_lock(*args)

        first_module, second_module = (study, editorial) if publish_first else (editorial, study)
        with patch.object(first_module, "locked_lesson", first), patch.object(second_module, "locked_lesson", second):
            publish = lambda: self.status("published", expected_queue="approved")
            send_back = lambda: self.comment(return_to_review=True)
            win, lose = (publish, send_back) if publish_first else (send_back, publish)
            winner = asyncio.create_task(win())
            await asyncio.wait_for(got_lock.wait(), 10)
            loser = asyncio.create_task(lose())
            try:
                await asyncio.wait_for(competing.wait(), 10)
            finally:
                release.set()
            r1, r2 = await asyncio.wait_for(asyncio.gather(winner, loser), 15)
            self.assertEqual(r1.status_code, 200, r1.text)
            self.assertEqual(r2.status_code, 409, r2.text)
        self.assertEqual((await self.state())[0], "published" if publish_first else "review")
        self.assertEqual(len((await self.history()).json()), 0 if publish_first else 1)

    @unittest.skipUnless(MYSQL, "requires MariaDB/InnoDB row locks")
    async def test_publish_wins_return_cannot_unpublish(self):
        await self.race(True)

    @unittest.skipUnless(MYSQL, "requires MariaDB/InnoDB row locks")
    async def test_return_wins_stale_publish_cannot_publish(self):
        await self.race(False)


if __name__ == "__main__":
    unittest.main(verbosity=2)
