"""Starts the server over stdio and lists tools/prompts. Run: .venv\\Scripts\\python smoke_test.py"""
import asyncio
import sys

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main() -> None:
    params = StdioServerParameters(command=sys.executable, args=["madrasti_mcp.py"])
    async with stdio_client(params) as (r, w):
        async with ClientSession(r, w) as s:
            await s.initialize()
            tools = await s.list_tools()
            print("tools:", sorted(t.name for t in tools.tools))
            prompts = await s.list_prompts()
            print("prompts:", sorted(p.name for p in prompts.prompts))
            res = await s.call_tool("self_study_status", {})
            print("call without login ->", res.is_error if hasattr(res, "is_error") else res.isError, str(res.content[0].text)[:120])


asyncio.run(main())
