"""Draw Arabic letters as tracing dots (worksheet write/trace practice)."""

from __future__ import annotations

from functools import lru_cache

import pymupdf
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

from app.services.pdf_branding.fonts_util import arabic_bold, arabic_regular


class _FlattenPen(BasePen):
    def __init__(self, glyph_set, steps: int = 8) -> None:
        super().__init__(glyph_set)
        self.steps = steps
        self.contours: list[list[tuple[float, float]]] = []
        self._cur: list[tuple[float, float]] = []

    def _moveTo(self, p) -> None:  # noqa: N802
        self._flush()
        self._cur = [(float(p[0]), float(p[1]))]

    def _lineTo(self, p) -> None:  # noqa: N802
        self._cur.append((float(p[0]), float(p[1])))

    def _qCurveToOne(self, p1, p2) -> None:  # noqa: N802
        p0 = self._cur[-1]
        for i in range(1, self.steps + 1):
            t = i / self.steps
            mt = 1 - t
            x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0]
            y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1]
            self._cur.append((x, y))

    def _curveToOne(self, p1, p2, p3) -> None:  # noqa: N802
        p0 = self._cur[-1]
        for i in range(1, self.steps + 1):
            t = i / self.steps
            mt = 1 - t
            x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
            y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
            self._cur.append((x, y))

    def _closePath(self) -> None:  # noqa: N802
        if self._cur and self._cur[0] != self._cur[-1]:
            self._cur.append(self._cur[0])
        self._flush()

    def _endPath(self) -> None:  # noqa: N802
        self._flush()

    def _flush(self) -> None:
        if len(self._cur) >= 2:
            self.contours.append(self._cur)
        self._cur = []


@lru_cache(maxsize=1)
def _font() -> tuple[TTFont, dict, object, int]:
    path = arabic_bold() or arabic_regular()
    if not path:
        raise FileNotFoundError("Playpen Sans Arabic font is missing")
    font = TTFont(path)
    return font, font.getBestCmap(), font.getGlyphSet(), int(font["head"].unitsPerEm)


def _contours_for(letter: str) -> list[list[tuple[float, float]]]:
    _font_obj, cmap, glyphs, _upem = _font()
    name = cmap.get(ord(letter[0])) if letter else None
    if not name:
        return []
    pen = _FlattenPen(glyphs)
    glyphs[name].draw(pen)
    return pen.contours


def draw_dotted_letter(
    page: pymupdf.Page,
    cx: float,
    cy: float,
    letter: str,
    *,
    size: float = 28.0,
    color: tuple[float, float, float] = (0.55, 0.68, 0.72),
    radius: float = 0.95,
    spacing: float = 2.7,
) -> None:
    """Place tracing dots along the Playpen outline of one Arabic letter."""
    contours = _contours_for(letter)
    if not contours:
        return
    _font_obj, _cmap, glyphs, upem = _font()
    name = _font()[1].get(ord(letter[0]))
    width = float(glyphs[name].width) if name else upem * 0.6
    scale = size / upem
    # Font y grows up; PDF y grows down. Center the glyph on (cx, cy).
    xs = [p[0] for c in contours for p in c]
    ys = [p[1] for c in contours for p in c]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    mid_x = (min_x + max_x) / 2
    mid_y = (min_y + max_y) / 2
    _ = width

    shape = page.new_shape()
    for contour in contours:
        dist = 0.0
        prev = contour[0]
        _dot(shape, cx, cy, prev, mid_x, mid_y, scale, color, radius)
        for pt in contour[1:]:
            dx = pt[0] - prev[0]
            dy = pt[1] - prev[1]
            seg = (dx * dx + dy * dy) ** 0.5
            if seg <= 0:
                prev = pt
                continue
            dist += seg
            while dist >= spacing / scale:
                over = dist - spacing / scale
                t = 1 - (over / seg if seg else 0)
                t = max(0.0, min(1.0, t))
                ix = prev[0] + dx * t
                iy = prev[1] + dy * t
                _dot(shape, cx, cy, (ix, iy), mid_x, mid_y, scale, color, radius)
                dist = over
                # remaining of this segment handled by continuing; reset prev to interp
                prev = (ix, iy)
                dx = pt[0] - prev[0]
                dy = pt[1] - prev[1]
                seg = (dx * dx + dy * dy) ** 0.5
            prev = pt
    shape.commit()


def _dot(
    shape: pymupdf.Shape,
    cx: float,
    cy: float,
    pt: tuple[float, float],
    mid_x: float,
    mid_y: float,
    scale: float,
    color: tuple[float, float, float],
    radius: float,
) -> None:
    x = cx + (pt[0] - mid_x) * scale
    y = cy - (pt[1] - mid_y) * scale
    shape.draw_circle(pymupdf.Point(x, y), radius)
    shape.finish(color=color, fill=color, width=0)
