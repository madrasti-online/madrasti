"""CLI dry-run helper for the first N worksheet pages.

Usage:
  python -m app.services.pdf_branding.dry_run --pdf path/to/pack.pdf --pages 8 --out /tmp/ws-preview
"""

from __future__ import annotations

import argparse
import asyncio
import json
import shutil
from pathlib import Path

from app.services.pdf_branding.assets import ensure_job_dirs
from app.services.pdf_branding.config import BrandingConfig
from app.services.pdf_branding.pipeline import process_job_dir


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Dry-run worksheet PDF branding on the first N pages")
    p.add_argument("--pdf", action="append", required=True, help="Source PDF (repeatable)")
    p.add_argument("--out", required=True, help="Job/output directory")
    p.add_argument("--pages", type=int, default=8)
    p.add_argument("--header-pt", type=float, default=120.0)
    p.add_argument("--footer-pt", type=float, default=48.0)
    p.add_argument("--deepseek", action="store_true")
    p.add_argument("--no-split", action="store_true")
    p.add_argument("--logo", default=None)
    args = p.parse_args(argv)

    job_dir = Path(args.out)
    if job_dir.exists():
        shutil.rmtree(job_dir)
    paths = ensure_job_dirs(job_dir)
    for pdf in args.pdf:
        src = Path(pdf)
        if not src.is_file():
            raise SystemExit(f"Missing PDF: {src}")
        shutil.copy2(src, paths["source"] / src.name)
    if args.logo:
        logo = Path(args.logo)
        if logo.is_file():
            shutil.copy2(logo, job_dir / "logo.png")

    cfg = BrandingConfig(
        header_height_pt=args.header_pt,
        footer_height_pt=args.footer_pt,
        use_deepseek=bool(args.deepseek),
        split_pages=not args.no_split,
        dry_run_pages=max(1, args.pages),
    )

    def on_progress(info: dict) -> None:
        print(json.dumps(info, ensure_ascii=False))

    result = asyncio.run(process_job_dir(job_dir, cfg, dry_run=True, progress=on_progress))
    print(json.dumps({"ok": True, "result": result}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
