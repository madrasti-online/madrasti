"""Server-side Frappe / ERPNext / HRMS client. Credentials never leave the API host."""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from app.core.config import settings

# Confirmed by live inventory on 2026-12-02 against hr.madrasti.online.
SUPPORTED_DOCTYPES = {
    "Employee",
    "Department",
    "Designation",
    "Leave Application",
    "Leave Type",
    "Leave Allocation",
    "Holiday List",
    "Attendance",
    "Shift Type",
    "Shift Assignment",
    "Expense Claim",
    "Company",
    "Sales Invoice",
    "Payment Entry",
    "Supplier",
    "Purchase Invoice",
    "Account",
    "Bank Account",
    "Mode of Payment",
    "Employee Document",
    "HD Ticket",
    "HD Ticket Comment",
}
UNSUPPORTED_DOCTYPES = {
    "Employment Contract": "DoesNotExistError on inventory — custom Madrasti contracts only",
}


class FrappeError(RuntimeError):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def _auth_header() -> str | None:
    key = (settings.frappe_api_key or "").strip()
    secret = (settings.frappe_api_secret or "").strip()
    if not key or not secret:
        return None
    return f"token {key}:{secret}"


def frappe_configured() -> bool:
    return bool((settings.frappe_api_key or "").strip() and (settings.frappe_api_secret or "").strip())


def frappe_request(
    method: str,
    path: str,
    *,
    data: dict | list | None = None,
    params: dict | None = None,
    timeout: float = 20,
) -> tuple[int, Any]:
    site = settings.frappe_site
    base = settings.frappe_base_url.rstrip("/")
    url = f"{base}{path}"
    if params:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(params, doseq=True)
    headers = {
        "Host": site,
        "X-Frappe-Site-Name": site,
        "Accept": "application/json",
    }
    auth = _auth_header()
    if auth:
        headers["Authorization"] = auth
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            raw = res.read().decode("utf-8", "replace")
            try:
                payload = json.loads(raw) if raw else {}
            except json.JSONDecodeError:
                payload = {"raw": raw[:500]}
            return res.status, payload
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        try:
            payload = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            payload = {"raw": raw[:500]}
        return exc.code, payload
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise FrappeError(str(exc)[:180]) from exc


def ping() -> dict:
    status, payload = frappe_request("GET", "/api/method/frappe.ping")
    msg = payload.get("message") if isinstance(payload, dict) else None
    ok = status == 200 and str(msg).lower() == "pong"
    return {
        "ok": ok,
        "site": settings.frappe_site,
        "url": f"https://{settings.frappe_site}",
        "detail": "pong" if ok else str(payload)[:180],
        "configured": frappe_configured(),
    }


def get_versions() -> dict:
    status, payload = frappe_request("GET", "/api/method/frappe.utils.change_log.get_versions")
    if status != 200:
        raise FrappeError(f"versions failed ({status})", status)
    return payload.get("message") if isinstance(payload, dict) else {}


def list_resource(doctype: str, *, fields: list[str] | None = None, filters: list | None = None, limit: int = 20) -> list[dict]:
    if doctype in UNSUPPORTED_DOCTYPES:
        raise FrappeError(UNSUPPORTED_DOCTYPES[doctype], 404)
    params: dict[str, str] = {"limit_page_length": str(limit)}
    if fields:
        params["fields"] = json.dumps(fields)
    if filters:
        params["filters"] = json.dumps(filters)
    status, payload = frappe_request("GET", f"/api/resource/{urllib.parse.quote(doctype)}", params=params)
    if status != 200:
        detail = payload.get("message") if isinstance(payload, dict) else payload
        raise FrappeError(str(detail)[:200], status)
    data = payload.get("data") if isinstance(payload, dict) else []
    return data if isinstance(data, list) else []


def get_resource(doctype: str, name: str) -> dict:
    status, payload = frappe_request("GET", f"/api/resource/{urllib.parse.quote(doctype)}/{urllib.parse.quote(name)}")
    if status != 200:
        raise FrappeError(str(payload)[:200], status)
    data = payload.get("data") if isinstance(payload, dict) else {}
    return data if isinstance(data, dict) else {}


def create_resource(doctype: str, doc: dict) -> dict:
    if doctype in UNSUPPORTED_DOCTYPES:
        raise FrappeError(UNSUPPORTED_DOCTYPES[doctype], 404)
    status, payload = frappe_request("POST", f"/api/resource/{urllib.parse.quote(doctype)}", data=doc)
    if status not in (200, 201):
        detail = payload.get("message") or payload.get("exc") or payload
        raise FrappeError(str(detail)[:300], status)
    data = payload.get("data") if isinstance(payload, dict) else {}
    return data if isinstance(data, dict) else {"raw": payload}


def update_resource(doctype: str, name: str, doc: dict) -> dict:
    status, payload = frappe_request(
        "PUT",
        f"/api/resource/{urllib.parse.quote(doctype)}/{urllib.parse.quote(name)}",
        data=doc,
    )
    if status != 200:
        raise FrappeError(str(payload)[:300], status)
    data = payload.get("data") if isinstance(payload, dict) else {}
    return data if isinstance(data, dict) else {}


def inventory() -> dict:
    health = ping()
    versions: dict = {}
    version_error = None
    if health["ok"] and frappe_configured():
        try:
            versions = get_versions()
        except FrappeError as exc:
            version_error = str(exc)
    doctypes: dict[str, dict] = {}
    for name in sorted(SUPPORTED_DOCTYPES | set(UNSUPPORTED_DOCTYPES)):
        if name in UNSUPPORTED_DOCTYPES:
            doctypes[name] = {"ok": False, "status": 404, "detail": UNSUPPORTED_DOCTYPES[name], "source": "inventory"}
            continue
        if not frappe_configured() or not health["ok"]:
            doctypes[name] = {"ok": False, "status": 0, "detail": "not connected", "source": "skipped"}
            continue
        try:
            rows = list_resource(name, fields=["name"], limit=1)
            doctypes[name] = {"ok": True, "status": 200, "sample_rows": len(rows), "detail": "", "source": "live"}
        except FrappeError as exc:
            doctypes[name] = {"ok": False, "status": exc.status or 0, "detail": str(exc)[:180], "source": "live"}
    apps = []
    for code, meta in (versions or {}).items():
        if isinstance(meta, dict):
            apps.append({"code": code, "title": meta.get("title") or code, "version": meta.get("version")})
    return {
        **health,
        "apps": apps,
        "versions": versions,
        "version_error": version_error,
        "doctypes": doctypes,
        "supported": sorted(SUPPORTED_DOCTYPES),
        "unsupported": UNSUPPORTED_DOCTYPES,
    }


def company_abbr(org_id: int) -> str:
    return f"M{org_id}"


def ensure_company(org_id: int, org_name: str, currency: str = "GBP") -> dict:
    abbr = company_abbr(org_id)
    existing = list_resource("Company", fields=["name", "abbr"], filters=[["abbr", "=", abbr]], limit=5)
    if existing:
        return existing[0]
    name = f"Madrasti — {org_name}"[:140]
    return create_resource(
        "Company",
        {
            "company_name": name,
            "abbr": abbr,
            "default_currency": (currency or "GBP").upper(),
            "country": "United Kingdom",
        },
    )
