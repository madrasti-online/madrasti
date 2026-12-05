"""Arabic word timing alignment for narration highlighting (تلوين الكلمات).

Uses Deepgram word-level timestamps aligned to the original educational text.
Never fabricates timings by dividing duration by word count.
"""

from __future__ import annotations

import re
from typing import Any

_DIACRITICS = re.compile(r"[\u064B-\u0652\u0670\u0640]")
_AR_WORD = re.compile(r"[\u0600-\u06FF0-9]+(?:[ـ\u064B-\u0652\u0670]*[\u0600-\u06FF0-9]+)*")


def tokenize_display_words(text: str) -> list[str]:
    """Split educational Arabic text into display words (preserve diacritics)."""
    return _AR_WORD.findall(text or "")


def normalize_align_token(word: str) -> str:
    t = _DIACRITICS.sub("", word or "")
    t = t.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ة", "ه").replace("ى", "ي")
    t = t.replace("ؤ", "و").replace("ئ", "ي")
    return t.strip().lower()


def _dg_word_text(item: dict[str, Any]) -> str:
    return str(item.get("word") or item.get("punctuated_word") or "").strip()


def align_words_to_original(
    *,
    original_text: str,
    deepgram_words: list[dict[str, Any]] | None,
) -> dict[str, Any]:
    """Align Deepgram timed words onto the original lesson text.

    Returns:
      status: aligned | review | failed
      words: [{index, text, start, end, confidence, source}]
      unmatched_original / unmatched_recognised counts
      note
    """
    originals = tokenize_display_words(original_text)
    dg = [w for w in (deepgram_words or []) if isinstance(w, dict) and _dg_word_text(w)]
    if not originals:
        return {
            "status": "failed",
            "words": [],
            "unmatched_original": 0,
            "unmatched_recognised": len(dg),
            "note": "empty_original_text",
        }
    if not dg:
        return {
            "status": "failed",
            "words": [],
            "unmatched_original": len(originals),
            "unmatched_recognised": 0,
            "note": "no_deepgram_word_timestamps",
        }

    # Ratio gate — large length mismatch → review/fail (do not invent timings)
    ratio = abs(len(originals) - len(dg)) / max(len(originals), 1)
    if ratio > 0.45:
        return {
            "status": "failed",
            "words": [],
            "unmatched_original": len(originals),
            "unmatched_recognised": len(dg),
            "note": f"word_count_mismatch orig={len(originals)} dg={len(dg)}",
            "deepgram_words_raw": dg,
        }

    out: list[dict[str, Any] | None] = [None] * len(originals)
    i = 0
    j = 0
    unmatched_orig = 0
    unmatched_dg = 0

    while i < len(originals) and j < len(dg):
        o_norm = normalize_align_token(originals[i])
        d_norm = normalize_align_token(_dg_word_text(dg[j]))
        if o_norm and o_norm == d_norm:
            start = float(dg[j].get("start") if dg[j].get("start") is not None else -1)
            end = float(dg[j].get("end") if dg[j].get("end") is not None else -1)
            if start < 0 or end < 0 or end < start:
                unmatched_orig += 1
                i += 1
                j += 1
                continue
            out[i] = {
                "index": i,
                "text": originals[i],
                "start": round(start, 3),
                "end": round(end, 3),
                "confidence": dg[j].get("confidence"),
                "source": "deepgram",
            }
            i += 1
            j += 1
            continue

        # Lookahead one step (common STT insert/delete)
        next_o = normalize_align_token(originals[i + 1]) if i + 1 < len(originals) else ""
        next_d = normalize_align_token(_dg_word_text(dg[j + 1])) if j + 1 < len(dg) else ""
        if next_o and next_o == d_norm:
            unmatched_orig += 1
            i += 1
            continue
        if next_d and next_d == o_norm:
            unmatched_dg += 1
            j += 1
            continue

        # Soft fuzzy: same first 2 letters after normalize
        if o_norm and d_norm and (o_norm[:2] == d_norm[:2] or o_norm in d_norm or d_norm in o_norm):
            start = float(dg[j].get("start") if dg[j].get("start") is not None else -1)
            end = float(dg[j].get("end") if dg[j].get("end") is not None else -1)
            if start >= 0 and end >= start:
                out[i] = {
                    "index": i,
                    "text": originals[i],
                    "start": round(start, 3),
                    "end": round(end, 3),
                    "confidence": dg[j].get("confidence"),
                    "source": "deepgram_fuzzy",
                }
            else:
                unmatched_orig += 1
            i += 1
            j += 1
            continue

        unmatched_orig += 1
        unmatched_dg += 1
        i += 1
        j += 1

    unmatched_orig += len(originals) - i
    unmatched_dg += len(dg) - j

    timed = [w for w in out if isinstance(w, dict)]
    coverage = len(timed) / max(len(originals), 1)
    if coverage < 0.7:
        status = "failed"
        note = f"low_coverage={coverage:.2f}"
    elif coverage < 0.9 or unmatched_orig or unmatched_dg:
        status = "review"
        note = f"partial_coverage={coverage:.2f}"
    else:
        status = "aligned"
        note = "ok"

    # Fill gaps only by leaving null — UI skips highlight for untimed words (never invent)
    words_out: list[dict[str, Any]] = []
    for idx, token in enumerate(originals):
        existing = out[idx]
        if isinstance(existing, dict):
            words_out.append(existing)
        else:
            words_out.append(
                {
                    "index": idx,
                    "text": token,
                    "start": None,
                    "end": None,
                    "confidence": None,
                    "source": "unaligned",
                }
            )

    return {
        "status": status,
        "words": words_out,
        "unmatched_original": unmatched_orig,
        "unmatched_recognised": unmatched_dg,
        "coverage": round(coverage, 3),
        "note": note,
        "original_word_count": len(originals),
        "deepgram_word_count": len(dg),
    }
