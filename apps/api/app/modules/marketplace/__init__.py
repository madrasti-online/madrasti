from datetime import datetime, timezone
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, MarketplaceOrder, MarketplaceProduct, User
from app.modules.registry import ModuleSpec, register_module
from app.services.email_catalog import send_template
from app.services.payments import (
    available_providers,
    capture_paypal,
    create_payment_session,
    simulate_allowed,
    use_payment_config,
    verify_stripe_session,
)
from app.services.platform_settings import payment_config_dict


class CheckoutBody(BaseModel):
    product_id: int
    quantity: int = Field(default=1, ge=1, le=20)
    buyer_email: EmailStr
    buyer_name: str = Field(min_length=1, max_length=200)
    provider: Literal["stripe", "paypal", "simulate", "bank_wire"] = "simulate"


class ConfirmBody(BaseModel):
    order_id: int
    provider: Literal["stripe", "paypal", "simulate", "bank_wire"]
    payment_ref: str | None = None
    session_id: str | None = None  # Stripe Checkout session id


class ProductBody(BaseModel):
    slug: str = Field(min_length=2, max_length=200)
    name: str = Field(min_length=1, max_length=200)
    vendor: str = Field(min_length=1, max_length=200)
    category: str | None = None
    description: str | None = None
    price_gbp: Decimal = Field(gt=0)
    stock: int = Field(default=0, ge=0)
    image_url: str | None = None
    status: str = "Active"


def _product_out(p: MarketplaceProduct) -> dict:
    return {
        "id": p.id,
        "slug": p.slug,
        "name": p.name,
        "vendor": p.vendor,
        "category": p.category,
        "description": p.description,
        "price_gbp": float(p.price_gbp),
        "price_label": f"£{p.price_gbp:.2f}",
        "stock": p.stock,
        "image_url": p.image_url,
        "status": p.status if p.stock > 0 else "Out of stock",
    }


def _order_out(o: MarketplaceOrder, product: MarketplaceProduct | None = None) -> dict:
    return {
        "id": o.id,
        "buyer_email": o.buyer_email,
        "buyer_name": o.buyer_name,
        "product_id": o.product_id,
        "quantity": o.quantity,
        "total_gbp": float(o.total_gbp),
        "status": o.status,
        "payment_provider": o.payment_provider,
        "payment_ref": o.payment_ref,
        "paid_at": o.paid_at.isoformat() if o.paid_at else None,
        "product": _product_out(product) if product else None,
    }


async def _mark_paid(db: AsyncSession, order: MarketplaceOrder, product: MarketplaceProduct) -> None:
    if order.status == "paid":
        return
    if product.stock < order.quantity:
        raise HTTPException(status_code=409, detail="Insufficient stock to fulfill paid order")
    product.stock -= order.quantity
    order.status = "paid"
    order.paid_at = datetime.now(timezone.utc)
    from app.services.tutor_credits import fulfill_paid_pack

    await fulfill_paid_pack(db, order, product)
    await db.commit()
    await db.refresh(order)
    send_template(
        "order_paid",
        order.buyer_email,
        name=order.buyer_name,
        order_no=f"#{order.id}",
        product=product.name,
        quantity=str(order.quantity),
        total=f"£{order.total_gbp:.2f}",
        provider=_PROVIDER_LABELS.get(order.payment_provider or "", order.payment_provider or ""),
    )


_PROVIDER_LABELS = {"stripe": "Card (Stripe)", "paypal": "PayPal", "bank_wire": "Bank transfer", "simulate": "Test payment"}


def register(router: APIRouter) -> None:
    @router.get("/payments/methods")
    async def payment_methods(db: AsyncSession = Depends(get_db)) -> dict:
        use_payment_config(await payment_config_dict(db))
        return {"currency": settings.payments_currency, "providers": available_providers()}

    @router.get("/products")
    async def list_products(
        q: str | None = None,
        category: str | None = None,
        limit: int = Query(48, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
    ) -> list[dict]:
        stmt = select(MarketplaceProduct).where(MarketplaceProduct.status == "Active")
        if category:
            stmt = stmt.where(MarketplaceProduct.category == category)
        if q:
            like = f"%{q}%"
            stmt = stmt.where(
                or_(
                    MarketplaceProduct.name.ilike(like),
                    MarketplaceProduct.vendor.ilike(like),
                    MarketplaceProduct.category.ilike(like),
                )
            )
        rows = (
            await db.execute(stmt.order_by(MarketplaceProduct.name).limit(limit))
        ).scalars().all()
        return [_product_out(p) for p in rows]

    @router.get("/products/{slug}")
    async def get_product(slug: str, db: AsyncSession = Depends(get_db)) -> dict:
        p = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.slug == slug))
        ).scalar_one_or_none()
        if p is None:
            raise HTTPException(status_code=404, detail="Product not found")
        return _product_out(p)

    @router.get("/orders/{order_id}")
    async def get_order(order_id: int, ref: str | None = None, db: AsyncSession = Depends(get_db)) -> dict:
        order = (
            await db.execute(select(MarketplaceOrder).where(MarketplaceOrder.id == order_id))
        ).scalar_one_or_none()
        if order is None or not ref or ref != order.payment_ref:
            raise HTTPException(status_code=404, detail="Order not found")
        product = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.id == order.product_id))
        ).scalar_one_or_none()
        return _order_out(order, product)

    @router.post("/checkout", status_code=201)
    async def checkout(
        payload: CheckoutBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if (user.email or "").lower() != str(payload.buyer_email).lower() and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Checkout email must match the signed-in account")
        p = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.id == payload.product_id))
        ).scalar_one_or_none()
        if p is None or p.status != "Active":
            raise HTTPException(status_code=404, detail="Product not found")
        if p.stock < payload.quantity:
            raise HTTPException(status_code=409, detail="Insufficient stock")

        total = (p.price_gbp * payload.quantity).quantize(Decimal("0.01"))
        order = MarketplaceOrder(
            buyer_email=payload.buyer_email.lower(),
            buyer_name=payload.buyer_name.strip(),
            product_id=p.id,
            quantity=payload.quantity,
            total_gbp=total,
            status="pending",
            payment_provider=payload.provider,
        )
        db.add(order)
        await db.flush()

        use_payment_config(await payment_config_dict(db))
        try:
            session = create_payment_session(
                provider=payload.provider,
                order_id=order.id,
                amount_gbp=total,
                product_name=p.name,
                buyer_email=order.buyer_email,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        order.payment_provider = session.provider
        order.payment_ref = session.payment_ref
        if session.provider == "bank_wire":
            order.status = "awaiting_wire"
        await db.commit()
        await db.refresh(order)

        send_template(
            "order_payment_link",
            order.buyer_email,
            name=order.buyer_name,
            order_no=f"#{order.id}",
            product=p.name,
            quantity=str(order.quantity),
            total=f"£{total:.2f}",
            provider=_PROVIDER_LABELS.get(session.provider, session.provider),
            pay_url=session.pay_url or "",
        )
        return {
            **_order_out(order, p),
            "pay_url": session.pay_url,
            "message": f"Order created — pay with {session.provider}",
        }

    @router.post("/payments/confirm")
    async def confirm_payment(payload: ConfirmBody, db: AsyncSession = Depends(get_db)) -> dict:
        order = (
            await db.execute(select(MarketplaceOrder).where(MarketplaceOrder.id == payload.order_id))
        ).scalar_one_or_none()
        if order is None:
            raise HTTPException(status_code=404, detail="Order not found")
        product = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.id == order.product_id))
        ).scalar_one_or_none()
        if product is None:
            raise HTTPException(status_code=404, detail="Product missing")

        if order.status == "paid":
            return {**_order_out(order, product), "message": "Already paid"}

        use_payment_config(await payment_config_dict(db))

        if payload.provider == "simulate":
            if not simulate_allowed():
                raise HTTPException(status_code=400, detail="Simulated payments are disabled")
            if order.payment_ref and payload.payment_ref and payload.payment_ref != order.payment_ref:
                raise HTTPException(status_code=400, detail="Invalid simulate ref")
            await _mark_paid(db, order, product)
            return {**_order_out(order, product), "message": "Simulated payment captured"}

        if payload.provider == "bank_wire":
            if order.payment_provider != "bank_wire":
                raise HTTPException(status_code=400, detail="This order was not placed for bank transfer")
            order.status = "awaiting_wire"
            order.payment_provider = "bank_wire"
            await db.commit()
            await db.refresh(order)
            return {
                **_order_out(order, product),
                "message": "Awaiting bank transfer — use the payment reference on your transfer",
                "bank": (await payment_config_dict(db)),
            }

        if payload.provider == "stripe":
            session_id = payload.session_id or payload.payment_ref or order.payment_ref
            if not session_id:
                raise HTTPException(status_code=400, detail="session_id required")
            try:
                info = verify_stripe_session(session_id)
            except Exception as exc:
                raise HTTPException(status_code=400, detail=f"Stripe verify failed: {exc}") from exc
            if info.get("client_reference_id") != f"marketplace:{order.id}":
                raise HTTPException(status_code=400, detail="This payment does not belong to this order")
            if info.get("payment_status") != "paid":
                raise HTTPException(status_code=402, detail=f"Stripe status: {info.get('payment_status')}")
            order.payment_ref = info["id"]
            await _mark_paid(db, order, product)
            return {**_order_out(order, product), "message": "Stripe payment confirmed"}

        if payload.provider == "paypal":
            ref = payload.payment_ref or order.payment_ref
            if not ref:
                raise HTTPException(status_code=400, detail="payment_ref required")
            if order.payment_ref and ref != order.payment_ref:
                raise HTTPException(status_code=400, detail="This payment does not belong to this order")
            try:
                captured = capture_paypal(ref)
            except Exception as exc:
                raise HTTPException(status_code=400, detail=f"PayPal capture failed: {exc}") from exc
            status = captured.get("status")
            if status not in ("COMPLETED", "APPROVED"):
                # capture response status should be COMPLETED
                if status != "COMPLETED":
                    raise HTTPException(status_code=402, detail=f"PayPal status: {status}")
            order.payment_ref = captured.get("id") or ref
            await _mark_paid(db, order, product)
            return {**_order_out(order, product), "message": "PayPal payment captured"}

        raise HTTPException(status_code=400, detail="Unknown provider")

    @router.post("/webhooks/stripe")
    async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
        """Stripe checkout.session.completed for shop orders and school fee invoices.
        Keys come from Platform settings (admin), falling back to .env."""
        payload = await request.body()
        sig = request.headers.get("stripe-signature", "")
        cfg = await payment_config_dict(db)
        secret = (cfg.get("stripe_webhook_secret") or "").strip()
        api_key = (cfg.get("stripe_secret_key") or "").strip()
        if not secret or not api_key:
            raise HTTPException(status_code=503, detail="Stripe webhooks not configured")
        try:
            import stripe

            stripe.api_key = api_key
            event = stripe.Webhook.construct_event(payload, sig, secret)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Webhook error: {exc}") from exc

        if event["type"] in {"customer.subscription.deleted", "customer.subscription.updated"}:
            from app.models import SchoolSubscription

            obj = event["data"]["object"]
            sub_id = obj.get("id")
            if sub_id:
                row = (
                    await db.execute(
                        select(SchoolSubscription).where(SchoolSubscription.stripe_subscription_id == sub_id)
                    )
                ).scalar_one_or_none()
                if row is not None:
                    status = str(obj.get("status") or "")
                    if event["type"] == "customer.subscription.deleted" or status in {"canceled", "unpaid", "incomplete_expired"}:
                        row.status = "Cancelled"
                    elif status in {"active", "trialing"}:
                        row.status = "Trial" if status == "trialing" else "Active"
                    await db.commit()
            return {"ok": True}

        if event["type"] != "checkout.session.completed":
            return {"ok": True, "ignored": event["type"]}
        session = event["data"]["object"]
        meta = session.get("metadata") or {}
        if meta.get("madrasti_kind") == "school_modules":
            from app.models import Organisation
            from app.services.school_modules import activate_modules, list_offers

            paid = session.get("payment_status") in ("paid", "no_payment_required") or session.get("status") == "complete"
            org_id = meta.get("organisation_id")
            codes = [part for part in str(meta.get("module_codes") or "").split(",") if part]
            if paid and org_id and str(org_id).isdigit() and codes:
                org = await db.get(Organisation, int(org_id))
                if org is not None:
                    offers = {row.code: row for row in await list_offers(db, active_only=False)}
                    await activate_modules(
                        db,
                        org,
                        codes,
                        amount_by_code={code: offers[code].price_gbp for code in codes if code in offers},
                    )
                    await db.commit()
            return {"ok": True}
        if session.get("mode") == "subscription" or meta.get("madrasti_kind") == "school_subscription":
            from app.models import Organisation, SubscriptionPackage
            from app.services.school_packages import activate_school_package

            org_id = meta.get("organisation_id")
            package_code = meta.get("package_code")
            if org_id and str(org_id).isdigit() and package_code:
                org = await db.get(Organisation, int(org_id))
                pkg = (
                    await db.execute(select(SubscriptionPackage).where(SubscriptionPackage.code == package_code))
                ).scalar_one_or_none()
                if org is not None and pkg is not None:
                    await activate_school_package(
                        db,
                        org,
                        pkg,
                        status="Active",
                        stripe_subscription_id=session.get("subscription"),
                        stripe_customer_id=session.get("customer"),
                    )
                    await db.commit()
            return {"ok": True}
        if session.get("payment_status") != "paid":
            return {"ok": True, "ignored": "not paid"}
        kind, _, ref_id = str(session.get("client_reference_id") or "").partition(":")
        fee_id = meta.get("madrasti_fee_id") or (ref_id if kind == "fee" else None)
        order_id = meta.get("madrasti_order_id") or (ref_id if kind == "marketplace" else None)

        if meta.get("madrasti_kind") == "addon" or kind == "addon":
            from app.models import Entitlement, EntitlementStatus, ModuleDefinition

            org_id = meta.get("organisation_id") or (ref_id.split(":")[0] if kind == "addon" else None)
            module_code = meta.get("module_code") or (ref_id.split(":")[1] if kind == "addon" and ":" in ref_id else None)
            if org_id and str(org_id).isdigit() and module_code:
                mod = (
                    await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == module_code))
                ).scalar_one_or_none()
                if mod is not None:
                    ent = (
                        await db.execute(
                            select(Entitlement).where(
                                Entitlement.organisation_id == int(org_id),
                                Entitlement.module_code == module_code,
                            )
                        )
                    ).scalar_one_or_none()
                    if ent is None:
                        db.add(
                            Entitlement(
                                module_id=mod.id,
                                module_code=module_code,
                                organisation_id=int(org_id),
                                status=EntitlementStatus.active,
                            )
                        )
                    else:
                        ent.status = EntitlementStatus.active
                    await db.commit()
            return {"ok": True}

        if fee_id and str(fee_id).isdigit():
            from app.models import FeeInvoice, Organisation
            from app.modules.fees import finalize_fee_paid

            inv = await db.get(FeeInvoice, int(fee_id))
            if inv is not None and inv.status not in ("Paid", "Cancelled"):
                org = await db.get(Organisation, inv.organisation_id)
                inv.payment_ref = session.get("id")
                await finalize_fee_paid(db, inv, org, "stripe")
            return {"ok": True}

        if order_id and str(order_id).isdigit():
            order = await db.get(MarketplaceOrder, int(order_id))
            if order and order.status != "paid":
                product = await db.get(MarketplaceProduct, order.product_id)
                if product:
                    order.payment_provider = "stripe"
                    order.payment_ref = session.get("id")
                    await _mark_paid(db, order, product)
        return {"ok": True}

    def _require_product_admin(user: User) -> None:
        if settings.environment != "development" and user.global_role != GlobalRole.platform_admin:
            raise HTTPException(status_code=403, detail="Admin only")

    @router.get("/admin/products")
    async def admin_list_products(
        q: str | None = None,
        limit: int = Query(100, ge=1, le=300),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        _require_product_admin(user)
        stmt = select(MarketplaceProduct).order_by(MarketplaceProduct.id.desc()).limit(limit)
        if q:
            like = f"%{q.strip()}%"
            stmt = stmt.where(
                or_(
                    MarketplaceProduct.name.ilike(like),
                    MarketplaceProduct.vendor.ilike(like),
                    MarketplaceProduct.slug.ilike(like),
                )
            )
        rows = (await db.execute(stmt)).scalars().all()
        return [_product_out(p) for p in rows]

    @router.post("/products", status_code=201)
    async def create_product(
        payload: ProductBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_product_admin(user)
        exists = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.slug == payload.slug))
        ).scalar_one_or_none()
        if exists:
            raise HTTPException(status_code=409, detail="Slug already exists")
        p = MarketplaceProduct(
            slug=payload.slug,
            name=payload.name,
            vendor=payload.vendor,
            category=payload.category,
            description=payload.description,
            price_gbp=payload.price_gbp,
            stock=payload.stock,
            image_url=payload.image_url,
            status=payload.status,
        )
        db.add(p)
        await db.commit()
        await db.refresh(p)
        return _product_out(p)

    @router.patch("/products/{product_id}")
    async def patch_product(
        product_id: int,
        payload: ProductBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        _require_product_admin(user)
        p = (
            await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.id == product_id))
        ).scalar_one_or_none()
        if p is None:
            raise HTTPException(status_code=404, detail="Product not found")
        if payload.slug != p.slug:
            clash = (
                await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.slug == payload.slug))
            ).scalar_one_or_none()
            if clash:
                raise HTTPException(status_code=409, detail="Slug already exists")
        p.slug = payload.slug
        p.name = payload.name
        p.vendor = payload.vendor
        p.category = payload.category
        p.description = payload.description
        p.price_gbp = payload.price_gbp
        p.stock = payload.stock
        p.image_url = payload.image_url
        p.status = payload.status
        await db.commit()
        await db.refresh(p)
        return _product_out(p)


register_module(
    ModuleSpec(
        code="marketplace",
        name="Marketplace",
        description="Products with Stripe, PayPal, and local simulate checkout",
        default_enabled=True,
        register=register,
    )
)
