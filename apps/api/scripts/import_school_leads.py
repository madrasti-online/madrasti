"""Import weekend-school Excel leads into organisations (free listings)."""

from __future__ import annotations

import asyncio
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import openpyxl
from sqlalchemy import select

from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import Organisation, OrgType

COUNTRY_MAP = {
    "united kingdom": "GB",
    "uk": "GB",
    "england": "GB",
    "france": "FR",
    "germany": "DE",
    "spain": "ES",
    "italy": "IT",
    "netherlands": "NL",
    "belgium": "BE",
    "austria": "AT",
    "switzerland": "CH",
    "sweden": "SE",
    "denmark": "DK",
    "norway": "NO",
    "canada": "CA",
    "united states": "US",
    "usa": "US",
    "australia": "AU",
}


def slugify(value: str) -> str:
    s = value.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")[:180] or "school"


def country_code(raw: str | None) -> str | None:
    if not raw:
        return None
    key = str(raw).strip().lower()
    if len(key) == 2:
        return key.upper()
    return COUNTRY_MAP.get(key)


def subjects_from_row(row: dict) -> str:
    bits = []
    for key, label in (("Arabic", "Arabic"), ("Quran", "Quran"), ("Islamic Studies", "Islamic Studies")):
        val = str(row.get(key) or "").lower()
        if val.startswith("yes"):
            bits.append(label)
    return ", ".join(bits)


async def import_file(path: Path) -> int:
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    rows = list(ws.iter_rows(values_only=True))
    if not rows:
        return 0
    headers = [str(h).strip() if h is not None else "" for h in rows[0]]
    created = 0
    async with AsyncSessionLocal() as db:
        for raw in rows[1:]:
            if not raw or raw[0] is None:
                continue
            data = {headers[i]: raw[i] for i in range(min(len(headers), len(raw)))}
            name = str(data.get("Name") or "").strip()
            if not name:
                continue
            base_slug = slugify(name)
            slug = base_slug
            n = 2
            while True:
                exists = (
                    await db.execute(select(Organisation.id).where(Organisation.slug == slug))
                ).scalar_one_or_none()
                if exists is None:
                    break
                slug = f"{base_slug}-{n}"
                n += 1

            notes = data.get("Notes")
            address = data.get("Address")
            subjects = subjects_from_row(data)
            desc_parts = [p for p in [subjects, str(notes) if notes else None] if p]
            org = Organisation(
                name=name,
                slug=slug,
                org_type=OrgType.school,
                city=str(data.get("City") or "").strip() or None,
                country_code=country_code(data.get("Country")),
                address=str(address).strip() if address else None,
                description=" · ".join(desc_parts) if desc_parts else None,
                is_listed=True,
                is_verified=False,
                is_claimed=False,
            )
            db.add(org)
            created += 1
        await db.commit()
    return created


async def main(paths: list[Path]) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    total = 0
    for path in paths:
        if not path.exists():
            print(f"SKIP missing: {path}")
            continue
        n = await import_file(path)
        print(f"Imported {n} from {path.name}")
        total += n
    print(f"Done. Total inserted this run: {total}")


if __name__ == "__main__":
    default_dir = Path(r"C:\Users\qusay\Downloads\مدرستي")
    files = list(default_dir.glob("Madrasti_*Weekend*Schools*.xlsx"))
    if len(sys.argv) > 1:
        files = [Path(a) for a in sys.argv[1:]]
    # Prefer smaller batches first if present, then larger — still import all
    files = sorted(files, key=lambda p: p.stat().st_size)
    asyncio.run(main(files))
