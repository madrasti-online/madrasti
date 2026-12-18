"""Defaults for worksheet chrome bands and Madrasti brand tokens."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class BrandingConfig:
    # Source crop: only strip old logo strip + footer; keep all exercise data
    source_top_crop_pt: float = 72.0
    source_bottom_crop_pt: float = 48.0
    source_side_crop_pt: float = 18.0
    # Compact hero → more room for lesson body
    frame_content_top_pt: float = 96.0
    frame_content_bottom_pt: float = 48.0
    frame_content_side_pt: float = 22.0
    # Hero header band (logo left + info right)
    hero_top_pt: float = 18.0
    hero_height_pt: float = 118.0
    brand_primary: str = "#157987"
    brand_dark: str = "#0b6874"
    brand_soft: str = "#e7f4f6"
    brand_orange: str = "#f2af48"
    ink: str = "#111111"
    muted: str = "#4b5563"
    site_url: str = "madrasti.online"
    brand_name_ar: str = "مدرستي"
    brand_name_en: str = "Madrasti"
    worksheet_badge_ar: str = "ورقة عمل"
    worksheet_badge_en: str = "WORKSHEET"
    student_name_label: str = "الاسم :"
    ocr_lang: str = "ara+eng"
    dry_run_pages: int = 8
    use_deepseek: bool = False
    split_pages: bool = True
    show_stars: bool = True
    show_star_dots: bool = False
    use_frame_template: bool = True
    # Rebuild content into template (never stamp old page/logo)
    rebuild_content: bool = True
    logo_path: Path | None = None
    frame_path: Path | None = None
    # Legacy aliases used by older admin form fields
    header_height_pt: float = 72.0
    footer_height_pt: float = 48.0
    title_band_top_pt: float = 20.0
    title_band_height_pt: float = 64.0
    border_margin_pt: float = 14.0
    border_width_pt: float = 1.6
    extra: dict = field(default_factory=dict)


DEFAULT_CONFIG = BrandingConfig()

TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"

_REPO_LOGO_CANDIDATES = [
    Path(__file__).resolve().parents[5] / "apps" / "hub" / "public" / "madrasti-logo.png",
    Path(__file__).resolve().parents[4] / "hub" / "public" / "madrasti-logo.png",
]


def default_logo_path() -> Path | None:
    for p in _REPO_LOGO_CANDIDATES:
        if p.is_file():
            return p
    bundled = TEMPLATES_DIR / "madrasti-logo.png"
    return bundled if bundled.is_file() else None


def default_frame_path() -> Path | None:
    frame = TEMPLATES_DIR / "worksheet_frame.pdf"
    return frame if frame.is_file() else None
