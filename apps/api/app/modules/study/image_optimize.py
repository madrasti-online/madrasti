"""Educational image size guidelines + upload optimization (small file, good quality)."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Literal

Role = Literal["cover", "page", "vocab", "diagram", "thumb", "icon", "avatar", "photo"]

# Recommended max dimensions (px) for web/mobile educational assets
IMAGE_SIZE_GUIDE: dict[str, dict[str, int | str]] = {
    "cover": {
        "max_width": 1280,
        "max_height": 720,
        "aspect": "16:9 preferred",
        "note": "غلاف الدرس في المكتبة والمشغّل",
    },
    "page": {
        "max_width": 1024,
        "max_height": 1024,
        "aspect": "1:1 or 4:3",
        "note": "صورة صفحة الشرح / القصة",
    },
    "vocab": {
        "max_width": 768,
        "max_height": 768,
        "aspect": "1:1",
        "note": "بطاقة مفردات",
    },
    "diagram": {
        "max_width": 1280,
        "max_height": 960,
        "aspect": "4:3",
        "note": "مخطط تعليمي / إعراب",
    },
    "thumb": {
        "max_width": 320,
        "max_height": 320,
        "aspect": "1:1",
        "note": "مصغّر للمكتبة",
    },
    "icon": {
        "max_width": 256,
        "max_height": 256,
        "aspect": "1:1",
        "note": "أيقونة تعليمية",
    },
    "avatar": {
        "max_width": 512,
        "max_height": 512,
        "aspect": "1:1",
        "note": "صورة الملف الشخصي",
    },
    "photo": {
        "max_width": 1600,
        "max_height": 1600,
        "aspect": "any",
        "note": "صورة عامة (خلفيات / توثيق)",
    },
}

JPEG_QUALITY = 82
WEBP_QUALITY = 80

# Incoming phone camera / gallery files can be large; API shrinks them.
MAX_INCOMING_IMAGE_BYTES = 25 * 1024 * 1024


@dataclass
class OptimizedImage:
    data: bytes
    mime_type: str
    ext: str
    width: int
    height: int
    original_bytes: int
    optimized_bytes: int


def _register_heif_opener() -> None:
    """Best-effort HEIC/HEIF support (iPhone gallery). Optional dependency."""
    try:
        from pillow_heif import register_heif_opener  # type: ignore

        register_heif_opener()
    except Exception:
        pass


def sniff_image_ext(data: bytes) -> str | None:
    """Guess extension from magic bytes when the client sends a wrong/missing suffix."""
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand in (b"heic", b"heif", b"mif1", b"msf1", b"heix"):
            return ".heic"
    if data[:2] == b"BM":
        return ".bmp"
    if data[:4] in (b"II*\x00", b"MM\x00*"):
        return ".tiff"
    return None


def looks_like_image(data: bytes, *, filename: str | None = None, mime: str | None = None) -> bool:
    if sniff_image_ext(data):
        return True
    m = (mime or "").lower()
    if m.startswith("image/") and m != "image/svg+xml":
        return True
    ext = (filename or "").rsplit(".", 1)
    if len(ext) == 2 and ext[1].lower() in {
        "jpg",
        "jpeg",
        "png",
        "webp",
        "gif",
        "heic",
        "heif",
        "bmp",
        "tif",
        "tiff",
    }:
        return True
    return False


def optimize_image_bytes(
    data: bytes,
    *,
    role: Role = "page",
    prefer_webp: bool = True,
    source_mime: str | None = None,
) -> OptimizedImage:
    """Resize + compress raster images. SVG/passthrough left unchanged."""
    original = len(data)
    mime = (source_mime or "").lower()
    if mime == "image/svg+xml" or data.lstrip().startswith(b"<svg") or data.lstrip().startswith(b"<?xml"):
        return OptimizedImage(
            data=data,
            mime_type="image/svg+xml",
            ext=".svg",
            width=0,
            height=0,
            original_bytes=original,
            optimized_bytes=original,
        )

    try:
        from PIL import Image, ImageOps
    except ImportError as e:
        raise RuntimeError("Pillow is required for image optimization") from e

    _register_heif_opener()
    img = Image.open(io.BytesIO(data))
    img.load()
    # Honor camera orientation from EXIF so avatars are not sideways.
    try:
        img = ImageOps.exif_transpose(img)
    except Exception:
        pass
    guide = IMAGE_SIZE_GUIDE.get(role) or IMAGE_SIZE_GUIDE["page"]
    max_w = int(guide["max_width"])
    max_h = int(guide["max_height"])

    # Convert mode for web
    has_alpha = "A" in img.getbands()
    if img.mode not in ("RGB", "RGBA"):
        img = img.convert("RGBA" if has_alpha else "RGB")

    w, h = img.size
    scale = min(1.0, max_w / max(w, 1), max_h / max(h, 1))
    if scale < 1.0:
        nw = max(1, int(w * scale))
        nh = max(1, int(h * scale))
        img = img.resize((nw, nh), Image.Resampling.LANCZOS)
        w, h = img.size

    out = io.BytesIO()
    if prefer_webp:
        save_img = img
        if not has_alpha and save_img.mode == "RGBA":
            save_img = save_img.convert("RGB")
        save_img.save(out, format="WEBP", quality=WEBP_QUALITY, method=4)
        return OptimizedImage(
            data=out.getvalue(),
            mime_type="image/webp",
            ext=".webp",
            width=w,
            height=h,
            original_bytes=original,
            optimized_bytes=out.tell() if False else len(out.getvalue()),
        )

    if has_alpha:
        img.save(out, format="PNG", optimize=True)
        return OptimizedImage(
            data=out.getvalue(),
            mime_type="image/png",
            ext=".png",
            width=w,
            height=h,
            original_bytes=original,
            optimized_bytes=len(out.getvalue()),
        )

    rgb = img.convert("RGB")
    rgb.save(out, format="JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    return OptimizedImage(
        data=out.getvalue(),
        mime_type="image/jpeg",
        ext=".jpg",
        width=w,
        height=h,
        original_bytes=original,
        optimized_bytes=len(out.getvalue()),
    )


def ingest_user_image(
    data: bytes,
    *,
    role: Role = "photo",
    source_mime: str | None = None,
) -> OptimizedImage:
    """Accept any decodable phone image and return a small JPEG (no WebP).

    Used by profile / tutor / staff uploads so mobile can send HEIC, huge
    camera JPEGs, etc. and still get a compact compatible file stored.
    """
    return optimize_image_bytes(
        data,
        role=role,
        prefer_webp=False,
        source_mime=source_mime,
    )
