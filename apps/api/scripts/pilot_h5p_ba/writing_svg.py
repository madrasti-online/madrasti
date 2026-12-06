"""Animated stroke illustration for writing the Arabic letter ب (BA).

Accuracy approach (no hand-drawn lookalike):
  * the visible letter is the real glyph outline of Noto Naskh Arabic (OFL) -> exact letterform;
  * the animation reveals that outline with a mask whose centre-line follows the pen path
    (right -> left, the Arabic writing direction); the dot (second stroke) is drawn afterwards.

The centre-line (PEN_PATH) is expressed in font units (y up) and is verified against the
rasterised glyph by ``verify_writing.py`` (all samples must be inside the glyph, start on the
right, end on the left).
"""
from __future__ import annotations

import re
from pathlib import Path

FONT_FILE = "NotoNaskhArabicwght.ttf"
FONT_URL = (
    "https://github.com/google/fonts/raw/main/ofl/notonaskharabic/NotoNaskhArabic%5Bwght%5D.ttf"
)

# Pen centre-line for the body stroke, font units (y up). Order = writing order.
PEN_POINTS: list[tuple[float, float]] = [
    # right arm: mid-points of the horizontal runs of the glyph body
    (679, 398),
    (670, 380),
    (662, 340),
    (667, 300),
    (680, 250),
    (691, 200),
    (695, 165),
    (693, 145),
    (682, 131),
    (660, 117),
    # bottom sweep (right -> left): mid-points of the vertical runs of the body
    (630, 94),
    (600, 82),
    (560, 69),
    (500, 55),
    (430, 44),
    (360, 38.5),
    (314, 38.5),
    (260, 42),
    (208, 52.5),
    (165, 70),
    (140, 89),
    # left tooth, rising
    (120, 120),
    (105, 160),
    (98, 210),
    (96, 272),
]

CANVAS_W = 900
CANVAS_H = 700
SCALE = 0.86
# glyph bounds (font units) for Noto Naskh ب
GLYPH_X0, GLYPH_X1 = 70, 723
GLYPH_Y0, GLYPH_Y1 = -206, 408

BODY_COLOR = "#E8590C"
DOT_COLOR = "#1971C2"
GUIDE_COLOR = "#CBD5E1"

CYCLE = 10.0  # seconds
T_START = 1.0
T_BODY_END = 5.2
T_DOT_END = 6.2
T_FADE = 9.2


def _split_contours(d: str) -> list[str]:
    parts = re.split(r"(?=M)", d.strip())
    return [p.strip() for p in parts if p.strip()]


def load_glyph_contours(font_path: Path) -> list[str]:
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.ttLib import TTFont

    font = TTFont(str(font_path))
    gn = font.getBestCmap()[0x0628]
    gs = font.getGlyphSet()
    pen = SVGPathPen(gs)
    gs[gn].draw(pen)
    return _split_contours(pen.getCommands())


def _tx(x: float, y: float) -> tuple[float, float]:
    """font units (y up) -> canvas px (y down)."""
    ox = (CANVAS_W - (GLYPH_X1 - GLYPH_X0) * SCALE) / 2 - GLYPH_X0 * SCALE
    oy = (CANVAS_H - (GLYPH_Y1 - GLYPH_Y0) * SCALE) / 2 + GLYPH_Y1 * SCALE
    return ox + x * SCALE, oy - y * SCALE


def pen_path_d(points: list[tuple[float, float]] | None = None) -> str:
    """Smooth canvas-space path through PEN_POINTS (Catmull-Rom -> cubic Bezier)."""
    pts = [_tx(*p) for p in (points or PEN_POINTS)]
    d = [f"M{pts[0][0]:.1f} {pts[0][1]:.1f}"]
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i > 0 else pts[i]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else pts[i + 1]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d.append(f"C{c1[0]:.1f} {c1[1]:.1f} {c2[0]:.1f} {c2[1]:.1f} {p2[0]:.1f} {p2[1]:.1f}")
    return " ".join(d)


def _t(sec: float) -> str:
    return f"{sec / CYCLE:.4f}"


def build_svg(font_path: Path) -> str:
    contours = load_glyph_contours(font_path)
    if len(contours) != 2:
        raise RuntimeError(f"expected 2 contours (body + dot), got {len(contours)}")
    # body = contour with the highest top, dot = the lower one
    def top(c: str) -> float:
        nums = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", c)]
        ys = nums[1::2]
        return max(ys) if ys else 0

    contours.sort(key=top, reverse=True)
    body_d, dot_d = contours
    ox = (CANVAS_W - (GLYPH_X1 - GLYPH_X0) * SCALE) / 2 - GLYPH_X0 * SCALE
    oy = (CANVAS_H - (GLYPH_Y1 - GLYPH_Y0) * SCALE) / 2 + GLYPH_Y1 * SCALE
    glyph_tf = f"translate({ox:.2f} {oy:.2f}) scale({SCALE} {-SCALE})"
    pen = pen_path_d()
    start = _tx(*PEN_POINTS[0])
    end = _tx(*PEN_POINTS[-1])
    dot_cx, dot_cy = _tx(370, -135)  # visual centre of the dot contour

    k_body_start, k_body_end = _t(T_START), _t(T_BODY_END)
    k_dot_end, k_fade = _t(T_DOT_END), _t(T_FADE)

    # chevrons showing the writing direction (pointing left) just under the baseline
    ch_y = _tx(0, -250)[1] + 4
    chevrons = "".join(
        f'<path d="M{x} {ch_y - 16} l-18 16 l18 16" fill="none" stroke="#94A3B8" '
        f'stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="{o}"/>'
        for x, o in ((640, 0.35), (560, 0.55), (480, 0.75))
    )

    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {CANVAS_W} {CANVAS_H}" width="{CANVAS_W}" height="{CANVAS_H}" role="img" aria-label="writing the letter ba">
  <defs>
    <mask id="reveal" maskUnits="userSpaceOnUse" x="0" y="0" width="{CANVAS_W}" height="{CANVAS_H}">
      <path d="{pen}" pathLength="1" fill="none" stroke="#fff" stroke-width="120" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1 1" stroke-dashoffset="1">
        <animate attributeName="stroke-dashoffset" dur="{CYCLE}s" repeatCount="indefinite" calcMode="linear"
          keyTimes="0;{k_body_start};{k_body_end};{k_fade};1" values="1;1;0;0;1"/>
      </path>
    </mask>
  </defs>
  <rect width="{CANVAS_W}" height="{CANVAS_H}" rx="36" fill="#FFF8E7"/>
  <rect x="14" y="14" width="{CANVAS_W - 28}" height="{CANVAS_H - 28}" rx="28" fill="none" stroke="#FFD43B" stroke-width="6" stroke-dasharray="4 16" stroke-linecap="round"/>
  <!-- writing lines -->
  <line x1="60" y1="{_tx(0, 0)[1]:.1f}" x2="{CANVAS_W - 60}" y2="{_tx(0, 0)[1]:.1f}" stroke="#F1D9A8" stroke-width="3"/>
  {chevrons}
  <!-- faint guide letter -->
  <g transform="{glyph_tf}" fill="{GUIDE_COLOR}" opacity="0.55"><path d="{body_d}"/><path d="{dot_d}"/></g>
  <!-- body stroke revealed by the pen mask -->
  <g mask="url(#reveal)">
    <g transform="{glyph_tf}" fill="{BODY_COLOR}"><path d="{body_d}"/></g>
  </g>
  <!-- dot (second stroke) -->
  <g transform="translate({dot_cx:.1f} {dot_cy:.1f})">
    <g>
      <animateTransform attributeName="transform" type="scale" dur="{CYCLE}s" repeatCount="indefinite" calcMode="spline"
        keyTimes="0;{k_body_end};{_t(T_BODY_END + 0.5)};{k_dot_end};{k_fade};1"
        keySplines="0 0 1 1;.2 1 .4 1;0 0 1 1;0 0 1 1;0 0 1 1" values="0;0;1.15;1;1;0"/>
      <g transform="translate({-dot_cx:.1f} {-dot_cy:.1f})"><g transform="{glyph_tf}" fill="{DOT_COLOR}"><path d="{dot_d}"/></g></g>
    </g>
  </g>
  <!-- step 1 badge + pen -->
  <g>
    <animate attributeName="opacity" dur="{CYCLE}s" repeatCount="indefinite" keyTimes="0;{_t(T_START - 0.1)};{k_body_start};{k_fade};1" values="1;1;0;0;1"/>
    <circle cx="{start[0]:.1f}" cy="{start[1] - 54:.1f}" r="30" fill="#2F9E44"/>
    <text x="{start[0]:.1f}" y="{start[1] - 42:.1f}" text-anchor="middle" font-family="Tahoma, Arial, sans-serif" font-size="38" font-weight="700" fill="#fff">١</text>
    <path d="M{start[0]:.1f} {start[1] - 20:.1f} v-0" stroke="#2F9E44" stroke-width="6"/>
  </g>
  <circle r="20" fill="#2F9E44" stroke="#fff" stroke-width="5" opacity="0">
    <animate attributeName="opacity" dur="{CYCLE}s" repeatCount="indefinite" keyTimes="0;{_t(T_START - 0.01)};{k_body_start};{k_body_end};{_t(T_BODY_END + 0.05)};1" values="0;0;1;1;0;0"/>
    <animateMotion dur="{CYCLE}s" repeatCount="indefinite" path="{pen}" calcMode="linear"
      keyPoints="0;0;1;1" keyTimes="0;{k_body_start};{k_body_end};1"/>
  </circle>
  <!-- step 2 badge (dot) -->
  <g>
    <animate attributeName="opacity" dur="{CYCLE}s" repeatCount="indefinite" keyTimes="0;{_t(T_BODY_END - 0.6)};{_t(T_BODY_END - 0.5)};{k_body_end};{_t(T_BODY_END + 0.2)};{k_fade};1" values="0;0;1;1;0;0;0"/>
    <circle cx="{dot_cx + 110:.1f}" cy="{dot_cy:.1f}" r="30" fill="{DOT_COLOR}"/>
    <text x="{dot_cx + 110:.1f}" y="{dot_cy + 13:.1f}" text-anchor="middle" font-family="Tahoma, Arial, sans-serif" font-size="38" font-weight="700" fill="#fff">٢</text>
  </g>
</svg>
'''


def ensure_font(cache_dir: Path) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_dir / FONT_FILE
    if not path.is_file():
        import urllib.request

        urllib.request.urlretrieve(FONT_URL, path)  # noqa: S310 (fixed https URL)
    return path
