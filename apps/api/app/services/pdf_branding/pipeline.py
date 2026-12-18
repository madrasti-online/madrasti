"""Batch worksheet rebuild pipeline — content recreated in Madrasti template."""

from __future__ import annotations

import asyncio
import logging
import zipfile
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import pymupdf

from app.services.pdf_branding.assets import ensure_job_dirs, list_source_pdfs, resolve_logo
from app.services.pdf_branding.config import BrandingConfig, default_frame_path
from app.services.pdf_branding.deepseek_copy import build_worksheet_content
from app.services.pdf_branding.extract_content import extract_page_content
from app.services.pdf_branding.rebuild import rebuild_worksheet_pdf
from app.services.pdf_branding.redact import save_compressed
from app.services.pdf_branding.split_name import sanitize_filename, title_from_text, unique_name

log = logging.getLogger("pdf_branding.pipeline")

ProgressCb = Callable[[dict[str, Any]], None]


@dataclass
class PageResult:
    source_file: str
    page_index: int
    title: str
    filename: str
    path: str
    dry_run: bool = False


async def process_job_dir(
    job_dir: Path | str,
    cfg: BrandingConfig,
    *,
    dry_run: bool = False,
    progress: ProgressCb | None = None,
) -> dict[str, Any]:
    job_dir = Path(job_dir)
    paths = ensure_job_dirs(job_dir)
    cfg.logo_path = resolve_logo(job_dir, cfg)
    if cfg.frame_path is None:
        cfg.frame_path = default_frame_path()
    cfg.source_top_crop_pt = float(cfg.header_height_pt or cfg.source_top_crop_pt)
    cfg.source_bottom_crop_pt = float(cfg.footer_height_pt or cfg.source_bottom_crop_pt)
    sources = list_source_pdfs(job_dir)
    if not sources:
        raise FileNotFoundError("No source PDFs found in job directory")

    out_root = paths["preview"] if dry_run else paths["output"]
    for old in out_root.glob("*"):
        if old.is_file():
            old.unlink()

    used_names: set[str] = set()
    results: list[PageResult] = []
    page_budget = cfg.dry_run_pages if dry_run else None

    page_counts: list[tuple[Path, int]] = []
    total_pages = 0
    for pdf in sources:
        with pymupdf.open(pdf) as doc:
            n = doc.page_count
        page_counts.append((pdf, n))
        total_pages += n

    to_process = min(total_pages, page_budget) if page_budget is not None else total_pages
    done = 0
    copy_cache: dict[str, dict[str, Any]] = {}

    for pdf, _page_count in page_counts:
        if page_budget is not None and done >= page_budget:
            break
        file_results = await process_pdf_file(
            pdf,
            out_root,
            cfg,
            used_names=used_names,
            max_pages=(page_budget - done) if page_budget is not None else None,
            copy_cache=copy_cache,
            progress=lambda info: _emit(
                progress,
                {
                    **info,
                    "files_total": len(sources),
                    "pages_total_estimate": to_process,
                    "pages_done": done + info.get("page_index", 0) + 1,
                },
            ),
        )
        results.extend(file_results)
        done += len(file_results)

    zip_path = out_root / ("preview.zip" if dry_run else "worksheets.zip")
    _zip_outputs(out_root, zip_path, [Path(r.path) for r in results])

    _emit(
        progress,
        {
            "phase": "completed",
            "pages_done": done,
            "pages_total_estimate": to_process,
            "files_total": len(sources),
            "outputs": len(results),
        },
    )

    return {
        "dry_run": dry_run,
        "source_files": [p.name for p in sources],
        "pages_processed": done,
        "outputs": [asdict(r) for r in results],
        "zip_path": str(zip_path) if zip_path.is_file() else None,
        "output_dir": str(out_root),
        "config": {
            "header_height_pt": cfg.header_height_pt,
            "footer_height_pt": cfg.footer_height_pt,
            "use_deepseek": cfg.use_deepseek,
            "split_pages": cfg.split_pages,
            "rebuild_content": cfg.rebuild_content,
            "show_stars": cfg.show_stars,
        },
    }


async def process_pdf_file(
    pdf_path: Path | str,
    out_dir: Path | str,
    cfg: BrandingConfig,
    *,
    used_names: set[str] | None = None,
    max_pages: int | None = None,
    copy_cache: dict[str, dict[str, Any]] | None = None,
    progress: ProgressCb | None = None,
) -> list[PageResult]:
    pdf_path = Path(pdf_path)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    used = used_names if used_names is not None else set()
    cache = copy_cache if copy_cache is not None else {}
    results: list[PageResult] = []

    src = pymupdf.open(pdf_path)
    try:
        n = src.page_count
        limit = n if max_pages is None else min(n, max_pages)
        pages_out: list[tuple[str, pymupdf.Document]] = []

        for i in range(limit):
            meta = await _rebuild_page(src, i, cfg, cache=cache, source_name=pdf_path.name)
            pages_out.append((meta["title"], meta["doc"]))
            _emit(progress, {"phase": "page", "source": pdf_path.name, "page_index": i, "title": meta["title"]})

        if not cfg.split_pages and pages_out:
            merged = pymupdf.open()
            for _title, doc in pages_out:
                merged.insert_pdf(doc)
                doc.close()
            base = sanitize_filename(pages_out[0][0], fallback=pdf_path.stem)
            fname = unique_name(base, used)
            out_path = out_dir / fname
            save_compressed(merged, out_path)
            merged.close()
            results.append(
                PageResult(
                    source_file=pdf_path.name,
                    page_index=0,
                    title=pages_out[0][0],
                    filename=fname,
                    path=str(out_path),
                )
            )
            return results

        for i, (title, doc) in enumerate(pages_out):
            base = sanitize_filename(title, fallback=f"{pdf_path.stem}-p{i + 1:03d}")
            fname = unique_name(base, used)
            out_path = out_dir / fname
            save_compressed(doc, out_path)
            doc.close()
            results.append(
                PageResult(
                    source_file=pdf_path.name,
                    page_index=i,
                    title=title,
                    filename=fname,
                    path=str(out_path),
                )
            )
    finally:
        src.close()
    return results


async def _rebuild_page(
    src: pymupdf.Document,
    page_index: int,
    cfg: BrandingConfig,
    *,
    cache: dict[str, dict[str, Any]],
    source_name: str,
) -> dict[str, Any]:
    page = src[page_index]
    extracted = extract_page_content(page, cfg, source_name=source_name)
    stem = Path(source_name).stem.replace("_", " ").replace("-", " ").strip()
    fallback = stem or f"worksheet {page_index + 1}"
    title_hint = title_from_text(extracted.get("raw_text") or "", fallback=fallback)

    cache_key = f"{source_name}:{page_index}:{(extracted.get('raw_text') or title_hint)[:400]}"
    if cache_key in cache:
        content = cache[cache_key]
    else:
        raw_text = extracted.get("raw_text") or ""
        if not raw_text.strip():
            raw_text = f"filename: {source_name}"
        content = await build_worksheet_content(
            title_hint=title_hint,
            raw_text=raw_text,
            letters=list(extracted.get("letters") or []),
            use_deepseek=cfg.use_deepseek,
            cfg=cfg,
            source_name=source_name,
        )
        cache[cache_key] = content
        await asyncio.sleep(0)

    doc = rebuild_worksheet_pdf(cfg, content)
    title = str(content.get("title_ar") or content.get("title_en") or title_hint)
    return {"title": title, "title_en": content.get("title_en") or "", "doc": doc}


def _zip_outputs(out_dir: Path, zip_path: Path, files: list[Path]) -> None:
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for f in files:
            if f.is_file() and f.suffix.lower() == ".pdf":
                zf.write(f, arcname=f.name)


def _emit(cb: ProgressCb | None, payload: dict[str, Any]) -> None:
    if cb:
        try:
            cb(payload)
        except Exception:  # noqa: BLE001
            log.debug("progress callback failed", exc_info=True)
