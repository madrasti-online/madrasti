"""Numerically verify the ب writing animation against the real glyph outline.

Checks (all must pass, exit code 1 otherwise):
  1. every point of the pen centre-line lies INSIDE the glyph body (exact outline hit-test);
  2. writing direction: starts on the RIGHT (top of the right arm), moves down, then travels
     right -> left along the bottom, ends on the LEFT (top of the left tooth);
  3. the pen mask (stroke radius used in the SVG) covers >= 99.5 % of the glyph body area
     (the mask only ever reveals the body outline itself, so nothing but the letter is shown);
  4. the dot lies below the body baseline region and inside the body's horizontal span;
  5. timeline ordering (start < body end < dot end < fade < cycle).

Run: python apps/api/scripts/pilot_h5p_ba/verify_writing.py
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import writing_svg as W  # noqa: E402

REPO = HERE.parents[3]
MASK_STROKE_PX = 120  # must match the stroke-width of the reveal mask in writing_svg.build_svg


def catmull_rom(points, per_seg: int = 40):
    out = []
    n = len(points)
    for i in range(n - 1):
        p0 = points[i - 1] if i > 0 else points[i]
        p1, p2 = points[i], points[i + 1]
        p3 = points[i + 2] if i + 2 < n else points[i + 1]
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        for k in range(per_seg):
            t = k / per_seg
            mt = 1 - t
            x = mt**3 * p1[0] + 3 * mt**2 * t * c1[0] + 3 * mt * t**2 * c2[0] + t**3 * p2[0]
            y = mt**3 * p1[1] + 3 * mt**2 * t * c1[1] + 3 * mt * t**2 * c2[1] + t**3 * p2[1]
            out.append((x, y))
    out.append(points[-1])
    return out


def main() -> int:
    from fontTools.pens.pointInsidePen import PointInsidePen
    from fontTools.pens.boundsPen import BoundsPen
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.ttLib import TTFont

    font_path = W.ensure_font(REPO / ".tmp" / "h5p-pilot" / "fonts")
    font = TTFont(str(font_path))
    gs = font.getGlyphSet()
    gname = font.getBestCmap()[0x0628]
    glyph = gs[gname]

    # split the glyph into body / dot contours (the dot is the small, lower one)
    rec = DecomposingRecordingPen(gs)
    glyph.draw(rec)
    contours, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ("closePath", "endPath"):
            contours.append(cur)
            cur = []

    class _G:  # tiny glyph-set shim to draw one contour
        def __init__(self, ops):
            self.ops = ops

        def draw(self, pen):
            for op, args in self.ops:
                getattr(pen, op)(*args)

    def bounds(ops):
        bp = BoundsPen(None)
        _G(ops).draw(bp)
        return bp.bounds

    cs = sorted(contours, key=lambda c: bounds(c)[3], reverse=True)
    body, dot = cs[0], cs[1]

    def inside(ops, x, y):
        pen = PointInsidePen(None, (x, y))
        _G(ops).draw(pen)
        return pen.getResult()

    ok = True

    def check(name, cond, detail=""):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
        ok = ok and bool(cond)

    # 1 -- pen samples inside body
    path = catmull_rom(W.PEN_POINTS)
    outside = [p for p in path if not inside(body, *p)]
    check("pen centre-line stays inside the glyph body", not outside, f"{len(path)} samples, {len(outside)} outside")
    if outside:
        print("   outside samples (first 12):", [(round(x), round(y)) for x, y in outside[:12]])

    # 2 -- direction
    pts = W.PEN_POINTS
    xs = [p[0] for p in pts]
    b = bounds(body)
    bottom_idx = min(range(len(pts)), key=lambda i: pts[i][1])
    check("starts on the right side", pts[0][0] > (b[0] + b[2]) / 2 + 150, f"x0={pts[0][0]:.0f} span {b[0]:.0f}..{b[2]:.0f}")
    check("starts at the top of the right arm", pts[0][1] > b[1] + 0.8 * (b[3] - b[1]), f"y0={pts[0][1]:.0f} top={b[3]:.0f}")
    check("ends on the left side", pts[-1][0] < (b[0] + b[2]) / 2 - 150, f"x_end={pts[-1][0]:.0f}")
    check("first segment moves downward", all(pts[i + 1][1] < pts[i][1] for i in range(0, 4)))
    sweep_from = next(i for i, p in enumerate(pts) if p[1] <= 120)
    after = [p[0] for p in pts[sweep_from:]]
    check("bottom sweep is strictly right -> left", all(after[i + 1] < after[i] for i in range(len(after) - 1)))
    check("left end rises again (tooth)", pts[-1][1] > pts[bottom_idx][1] + 150, f"y_end={pts[-1][1]:.0f} y_min={pts[bottom_idx][1]:.0f}")

    # 3 -- coverage of the body by the reveal mask
    radius = MASK_STROKE_PX / 2 / W.SCALE
    step = 8
    total = covered = 0
    far = 0.0
    for gx in range(int(b[0]), int(b[2]) + 1, step):
        for gy in range(int(b[1]), int(b[3]) + 1, step):
            if inside(body, gx, gy):
                total += 1
                d = min(math.hypot(gx - px, gy - py) for px, py in path)
                if d <= radius:
                    covered += 1
                far = max(far, d)
    cov = covered / total if total else 0
    check("reveal mask covers the whole body", cov >= 0.995, f"coverage={cov:.4f} (radius {radius:.0f} u), farthest body pixel {far:.0f} u")

    # 4 -- dot placement
    db = bounds(dot)
    dcx, dcy = (db[0] + db[2]) / 2, (db[1] + db[3]) / 2
    check("dot is below the baseline", db[3] < 0, f"dot y {db[1]:.0f}..{db[3]:.0f}")
    check("dot is inside the body's horizontal span", b[0] < dcx < b[2], f"dot cx={dcx:.0f}")
    check("dot centre used by the SVG matches the glyph dot", abs(dcx - 370) < 40 and abs(dcy + 135) < 40, f"cx,cy=({dcx:.0f},{dcy:.0f})")
    check("exactly one dot", len(cs) == 2, f"contours={len(cs)}")

    # 5 -- timeline
    check("timeline ordering", 0 < W.T_START < W.T_BODY_END < W.T_DOT_END < W.T_FADE < W.CYCLE)

    print("\nRESULT:", "ALL PASS" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
