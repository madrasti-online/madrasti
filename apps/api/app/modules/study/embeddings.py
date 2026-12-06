"""Arabic semantic embeddings for MariaDB (BLOB + app-side cosine).

Primary backend: fastembed multilingual ONNX model (genuine neural embeddings).
Fallback: madrasti-ar-ngram-v1 hashed n-grams (degraded — not claimed as neural).

DeepSeek has no /embeddings endpoint (verified 404 against production key).
"""

from __future__ import annotations

import hashlib
import logging
import math
import re
import struct
import threading
from typing import Iterable

from app.modules.study.arabic import normalize_arabic

log = logging.getLogger("study.embeddings")

# Preferred genuine multilingual model (Arabic-capable).
FASTEMBED_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
NGRAM_MODEL = "madrasti-ar-ngram-v1"
NGRAM_DIM = 384

_WORD_RE = re.compile(r"\w+", re.UNICODE)
_lock = threading.Lock()
_fastembed = None
_fastembed_failed = False
_active_model = NGRAM_MODEL
_active_dim = NGRAM_DIM
_degraded = True


def _stable_index(token: str, dim: int = NGRAM_DIM) -> tuple[int, float]:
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


def _ngram_embed(text: str) -> list[float]:
    norm = normalize_arabic(text)
    vec = [0.0] * NGRAM_DIM
    if not norm:
        return vec
    compact = norm.replace(" ", "")
    for n in (2, 3, 4):
        for gram in _ngrams(compact, n):
            idx, sign = _stable_index(f"c{n}:{gram}")
            vec[idx] += sign
    words = _WORD_RE.findall(norm)
    for word in words:
        idx, sign = _stable_index(f"w:{word}")
        vec[idx] += 1.5 * sign
    for a, b in zip(words, words[1:]):
        idx, sign = _stable_index(f"b:{a}_{b}")
        vec[idx] += 1.2 * sign
    norm_l2 = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm_l2 for v in vec]


def _ensure_fastembed() -> bool:
    global _fastembed, _fastembed_failed, _active_model, _active_dim, _degraded
    if _fastembed is not None:
        return True
    if _fastembed_failed:
        return False
    with _lock:
        if _fastembed is not None:
            return True
        if _fastembed_failed:
            return False
        try:
            from fastembed import TextEmbedding

            model = TextEmbedding(model_name=FASTEMBED_MODEL)
            # Warm up once
            list(model.embed(["مرحبا"]))
            _fastembed = model
            _active_model = f"fastembed:{FASTEMBED_MODEL}"
            # MiniLM multilingual is 384-d
            _active_dim = 384
            _degraded = False
            log.info("Loaded semantic embedding model %s", _active_model)
            return True
        except Exception as e:
            _fastembed_failed = True
            _degraded = True
            _active_model = NGRAM_MODEL
            _active_dim = NGRAM_DIM
            log.warning("fastembed unavailable (%s); using n-gram fallback", e)
            return False


def embedding_status() -> dict:
    """Report current state without loading the ONNX model.

    Status/monitoring hits this on every studio open. Forcing fastembed load
    here blocked the single uvicorn worker for ~1–2 minutes and made login
    and the whole site feel hung.
    """
    ready = _fastembed is not None
    return {
        "backend": _active_model,
        "dim": _active_dim,
        "degraded": (not ready) or _degraded or _fastembed_failed,
        "loaded": ready,
        "load_failed": _fastembed_failed,
        "preferred_model": FASTEMBED_MODEL,
        "fallback_model": NGRAM_MODEL,
        "deepseek_embeddings": False,
        "note": "DeepSeek API has no embeddings endpoint (404). Using local multilingual ONNX via fastembed when installed. Model loads lazily on first embed, not on status.",
    }


# Back-compat exports used by duplicates.py
EMBEDDING_MODEL = FASTEMBED_MODEL
EMBEDDING_DIM = 384


def embed_text(text: str) -> list[float]:
    """Return L2-normalised embedding. Prefers neural multilingual model."""
    norm = normalize_arabic(text) or text or ""
    if _ensure_fastembed() and _fastembed is not None:
        vectors = list(_fastembed.embed([norm]))
        vec = [float(x) for x in vectors[0]]
        norm_l2 = math.sqrt(sum(v * v for v in vec)) or 1.0
        return [v / norm_l2 for v in vec]
    return _ngram_embed(text)


def current_embedding_model() -> str:
    _ensure_fastembed()
    return _active_model


def is_degraded() -> bool:
    _ensure_fastembed()
    return bool(_degraded)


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
    # If dims mismatch (old n-gram vs new model), compare overlapping prefix only after noting degrade.
    dot = sum(a[i] * b[i] for i in range(n))
    na = math.sqrt(sum(a[i] * a[i] for i in range(n))) or 1.0
    nb = math.sqrt(sum(b[i] * b[i] for i in range(n))) or 1.0
    return max(-1.0, min(1.0, dot / (na * nb)))
