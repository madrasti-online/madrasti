import { api } from "./client";
import { openWebLink, roleDashboard } from "./roleDashboard";

type Provider = "stripe" | "paypal" | "bank_wire" | "simulate";

export async function listPayProviders() {
  const res = await roleDashboard.paymentMethods();
  return res.providers.filter((p) => p.configured && ["stripe", "paypal", "bank_wire", "simulate"].includes(p.id));
}

export async function startPackCheckout(opts: {
  productId: number;
  email: string;
  name: string;
  provider: Provider;
}) {
  const order = await api<{ id: number; payment_ref: string; pay_url?: string }>("/modules/marketplace/checkout", {
    method: "POST",
    body: JSON.stringify({
      product_id: opts.productId,
      quantity: 1,
      buyer_email: opts.email,
      buyer_name: opts.name,
      provider: opts.provider,
    }),
  });
  if (!order.pay_url) throw new Error("Checkout did not return a payment page.");
  await openWebLink(order.pay_url);
  return order;
}
