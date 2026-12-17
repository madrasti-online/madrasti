"""Defaults for worksheet chrome bands and Madrasti brand tokens."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class BrandingConfig:
    header_height_pt: float = 155.0
    footer_height_pt: float = 52.0
    border_margin_pt: float = 14.0
    border_width_pt: float = 1.6
    brand_primary: str = "#157987"
    brand_dark: str = "#0b6874"
    brand_soft: str = "#e7f4f6"
    ink: str = "#1f2937"
    muted: str = "#6b7280"
    site_url: str = "madrasti.online"
    brand_name_ar: str = "مدرستي"
    brand_name_en: str = "Madrasti"
    worksheet_badge_ar: str = "ورقة عمل"
    worksheet_badge_en: str = "WORKSHEET"
    ocr_lang: str = "ara+eng"
    dry_run_pages: int = 8
    use_deepseek: bool = False
    split_pages: bool = True
    show_stars: bool = True
    show_star_dots: bool = True
    logo_path: Path | None = None
    # Extra relative paths resolved later
    extra: dict = field(default_factory=dict)


DEFAULT_CONFIG = BrandingConfig()

# Bundled templates live next to this package
TEMPLATES_DIR = Path(__file__).resolve().parent / "templates"

# Prefer hub public logo when running from monorepo checkout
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
