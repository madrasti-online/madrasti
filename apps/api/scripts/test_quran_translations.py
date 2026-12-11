"""Offline route and OAuth contract tests. Run: python scripts/test_quran_translations.py"""

import asyncio
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from urllib.parse import parse_qs

import httpx
from fastapi import APIRouter, FastAPI, HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole
from app.modules.quran import qf_client, register, translations

BASE = "/api/v1/modules/quran/translations"
CATALOG = BASE
CHAPTER = BASE + "/20/chapters/1"
EDITION = {"id": 20, "language_name": "english", "name": "First &amp; Second"}
ROW = {"resource_id": 20, "verse_key": "1:3", "chapter_id": 1, "verse_number": 3, "text": "Third."}


class TranslationRoutes(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = FastAPI()
        router = APIRouter()
        register(router)
        app.include_router(router, prefix="/api/v1/modules/quran")
        self.user = SimpleNamespace(global_role=GlobalRole.user)
        self.db = SimpleNamespace(scalar=AsyncMock(return_value=7))
        app.dependency_overrides[get_current_user] = lambda: self.user
        app.dependency_overrides[get_db] = lambda: self.db
        self.app = app
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")
        self.addAsyncCleanup(self.client.aclose)
        self.gate = self.enterContext(patch.object(translations, "require_quran_personal_access", new_callable=AsyncMock))
        self.env = self.enterContext(patch.object(translations.settings_service, "get_environment", new_callable=AsyncMock))
        self.env.return_value = "production"
        self.provider = self.enterContext(patch.object(qf_client, "get_json", new_callable=AsyncMock))
        self.enterContext(patch.object(translations, "_cache", translations.OrderedDict()))

    async def test_catalog_is_authenticated_before_even_a_cached_read(self):
        self.provider.return_value = {"translations": [EDITION, {**EDITION, "id": 21}]}
        response = await self.client.get(CATALOG)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"editions": [
            {"id": key, "language": "english", "name": "First & Second"} for key in (20, 21)
        ]})
        self.provider.assert_awaited_once_with(self.db, "/resources/translations", params={},
                                              scopes="content.translations.read")
        self.gate.side_effect = HTTPException(403, "Quran personal access locked")
        self.assertEqual((await self.client.get(CATALOG)).status_code, 403)
        self.user.global_role = GlobalRole.platform_admin
        self.assertEqual((await self.client.get(CATALOG)).status_code, 200)
        del self.app.dependency_overrides[get_current_user]
        self.assertEqual((await self.client.get(CATALOG)).status_code, 401)
        self.assertEqual(self.provider.await_count, 1)

    async def test_sparse_reordered_rows_use_verified_keys_and_plain_text(self):
        self.provider.return_value = {"translations": [ROW, {
            "resource_id": 20, "verse_key": "1:1",
            "text": 'وَ<b>رَحْمَة</b><sup foot_note="7">7</sup> &amp; light<br>'
                    '<script>not text</script><img src=x onerror="doNotRender()">Next.',
        }]}
        result = await self.client.get(CHAPTER)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json(), {"verses": {"1:3": "Third.", "1:1": "وَرَحْمَة & light\nNext."}})
        self.provider.assert_awaited_once_with(self.db, "/quran/translations/20",
                                              params={"chapter_number": 1, "fields": "verse_key,verse_number,chapter_id"},
                                              scopes="content.translations.read")

    async def test_missing_conflicting_or_ambiguous_identity_rejected_without_caching(self):
        cases = [
            [{k: v for k, v in ROW.items() if k != "verse_key"}],
            [dict(ROW, verse_key="1:03")], [dict(ROW, verse_key="2:3")],
            [dict(ROW, verse_key="1:8", verse_number=8)], [dict(ROW, resource_id=99)],
            [dict(ROW, verse_number=4)], [dict(ROW, chapter_id=2)], [ROW, ROW],
            [dict(ROW, text=None)],
        ]
        for rows in cases:
            with self.subTest(rows=rows):
                self.provider.return_value = {"translations": rows}
                self.assertEqual((await self.client.get(CHAPTER)).status_code, 502)
        self.provider.return_value = {"translations": [ROW]}
        self.assertEqual((await self.client.get(CHAPTER)).json(), {"verses": {"1:3": "Third."}})

    async def test_upstream_errors_are_not_empty_successes_or_leaked(self):
        self.provider.side_effect = [
            qf_client.QFClientError("private diagnostic detail", http_status=403, error_type="api_error"),
            {"raw": "not a catalog"}, {"translations": []}, {"translations": [ROW]},
        ]
        unavailable = await self.client.get(CATALOG)
        self.assertEqual(unavailable.status_code, 503)
        self.assertNotIn("private diagnostic", unavailable.text)
        self.assertEqual((await self.client.get(CATALOG)).status_code, 502)
        self.assertEqual((await self.client.get(CHAPTER)).status_code, 404)
        self.assertEqual((await self.client.get(CHAPTER)).status_code, 200)

    async def test_invalid_parameters_or_unknown_local_chapter_do_not_call_provider(self):
        for path in (BASE + "/0/chapters/1", BASE + "/1/chapters/115", BASE + "/1/chapters/0"):
            self.assertEqual((await self.client.get(path)).status_code, 422)
        self.db.scalar.return_value = None
        self.assertEqual((await self.client.get(CHAPTER)).status_code, 404)
        self.provider.assert_not_awaited()

    async def test_cache_scopes_by_environment_edition_and_chapter_and_expires(self):
        self.provider.side_effect = [
            {"translations": [ROW]}, {"translations": [{**ROW, "resource_id": 21, "text": "Other edition."}]},
            {"translations": [{**ROW, "verse_key": "2:3", "chapter_id": 2}]},
            {"translations": [{**ROW, "text": "Prelive."}]}, {"translations": [{**ROW, "text": "Updated."}]},
        ]
        first, duplicate = await asyncio.gather(self.client.get(CHAPTER), self.client.get(CHAPTER))
        self.assertEqual(first.json(), duplicate.json())
        self.assertEqual(self.provider.await_count, 1)
        self.assertEqual((await self.client.get(BASE + "/21/chapters/1")).json()["verses"]["1:3"], "Other edition.")
        self.assertEqual((await self.client.get(BASE + "/20/chapters/2")).json()["verses"], {"2:3": "Third."})
        self.env.return_value = "prelive"
        with patch.object(translations, "_TTL_SECONDS", 0):
            self.assertEqual((await self.client.get(CHAPTER)).json()["verses"]["1:3"], "Prelive.")
        self.assertEqual((await self.client.get(CHAPTER)).json()["verses"]["1:3"], "Updated.")
        self.assertEqual(self.provider.await_count, 5)


class ScopedCredentials(unittest.IsolatedAsyncioTestCase):
    async def test_player_and_translation_grants_remain_independent(self):
        requested = []
        headers = []

        def responder(request):
            if request.url.path == "/oauth2/token":
                scope = parse_qs(request.content.decode())["scope"][0]
                requested.append(scope)
                return httpx.Response(200, json={"access_token": str(len(requested)), "scope": scope})
            headers.append((request.headers["x-client-id"], request.headers["x-auth-token"]))
            return httpx.Response(200, json={"translations": []})

        real_client = httpx.AsyncClient
        self.enterContext(patch.object(qf_client, "_token_cache", {}))
        self.enterContext(patch.object(qf_client, "_load_creds", new_callable=AsyncMock,
                                      return_value=("production", "test-id", "test-secret")))
        self.enterContext(patch.object(qf_client.httpx, "AsyncClient",
                                      side_effect=lambda **kw: real_client(transport=httpx.MockTransport(responder), **kw)))
        db = AsyncMock()
        for scope in (qf_client.CONTENT_SCOPES, qf_client.TRANSLATION_SCOPE, qf_client.CONTENT_SCOPES):
            await qf_client.get_json(db, "/resources/translations", scopes=scope)
        self.assertEqual(requested, [qf_client.CONTENT_SCOPES, "content.translations.read"])
        self.assertEqual(headers, [("test-id", "1"), ("test-id", "2"), ("test-id", "1")])
        self.assertEqual(qf_client.token_meta("production")["granted_scope"], qf_client.CONTENT_SCOPES)
        qf_client.clear_token_cache("production")
        self.assertEqual(qf_client._token_cache, {})


if __name__ == "__main__":
    unittest.main()
