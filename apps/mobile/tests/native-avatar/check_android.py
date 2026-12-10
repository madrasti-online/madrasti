"""Android pixel test against the real mobile AuthProvider/AppHeader and local FastAPI auth.

Start SDK 58 Expo Go on a disposable English Android emulator. With mobile dependencies
installed, run from this directory: node ../../node_modules/expo/bin/cli start --localhost --go --port 8197
Then: python check_android.py emulator-5554   (adb on PATH; API requirements installed)
No app build, remote API, real credentials, production uploads or push registration.
"""
import asyncio
import contextlib
import io
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import xml.etree.ElementTree as ET
from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw

ORIGIN = "http://127.0.0.1:8196"
HOST = "host.exp.exponent"
# Distinct test portraits let us check actual decoded pixels inside the role pill.
CASES = {
    "parent": ("Parent", (230, 15, 75)), "student": ("Student", (13, 193, 145)),
    "school": ("Teacher", (72, 10, 218)), "private": ("Private tutor", (235, 155, 12)),
    "no-photo": ("Parent", None),
}


@contextlib.contextmanager
def api_fixture():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        os.environ.update(DATABASE_URL="sqlite+aiosqlite:///" + (root / "accounts.db").as_posix(),
                          API_PUBLIC_URL=ORIGIN, ENVIRONMENT="test")
        sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "api"))
        from app.api.v1.auth import router
        from app.core.config import settings
        from app.core.security import hash_password
        from app.db.session import AsyncSessionLocal, engine
        from app.db.base import Base
        from app.models import Membership, MembershipRole, Organisation, TutorProfile, User

        assert engine.url.get_backend_name() == "sqlite" and settings.api_public_url == ORIGIN
        uploads = root / "uploads"
        uploads.mkdir()
        password = hash_password("fixture-only")

        async def seed():
            async with engine.begin() as conn:
                await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=[m.__table__ for m in
                    (User, Membership, Organisation, TutorProfile)]))
            async with AsyncSessionLocal() as db:
                db.add(Organisation(id=1, name="Test", slug="test"))
                for uid, (name, (_, color)) in enumerate(CASES.items(), 1):
                    path = f"/uploads/portrait-{name}.png" if color else None
                    if color:
                        portrait = Image.new("RGB", (48, 48), color)
                        draw = ImageDraw.Draw(portrait)
                        draw.ellipse((17, 7, 31, 21), fill="white")
                        draw.ellipse((9, 25, 39, 55), fill="white")
                        portrait.save(uploads / f"portrait-{name}.png")
                    db.add(User(id=uid, email=f"{name}@example.org", full_name=f"Test {name}",
                                password_hash=password, avatar_url=None if name == "private" else path))
                    if name == "private":
                        db.add(TutorProfile(user_id=uid, slug="test", display_name="Test tutor", photo_url=path))
                    else:
                        for role in {"school": ["teacher"], "student": ["student", "parent"]}.get(name, ["parent"]):
                            db.add(Membership(user_id=uid, organisation_id=1, role=MembershipRole(role)))
                await db.commit()
            await engine.dispose()

        asyncio.run(seed())
        app = FastAPI()
        app.include_router(router, prefix="/api/v1")
        app.mount("/uploads", StaticFiles(directory=uploads))
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=8196))
        thread = threading.Thread(target=server.run, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("Local API could not start")
                time.sleep(.1)
            assert server.started
            yield
        finally:
            server.should_exit = True
            thread.join(10)
            asyncio.run(engine.dispose())


def check(serial):
    def adb(*args):
        return subprocess.check_output(["adb", "-s", serial, *args], timeout=30)

    def launch():
        adb("shell", "am", "force-stop", HOST)
        adb("shell", "am", "start", "-W", "-n", HOST + "/.experience.HomeActivity")
        adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW",
            "-d", "exp://127.0.0.1:8197", "-p", HOST)

    def rect(node):
        return tuple(map(int, re.findall(r"\d+", node.get("bounds"))))

    def press(area):
        x, y, x2, y2 = area
        adb("shell", "input", "tap", str((x+x2)//2), str((y+y2)//2))

    def bounds(label):
        until = time.monotonic() + 120
        last = []
        while time.monotonic() < until:
            raw = adb("exec-out", "uiautomator", "dump", "/dev/tty")
            end = raw.find(b"</hierarchy>")
            if end < 0:
                continue
            nodes = list(ET.fromstring(raw[:end + len(b"</hierarchy>")]).iter("node"))
            last = []
            for node in nodes:
                desc = node.get("content-desc", "")
                last.append(desc or node.get("text", ""))
                if desc == label:
                    return rect(node)
            # First-run Expo Go tutorial overlays the actual test app on fresh emulators.
            if any("developer menu" in item.lower() for item in last) or "Reload" in last:
                action = "Continue" if "Continue" in last else "Close"
                if action in last:
                    press(rect(nodes[last.index(action)]))
        raise AssertionError(f"Missing {label!r}. Visible labels: {list(filter(None, last))}")

    def tap(label):
        press(bounds(label))

    def picture(role, expected, evidence_name=None):
        area = bounds("Profile, " + role)
        for _ in range(12):
            png = adb("exec-out", "screencap", "-p")
            screen = Image.open(io.BytesIO(png)).convert("RGB")
            pill = screen.crop(area)
            counts = {c: n for n, c in pill.getcolors(pill.width * pill.height)}
            colors_seen = {c for _, c in CASES.values() if c and counts.get(c, 0) > 60}
            if colors_seen == ({expected} if expected else set()):
                # The photo and visible text must share the same button, not separate header slots.
                if expected:
                    xs = [x for x in range(pill.width) if any(
                          pill.getpixel((x, y)) == expected for y in range(pill.height))]
                    assert pill.getpixel(((min(xs) + max(xs)) // 2, int(pill.height * .38))) == (255, 255, 255)
                    text = pill.crop((max(xs) + 1, 0, pill.width, pill.height))
                    assert sum(n for n, rgb in text.getcolors(text.width*text.height) if max(rgb) < 160) > 12
                if evidence_name and (out := os.environ.get("HEADER_TEST_SCREENSHOTS")):
                    Path(out).mkdir(parents=True, exist_ok=True)
                    header = screen.crop((0, max(0, area[1]-4), screen.width, area[3]+4))
                    header.thumbnail((480, 120))
                    header.save(Path(out) / f"{evidence_name}.png")
                return
            time.sleep(.2)
        raise AssertionError(f"{role}: expected {expected} in role pill, found {colors_seen}")

    assert serial.startswith("emulator-"), "Use a disposable emulator only"
    adb("reverse", "tcp:8196", "tcp:8196")
    adb("reverse", "tcp:8197", "tcp:8197")
    try:
        launch()
        for name, (role, color) in CASES.items():
            tap("Use " + name)
            picture(role, color)
            launch()  # discard React state; Expo SecureStore + /auth/me must restore the picture
            picture(role, color, name)
            if name == "student":
                tap("Switch membership")
                picture("Parent", color)
            print(f"PASS {name}: login and cold restart", flush=True)
    finally:
        adb("shell", "am", "force-stop", HOST)
        for port in (8196, 8197):
            adb("reverse", "--remove", f"tcp:{port}")


if __name__ == "__main__":
    with api_fixture():
        check(sys.argv[1])
