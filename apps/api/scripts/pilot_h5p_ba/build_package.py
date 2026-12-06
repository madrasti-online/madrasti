"""Build the H5P Course Presentation package for the pilot lesson «حَرْفُ الْبَاءِ».

The package is a real, unpacked H5P (h5p.json + content/content.json + library folders) that the
existing h5p-standalone player in the hub loads. Nothing is rendered by a custom engine.

Usage (from repo root)::

    python apps/api/scripts/pilot_h5p_ba/build_package.py
    python apps/api/scripts/pilot_h5p_ba/build_package.py --audio-manifest approved_audio.json

Inputs
  --cp-src         unpacked "Course Presentation" H5P (all libraries). Default .tmp/h5p-pilot/cp
                   (an .h5p downloaded from the H5P hub, extracted with ``zipfile``).
  --assets         folder holding door.svg / duck.svg / tangerine.svg (Microsoft Fluent Emoji, MIT).
  --font-cache     folder where Noto Naskh Arabic (OFL) is cached for the writing glyph.
  --audio-manifest JSON ``{"s1-intro": "path/to/approved.mp3", ...}`` of APPROVED HUMAN recordings.
                   Slots without a file get NO audio control (no synthetic voices, ever).
Output
  apps/hub/public/h5p-content/pilot-letter-ba/
"""
from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import spec as S  # noqa: E402
import writing_svg  # noqa: E402

REPO = HERE.parents[3]
NS = uuid.UUID("6f1c5d0e-9a43-4c7b-8d11-0b5a7e2d9a01")

DIACRITICS = "\u064b\u064c\u064d\u064e\u064f\u0650\u0651\u0652\u0670"


# --------------------------------------------------------------------------- html helpers
def sid(*parts: str) -> str:
    return str(uuid.uuid5(NS, "/".join(parts)))


def esc(s: str) -> str:
    return html.escape(s, quote=False)


def highlight_ba(word: str, which: str, cls: str = "ba") -> str:
    """Wrap the chosen ب (+ its diacritics) in a colour-only span (shaping preserved)."""
    idxs = [i for i, ch in enumerate(word) if ch == "ب"]
    if not idxs:
        return esc(word)
    i = idxs[0] if which == "first" else idxs[-1]
    j = i + 1
    while j < len(word) and word[j] in DIACRITICS:
        j += 1
    return f'{esc(word[:i])}<span class="{cls}">{esc(word[i:j])}</span>{esc(word[j:])}'


def highlight_all_ba(text: str, cls: str = "ba") -> str:
    out, i = [], 0
    while i < len(text):
        if text[i] == "ب":
            j = i + 1
            while j < len(text) and text[j] in DIACRITICS:
                j += 1
            out.append(f'<span class="{cls}">{esc(text[i:j])}</span>')
            i = j
        else:
            out.append(esc(text[i]))
            i += 1
    return "".join(out)


def text_action(name: str, body_html: str) -> dict:
    return {
        "library": "H5P.AdvancedText 1.1",
        "params": {"text": body_html},
        "subContentId": sid("text", name),
        "metadata": {"contentType": "Text", "license": "U", "title": name},
    }


def element(action: dict, x: float, y: float, w: float, h: float, **extra) -> dict:
    e = {
        "x": x,
        "y": y,
        "width": w,
        "height": h,
        "action": action,
        "alwaysDisplayComments": False,
        "backgroundOpacity": 0,
        "displayAsButton": False,
        "buttonSize": "big",
        "goToSlideType": "specified",
        "invisible": False,
        "solution": "",
    }
    e.update(extra)
    return e


def text_el(name: str, cls: str, inner: str, x, y, w, h) -> dict:
    return element(text_action(name, f'<div class="pb {cls}" dir="rtl" lang="ar"><div class="in">{inner}</div></div>'), x, y, w, h)


def image_el(name: str, path: str, alt: str, x, y, w, h, width_px: int, height_px: int) -> dict:
    action = {
        "library": "H5P.Image 1.1",
        "params": {
            "contentName": "Image",
            "decorative": False,
            "alt": alt,
            "file": {
                "path": path,
                "mime": "image/svg+xml",
                "width": width_px,
                "height": height_px,
                "copyright": {"license": "U"},
            },
        },
        "subContentId": sid("image", name),
        "metadata": {"contentType": "Image", "license": "U", "title": name},
    }
    return element(action, x, y, w, h)


# Course Presentation: wrapper is 16:9 and its bottom 10 % is the footer, so element
# percentages refer to a slide area of ratio 16/9/0.9.
SLIDE_RATIO = 16 / 9 / 0.9


def square_h(w_pct: float) -> float:
    """height % that makes an element square on the CP slide area."""
    return round(w_pct * SLIDE_RATIO, 3)


# --------------------------------------------------------------------------- backgrounds
def bg_svg(c1: str, c2: str, accent: str, accent2: str) -> str:
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="none">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#g)"/>
<circle cx="140" cy="130" r="210" fill="{accent}" opacity=".16"/>
<circle cx="1500" cy="800" r="270" fill="{accent2}" opacity=".16"/>
<circle cx="1430" cy="110" r="110" fill="{accent2}" opacity=".13"/>
<circle cx="90" cy="790" r="150" fill="{accent}" opacity=".12"/>
<g fill="#fff" opacity=".7"><circle cx="320" cy="860" r="9"/><circle cx="1240" cy="60" r="8"/><circle cx="780" cy="880" r="7"/><circle cx="60" cy="420" r="8"/><circle cx="1550" cy="440" r="9"/></g>
<path d="M0 860 Q400 800 800 850 T1600 840 V900 H0Z" fill="#fff" opacity=".35"/>
</svg>
"""


BACKGROUNDS = {
    1: ("#E3F8FF", "#C6F0E6", "#12B886", "#FFD43B"),
    2: ("#F1E8FF", "#E0E7FF", "#7048E8", "#E599F7"),
    3: ("#FFF6D6", "#FFE8CC", "#F59F00", "#FF8787"),
    4: ("#E6FCE9", "#D3F9D8", "#2F9E44", "#63E6BE"),
    5: ("#FFE9E3", "#FFF0D9", "#FF6B6B", "#FFD43B"),
    6: ("#E5EDFF", "#EDE5FF", "#4C6EF5", "#F783AC"),
}


# --------------------------------------------------------------------------- slides
def title_el(n: int) -> dict:
    return text_el(f"s{n}-title", f"title t{n}", esc(S.SLIDES[n]["title"]), 20, 3.2, 60, 12.5)


def mic_svg() -> str:
    return (
        '<svg class="mic" viewBox="0 0 24 24" width="1.6em" height="1.6em" aria-hidden="true">'
        '<path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z"/></svg>'
    )


def audio_action(slot: str, rel_path: str, mime: str) -> dict:
    return {
        "library": "H5P.Audio 1.5",
        "params": {
            "files": [{"path": rel_path, "mime": mime, "copyright": {"license": "U"}}],
            "playerMode": "minimalistic",
            "fitToWrapper": True,
            "controls": True,
            "autoplay": False,
            "playAudio": "تشغيل",
            "pauseAudio": "إيقاف مؤقت",
            "contentName": "Audio",
            "audioNotSupported": "المتصفح لا يدعم الصوت",
        },
        "subContentId": sid("audio", slot),
        "metadata": {"contentType": "Audio", "license": "U", "title": slot},
    }


def slide1(audio: dict) -> list[dict]:
    els = [title_el(1)]
    els.append(text_el("s1-letter", "letter-card", f'<div class="big-ba">{S.S1_LETTER}</div>', 58, 19, 33, 66))
    els.append(text_el("s1-name", "name-card", esc(S.S1_NAME), 8, 19, 46, 22))
    expl = highlight_all_ba(S.S1_EXPLANATION)
    els.append(text_el("s1-explain", "explain-card", expl, 8, 44, 46, 24))
    if "s1-intro" in audio:
        els.append(
            element(
                audio_action("s1-intro", audio["s1-intro"]["path"], audio["s1-intro"]["mime"]),
                8, 72, 12, square_h(12) * 0.75, backgroundOpacity=0,
            )
        )
    else:
        els.append(
            text_el(
                "s1-audio-slot",
                "audio-slot",
                f'<span class="audio-slot-ico">{mic_svg()}</span><span>{esc(S.S1_AUDIO_PLACEHOLDER)}</span>',
                8, 73, 46, 14,
            )
        )
    return els


def slide2() -> list[dict]:
    els = [title_el(2)]
    # RTL reading order: first card top-right, second top-left, third bottom-right, fourth bottom-left
    cols = [53.5, 6.5]
    rows = [19, 54]
    for idx, f in enumerate(S.S2_FORMS):
        x = cols[idx % 2]
        y = rows[idx // 2]
        inner = (
            f'<div class="form-label" style="background:{f["accent"]}">{esc(f["label"])}</div>'
            f'<div class="form-row">'
            f'<div class="form-glyph" style="color:{f["accent"]};border-color:{f["accent"]}">{esc(f["form"])}</div>'
            f'<div class="form-word">{highlight_ba(f["word"], f["which"], "ba")}</div>'
            f"</div>"
        )
        els.append(text_el(f'form-{f["key"]}', "form-card", inner, x, y, 40, 31))
    return els


def slide3(audio: dict) -> list[dict]:
    els = [title_el(3)]
    xs = [67.5, 36.5, 5.5]
    for x, c in zip(xs, S.S3_CARDS):
        slot = f's3-{c["key"]}'
        dialog = {
            "text": f'<div class="dc-front" style="color:{c["accent"]}">{esc(c["front"])}</div>',
            "answer": f'<div class="dc-back" style="color:{c["accent"]}">{esc(c["back"])}</div>',
            "tips": {},
        }
        if slot in audio:
            dialog["audio"] = [{"path": audio[slot]["path"], "mime": audio[slot]["mime"], "copyright": {"license": "U"}}]
        action = {
            "library": "H5P.Dialogcards 1.9",
            "params": {
                "mode": "normal",
                "description": "",
                "dialogs": [dialog],
                "behaviour": {
                    "enableRetry": False,
                    "disableBackwardsNavigation": True,
                    "scaleTextNotCard": False,
                    "randomCards": False,
                    "maxProficiency": 1,
                    "quickProgression": False,
                },
                "answer": S.S3_TURN,
                "next": S.UI_NEXT,
                "prev": S.UI_PREV,
                "retry": S.UI_RETRY,
                "progressText": "",
                "cardFrontLabel": "وَجْهُ الْبِطَاقَةِ",
                "cardBackLabel": "ظَهْرُ الْبِطَاقَةِ",
                "tipButtonLabel": "تَلْمِيحٌ",
                "audioNotSupported": "الْمُتَصَفِّحُ لَا يَدْعَمُ الصَّوْتَ",
            },
            "subContentId": sid("dialog", c["key"]),
            "metadata": {"contentType": "Dialog Cards", "license": "U", "title": c["key"]},
        }
        els.append(element(action, x, 21, 27, 70))
    return els


def slide4() -> list[dict]:
    els = [title_el(4)]
    xs = [67.0, 36.5, 6.0]
    for x, w in zip(xs, S.S4_WORDS):
        card = (
            f'<div class="word-card" style="border-color:{w["accent"]}"><div class="word-ribbon" style="background:{w["accent"]}"></div></div>'
        )
        els.append(text_el(f'wc-{w["key"]}', "word-card-wrap", card, x, 19, 27, 69))
        iw = 21
        els.append(image_el(f'img-{w["key"]}', f'images/{w["asset"]}', w["alt"], x + 3, 24, iw, square_h(iw), 100, 100))
        els.append(
            text_el(f'wt-{w["key"]}', "word-text", highlight_ba(w["word"], "first", "ba"), x + 1, 69, 25, 17)
        )
    return els


def slide5() -> list[dict]:
    els = [title_el(5)]
    els.append(
        image_el(
            "s5-writing",
            "images/write-ba.svg",
            S.S5_ALT,
            6, 18, 50, round(50 * SLIDE_RATIO * writing_svg.CANVAS_H / writing_svg.CANVAS_W, 3),
            writing_svg.CANVAS_W, writing_svg.CANVAS_H,
        )
    )
    els.append(text_el("s5-text", "write-text", highlight_all_ba(S.S5_TEXT), 59, 22, 35, 52))
    return els


def slide6() -> list[dict]:
    els = [title_el(6)]
    answers = []
    for text, ok in S.S6_OPTIONS:
        answers.append(
            {
                "text": f'<div class="mc-opt" dir="rtl" lang="ar">{esc(text)}</div>',
                "correct": ok,
                "tipsAndFeedback": {
                    "tip": "",
                    "chosenFeedback": f'<div class="mc-fb {"ok" if ok else "no"}" dir="rtl" lang="ar">{esc(S.S6_CORRECT if ok else S.S6_INCORRECT)}</div>',
                    "notChosenFeedback": "",
                },
            }
        )
    action = {
        "library": "H5P.MultiChoice 1.16",
        "params": {
            "question": f'<div class="mc-q" dir="rtl" lang="ar">{esc(S.S6_QUESTION)}</div>',
            "answers": answers,
            "UI": {
                "checkAnswerButton": "تَحَقَّقْ",
                "submitAnswerButton": "إِرْسَالٌ",
                "showSolutionButton": "أَظْهِرِ الْحَلَّ",
                "tryAgainButton": S.UI_RETRY,
                "tipsLabel": "تَلْمِيحٌ",
                "scoreBarLabel": "",
                "tipAvailable": "يُوجَدُ تَلْمِيحٌ",
                "feedbackAvailable": "تُوجَدُ مُلَاحَظَةٌ",
                "readFeedback": "اقْرَأِ الْمُلَاحَظَةَ",
                "wrongAnswer": "إِجَابَةٌ خَاطِئَةٌ",
                "correctAnswer": "إِجَابَةٌ صَحِيحَةٌ",
                "shouldCheck": "كَانَ يَجِبُ اخْتِيَارُهَا",
                "shouldNotCheck": "لَا يَجِبُ اخْتِيَارُهَا",
                "noInput": "أَجِبْ أَوَّلًا",
                "a11yCheck": "تَحَقَّقْ مِنَ الْإِجَابَةِ.",
                "a11yShowSolution": "أَظْهِرِ الْحَلَّ.",
                "a11yRetry": "أَعِدِ الْمُحَاوَلَةَ.",
            },
            "behaviour": {
                "enableRetry": True,
                "enableSolutionsButton": False,
                "enableCheckButton": False,
                "type": "single",
                "singlePoint": True,
                "randomAnswers": False,
                "showSolutionsRequiresInput": True,
                "confirmCheckDialog": False,
                "confirmRetryDialog": False,
                "autoCheck": True,
                "passPercentage": 100,
                "showScorePoints": False,
            },
            "confirmCheck": {"header": "إِنْهَاءٌ", "body": "هَلْ أَنْتَ مُتَأَكِّدٌ؟", "cancelLabel": "إِلْغَاءٌ", "confirmLabel": "نَعَمْ"},
            "confirmRetry": {"header": "إِعَادَةٌ", "body": "هَلْ تُرِيدُ الْإِعَادَةَ؟", "cancelLabel": "إِلْغَاءٌ", "confirmLabel": "نَعَمْ"},
        },
        "subContentId": sid("mcq", "s6"),
        "metadata": {"contentType": "Multiple Choice", "license": "U", "title": "s6-question"},
    }
    els.append(element(action, 10, 16.5, 80, 66))
    # final button wired by the host player (class pb-cta). H5P cannot navigate to a library lesson itself.
    els.append(
        text_el(
            "s6-cta",
            "cta",
            f'<button type="button" class="cta-btn" data-pilot-action="start-practice">{esc(S.S6_CTA)}</button>',
            27, 84, 46, 12,
        )
    )
    return els


# --------------------------------------------------------------------------- package assembly
def closure(libs_root: Path, main: str) -> list[str]:
    """Dependency-ordered list of library directory names needed by ``main``."""
    by_name: dict[str, Path] = {}
    for d in libs_root.iterdir():
        lj = d / "library.json"
        if d.is_dir() and lj.is_file():
            by_name[json.loads(lj.read_text(encoding="utf-8"))["machineName"]] = d
    order: list[str] = []

    def visit(name: str) -> None:
        if name in order:
            return
        d = by_name[name]
        lj = json.loads((d / "library.json").read_text(encoding="utf-8"))
        for dep in lj.get("preloadedDependencies", []):
            visit(dep["machineName"])
        order.append(name)

    visit(main)
    # make sure the sub-content libraries we use are present (CP lists them as dependencies)
    for extra in ("H5P.AdvancedText", "H5P.Image", "H5P.Dialogcards", "H5P.MultiChoice", "H5P.Audio"):
        visit(extra)
    return [by_name[n].name for n in order]


def subset_font(src: Path, dst: Path) -> None:
    """Arabic + basic Latin subset of Noto Naskh Arabic (OFL) so every device shapes/places marks the same."""
    from fontTools import subset

    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.flavor = "woff"
    opts.notdef_outline = True
    opts.name_IDs = ["*"]
    unicodes = (
        list(range(0x20, 0x7F))
        + [0xA0, 0xAB, 0xBB, 0x25CC]
        + list(range(0x0600, 0x0700))
        + list(range(0x0750, 0x0780))
        + list(range(0x08A0, 0x0900))
        + list(range(0xFB50, 0xFE00))
        + list(range(0xFE70, 0xFF00))
        + list(range(0x200B, 0x2010))
        + [0x2026]
    )
    font = subset.load_font(str(src), opts)
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    subset.save_font(font, str(dst), opts)


def build(args: argparse.Namespace) -> None:
    cp_src = Path(args.cp_src)
    out = Path(args.out)
    assets = Path(args.assets)
    audio_manifest = {}
    if args.audio_manifest:
        raw = json.loads(Path(args.audio_manifest).read_text(encoding="utf-8"))
        for slot, p in raw.items():
            src = Path(p)
            if not src.is_file():
                raise SystemExit(f"approved audio file missing for {slot}: {p}")
            ext = src.suffix.lower()
            audio_manifest[slot] = {"src": src, "mime": {".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4"}[ext], "ext": ext}

    # Windows dev servers may hold handles on files below `out`; refresh in place instead of rmtree.
    out.mkdir(parents=True, exist_ok=True)
    for sub in ("images", "audio"):
        shutil.rmtree(out / "content" / sub, ignore_errors=True)

    lib_dirs = closure(cp_src, "H5P.CoursePresentation")
    for name in lib_dirs:
        shutil.copytree(cp_src / name, out / name, dirs_exist_ok=True)

    # -- content assets
    (out / "content" / "images").mkdir(parents=True, exist_ok=True)
    (out / "content" / "audio").mkdir(parents=True, exist_ok=True)
    for a in {w["asset"] for w in S.S4_WORDS}:
        shutil.copy2(assets / a, out / "content" / "images" / a)
    font = writing_svg.ensure_font(Path(args.font_cache))
    (out / "content" / "images" / "write-ba.svg").write_text(writing_svg.build_svg(font), encoding="utf-8")
    (out / "fonts").mkdir(exist_ok=True)
    subset_font(font, out / "fonts" / "NotoNaskhArabic-subset.woff")

    audio: dict[str, dict] = {}
    for slot, info in audio_manifest.items():
        rel = f"audio/{slot}{info['ext']}"
        shutil.copy2(info["src"], out / "content" / rel)
        audio[slot] = {"path": rel, "mime": info["mime"]}

    slides_els = {1: slide1(audio), 2: slide2(), 3: slide3(audio), 4: slide4(), 5: slide5(), 6: slide6()}
    slides = []
    for n in range(1, 7):
        bgname = f"bg{n}.svg"
        (out / "content" / "images" / bgname).write_text(bg_svg(*BACKGROUNDS[n]), encoding="utf-8")
        slides.append(
            {
                "elements": slides_els[n],
                "slideBackgroundSelector": {
                    "imageSlideBackground": {
                        "path": f"images/{bgname}",
                        "mime": "image/svg+xml",
                        "width": 1600,
                        "height": 900,
                        "copyright": {"license": "U"},
                    }
                },
                "keywords": [],
            }
        )

    l10n = {
        "slide": "الشَّرِيحَةُ",
        "score": "النَّتِيجَةُ",
        "yourScore": "نَتِيجَتُكَ",
        "maxScore": "الدَّرَجَةُ الْكُبْرَى",
        "total": "الْمَجْمُوعُ",
        "totalScore": "الْمَجْمُوعُ الْكُلِّيُّ",
        "showSolutions": "أَظْهِرِ الْحُلُولَ",
        "retry": S.UI_RETRY,
        "exportAnswers": "تَصْدِيرُ النَّصِّ",
        "hideKeywords": "إِخْفَاءُ الْكَلِمَاتِ الْمِفْتَاحِيَّةِ",
        "showKeywords": "إِظْهَارُ الْكَلِمَاتِ الْمِفْتَاحِيَّةِ",
        "fullscreen": "مِلْءُ الشَّاشَةِ",
        "exitFullscreen": "إِنْهَاءُ مِلْءِ الشَّاشَةِ",
        "prevSlide": "الشَّرِيحَةُ السَّابِقَةُ",
        "nextSlide": "الشَّرِيحَةُ التَّالِيَةُ",
        "currentSlide": "الشَّرِيحَةُ الْحَالِيَّةُ",
        "lastSlide": "الشَّرِيحَةُ الْأَخِيرَةُ",
        "solutionModeTitle": "إِنْهَاءُ وَضْعِ الْحَلِّ",
        "solutionModeText": "وَضْعُ الْحَلِّ",
        "summaryMultipleTaskText": "مَهَامُّ مُتَعَدِّدَةٌ",
        "scoreMessage": "حَقَّقْتَ:",
        "summary": "مُلَخَّصٌ",
        "solutionsButtonTitle": "أَظْهِرِ التَّعْلِيقَاتِ",
        "printTitle": "طِبَاعَةٌ",
        "printIngress": "كَيْفَ تُرِيدُ الطِّبَاعَةَ؟",
        "printAllSlides": "طِبَاعَةُ كُلِّ الشَّرَائِحِ",
        "printCurrentSlide": "طِبَاعَةُ الشَّرِيحَةِ الْحَالِيَّةِ",
        "noTitle": "بِلَا عُنْوَانٍ",
        "accessibilitySlideNavigationExplanation": "اسْتَخْدِمِ السَّهْمَيْنِ لِلتَّنَقُّلِ بَيْنَ الشَّرَائِحِ.",
        "accessibilityCanvasLabel": "لَوْحَةُ الْعَرْضِ. اسْتَخْدِمِ السَّهْمَيْنِ لِلتَّنَقُّلِ.",
        "containsNotCompleted": "@slideName تَحْتَوِي عَلَى نَشَاطٍ غَيْرِ مُكْتَمِلٍ",
        "containsCompleted": "@slideName تَحْتَوِي عَلَى نَشَاطٍ مُكْتَمِلٍ",
        "slideCount": "الشَّرِيحَةُ @index مِنْ @total",
        "containsOnlyCorrect": "@slideName إِجَابَاتُهَا صَحِيحَةٌ",
        "containsIncorrectAnswers": "@slideName فِيهَا إِجَابَاتٌ خَاطِئَةٌ",
        "shareResult": "مُشَارَكَةُ النَّتِيجَةِ",
        "accessibilityTotalScore": "حَصَلْتَ عَلَى @score مِنْ @maxScore",
        "accessibilityEnteredFullscreen": "مِلْءُ الشَّاشَةِ",
        "accessibilityExitedFullscreen": "إِنْهَاءُ مِلْءِ الشَّاشَةِ",
        "confirmDialogHeader": "إِرْسَالُ الْإِجَابَاتِ",
        "confirmDialogText": "سَيَتِمُّ إِرْسَالُ نَتَائِجِكَ. هَلْ تُرِيدُ الْمُتَابَعَةَ؟",
        "confirmDialogConfirmText": "إِرْسَالٌ",
        "accessibilityProgressBarLabel": "اخْتَرِ الشَّرِيحَةَ",
        "slideshowNavigationLabel": "التَّنَقُّلُ بَيْنَ الشَّرَائِحِ",
    }
    content = {
        "presentation": {
            "slides": slides,
            "keywordListEnabled": False,
            "globalBackgroundSelector": {},
            "keywordListAlwaysShow": False,
            "keywordListAutoHide": False,
            "keywordListOpacity": 90,
            "ct": "",
        },
        "override": {
            "activeSurface": False,
            "hideSummarySlide": True,
            "enablePrintButton": False,
            "social": {
                "showFacebookShare": False,
                "facebookShare": {"url": "@currentpageurl", "quote": ""},
                "showTwitterShare": False,
                "twitterShare": {"statement": "", "url": "@currentpageurl", "hashtags": ""},
                "showGoogleShare": False,
                "googleShareUrl": "@currentpageurl",
            },
            "summarySlideSolutionButton": False,
            "summarySlideRetryButton": False,
        },
        "l10n": l10n,
    }
    (out / "content" / "content.json").write_text(json.dumps(content, ensure_ascii=False, indent=1), encoding="utf-8")

    deps = []
    for name in lib_dirs:
        lj = json.loads((out / name / "library.json").read_text(encoding="utf-8"))
        deps.append({"machineName": lj["machineName"], "majorVersion": str(lj["majorVersion"]), "minorVersion": str(lj["minorVersion"])})
    h5p_json = {
        "title": S.PILOT_TITLE,
        "language": "ar",
        "mainLibrary": "H5P.CoursePresentation",
        "embedTypes": ["div"],
        "license": "U",
        "defaultLanguage": "ar",
        "preloadedDependencies": deps,
    }
    (out / "h5p.json").write_text(json.dumps(h5p_json, ensure_ascii=False, indent=1), encoding="utf-8")
    shutil.copy2(HERE / "pilot.css", out / "pilot.css")
    (out / "LICENSES.md").write_text(LICENSES, encoding="utf-8")
    print(f"built {out}  libs={len(lib_dirs)}  audio_slots_with_approved_clip={sorted(audio)}")


LICENSES = """# Third-party material in this package (private pilot)

- H5P core libraries (Course Presentation, Dialog Cards, Multiple Choice, Advanced Text, Image, Audio, ...): MIT, (c) Joubel / H5P Group.
- Illustrations door.svg, duck.svg, tangerine.svg: Microsoft Fluent Emoji (Color), MIT License, (c) Microsoft Corporation.
- Letter outline in images/write-ba.svg: glyph of "Noto Naskh Arabic", SIL Open Font License 1.1, (c) The Noto Project Authors.
- Backgrounds and the pen animation were generated by apps/api/scripts/pilot_h5p_ba/build_package.py.
- No synthetic (TTS) audio is included. Audio appears only when an approved human recording is supplied.
"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cp-src", default=str(REPO / ".tmp" / "h5p-pilot" / "cp"))
    ap.add_argument("--assets", default=str(REPO / ".tmp" / "h5p-pilot" / "assets"))
    ap.add_argument("--font-cache", default=str(REPO / ".tmp" / "h5p-pilot" / "fonts"))
    ap.add_argument("--out", default=str(REPO / "apps" / "hub" / "public" / "h5p-content" / S.PACKAGE_DIR))
    ap.add_argument("--audio-manifest", default="")
    build(ap.parse_args())


if __name__ == "__main__":
    main()
