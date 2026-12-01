import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { products as catalogProducts } from "@/data/catalog";
import { PageShell } from "@/components/site/SiteHeader";
import { API_BASE, checkoutProduct, fetchProducts, type ApiProduct } from "@/lib/api";

type PayMethod = { id: string; label: string; configured: boolean };

export const Route = createFileRoute("/marketplace")({
  head: () => ({
    meta: [
      { title: "Marketplace — Madrasti" },
      { name: "description", content: "Books, games, gifts and school supplies from trusted vendors." },
      { property: "og:title", content: "Marketplace — Madrasti" },
      { property: "og:description", content: "Books, games, gifts and school supplies from trusted vendors." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MarketplacePage,
});

function MarketplacePage() {
  const [apiProducts, setApiProducts] = useState<ApiProduct[] | null>(null);
  const [methods, setMethods] = useState<PayMethod[]>([]);
  const [provider, setProvider] = useState<"stripe" | "paypal" | "simulate" | "bank_wire">("stripe");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    void fetchProducts()
      .then(setApiProducts)
      .catch(() => setApiProducts([]));
    void fetch(`${API_BASE}/modules/marketplace/payments/methods`)
      .then((r) => r.json())
      .then((d) => {
        const list = (d.providers || []) as PayMethod[];
        setMethods(list);
        const preferred =
          list.find((m) => m.id === "stripe" && m.configured) ||
          list.find((m) => m.id === "paypal" && m.configured) ||
          list.find((m) => m.id === "bank_wire" && m.configured) ||
          list.find((m) => m.id === "simulate" && m.configured) ||
          list.find((m) => m.configured) ||
          list[0];
        if (preferred) setProvider(preferred.id as typeof provider);
      })
      .catch(() => setMethods([]));
  }, []);

  const checkout = async (p: ApiProduct) => {
    setBusyId(p.id);
    try {
      const order = await checkoutProduct({
        product_id: p.id,
        quantity: 1,
        buyer_email: buyerEmail.trim(),
        buyer_name: buyerName.trim(),
        provider,
      });
      toast.success(`Order #${order.id} · £${order.total_gbp.toFixed(2)}`);
      if (order.pay_url) {
        window.location.href = order.pay_url;
        return;
      }
      const fresh = await fetchProducts();
      setApiProducts(fresh);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
    } finally {
      setBusyId(null);
    }
  };

  const list =
    apiProducts && apiProducts.length > 0
      ? apiProducts.map((p) => ({
          key: p.slug,
          name: p.name,
          vendor: p.vendor,
          category: p.category || "General",
          price: p.price_label,
          img: p.image_url || catalogProducts.find((c) => c.slug === p.slug)?.img || catalogProducts[0]?.img,
          shipping: p.stock > 0 ? `In stock · ${p.stock} left` : "Out of stock",
          api: p,
        }))
      : catalogProducts.map((p) => ({
          key: p.slug,
          name: p.name,
          vendor: p.vendor,
          category: p.category,
          price: p.price,
          img: p.img,
          shipping: p.shipping,
          api: null as ApiProduct | null,
        }));

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl px-6 py-12">
        <h1 className="reveal text-4xl font-extrabold">Marketplace</h1>
        <p className="mt-2 text-muted-foreground">Books, games, gifts and school supplies. Checkout uses your configured payment methods.</p>

        <div className="mt-6 grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-3">
          <label className="text-sm font-medium">
            Name
            <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} />
          </label>
          <label className="text-sm font-medium">
            Email
            <input className="mt-1 w-full rounded-md border bg-background px-3 py-2" type="email" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} />
          </label>
          <label className="text-sm font-medium">
            Payment method
            <select
              className="mt-1 w-full rounded-md border bg-background px-3 py-2"
              value={provider}
              onChange={(e) => setProvider(e.target.value as typeof provider)}
            >
              {methods.map((m) => (
                <option key={m.id} value={m.id} disabled={!m.configured}>
                  {m.label}{!m.configured ? " (not configured)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {list.map((p, k) => (
            <div
              key={p.key}
              className="reveal group rounded-3xl border bg-card p-4 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[var(--shadow-soft)]"
              style={{ transitionDelay: `${k * 80}ms` }}
            >
              <div className="overflow-hidden rounded-2xl">
                <img src={p.img} alt={p.name} className="aspect-square w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </div>
              <div className="mt-3 text-xs font-semibold text-primary">{p.category}</div>
              <h2 className="font-semibold">{p.name}</h2>
              <div className="text-xs text-muted-foreground">
                by {p.vendor} · {p.shipping}
              </div>
              <div className="mt-2 flex items-center justify-between">
                <b className="text-lg text-primary">{p.price}</b>
                <button
                  disabled={!p.api || busyId === p.api.id || p.api.stock <= 0}
                  onClick={() => p.api && void checkout(p.api)}
                  className="rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  {p.api ? (busyId === p.api.id ? "…" : "Buy") : "Demo"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageShell>
  );
}
