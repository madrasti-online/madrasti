"""Phase 1 smoke tests — no live QF credentials required.

Run from apps/api: python scripts/test_quran_phase1_smoke.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from cryptography.fernet import Fernet

from app.modules.quran.crypto import encrypt_secret, decrypt_secret, redact_text, mask_secret
from app.modules.quran.coverage import _is_priority, _segments_complete
from app.core import config as config_mod


def test_crypto_roundtrip() -> None:
    key = Fernet.generate_key().decode()
    config_mod.get_settings.cache_clear()
    # Patch settings object used by crypto
    from app.modules.quran import crypto as crypto_mod

    crypto_mod._fernet.cache_clear()
    config_mod.settings.quran_qf_credentials_key = key
    cipher = encrypt_secret("super-secret-value")
    assert cipher.startswith("qfenc:v1:")
    assert "super-secret-value" not in cipher
    assert decrypt_secret(cipher) == "super-secret-value"
    assert mask_secret("abcdefghijklmnop") == "abcd…mnop"


def test_redaction() -> None:
    raw = "access_token=abc123XYZ client_secret: hunter2 Bearer eyJhbGciOiJIUzI1NiJ9.xx"
    out = redact_text(raw)
    assert "hunter2" not in out
    assert "eyJhbGciOiJIUzI1NiJ9" not in out


def test_priority_matching() -> None:
    assert _is_priority("Mishary Rashid Alafasy", "Murattal")[0]
    assert _is_priority("Maher Al Muaiqly", None)[0]
    ok, key = _is_priority("Mohammed Siddiq Al-Minshawi", "Murattal")
    assert ok and key == "minshawi_murattal"
    assert not _is_priority("Mohammed Siddiq Al-Minshawi", "Mujawwad")[0]


def test_segments() -> None:
    assert _segments_complete([[1, 0, 100], [2, 110, 200]])
    assert not _segments_complete([[1], [2, 3]])
    assert not _segments_complete([])


def main() -> None:
    test_crypto_roundtrip()
    test_redaction()
    test_priority_matching()
    test_segments()
    print("OK: quran phase1 smoke tests passed")


if __name__ == "__main__":
    main()
