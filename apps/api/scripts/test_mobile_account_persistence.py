"""Local integration tests: real bearer auth, SQLite transactions, multipart files and static serving."""
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit

os.environ["DATABASE_URL"] = "sqlite+aiosqlite://"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import httpx
from fastapi import APIRouter, FastAPI
from fastapi.staticfiles import StaticFiles
from PIL import Image
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.api.v1.auth import router as auth
from app.core.security import create_token
from app.db.base import Base
from app.db.session import get_db
from app.models import GlobalRole, Membership, MembershipRole, Organisation, TutorProfile, User
from app.modules import ops
from app.modules.ops import account_documents as docs
from migrate_ops_tutor_documents import migrate

OPS = "/api/v1/modules/ops"
PDF = b"%PDF-1.7\n1 0 obj <<>> endobj\n%%EOF"


class AccountPersistence(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        public = root / "uploads"
        public.mkdir()
        self.enterContext(patch.object(ops, "_UPLOAD_ROOT", public))
        self.enterContext(patch.object(docs, "ROOT", root / "private"))
        self.engine = create_async_engine("sqlite+aiosqlite://")
        self.addAsyncCleanup(self.engine.dispose)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        async with self.engine.begin() as conn:
            await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=[m.__table__ for m in
                [User, Organisation, Membership, TutorProfile, docs.AccountDocument]]))
        async with self.sessions() as db:
            db.add_all([User(id=i, email=f"user{i}@example.org", full_name=f"Account {i}", password_hash="-",
                             global_role=GlobalRole.platform_admin if i == 6 else GlobalRole.user)
                        for i in range(1, 7)])
            db.add(Organisation(id=1, name="Test school", slug="test"))
            for i, role in [(1, "student"), (2, "student"), (3, "teacher")]:
                db.add(Membership(user_id=i, organisation_id=1, role=MembershipRole(role)))
            db.add(TutorProfile(id=1, user_id=4, slug="test-tutor", display_name="Public tutor"))
            await db.commit()
        app = FastAPI()
        async def local_db():
            async with self.sessions() as db:
                yield db
        app.dependency_overrides[get_db] = local_db
        r = APIRouter()
        ops.register(r)
        app.include_router(r, prefix=OPS)
        app.include_router(auth, prefix="/api/v1")
        app.mount("/uploads", StaticFiles(directory=public))
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.http.aclose)

    def bearer(self, user_id):
        return {"Authorization": "Bearer " + create_token(subject=str(user_id), token_type="access")}

    async def test_real_private_files_replacement_and_owner_scope(self):
        for role, slot, owner in [("student", "certificate", 1), ("teacher", "dbs", 3), ("parent", "registration", 5)]:
            area = f"{OPS}/account/documents/{role}"
            url = f"{area}/{slot}"
            for content in [PDF, PDF + b"\nreplacement"]:
                res = await self.http.post(url, headers=self.bearer(owner),
                                           files={"file": ("شهادة.pdf", content, "application/pdf")})
                self.assertEqual(res.status_code, 200, res.text)
                self.assertEqual(res.json(), {"kind": slot, "name": "شهادة.pdf", "status": "uploaded"})
                got = await self.http.get(url + "/file", headers=self.bearer(owner))
                self.assertEqual(got.content, content)
                self.assertEqual(got.headers["Cache-Control"], "private, no-store")
            self.assertEqual(len((await self.http.get(area, headers=self.bearer(owner))).json()), 1)
            self.assertEqual(len(list((docs.ROOT / str(owner)).iterdir())), 1)
            self.assertEqual((await self.http.get(url + "/file")).status_code, 401)
        area = f"{OPS}/account/documents/student"
        self.assertEqual((await self.http.get(area, headers=self.bearer(2))).json(), [])
        self.assertEqual((await self.http.get(area + "/certificate/file", headers=self.bearer(2))).status_code, 404)
        self.assertEqual((await self.http.get(area, headers=self.bearer(3))).status_code, 403)
        self.assertEqual((await self.http.post(area + "/course", headers=self.bearer(3),
                                               files={"file": ("x.pdf", PDF)})).status_code, 403)
        self.assertFalse(any(ops._UPLOAD_ROOT.rglob("*")))

    async def test_school_scan_keeps_original_bytes_and_reports_missing_storage(self):
        area = OPS + "/account/documents/teacher"
        image = io.BytesIO()
        Image.new("RGBA", (1700, 1300)).save(image, "PNG")
        res = await self.http.post(area + "/id", headers=self.bearer(3),
                                   files={"file": ("original.png", image.getvalue(), "application/octet-stream")})
        self.assertEqual(res.status_code, 200, res.text)
        got = await self.http.get(area + "/id/file", headers=self.bearer(3))
        self.assertEqual(got.headers["content-type"], "image/png")
        self.assertEqual(got.content, image.getvalue())
        next((docs.ROOT / "3").iterdir()).unlink()
        self.assertEqual((await self.http.get(area, headers=self.bearer(3))).json()[0]["status"], "unavailable")

    async def test_failed_replacement_preserves_old_file(self):
        url = f"{OPS}/account/documents/student/course"
        async def put(content):
            return await self.http.post(url, headers=self.bearer(1), files={"file": ("course.pdf", content)})
        self.assertEqual((await put(PDF)).status_code, 200)
        for data in [b"", b"not a PDF", b"<svg></svg>"]:
            self.assertIn((await put(data)).status_code, (400, 415))
        with patch.object(docs, "LIMIT", 4):
            self.assertEqual((await put(PDF)).status_code, 413)
        with patch.object(AsyncSession, "commit", AsyncMock(side_effect=RuntimeError("transaction failed"))):
            with self.assertRaisesRegex(RuntimeError, "transaction failed"):
                await put(PDF + b"\nreplacement")
        self.assertEqual((await self.http.get(url + "/file", headers=self.bearer(1))).content, PDF)
        self.assertEqual(len(list((docs.ROOT / "1").iterdir())), 1)

    async def test_account_patch_real_avatar_and_independent_tutor_name(self):
        headers = self.bearer(4)
        async def change(path, body):
            r = await self.http.patch(OPS + path, headers=headers, json=body)
            self.assertEqual(r.status_code, 200, r.text)
        await change("/account", {"full_name": "Private account", "phone": "123", "country_code": "GB"})
        await change("/tutor/profile", {"display_name": "Public display"})
        await change("/account", {"phone": None})
        me = (await self.http.get("/api/v1/auth/me", headers=headers)).json()
        self.assertEqual([me["full_name"], me["phone"], me["country_code"]], ["Private account", None, "GB"])
        await change("/account", {"country_code": None, "sync_tutor_country": True})
        for mode, fmt in [("RGB", "JPEG"), ("RGBA", "PNG")]:
            img = io.BytesIO()
            Image.new(mode, (640, 480)).save(img, fmt)
            res = await self.http.post(OPS + "/account/avatar", files={"file": ("photo", img.getvalue())}, headers=headers)
            self.assertEqual(res.status_code, 200, res.text)
            url = res.json()["avatar_url"]
            got = await self.http.get(urlsplit(url).path)
            self.assertEqual(got.status_code, 200)
            self.assertEqual(Image.open(io.BytesIO(got.content)).size, (512, 384))
            fresh = (await self.http.get("/api/v1/auth/me", headers=headers)).json()
            self.assertEqual(fresh["avatar_url"], url)
            self.assertIsNone(fresh["country_code"])
            async with self.sessions() as db:
                tutor = await db.get(TutorProfile, 1)
                self.assertEqual((tutor.photo_url, tutor.display_name), (url, "Public display"))

    async def test_new_tutor_certificates_are_private_and_retain_kind(self):
        res = await self.http.post(OPS + "/tutor/media?kind=doc&doc_kind=addr", headers=self.bearer(4),
                                   files={"file": ("proof.pdf", PDF, "application/pdf")})
        self.assertEqual(res.status_code, 200, res.text)
        url = res.json()["url"]
        self.assertFalse(any(ops._UPLOAD_ROOT.rglob("*")))
        for uid in [4, 6]:
            self.assertEqual((await self.http.get(url, headers=self.bearer(uid))).content, PDF)
        self.assertEqual((await self.http.get(url)).status_code, 401)
        self.assertEqual((await self.http.get(url, headers=self.bearer(3))).status_code, 404)
        async with self.sessions() as db:
            self.assertIn('"kind": "addr"', (await db.get(TutorProfile, 1)).cert_docs_json)

    async def test_historical_ops_tutor_documents_migrate_without_changing_photos(self):
        public = ops._UPLOAD_ROOT / "tutors" / "1"
        public.mkdir(parents=True)
        old = public / "doc-123456789abc.pdf"
        old.write_bytes(PDF)
        photo = public / "photo-123456789abc.jpg"
        photo.write_bytes(b"photo")
        original = "/uploads/tutors/1/" + old.name
        async with self.sessions() as db:
            tp = await db.get(TutorProfile, 1)
            tp.cert_docs_json = json.dumps([{"name": "DBS", "url": original, "kind": "dbs"}])
            await db.commit()
            self.assertEqual(await migrate(db), (1, 1))
            self.assertTrue(old.exists())
            self.assertEqual(await migrate(db, apply=True), (1, 1))
            self.assertEqual(await migrate(db, apply=True), (0, 0))
            new = json.loads(tp.cert_docs_json)[0]["url"]
        self.assertEqual((await self.http.get(original)).status_code, 404)
        self.assertEqual((await self.http.get(new)).status_code, 401)
        self.assertEqual((await self.http.get(new, headers=self.bearer(4))).content, PDF)
        self.assertEqual(photo.read_bytes(), b"photo")


if __name__ == "__main__":
    unittest.main()
