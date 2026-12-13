"""At-rest encryption for Chatwoot / engagement secrets. Never log plaintext."""

from __future__ import annotations

import base64
import hashlib
import logging
from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

log = logging.getLogger("engagement.crypto")
_PREFIX = "engenc:v1:"
_KEY_FILE = Path(__file__).resolve().parents[3] / "secrets" / "engagement_credentials.key"


def _normalize_key_material(raw: str) -> bytes:
    value = (raw or "").strip()
    if not value:
        raise ValueError("Engagement encryption key is empty")
    try:
        decoded = base64.urlsafe_b64decode(value)
        if len(decoded) == 32:
            return value.encode("ascii")
    except Exception:
        pass
    digest = hashlib.sha256(value.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _resolve_key_material() -> str:
    env_key = (getattr(settings, "engagement_credentials_key", None) or "").strip()
    if env_key:
        return env_key
    if _KEY_FILE.is_file():
        stored = _KEY_FILE.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    key = Fernet.generate_key().decode("ascii")
    _KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
    _KEY_FILE.write_text(key + "\n", encoding="utf-8")
    try:
        _KEY_FILE.chmod(0o600)
    except OSError:
        pass
    return key


@lru_cache
def _fernet() -> Fernet:
    return Fernet(_normalize_key_material(_resolve_key_material()))


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    token = _fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")
    return f"{_PREFIX}{token}"


def decrypt_secret(stored: str | None) -> str:
    if not stored:
        return ""
    if not stored.startswith(_PREFIX):
        return stored
    try:
        return _fernet().decrypt(stored[len(_PREFIX) :].encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise RuntimeError("Failed to decrypt engagement secret") from exc


def mask_secret(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 8:
        return "••••••••"
    return f"{value[:4]}…{value[-4:]}"
