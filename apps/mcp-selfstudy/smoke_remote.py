"""End-to-end check of a running server over HTTP.

  set MCP_URL=https://api.madrasti.online/mcp
  set MADRASTI_MCP_TOKEN=...        (never printed)
  python smoke_remote.py
"""
import asyncio
import json
import os
import re
import sys

import httpx2 as httpx
from mcp import ClientSession
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client

URL = os.environ.get("MCP_URL", "http://127.0.0.1:8026/mcp")
TOKEN = os.environ["MADRASTI_MCP_TOKEN"]
TASHKEEL = re.compile("[\u064b-\u0652]")
ok = 0


def check(cond, msg):
    global ok
    if not cond:
        print("FAIL:", msg)
        sys.exit(1)
    ok += 1


def data(res):
    check(not res.is_error, f"tool error: {res.content[0].text[:200] if res.content else res}")
    if res.structured_content is not None:
        sc = res.structured_content
        return sc.get("result", sc) if isinstance(sc, dict) and set(sc) == {"result"} else sc
    return json.loads(res.content[0].text)


async def main():
    # --- auth: no token / wrong token -> 401
    async with httpx.AsyncClient() as c:
        body = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}}
        hdr = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        r = await c.post(URL, json=body, headers=hdr)
        check(r.status_code == 401, f"no token should be 401, got {r.status_code}")
        r = await c.post(URL, json=body, headers={**hdr, "Authorization": "Bearer wrong-token-value-xxxxxxxxxxxxxxxx"})
        check(r.status_code == 401, f"wrong token should be 401, got {r.status_code}")
        r = await c.post(URL, json=body, headers={**hdr, "Authorization": TOKEN})
        check(r.status_code == 401, "token without Bearer prefix should be 401")

    http = create_mcp_http_client(headers={"Authorization": f"Bearer {TOKEN}", "X-MCP-Client": "smoke"})
    async with http:
        async with streamable_http_client(URL, http_client=http) as (r, w, *_):
            async with ClientSession(r, w) as s:
                await s.initialize()
                tools = {t.name for t in (await s.list_tools()).tools}
                want = {"get_overview", "list_levels", "list_skills", "list_lessons", "get_lesson", "list_activities",
                        "get_activity", "search_content", "list_explanations", "get_explanation", "get_content_schema"}
                check(want <= tools, f"missing tools: {want - tools}")
                check(not any(t.startswith(("create_", "update_", "delete_", "publish")) for t in tools), f"unexpected write tools {tools}")

                ov = data(await s.call_tool("get_overview", {}))
                print("overview:", json.dumps({k: ov[k] for k in ("levels", "skills", "objectives")}), ov["lessons"]["total"], "lessons,", ov["activities"]["total"], "activities,", ov["explanations"]["total"], "explanations")
                check(ov["lessons"]["total"] > 0 and ov["activities"]["total"] > 0, "empty library?")
                check(ov["writes_enabled"] is False, "writes must be off")
                lv = data(await s.call_tool("list_levels", {}))
                check(len(lv["items"]) == 6, "6 levels")
                sk = data(await s.call_tool("list_skills", {"limit": 500}))
                check(sk["limit"] == 100 and len(sk["items"]) <= 100 and sk["total"] >= 1, "skills capped at 100")
                ll = data(await s.call_tool("list_lessons", {"limit": 500}))
                check(ll["limit"] == 100 and len(ll["items"]) <= 100, "lessons capped at 100")
                pub = data(await s.call_tool("list_lessons", {"status": "published", "limit": 5}))
                check(all(i["status"] == "published" for i in pub["items"]), "status filter")
                l1 = data(await s.call_tool("list_lessons", {"level_id": "L1", "limit": 5}))
                check(l1["total"] > 0 and all(i["level_id"] == "L1" for i in l1["items"]), "level filter")
                pg2 = data(await s.call_tool("list_lessons", {"limit": 5, "offset": 5}))
                check(pg2["offset"] == 5 and pg2["items"][0]["id"] != ll["items"][0]["id"], "offset works")

                # a lesson with tashkeel to prove Arabic survives the transport
                found = None
                for it in ll["items"]:
                    g = data(await s.call_tool("get_lesson", {"lesson_id": it["id"]}))
                    if TASHKEEL.search(json.dumps(g, ensure_ascii=False)):
                        found = g
                        break
                check(found is not None, "no tashkeel found in the first 100 lessons")
                text = json.dumps(found, ensure_ascii=False)
                check(len(TASHKEEL.findall(text)) > 5, "tashkeel kept")
                print("lesson", found["external_id"], "tashkeel marks:", len(TASHKEEL.findall(text)), "activities:", len(found["activities"]))
                for leak in ("ops_", "media_approved_by", "recorder_ar", "created_by_user_id", "approved_by_user_id"):
                    check(leak not in text, f"leaked {leak}")
                check(not re.search(r"[\w.]+@[\w.]+\.\w+", text), "email-like text in lesson")

                acts = data(await s.call_tool("list_activities", {"limit": 5}))
                check(acts["total"] > 0 and "payload" not in acts["items"][0], "activities list")
                one = data(await s.call_tool("get_activity", {"activity_id": acts["items"][0]["id"]}))
                check("payload" in one, "activity payload")
                ex = data(await s.call_tool("list_explanations", {"limit": 3}))
                check(ex["total"] > 0, "explanations")
                full = data(await s.call_tool("get_explanation", {"explanation_id": ex["items"][0]["id"]}))
                check(full["body_ar"], "explanation body")
                word = next(w for w in re.findall(r"[\u0621-\u064a]{3,}", TASHKEEL.sub("", found["title"])))
                sr = data(await s.call_tool("search_content", {"query": word, "limit": 5}))
                check(sr["total_matches"] > 0, f"search '{word}'")
                sc = data(await s.call_tool("get_content_schema", {}))
                check({"lesson", "activity", "explanation"} <= set(sc["schemas"]), "schema")

                # out-of-scope probes must fail cleanly
                bad = await s.call_tool("get_lesson", {"lesson_id": 99999999})
                check(bad.is_error, "unknown lesson must error")
                bad = await s.call_tool("list_lessons", {"status": "bogus"})
                check(bad.is_error, "bad status must error")
    print(f"OK: {ok} checks against {URL}")


asyncio.run(main())
