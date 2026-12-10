"""Tutor wallet regression tests against authenticated HTTP and in-memory SQLite only."""
import json
import os
import sys
import unittest
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite+aiosqlite://"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import httpx
from fastapi import APIRouter, FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.security import create_token
from app.db.base import Base
from app.db.session import get_db
from app.models import Membership, Organisation, TutorBooking, TutorOffering, TutorProfile, User
from app.models.hr_finance import PlatformHrSettings
from app.modules import directory, ops, tutor_tools


class TutorPayments(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.engine = create_async_engine("sqlite+aiosqlite://")
        self.addAsyncCleanup(self.engine.dispose)
        self.sessions = async_sessionmaker(self.engine, expire_on_commit=False)
        models = [User, Organisation, Membership, TutorProfile, TutorBooking, TutorOffering, PlatformHrSettings]
        async with self.engine.begin() as conn:
            await conn.run_sync(lambda c: Base.metadata.create_all(c, tables=[m.__table__ for m in models]))
        self.history = [{"id": str(i), "amount": 1, "currency": "EUR", "status": "Rejected"} for i in range(35)]
        async with self.sessions() as db:
            for i in range(1, 4):
                db.add(User(id=i, email=f"user{i}@example.org", full_name=f"User {i}", password_hash="-"))
            db.add_all([
                TutorProfile(id=1, user_id=1, display_name="A", slug="first", currency="eur",
                             bank_details_json=json.dumps({"iban": "wallet-iban", "preserve": "yes"}),
                             details_json=json.dumps({"paypal": "old@example.org", "holder": "Private Name",
                                                      "bank": "Registration Bank", "iban": "historical",
                                                      "subjects": ["Arabic"], "swift": "unchanged"}),
                             payout_requests_json=json.dumps(self.history)),
                TutorProfile(id=2, user_id=2, display_name="B", slug="second", currency="gbp"),
                TutorOffering(id=1, tutor_profile_id=1, title="Large class", capacity=8, price_gbp=12345678.91),
                TutorOffering(id=2, tutor_profile_id=2, title="Other class", price_gbp=17.25),
                TutorBooking(offering_id=1, status="Pending", student_name="A", parent_email="a@example.org"),
                TutorBooking(offering_id=1, status="Confirmed", student_name="B", parent_email="b@example.org"),
            ])
            await db.commit()
        app = FastAPI()

        async def local_db():
            async with self.sessions() as db:
                yield db
        app.dependency_overrides[get_db] = local_db
        for module, prefix in [(ops, "/ops"), (directory, "/directory"), (tutor_tools, "/tools")]:
            router = APIRouter()
            module.register(router)
            app.include_router(router, prefix=prefix)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.url = "/ops/tutor/payment-details"

    def bearer(self, i):
        return {"Authorization": "Bearer " + create_token(subject=str(i), token_type="access")}

    async def test_owner_scoped_reads_and_partial_writes_never_request_cash(self):
        owner = self.bearer(1)
        response = await self.client.get(self.url, headers=owner)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["cache-control"], "private, no-store")
        self.assertEqual(response.json(), {
            "account_name": None, "bank_name": None, "iban": "wallet-iban", "bank_from_registration": False,
            "account_number": None, "sort_code": None, "paypal_email": "old@example.org",
        })
        for body in [{"paypal_email": "new@example.org"}, {"iban": None}, {"bank_name": " New Bank "}]:
            response = await self.client.patch(self.url, headers=owner, json=body)
            self.assertEqual(response.status_code, 200, response.text)
        self.assertIsNone(response.json()["iban"])
        self.assertEqual(response.json()["bank_name"], "New Bank")
        self.assertEqual(response.json()["paypal_email"], "new@example.org")
        async with self.sessions() as db:
            tutor = await db.get(TutorProfile, 1)
            self.assertEqual(json.loads(tutor.payout_requests_json), self.history)
            self.assertEqual(json.loads(tutor.bank_details_json), {"iban": None, "bank_name": "New Bank", "preserve": "yes"})
            self.assertEqual(json.loads(tutor.details_json), {
                "paypal": "new@example.org", "holder": "Private Name", "bank": "Registration Bank",
                "iban": "historical", "subjects": ["Arabic"], "swift": "unchanged",
            })
            self.assertIsNone(tutor.classroom_password)
        for path in ["/directory/tutors", "/directory/tutors/first", "/tools/public/tutors/first/ar"]:
            public = await self.client.get(path)
            self.assertEqual(public.status_code, 200, public.text)
            for token in ["new@example.org", "Private Name", "New Bank", "iban", "paypal", "account_number"]:
                self.assertNotIn(token, public.text)

    async def test_registration_bank_is_not_activated_by_reading_or_saving_paypal(self):
        async with self.sessions() as db:
            (await db.get(TutorProfile, 1)).bank_details_json = None
            await db.commit()
        owner = self.bearer(1)
        first = (await self.client.get(self.url, headers=owner)).json()
        self.assertTrue(first["bank_from_registration"])
        self.assertEqual((first["bank_name"], first["iban"]), ("Registration Bank", "historical"))
        await self.client.patch(self.url, headers=owner, json={"paypal_email": None})
        async with self.sessions() as db:
            self.assertIsNone((await db.get(TutorProfile, 1)).bank_details_json)
        confirmed = await self.client.patch(self.url, headers=owner, json={"confirm_registration_bank": True})
        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        self.assertFalse(confirmed.json()["bank_from_registration"])
        self.assertIsNone(confirmed.json()["paypal_email"])
        async with self.sessions() as db:
            tutor = await db.get(TutorProfile, 1)
            self.assertEqual(json.loads(tutor.bank_details_json), {
                "bank_name": "Registration Bank", "account_name": "Private Name", "iban": "historical"})
            self.assertEqual(json.loads(tutor.payout_requests_json), self.history)

    async def test_ownership_validation_and_safe_failure(self):
        for method in ["get", "patch"]:
            opts = {"json": {"account_name": "X"}} if method == "patch" else {}
            self.assertEqual((await self.client.request(method, self.url, **opts)).status_code, 401)
            self.assertEqual((await self.client.request(method, self.url, headers=self.bearer(3), **opts)).status_code, 404)
        for invalid in [{"tutor_id": 1}, {"amount": 50}, {"paypal_email": "bad"}]:
            r = await self.client.patch(self.url, headers=self.bearer(2), json=invalid)
            self.assertEqual(r.status_code, 422)
        other = await self.client.patch(self.url, headers=self.bearer(2),
                                        json={"paypal_email": "other@example.org"})
        self.assertEqual(other.json()["paypal_email"], "other@example.org")
        self.assertIsNone(other.json()["account_name"])
        owner = await self.client.get(self.url, headers=self.bearer(1))
        self.assertEqual(owner.json()["paypal_email"], "old@example.org")
        async with self.sessions() as db:
            (await db.get(TutorProfile, 1)).details_json = "malformed"
            await db.commit()
        failed = await self.client.patch(self.url, headers=self.bearer(1), json={"iban": "x"})
        self.assertEqual(failed.status_code, 409)
        async with self.sessions() as db:
            tutor = await db.get(TutorProfile, 1)
            self.assertEqual(tutor.details_json, "malformed")
            self.assertEqual(json.loads(tutor.bank_details_json)["iban"], "wallet-iban")

    async def test_wallet_and_class_currencies_and_counts(self):
        for path, uid, code, price in [("/ops/tutor/offerings", 1, "EUR", 12345678.91),
                                      ("/ops/tutor/offerings/2", 2, "GBP", 17.25)]:
            result = (await self.client.get(path, headers=self.bearer(uid))).json()
            item = result[0] if isinstance(result, list) else result
            self.assertEqual((item["currency"], item["price_gbp"]), (code, price))
            if uid == 1:
                self.assertEqual((item["students"], item["confirmed"], item["capacity"]), (2, 1, 8))
        for suffix, history in [("", 20), ("?history_limit=50", 35)]:
            result = (await self.client.get("/ops/tutor/profit" + suffix, headers=self.bearer(1))).json()
            self.assertEqual(result["currency"], "EUR")
            self.assertEqual(len(result["payout_requests"]), history)


if __name__ == "__main__":
    unittest.main()
