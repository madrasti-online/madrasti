"""Production QF auth smoke test — never prints secret or access token."""

from __future__ import annotations

import asyncio
import sys

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.modules.quran import qf_client
from app.modules.quran import settings_service as qsettings
from app.modules.quran.crypto import mask_secret


async def main() -> int:
    engine = create_async_engine(settings.database_url, pool_pre_ping=True)
    Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    async with Session() as db:
        cfg = await qsettings.get_config(db)
        env = cfg["environment"]
        client_id = cfg.get("client_id") or ""
        secret = cfg.get("client_secret") or ""
        print("environment:", env)
        print("client_id:", client_id[:8] + "…" if len(client_id) > 8 else client_id or "(missing)")
        print("client_secret_configured:", bool(secret))
        print("client_secret_length:", len(secret) if secret else 0)
        print("client_secret_masked:", mask_secret(secret) if secret else None)
        print("requested_scope:", qf_client.CONTENT_SCOPES)
        print("user_agent:", qf_client.USER_AGENT)
        print("token_url:", f"{qf_client.hosts_for(env)['oauth']}/oauth2/token")
        print("chapters_url:", f"{qf_client.hosts_for(env)['content_base']}/chapters")

        if env != "production":
            print("WARN: environment is not production; continuing with configured env")

        qf_client.clear_token_cache()
        try:
            token = await qf_client.fetch_access_token(db, force=True)
        except qf_client.QFClientError as exc:
            print("oauth_http_status:", exc.http_status)
            print("oauth_error:", str(exc))
            print("RESULT: FAIL auth")
            await engine.dispose()
            return 1

        meta = qf_client.token_meta(env)
        print("oauth_http_status: 200 (token obtained)")
        print("token_type:", meta.get("token_type"))
        print("granted_scope:", meta.get("granted_scope") or "(empty)")
        print("token_present:", bool(token) and len(token) > 10)
        print("token_length:", len(token) if token else 0)

        try:
            status, data = await qf_client.request(db, "GET", "/chapters")
        except qf_client.QFClientError as exc:
            print("chapters_http_status:", exc.http_status)
            print("chapters_error:", str(exc))
            print("RESULT: FAIL chapters")
            await engine.dispose()
            return 2

        chapters = data.get("chapters") if isinstance(data, dict) else None
        count = len(chapters) if isinstance(chapters, list) else -1
        print("chapters_http_status:", status)
        print("chapter_count:", count)
        print("has_114:", count >= 114)
        if count >= 114:
            print("RESULT: PASS")
            code = 0
        else:
            print("RESULT: FAIL expected 114 Surahs")
            code = 3
        await engine.dispose()
        return code


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
