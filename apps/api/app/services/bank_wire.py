"""Bank-transfer details shown to a payer. Login credentials are not bank details."""

from __future__ import annotations

import re

_SORT = re.compile(r"^\d{2}-?\d{2}-?\d{2}$")
_ACCOUNT = re.compile(r"^\d{6,10}$")
_IBAN = re.compile(r"^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$")
_BIC = re.compile(r"^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}(?:[A-Z0-9]{3})?$")

BANK_KEYS = (
    "bank_account_name",
    "bank_name",
    "bank_sort_code",
    "bank_account_number",
    "bank_iban",
    "bank_bic",
    "bank_instructions",
)


def _digits_and_hyphens(value: str) -> str:
    return re.sub(r"\s+", "", value or "")


def _iban(value: str) -> str:
    return re.sub(r"\s+", "", value or "").upper()


def bank_details_problem(cfg: dict) -> str | None:
    name = (cfg.get("bank_account_name") or "").strip()
    bank = (cfg.get("bank_name") or "").strip()
    sort_code = _digits_and_hyphens(cfg.get("bank_sort_code") or "")
    account = _digits_and_hyphens(cfg.get("bank_account_number") or "")
    iban = _iban(cfg.get("bank_iban") or "")
    bic = _digits_and_hyphens(cfg.get("bank_bic") or "").upper()
    identity = " ".join((name, bank, sort_code, account, iban, bic))
    if "@" in identity:
        return "Bank details cannot contain an email address"
    if not name or not any(ch.isalpha() for ch in name):
        return "Enter the bank account name"
    if not bank or not any(ch.isalpha() for ch in bank):
        return "Enter the bank name"
    if sort_code and not _SORT.fullmatch(sort_code):
        return "Sort code must be 6 digits"
    if account and not _ACCOUNT.fullmatch(account):
        return "Account number must be digits only"
    iban_ok = bool(iban and 15 <= len(iban) <= 34 and _IBAN.fullmatch(iban))
    if iban and not iban_ok:
        return "IBAN looks incomplete"
    if bic and not _BIC.fullmatch(bic):
        return "BIC looks incomplete"
    uk = bool(sort_code and account and _SORT.fullmatch(sort_code) and _ACCOUNT.fullmatch(account))
    if not uk and not iban_ok:
        return "Set a sort code and account number, or an IBAN"
    return None


def public_bank_details(cfg: dict, *, enabled: bool) -> dict:
    problem = bank_details_problem(cfg)
    ready = enabled and problem is None
    if not ready:
        return {
            "enabled": enabled,
            "ready": False,
            "account_name": "",
            "bank_name": "",
            "sort_code": "",
            "account_number": "",
            "iban": "",
            "bic": "",
            "instructions": "",
        }
    instructions = (cfg.get("bank_instructions") or "").strip() or "Pay by bank transfer and use the payment reference."
    return {
        "enabled": enabled,
        "ready": True,
        "account_name": (cfg.get("bank_account_name") or "").strip(),
        "bank_name": (cfg.get("bank_name") or "").strip(),
        "sort_code": (cfg.get("bank_sort_code") or "").strip(),
        "account_number": (cfg.get("bank_account_number") or "").strip(),
        "iban": (cfg.get("bank_iban") or "").strip(),
        "bic": (cfg.get("bank_bic") or "").strip(),
        "instructions": instructions,
    }
