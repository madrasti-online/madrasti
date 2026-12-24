"""Stripe + PayPal + bank wire payment sessions. Falls back to local simulate when keys missing."""

from __future__ import annotations

import logging
from contextvars import ContextVar
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

import httpx

from app.core.config import settings

logger = logging.getLogger("madrasti.payments")

Provider = Literal["stripe", "paypal", "simulate", "bank_wire"]

# Per-request overlay from platform_settings DB (set by marketplace/fees modules)
_cfg_overlay: ContextVar[dict[str, str | None] | None] = ContextVar("pay_cfg", default=None)


def use_payment_config(cfg: dict[str, str | None] | None) -> None:
    _cfg_overlay.set(cfg)


def _p(key: str, default: str | None = None) -> str | None:
    overlay = _cfg_overlay.get() or {}
    if key in overlay and overlay[key] not in (None, ""):
        return overlay[key]
    return getattr(settings, key, default)


@dataclass
class PaymentSession:
    provider: Provider
    payment_ref: str
    pay_url: str
    raw: dict | None = None


def _flag_on(key: str, *, ready: bool) -> bool:
    raw = (_p(key) or "").strip().lower()
    if not raw:
        return ready
    return raw in ("1", "true", "yes", "on")


def available_providers() -> list[dict]:
    out: list[dict] = []
    stripe_key = (_p("stripe_secret_key") or "").strip()
    stripe_on = _flag_on("stripe_enabled", ready=bool(stripe_key))
    if stripe_key and stripe_on:
        out.append(
            {
                "id": "stripe",
                "label": "Card (Stripe)",
                "configured": True,
                "publishable_key": _p("stripe_publishable_key"),
            }
        )
    else:
        out.append({"id": "stripe", "label": "Card (Stripe)", "configured": False})
    paypal_ready = bool((_p("paypal_client_id") or "").strip() and (_p("paypal_client_secret") or "").strip())
    if paypal_ready and _flag_on("paypal_enabled", ready=True):
        out.append(
            {
                "id": "paypal",
                "label": "PayPal",
                "configured": True,
                "client_id": _p("paypal_client_id"),
                "mode": _p("paypal_mode") or "sandbox",
            }
        )
    else:
        out.append({"id": "paypal", "label": "PayPal", "configured": False})
    from app.services.bank_wire import bank_details_problem

    wire_cfg = {
        "bank_account_name": _p("bank_account_name"),
        "bank_name": _p("bank_name"),
        "bank_sort_code": _p("bank_sort_code"),
        "bank_account_number": _p("bank_account_number"),
        "bank_iban": _p("bank_iban"),
        "bank_bic": _p("bank_bic"),
    }
    wire_on = (_p("bank_wire_enabled") or "").strip().lower() in ("1", "true", "yes", "on")
    out.append(
        {
            "id": "bank_wire",
            "label": "Bank transfer",
            "configured": wire_on and bank_details_problem(wire_cfg) is None,
        }
    )
    allow_sim = settings.allow_simulate_payments and settings.environment != "production"
    if allow_sim:
        out.append(
            {
                "id": "simulate",
                "label": "Simulate payment (local)",
                "configured": True,
            }
        )
    return out


def _currency(override: str | None = None) -> str:
    from app.services.currency import normalize_currency

    if override:
        return normalize_currency(override)
    return normalize_currency(_p("payments_currency") or settings.payments_currency or "gbp")


def _hub() -> str:
    return settings.hub_public_url.rstrip("/")


def _api() -> str:
    return settings.api_public_url.rstrip("/")


def create_payment_session(
    *,
    provider: Provider,
    order_id: int,
    amount_gbp: Decimal,
    product_name: str,
    buyer_email: str,
    kind: str = "marketplace",  # marketplace | fee | hours
    currency: str | None = None,
) -> PaymentSession:
    if provider == "simulate" and (
        settings.environment == "production" or not settings.allow_simulate_payments
    ):
        raise ValueError("Simulate payments are disabled in this environment")
    cur = _currency(currency)
    if provider == "stripe":
        return _stripe_checkout(order_id, amount_gbp, product_name, buyer_email, kind, cur)
    if provider == "paypal":
        return _paypal_order(order_id, amount_gbp, product_name, kind, cur)
    if provider == "bank_wire":
        return _bank_wire(order_id, amount_gbp, product_name, kind, cur)
    return _simulate(order_id, kind)


def _bank_wire(
    order_id: int, amount_gbp: Decimal, product_name: str, kind: str, currency: str = "gbp"
) -> PaymentSession:
    from app.services.bank_wire import public_bank_details

    ref = f"wire_{kind}_{order_id}"
    details = public_bank_details(
        {
            "bank_account_name": _p("bank_account_name"),
            "bank_name": _p("bank_name"),
            "bank_sort_code": _p("bank_sort_code"),
            "bank_account_number": _p("bank_account_number"),
            "bank_iban": _p("bank_iban"),
            "bank_bic": _p("bank_bic"),
            "bank_instructions": _p("bank_instructions"),
        },
        enabled=True,
    )
    path = _pay_path(kind)
    return PaymentSession(
        provider="bank_wire",
        payment_ref=ref,
        pay_url=(
            f"{_hub()}{path}?order={order_id}&provider=bank_wire&ref={ref}"
            f"&amount={amount_gbp}&currency={currency}&product={product_name}"
        ),
        raw={
            "account_name": details["account_name"],
            "bank_name": details["bank_name"],
            "sort_code": details["sort_code"],
            "account_number": details["account_number"],
            "iban": details["iban"],
            "bic": details["bic"],
            "instructions": details["instructions"],
            "reference": ref,
            "amount_gbp": str(amount_gbp),
            "currency": currency,
        },
    )


def _pay_path(kind: str) -> str:
    if kind == "fee":
        return "/fees/pay"
    if kind == "hours":
        return "/hours/pay"
    return "/marketplace/pay"


def _simulate_allowed() -> bool:
    return settings.allow_simulate_payments and settings.environment != "production"


def simulate_allowed() -> bool:
    return _simulate_allowed()


def _simulate(order_id: int, kind: str = "marketplace") -> PaymentSession:
    if not _simulate_allowed():
        raise ValueError("Simulate payments are disabled in this environment")
    ref = f"sim_{kind}_{order_id}"
    return PaymentSession(
        provider="simulate",
        payment_ref=ref,
        pay_url=f"{_hub()}{_pay_path(kind)}?order={order_id}&provider=simulate&ref={ref}",
    )


def _stripe_checkout(
    order_id: int,
    amount_gbp: Decimal,
    product_name: str,
    buyer_email: str,
    kind: str = "marketplace",
    currency: str = "gbp",
) -> PaymentSession:
    key = (_p("stripe_secret_key") or "").strip()
    if not key:
        if _simulate_allowed():
            logger.warning("Stripe not configured — using simulate")
            return _simulate(order_id, kind)
        raise ValueError("Stripe is not configured")

    try:
        import stripe

        stripe.api_key = key
        unit_amount = int((amount_gbp * 100).quantize(Decimal("1")))
        meta_key = "madrasti_fee_id" if kind == "fee" else "madrasti_hours_id" if kind == "hours" else "madrasti_order_id"
        path = _pay_path(kind)
        session = stripe.checkout.Session.create(
            mode="payment",
            customer_email=buyer_email,
            line_items=[
                {
                    "quantity": 1,
                    "price_data": {
                        "currency": currency,
                        "unit_amount": unit_amount,
                        "product_data": {"name": product_name},
                    },
                }
            ],
            success_url=f"{_hub()}{path}?order={order_id}&provider=stripe&status=success&session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{_hub()}{path}?order={order_id}&provider=stripe&status=cancel",
            metadata={meta_key: str(order_id), "madrasti_kind": kind, "currency": currency},
            client_reference_id=f"{kind}:{order_id}",
        )
        return PaymentSession(
            provider="stripe",
            payment_ref=session.id,
            pay_url=session.url,
            raw={"id": session.id},
        )
    except ValueError:
        raise
    except Exception as exc:
        if _simulate_allowed():
            logger.exception("Stripe checkout failed — falling back to simulate")
            return _simulate(order_id, kind)
        logger.exception("Stripe checkout failed")
        raise ValueError(f"Stripe checkout failed: {exc}") from exc


def _paypal_base() -> str:
    if (_p("paypal_mode") or "sandbox").lower() == "live":
        return "https://api-m.paypal.com"
    return "https://api-m.sandbox.paypal.com"


def _paypal_token() -> str:
    client_id = (_p("paypal_client_id") or "").strip()
    secret = (_p("paypal_client_secret") or "").strip()
    if not client_id or not secret:
        raise RuntimeError("PayPal not configured")
    with httpx.Client(timeout=20) as client:
        res = client.post(
            f"{_paypal_base()}/v1/oauth2/token",
            data={"grant_type": "client_credentials"},
            auth=(client_id, secret),
            headers={"Accept": "application/json"},
        )
        res.raise_for_status()
        return res.json()["access_token"]


def _paypal_order(
    order_id: int,
    amount_gbp: Decimal,
    product_name: str,
    kind: str = "marketplace",
    currency: str = "gbp",
) -> PaymentSession:
    if not (_p("paypal_client_id") or "").strip():
        if _simulate_allowed():
            logger.warning("PayPal not configured — using simulate")
            return _simulate(order_id, kind)
        raise ValueError("PayPal is not configured")
    try:
        token = _paypal_token()
        amount = f"{amount_gbp.quantize(Decimal('0.01'))}"
        currency = (currency or _currency()).upper()
        path = _pay_path(kind)
        payload = {
            "intent": "CAPTURE",
            "purchase_units": [
                {
                    "reference_id": f"{kind}:{order_id}",
                    "description": product_name[:127],
                    "custom_id": f"{kind}:{order_id}",
                    "amount": {"currency_code": currency, "value": amount},
                }
            ],
            "application_context": {
                "brand_name": "Madrasti",
                "landing_page": "NO_PREFERENCE",
                "user_action": "PAY_NOW",
                "return_url": f"{_hub()}{path}?order={order_id}&provider=paypal&status=success",
                "cancel_url": f"{_hub()}{path}?order={order_id}&provider=paypal&status=cancel",
            },
        }
        with httpx.Client(timeout=20) as client:
            res = client.post(
                f"{_paypal_base()}/v2/checkout/orders",
                json=payload,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
            )
            res.raise_for_status()
            data = res.json()
        approve = next((l["href"] for l in data.get("links", []) if l.get("rel") == "approve"), None)
        if not approve:
            raise RuntimeError("PayPal approve link missing")
        return PaymentSession(
            provider="paypal",
            payment_ref=data["id"],
            pay_url=approve,
            raw=data,
        )
    except ValueError:
        raise
    except Exception as exc:
        if _simulate_allowed():
            logger.exception("PayPal order failed — falling back to simulate")
            return _simulate(order_id, kind)
        logger.exception("PayPal order failed")
        raise ValueError(f"PayPal checkout failed: {exc}") from exc


def capture_paypal(order_ref: str) -> dict:
    token = _paypal_token()
    with httpx.Client(timeout=20) as client:
        res = client.post(
            f"{_paypal_base()}/v2/checkout/orders/{order_ref}/capture",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
        res.raise_for_status()
        return res.json()


def verify_stripe_session(session_id: str) -> dict:
    key = (_p("stripe_secret_key") or "").strip()
    if not key:
        raise RuntimeError("Stripe not configured")
    import stripe

    stripe.api_key = key
    session = stripe.checkout.Session.retrieve(session_id)
    return {
        "id": session.id,
        "payment_status": session.payment_status,
        "madrasti_order_id": (session.metadata or {}).get("madrasti_order_id")
        or session.client_reference_id,
        "client_reference_id": session.client_reference_id,
    }


def refund_payment(provider: str, payment_ref: str, amount: Decimal | None = None, currency: str | None = None) -> dict:
    """Refund through the provider. Stripe refs may be a Checkout session (cs_…) or a PaymentIntent (pi_…);
    PayPal refs are the order id. Raises ValueError when the provider has no online refund."""
    ref = (payment_ref or "").strip()
    if provider == "stripe":
        key = (_p("stripe_secret_key") or "").strip()
        if not key:
            raise RuntimeError("Stripe is not configured")
        if not ref:
            raise RuntimeError("No Stripe payment reference on this order")
        import stripe

        stripe.api_key = key
        intent = ref
        if ref.startswith("cs_"):
            session = stripe.checkout.Session.retrieve(ref)
            intent = session.payment_intent if isinstance(session.payment_intent, str) else getattr(session.payment_intent, "id", None)
            if not intent:
                raise RuntimeError("This Stripe checkout has no completed payment to refund")
        params: dict = {"payment_intent": intent}
        if amount is not None:
            params["amount"] = int((amount * 100).quantize(Decimal("1")))
        refund = stripe.Refund.create(**params)
        return {"provider": "stripe", "refund_id": refund.id, "status": refund.status}
    if provider == "paypal":
        if not ref:
            raise RuntimeError("No PayPal order reference on this order")
        token = _paypal_token()
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
        with httpx.Client(timeout=20) as client:
            res = client.get(f"{_paypal_base()}/v2/checkout/orders/{ref}", headers=headers)
            res.raise_for_status()
            units = res.json().get("purchase_units") or []
            captures = ((units[0].get("payments") or {}).get("captures") or []) if units else []
            if not captures:
                raise RuntimeError("This PayPal order has no captured payment to refund")
            body: dict = {}
            if amount is not None:
                body["amount"] = {
                    "value": f"{amount.quantize(Decimal('0.01'))}",
                    "currency_code": (currency or _currency()).upper(),
                }
            res = client.post(
                f"{_paypal_base()}/v2/payments/captures/{captures[0]['id']}/refund", json=body, headers=headers
            )
            res.raise_for_status()
            data = res.json()
        return {"provider": "paypal", "refund_id": data.get("id"), "status": data.get("status")}
    raise ValueError("This payment method has no online refund — record it as a manual refund instead")
