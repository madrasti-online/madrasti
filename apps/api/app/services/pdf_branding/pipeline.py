"""Batch worksheet rebrand pipeline."""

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
from app.services.pdf_branding.deepseek_copy import rewrite_copy
from app.services.pdf_branding.ocr import extract_page_title
from app.services.pdf_branding.overlays import apply_frame_with_body, stamp_chrome
from app.services.pdf_branding.redact import cover_chrome, save_compressed
from app.services.pdf_branding.split_name import sanitize_filename, title_from_text, unique_name

log = logging.getLogger("pdf_branding.pipeline")

ProgressCb = Callable[[dict[str, Any]], None]


@dataclass
class PageResult:
    source_file: str
    page_index: int  # 0-based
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
    """
    Process all PDFs under job_dir/source.
    Writes outputs to output/ (or preview/ when dry_run).
    """
    job_dir = Path(job_dir)
    paths = ensure_job_dirs(job_dir)
    cfg.logo_path = resolve_logo(job_dir, cfg)
    if cfg.frame_path is None:
        cfg.frame_path = default_frame_path()
    # Admin form still sends header/footer pt → source crop (logo/footer only)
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
    total_pages = 0
    page_budget = cfg.dry_run_pages if dry_run else None

    # Count pages for progress
    page_counts: list[tuple[Path, int]] = []
    for pdf in sources:
        with pymupdf.open(pdf) as doc:
            n = doc.page_count
        page_counts.append((pdf, n))
        total_pages += n

    to_process = min(total_pages, page_budget) if page_budget is not None else total_pages
    done = 0
    copy_cache: dict[str, dict[str, str]] | None = {}

    for pdf, page_count in page_counts:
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
    copy_cache: dict[str, dict[str, str]] | None = None,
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
        if not cfg.split_pages and limit > 0:
            # Single multi-page branded PDF
            out_doc = pymupdf.open()
            titles: list[str] = []
            for i in range(limit):
                page_res = await _brand_page_into_new_doc(
                    src, i, out_doc, cfg, cache=cache, source_name=pdf_path.name
                )
                titles.append(page_res["title"])
                _emit(progress, {"phase": "page", "source": pdf_path.name, "page_index": i, "title": page_res["title"]})
            base = sanitize_filename(titles[0] if titles else pdf_path.stem, fallback=pdf_path.stem)
            fname = unique_name(base, used)
            out_path = out_dir / fname
            save_compressed(out_doc, out_path)
            out_doc.close()
            results.append(
                PageResult(
                    source_file=pdf_path.name,
                    page_index=0,
                    title=titles[0] if titles else pdf_path.stem,
                    filename=fname,
                    path=str(out_path),
                )
            )
            return results

        for i in range(limit):
            out_doc = pymupdf.open()
            page_res = await _brand_page_into_new_doc(
                src, i, out_doc, cfg, cache=cache, source_name=pdf_path.name
            )
            title = page_res["title"]
            base = sanitize_filename(title, fallback=f"{pdf_path.stem}-p{i + 1:03d}")
            fname = unique_name(base, used)
            out_path = out_dir / fname
            save_compressed(out_doc, out_path)
            out_doc.close()
            results.append(
                PageResult(
                    source_file=pdf_path.name,
                    page_index=i,
                    title=title,
                    filename=fname,
                    path=str(out_path),
                )
            )
            _emit(progress, {"phase": "page", "source": pdf_path.name, "page_index": i, "title": title})
    finally:
        src.close()
    return results


async def _brand_page_into_new_doc(
    src: pymupdf.Document,
    page_index: int,
    out_doc: pymupdf.Document,
    cfg: BrandingConfig,
    *,
    cache: dict[str, dict[str, str]],
    source_name: str,
) -> dict[str, str]:
    page = src[page_index]
    raw_title = extract_page_title(page, cfg)
    stem = Path(source_name).stem.replace("_", " ").replace("-", " ").strip()
    fallback = stem if stem else f"worksheet {page_index + 1}"
    if page_index > 0 and not raw_title.strip():
        fallback = f"{stem} {page_index + 1}".strip()
    title = title_from_text(raw_title, fallback=fallback)

    # Capture text hints from logo/footer bands without wiping the body yet
    cfg.header_height_pt = cfg.source_top_crop_pt
    cfg.footer_height_pt = cfg.source_bottom_crop_pt
    from app.services.pdf_branding.ocr import extract_instruction_bands

    captured = extract_instruction_bands(page, cfg)

    cache_key = (captured.get("header") or "")[:200] + "|" + (captured.get("footer") or "")[:120]
    if cache_key in cache:
        copy = cache[cache_key]
    else:
        copy = await rewrite_copy(
            extracted=captured,
            title_hint=title,
            use_deepseek=cfg.use_deepseek,
            cfg=cfg,
        )
        cache[cache_key] = copy
        await asyncio.sleep(0)

    title_ar = copy.get("title_ar") or title
    title_en = copy.get("title_en") or ""
    if title and not title_ar:
        title_ar = title

    subject = (copy.get("instructions_en") or copy.get("instructions_ar") or title_en or "").strip()
    if subject == title_ar:
        subject = f"{cfg.worksheet_badge_ar} | {cfg.worksheet_badge_en}"

    use_frame = bool(cfg.use_frame_template and (cfg.frame_path or default_frame_path()))
    if use_frame:
        framed = apply_frame_with_body(
            src,
            page_index,
            cfg,
            title_ar=title_ar,
            title_en=title_en,
            subject=subject,
        )
        out_doc.insert_pdf(framed)
        framed.close()
    else:
        tmp = pymupdf.open()
        tmp.insert_pdf(src, from_page=page_index, to_page=page_index)
        cover_chrome(tmp[0], cfg)
        stamp_chrome(
            tmp[0],
            cfg,
            title_ar=title_ar,
            title_en=title_en,
            footer_ar=copy.get("footer_ar") or "",
            footer_en=copy.get("footer_en") or "",
            page_label=None,
            subject=subject,
        )
        out_doc.insert_pdf(tmp)
        tmp.close()

    return {"title": title_ar or title, "title_en": title_en}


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
