"""MariaDB-compatible Arabic semantic embeddings (no pgvector).

Uses character/word n-gram hashing into a fixed float32 vector + cosine similarity.
This is NOT exact-text matching: paraphrases and shared stems score high.

Model id: madrasti-ar-ngram-v1
"""

from __future__ import annotations

import hashlib
import math
import re
import struct
from typing import Iterable

from app.modules.study.arabic import normalize_arabic

EMBEDDING_MODEL = "madrasti-ar-ngram-v1"
EMBEDDING_DIM = 384

_WORD_RE = re.compile(r"\w+", re.UNICODE)


def _stable_index(token: str, dim: int = EMBEDDING_DIM) -> tuple[int, float]:
    digest = hashlib.sha256(token.encode("utf-8")).digest()
    idx = int.from_bytes(digest[:4], "little") % dim
    sign = 1.0 if digest[4] % 2 == 0 else -1.0
    return idx, sign


def _ngrams(text: str, n: int) -> Iterable[str]:
    if len(text) < n:
        if text:
            yield text
        return
    for i in range(len(text) - n + 1):
        yield text[i : i + n]


def embed_text(text: str) -> list[float]:
    """Return L2-normalised embedding for Arabic (or mixed) text."""
    norm = normalize_arabic(text)
    vec = [0.0] * EMBEDDING_DIM
    if not norm:
        return vec

    # Character n-grams capture morphology / roots without a neural model.
    compact = norm.replace(" ", "")
    for n in (2, 3, 4):
        for gram in _ngrams(compact, n):
            idx, sign = _stable_index(f"c{n}:{gram}")
            vec[idx] += sign

    for word in _WORD_RE.findall(norm):
        idx, sign = _stable_index(f"w:{word}")
        vec[idx] += 1.5 * sign
        # Skip-bigrams for short phrases
    words = _WORD_RE.findall(norm)
    for a, b in zip(words, words[1:]):
        idx, sign = _stable_index(f"b:{a}_{b}")
        vec[idx] += 1.2 * sign

    # L2 normalise
    norm_l2 = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm_l2 for v in vec]


def embedding_to_bytes(vec: list[float]) -> bytes:
    return struct.pack(f"<{len(vec)}f", *[float(v) for v in vec])


def embedding_from_bytes(data: bytes | None) -> list[float] | None:
    if not data:
        return None
    n = len(data) // 4
    if n <= 0:
        return None
    return list(struct.unpack(f"<{n}f", data[: n * 4]))


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b:
        return 0.0
    n = min(len(a), len(b))
    if n == 0:
        return 0.0
    dot = sum(a[i] * b[i] for i in range(n))
    na = math.sqrt(sum(a[i] * a[i] for i in range(n))) or 1.0
    nb = math.sqrt(sum(b[i] * b[i] for i in range(n))) or 1.0
    return max(-1.0, min(1.0, dot / (na * nb)))
