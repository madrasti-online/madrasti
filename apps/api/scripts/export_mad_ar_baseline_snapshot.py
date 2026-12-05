#!/usr/bin/env python3
"""Export versioned MAD-AR reference snapshot (read-only; does not modify lessons).

Prefer a local JSON export if provided; otherwise instruct operators to supply
production dump path. Never regenerates content.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path


def lesson_fingerprint(L: dict) -> str:
    content = L.get("content") if isinstance(L.get("content"), dict) else {}
    pages = content.get("pages") or []
    acts = [
        {"id": a.get("id"), "type": a.get("activity_type"), "title": a.get("title")}
        for a in (L.get("activities") or [])
    ]
    blob = json.dumps(
        {
            "id": L.get("id"),
            "external_id": L.get("external_id"),
            "title": L.get("title"),
            "status": L.get("status"),
            "linguistic_approved": L.get("linguistic_approved"),
            "educational_approved": L.get("educational_approved"),
            "pages": pages,
            "flow": content.get("flow"),
            "activities": acts,
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--source",
        type=Path,
        default=Path(r"C:\Madrasti\content\exports\madrasti_lessons_repaired.json"),
        help="Existing lessons JSON (not modified)",
    )
    ap.add_argument(
        "--out-dir",
        type=Path,
        default=Path(r"C:\Madrasti\content\baselines\mad-ar-reference-2026-12-04"),
    )
    args = ap.parse_args()

    raw = json.loads(args.source.read_text(encoding="utf-8"))
    lessons = raw["lessons"] if isinstance(raw, dict) else raw
    mad = [
        L
        for L in lessons
        if str(L.get("external_id") or "").startswith("MAD-AR-")
    ]
    mad.sort(key=lambda L: str(L.get("external_id") or ""))

    args.out_dir.mkdir(parents=True, exist_ok=True)
    out_lessons = args.out_dir / "mad_ar_lessons_snapshot.json"
    fingerprints = {
        str(L.get("external_id")): {
            "lesson_id": L.get("id"),
            "title": L.get("title"),
            "status": L.get("status"),
            "sha256": lesson_fingerprint(L),
            "page_count": len((L.get("content") or {}).get("pages") or []),
            "activity_ids": [a.get("id") for a in (L.get("activities") or [])],
        }
        for L in mad
    }
    payload = {
        "baseline_id": "mad-ar-reference-2026-12-04",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source_file": str(args.source),
        "note": "Read-only reference snapshot. Do not regenerate or rewrite these lessons.",
        "lesson_count": len(mad),
        "canonical_pages_source": "content.pages",
        "lessons": mad,
    }
    out_lessons.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    (args.out_dir / "fingerprints.json").write_text(
        json.dumps(fingerprints, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    manifest = {
        "baseline_id": payload["baseline_id"],
        "created_at": payload["created_at"],
        "lesson_count": len(mad),
        "external_ids": [L.get("external_id") for L in mad],
        "snapshot_file": str(out_lessons.name),
        "fingerprints_file": "fingerprints.json",
        "rules": [
            "Do not regenerate these lessons",
            "Do not change IDs, templates, media, or approval statuses in-place for cleanup",
            "Compare future exports against fingerprints.json",
        ],
    }
    (args.out_dir / "MANIFEST.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        json.dumps(
            {
                "ok": True,
                "out_dir": str(args.out_dir),
                "lesson_count": len(mad),
                "first": mad[0].get("external_id") if mad else None,
                "last": mad[-1].get("external_id") if mad else None,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
