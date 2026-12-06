"""Visitor country from the IP address, using a local country database.

No call to any outside service. The database is the free "IP to Country Lite" file from
db-ip.com (licence CC BY 4.0 - credit "IP Geolocation by DB-IP" on the site). Drop the .mmdb
file at apps/api/data/geoip/country.mmdb or point GEOIP_DB_PATH at it.

If the library or the file is missing every lookup returns None, so callers keep whatever
country they already had and nothing breaks.
"""

from __future__ import annotations

import ipaddress
import logging
import os
import re
from pathlib import Path

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.platform_settings import get_raw

log = logging.getLogger(__name__)

_DEFAULT_DB = Path(__file__).resolve().parents[2] / "data" / "geoip" / "country.mmdb"
_reader = None
_reader_path: str | None = None

FREE_QURAN_KEY = "free_quran_countries"


def db_path() -> Path:
    return Path(os.environ.get("GEOIP_DB_PATH") or _DEFAULT_DB)


def _open():
    """Open (and cache) the database. Returns None when the library or file is missing."""
    global _reader, _reader_path
    path = db_path()
    if not path.exists():
        return None
    if _reader is not None and _reader_path == str(path):
        return _reader
    try:
        import maxminddb

        _reader = maxminddb.open_database(str(path))
        _reader_path = str(path)
        return _reader
    except Exception as exc:  # library missing or file unreadable
        log.warning("GeoIP database unavailable: %s", exc)
        _reader = None
        return None


def country_for_ip(ip: str | None) -> str | None:
    """Two-letter country code (upper case) for a public IP, else None."""
    if not ip:
        return None
    try:
        addr = ipaddress.ip_address(ip.strip())
    except ValueError:
        return None
    if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved or addr.is_multicast:
        return None
    reader = _open()
    if reader is None:
        return None
    try:
        record = reader.get(str(addr)) or {}
    except Exception:
        return None
    code = ((record.get("country") or {}).get("iso_code") or "").strip().upper()
    return code if len(code) == 2 and code.isalpha() else None


def client_ip(request: Request) -> str | None:
    """The visitor address. uvicorn runs with --proxy-headers, so this is already the real client."""
    return request.client.host if request.client else None


def country_for_request(request: Request) -> str | None:
    return country_for_ip(client_ip(request))


def parse_country_list(raw: str | None) -> set[str]:
    return {c for c in re.split(r"[\s,;]+", (raw or "").upper()) if len(c) == 2 and c.isalpha()}


async def free_quran_countries(db: AsyncSession) -> set[str]:
    """Countries (set by the platform admin) where students get Quran for free."""
    return parse_country_list(await get_raw(db, FREE_QURAN_KEY))
