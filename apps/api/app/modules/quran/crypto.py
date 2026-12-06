"""Dedicated at-rest encryption for Quran Foundation credentials.

Uses QURAN_QF_CREDENTIALS_KEY from env when set; otherwise auto-provisions a
server-local Fernet key file. Never derives from jwt_secret.
Client ID/Secret are entered in the admin Quran Settings UI — not required in .env.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import re
from functools import lru_cache
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

log = logging.getLogger("quran.crypto")

_PREFIX = "qfenc:v1:"
# Server-local key file (never served to browsers). Prefer env override when present.
_KEY_FILE = Path(__file__).resolve().parents[3] / "secrets" / "quran_qf_credentials.key"
_REDACT_PATTERNS = (
    re.compile(r"(?i)(client_secret|access_token|refresh_token|authorization|x-auth-token)\s*[:=]\s*['\"]?([^\s'\",}]+)"),
    re.compile(r"(?i)bearer\s+[a-z0-9\-._~+/]+=*"),
    re.compile(r"(?i)qfenc:v1:[A-Za-z0-9+\/=_-]+"),
)


def _normalize_key_material(raw: str) -> bytes:
    """Accept a Fernet key or any long secret; hash to 32 url-safe bytes if needed."""
    value = (raw or "").strip()
    if not value:
        raise ValueError("Quran credentials encryption key is empty")
    try:
        decoded = base64.urlsafe_b64decode(value)
        if len(decoded) == 32:
            return value.encode("ascii")
    except Exception:
        pass
    digest = hashlib.sha256(value.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest)


def _resolve_key_material() -> str:
    # getattr: tolerate stale process/config before restart after deploy
    env_key = (getattr(settings, "quran_qf_credentials_key", None) or "").strip()
    if env_key:
        return env_key
    try:
        if _KEY_FILE.is_file():
            stored = _KEY_FILE.read_text(encoding="utf-8").strip()
            if stored:
                return stored
    except OSError as exc:
        log.warning("Could not read Quran credentials key file: %s", type(exc).__name__)
    # Auto-provision once on the server so admins only enter Client ID/Secret in the UI
    key = Fernet.generate_key().decode("ascii")
    try:
        _KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
        _KEY_FILE.write_text(key + "\n", encoding="utf-8")
        try:
            _KEY_FILE.chmod(0o600)
        except OSError:
            pass
        log.info("Provisioned Quran credentials key file at %s", _KEY_FILE.name)
    except OSError as exc:
        raise RuntimeError(
            "Could not create server encryption key for Quran credentials. "
            "Set QURAN_QF_CREDENTIALS_KEY in the API environment."
        ) from exc
    return key


@lru_cache
def _fernet() -> Fernet:
    return Fernet(_normalize_key_material(_resolve_key_material()))


def credentials_key_configured() -> bool:
    """True when env key exists or key file exists / can be provisioned."""
    if (getattr(settings, "quran_qf_credentials_key", None) or "").strip():
        return True
    if _KEY_FILE.is_file():
        return True
    # Writable secrets dir → will auto-provision on first encrypt
    try:
        _KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
        return True
    except OSError:
        return False


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    token = _fernet().encrypt(plaintext.encode("utf-8")).decode("ascii")
    return f"{_PREFIX}{token}"


def decrypt_secret(stored: str | None) -> str | None:
    if stored is None or stored == "":
        return None
    if not stored.startswith(_PREFIX):
        log.warning("Quran secret stored without encryption prefix; treating as plaintext until re-saved")
        return stored
    token = stored[len(_PREFIX) :]
    try:
        return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise RuntimeError("Failed to decrypt Quran API secret — encryption key mismatch") from exc


def mask_secret(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 8:
        return "••••••••"
    return f"{value[:4]}…{value[-4:]}"


def redact_text(text: str | None) -> str:
    if not text:
        return ""
    out = str(text)
    for pat in _REDACT_PATTERNS:
        out = pat.sub(lambda m: (m.group(0).split()[0] + " [REDACTED]") if m.group(0) else "[REDACTED]", out)
    return out
