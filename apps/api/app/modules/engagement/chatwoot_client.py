"""Chatwoot REST client scoped to the Madrasti account only."""

from __future__ import annotations

import logging
from typing import Any

import httpx

log = logging.getLogger("engagement.chatwoot")


class ChatwootError(RuntimeError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class ChatwootClient:
    def __init__(self, *, base_url: str, api_access_token: str, account_id: str):
        self.base_url = base_url.rstrip("/")
        self.account_id = str(account_id).strip()
        if not self.account_id:
            raise ChatwootError("Madrasti Chatwoot account_id is not configured")
        self._headers = {"api_access_token": api_access_token, "Content-Type": "application/json"}

    def _url(self, path: str) -> str:
        return f"{self.base_url}/api/v1/accounts/{self.account_id}{path}"

    def _guard_account(self, data: Any) -> Any:
        if isinstance(data, dict):
            aid = data.get("account_id")
            if aid is not None and str(aid) != str(self.account_id):
                raise ChatwootError("Chatwoot response account_id does not match Madrasti account")
        return data

    async def _request(self, method: str, url: str, **kwargs: Any) -> Any:
        async with httpx.AsyncClient(timeout=25.0, follow_redirects=True) as client:
            resp = await client.request(method, url, headers=self._headers, **kwargs)
        if resp.status_code >= 400:
            log.warning("chatwoot %s %s -> %s", method, url.split("/api/")[-1], resp.status_code)
            raise ChatwootError(f"Chatwoot HTTP {resp.status_code}", resp.status_code)
        if not resp.content:
            return {}
        data = resp.json()
        return self._guard_account(data)

    async def profile(self) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
            resp = await client.get(f"{self.base_url}/api/v1/profile", headers=self._headers)
        if resp.status_code >= 400:
            raise ChatwootError(f"Profile HTTP {resp.status_code}", resp.status_code)
        return resp.json() if resp.content else {}

    async def get_account(self) -> dict[str, Any]:
        return await self._request("GET", f"{self.base_url}/api/v1/accounts/{self.account_id}")

    async def list_inboxes(self) -> list[dict[str, Any]]:
        data = await self._request("GET", self._url("/inboxes"))
        payload = data.get("payload") if isinstance(data, dict) else data
        return payload if isinstance(payload, list) else []

    async def list_conversations(self, *, status: str | None = None, page: int = 1) -> dict[str, Any]:
        params: dict[str, Any] = {"page": page}
        if status:
            params["status"] = status
        return await self._request("GET", self._url("/conversations"), params=params)

    async def get_conversation(self, conversation_id: int | str) -> dict[str, Any]:
        return await self._request("GET", self._url(f"/conversations/{conversation_id}"))

    async def list_messages(self, conversation_id: int | str) -> list[dict[str, Any]]:
        data = await self._request("GET", self._url(f"/conversations/{conversation_id}/messages"))
        payload = data.get("payload") if isinstance(data, dict) else data
        return payload if isinstance(payload, list) else []

    async def create_message(
        self,
        conversation_id: int | str,
        content: str,
        *,
        private: bool = False,
        message_type: str = "outgoing",
    ) -> dict[str, Any]:
        return await self._request(
            "POST",
            self._url(f"/conversations/{conversation_id}/messages"),
            json={"content": content, "message_type": message_type, "private": private},
        )

    async def toggle_status(self, conversation_id: int | str, status: str) -> dict[str, Any]:
        return await self._request(
            "POST",
            self._url(f"/conversations/{conversation_id}/toggle_status"),
            json={"status": status},
        )

    async def assign(self, conversation_id: int | str, assignee_id: int) -> dict[str, Any]:
        return await self._request(
            "POST",
            self._url(f"/conversations/{conversation_id}/assignments"),
            json={"assignee_id": assignee_id},
        )

    async def add_labels(self, conversation_id: int | str, labels: list[str]) -> dict[str, Any]:
        return await self._request(
            "POST",
            self._url(f"/conversations/{conversation_id}/labels"),
            json={"labels": labels},
        )
