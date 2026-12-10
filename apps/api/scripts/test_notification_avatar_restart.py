"""Real routes/bearer auth. Restart the app, client and DB engine against the same temporary disk."""
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

os.environ["DATABASE_URL"] = "sqlite+aiosqlite://"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import httpx
from fastapi import APIRouter, FastAPI
from fastapi.staticfiles import StaticFiles
from PIL import Image
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.v1.auth import router as auth
from app.core.config import settings
from app.core.security import create_token
from app.db.base import Base
from app.db.session import get_db
from app.models import GlobalRole, Membership, MembershipRole, Organisation, TutorProfile, User
from app.models.learning import AppNotification
from app.modules import directory, learning, ops

API = "/api/v1"
NOTES = API + "/modules/learning/notifications"
OPS = API + "/modules/ops"
TUTORS = API + "/modules/directory/tutors"


class RestartTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.uploads = root / "uploads"
        self.uploads.mkdir()
        self.enterContext(patch.object(ops, "_UPLOAD_ROOT", self.uploads))
        self.enterContext(patch.object(settings, "api_public_url", "https://api.madrasti.online"))
        self.url = "sqlite+aiosqlite:///" + (root / "test.sqlite").as_posix()
        self.start()
        async with self.engine.begin() as conn:
            await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=[m.__table__ for m in
                [User, Organisation, Membership, TutorProfile, AppNotification]]))
        async with self.sessions() as db:
            db.add_all([User(id=i, email=f"user{i}@example.org", full_name=f"Test {i}", password_hash="-",
                             global_role=GlobalRole.platform_admin if i == 5 else GlobalRole.user)
                        for i in range(1, 6)])
            db.add(Organisation(id=1, name="Test school", slug="school"))
            for i, role in [(1, "parent"), (1, "student"), (2, "teacher"), (3, "student")]:
                db.add(Membership(user_id=i, organisation_id=1, role=MembershipRole(role)))
            db.add(TutorProfile(id=1, user_id=4, slug="listed", display_name="Test tutor", is_listed=True))
            await db.commit()
        self.addAsyncCleanup(self.stop)

    def start(self):
        self.engine = create_async_engine(self.url)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        app = FastAPI()

        async def local_db():
            async with self.sessions() as db:
                yield db
        app.dependency_overrides[get_db] = local_db
        for module in (learning, ops, directory):
            r = APIRouter()
            module.register(r)
            app.include_router(r, prefix=API + "/modules/" + module.__name__.split(".")[-1])
        app.include_router(auth, prefix=API)
        app.mount("/uploads", StaticFiles(directory=self.uploads))
        self.http = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test.invalid")

    async def stop(self):
        await self.http.aclose()
        await self.engine.dispose()

    async def restart(self):
        await self.stop()
        self.start()

    def token(self, owner):
        return {"Authorization": "Bearer " + create_token(subject=str(owner), token_type="access")}

    async def body(self, path, owner=None):
        res = await self.http.get(path, headers=self.token(owner) if owner else {})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    async def test_mark_all_across_pages_own_user_only_after_restart(self):
        async with self.sessions() as db:
            # The entire visible page is already read, the 53 older rows are not.
            db.add_all([AppNotification(id=i, title="Test only", user_id=1, read=i > 53) for i in range(1, 94)])
            db.add(AppNotification(id=94, title="Other account", user_id=2))
            await db.commit()
        page = await self.body(NOTES + "/inbox", 1)
        self.assertEqual((len(page["items"]), page["unread_count"]), (40, 53))
        self.assertTrue(all(n["read"] for n in page["items"]))
        self.assertEqual((await self.http.post(NOTES + "/read-all")).status_code, 401)
        self.assertEqual((await self.http.post(NOTES + "/94/read", headers=self.token(1))).status_code, 404)
        for expected in [53, 0]:
            marked = await self.http.post(NOTES + "/read-all?user_id=2", headers=self.token(1))
            self.assertEqual(marked.json(), {"ok": True, "updated": expected})
        await self.restart()
        self.assertEqual((await self.body(NOTES + "/inbox", 1))["unread_count"], 0)
        self.assertEqual(await self.body(NOTES + "?unread_only=true", 1), [])
        self.assertEqual((await self.body(NOTES + "/inbox", 2))["unread_count"], 1)
        self.assertEqual((await self.body(NOTES + "/inbox", 3))["items"], [])

    async def test_real_picture_bytes_on_every_role_and_public_tutor_after_restart(self):
        async def upload(uid, path, colour):
            img = io.BytesIO()
            Image.new("RGB", (36, 36), colour).save(img, "PNG")
            r = await self.http.post(path, headers=self.token(uid), files={"file": ("profile.png", img.getvalue(), "image/png")})
            self.assertEqual(r.status_code, 200, r.text)
            return r.json()

        pictures = {}
        for uid in range(1, 6):
            pictures[uid] = (await upload(uid, OPS + "/account/avatar", "red"))["avatar_url"]
        previous = pictures[4]
        pictures[4] = (await upload(4, OPS + "/account/avatar", "blue"))["avatar_url"]
        self.assertNotEqual(pictures[4], previous)  # safe even behind an immutable image CDN
        await self.restart()
        for uid, photo in pictures.items():
            self.assertEqual((await self.body(API + "/auth/me", uid))["avatar_url"], photo)
            self.assertEqual((await self.body(OPS + "/account", uid))["avatar_url"], photo)
            self.assertEqual(urlsplit(photo).netloc, "api.madrasti.online")
            # ASGITransport handles this absolute URL locally. No network or production records.
            got = await self.http.get(photo)
            self.assertEqual(got.status_code, 200)
            self.assertTrue(got.headers["content-type"].startswith("image/"))
            red, _, blue = Image.open(io.BytesIO(got.content)).convert("RGB").getpixel((1, 1))
            self.assertEqual(blue > red, uid == 4)
        self.assertEqual((await self.body(TUTORS))[0]["photo_url"], pictures[4])
        self.assertEqual((await self.body(TUTORS + "/listed"))["photo_url"], pictures[4])
        self.assertEqual(len([p for p in self.uploads.rglob("*") if p.is_file()]), 6)
        # Admin updates the tutor, not the administrator's own account.
        await upload(5, OPS + "/admin/tutors/1/media?kind=photo", "green")
        self.assertNotEqual((await self.body(API + "/auth/me", 4))["avatar_url"], pictures[4])
        self.assertEqual((await self.body(API + "/auth/me", 4))["avatar_url"], (await self.body(TUTORS + "/listed"))["photo_url"])
        self.assertEqual((await self.body(API + "/auth/me", 5))["avatar_url"], pictures[5])

    async def test_historical_rows_external_cdn_and_unlisted_profile(self):
        signed = "https://cdn.example.org/img/tutor%202.png?token=a%2Bb%3D&expires=19"
        for avatar, old, expected in [
            (None, "uploads/tutors/p.png", "https://api.madrasti.online/uploads/tutors/p.png"),
            ("https://madrasti.online/uploads/avatars/p.png", signed, "https://api.madrasti.online/uploads/avatars/p.png"),
            ("http://127.0.0.1:8000/uploads/avatars/p.png", signed, "https://api.madrasti.online/uploads/avatars/p.png"),
            ("//cdn.example.org/img/tutor%202.png?token=a%2Bb%3D&expires=19", "/uploads/old.jpg", signed),
        ]:
            async with self.sessions() as db:
                (await db.get(User, 4)).avatar_url = avatar
                (await db.get(TutorProfile, 1)).photo_url = old
                await db.commit()
            self.assertEqual((await self.body(API + "/auth/me", 4))["avatar_url"], expected)
            self.assertEqual((await self.body(TUTORS))[0]["photo_url"], expected)
            self.assertEqual((await self.body(TUTORS + "/listed"))["photo_url"], expected)
        async with self.sessions() as db:
            (await db.get(TutorProfile, 1)).is_listed = False
            await db.commit()
        self.assertEqual(await self.body(TUTORS), [])
        self.assertEqual((await self.http.get(TUTORS + "/listed")).status_code, 404)


if __name__ == "__main__":
    unittest.main()
