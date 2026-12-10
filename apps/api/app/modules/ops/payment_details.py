"""Private tutor payout fields. Registration used different keys from the wallet."""
import json

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import TutorProfile


_REGISTRATION_BANK_KEYS = {
    "account_name": "holder", "bank_name": "bank", "sort_code": "sort",
    "account_number": "account", "iban": "iban",
}


class PaymentDetailsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    account_name: str | None = Field(default=None, max_length=200)
    bank_name: str | None = Field(default=None, max_length=200)
    sort_code: str | None = Field(default=None, max_length=64)
    account_number: str | None = Field(default=None, max_length=128)
    iban: str | None = Field(default=None, max_length=64)
    paypal_email: EmailStr | None = None
    confirm_registration_bank: bool = False


def _object(raw: str | None) -> dict:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if data is None:
            return {}
        if isinstance(data, dict):
            return data
    except ValueError:
        pass
    # Do not silently replace unrecognised stored details with an empty form.
    raise HTTPException(409, "Could not read the saved payment details")


def _registration_bank(bank: dict, details: dict) -> dict:
    # Never fill holes in one account with routing information from another one.
    if bank.keys() & _REGISTRATION_BANK_KEYS.keys():
        return {}
    return {key: details[alias] for key, alias in _REGISTRATION_BANK_KEYS.items()
            if isinstance(details.get(alias), str) and details[alias].strip()}


def patch_wallet_bank(tp: TutorProfile, updates: dict | None) -> None:
    bank = _object(tp.bank_details_json)
    # Explicit clears must not resurrect the account from registration.
    bank.update(updates if updates is not None else dict.fromkeys(_REGISTRATION_BANK_KEYS))
    tp.bank_details_json = json.dumps(bank, ensure_ascii=False)


def fields(tp: TutorProfile) -> dict:
    bank, details = _object(tp.bank_details_json), _object(tp.details_json)
    legacy = _registration_bank(bank, details)
    values = {key: (legacy or bank).get(key) for key in _REGISTRATION_BANK_KEYS}
    values["paypal_email"] = details.get("paypal")
    return {**{key: value if isinstance(value, str) else None for key, value in values.items()},
            "bank_from_registration": bool(legacy)}


def apply(tp: TutorProfile, patch: PaymentDetailsPatch) -> None:
    """Keep unknown fields and explicit clears; never modify a payout request."""
    updates = patch.model_dump(exclude_unset=True)
    bank, details = _object(tp.bank_details_json), _object(tp.details_json)
    if updates.keys() & _REGISTRATION_BANK_KEYS.keys() or patch.confirm_registration_bank:
        # Adopt legacy information only on an explicit bank save, never browsing or saving PayPal.
        bank.update(_registration_bank(bank, details))
        bank.update({key: value or None for key, value in updates.items() if key in _REGISTRATION_BANK_KEYS})
        tp.bank_details_json = json.dumps(bank, ensure_ascii=False)
    if "paypal_email" in updates:
        details["paypal"] = updates["paypal_email"]
        tp.details_json = json.dumps(details, ensure_ascii=False)
