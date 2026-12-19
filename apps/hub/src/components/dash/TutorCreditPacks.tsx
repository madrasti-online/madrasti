import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx } from "@/lib/i18n";

type Pack = { id: number; kind: string; title: string; quantity: number; price_label: string; marketplace_product_id: number | null };

function headers(): HeadersInit {
  const t = getAccessToken();
  return { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
}

export function TutorCreditPacks() {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [kind, setKind] = useState<"hours" | "reviews">("reviews");
  const [title, setTitle] = useState("");
  const [quantity, setQuantity] = useState(5);
  const [price, setPrice] = useState("25");
  const [error, setError] = useState("");

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/tutor/credit-packs`, { headers: headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
    setPacks(data.packs || []);
  };

  useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const save = async () => {
    setError("");
    const res = await fetch(`${API_BASE}/modules/ops/tutor/credit-packs`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ kind, title: title || (kind === "hours" ? "Live hour pack" : "Review pack"), quantity, price_gbp: Number(price) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(typeof data.detail === "string" ? data.detail : "Save failed");
      return;
    }
    setTitle("");
    await load();
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold">{tx("Hour and review packs", "باقات الساعات والمراجعات")}</h1>
      <div className="grid gap-2 rounded-2xl border bg-white p-4 sm:grid-cols-4">
        <select className="rounded-xl border p-2" value={kind} onChange={(e) => setKind(e.target.value as "hours" | "reviews")}>
          <option value="reviews">{tx("Review pack", "باقة مراجعات")}</option>
          <option value="hours">{tx("Hour pack", "باقة ساعات")}</option>
        </select>
        <input className="rounded-xl border p-2" placeholder={tx("Title", "العنوان")} value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="rounded-xl border p-2" type="number" min={1} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        <input className="rounded-xl border p-2" value={price} onChange={(e) => setPrice(e.target.value)} />
        <button type="button" className="rounded-xl bg-[#11818f] px-4 py-2 font-bold text-white sm:col-span-4" onClick={() => void save()}>
          {tx("Publish pack", "انشر الباقة")}
        </button>
      </div>
      {error ? <p className="text-sm font-semibold text-[#b33b3b]">{error}</p> : null}
      <ul className="space-y-2">
        {packs.map((p) => (
          <li key={p.id} className="rounded-xl border bg-white px-4 py-3 text-sm">
            <b>{p.title}</b> · {p.kind} · {p.quantity} · {p.price_label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ParentTutorPacks() {
  const [packs, setPacks] = useState<Array<Pack & { tutor_profile_id: number }>>([]);
  const [balances, setBalances] = useState<Array<{ tutor_name?: string; remaining_live_hours: number; remaining_recitation_reviews: number }>>([]);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    void (async () => {
      const [p, b] = await Promise.all([
        fetch(`${API_BASE}/modules/ops/tutor-packs`).then((r) => r.json()),
        fetch(`${API_BASE}/modules/ops/me/tutor-balances`, { headers: headers() }).then((r) => r.json()),
      ]);
      setPacks(p.packs || []);
      setBalances(b.balances || []);
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const buy = async (productId: number | null) => {
    if (!productId) return;
    setError("");
    const res = await fetch(`${API_BASE}/modules/marketplace/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        quantity: 1,
        buyer_email: email,
        buyer_name: email,
        provider: "simulate",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(typeof data.detail === "string" ? data.detail : "Checkout failed");
      return;
    }
    const confirm = await fetch(`${API_BASE}/modules/marketplace/payments/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order_id: data.id, provider: "simulate", payment_ref: data.payment_ref }),
    });
    const paid = await confirm.json().catch(() => ({}));
    if (!confirm.ok) {
      setError(typeof paid.detail === "string" ? paid.detail : "Payment failed");
      return;
    }
    const bal = await fetch(`${API_BASE}/modules/ops/me/tutor-balances`, { headers: headers() }).then((r) => r.json());
    setBalances(bal.balances || []);
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-extrabold">{tx("Tutor packs", "باقات المعلمين")}</h1>
      <input className="w-full max-w-md rounded-xl border p-2" placeholder={tx("Account email", "بريد الحساب")} value={email} onChange={(e) => setEmail(e.target.value)} />
      {error ? <p className="text-sm font-semibold text-[#b33b3b]">{error}</p> : null}
      <div className="grid gap-2 sm:grid-cols-2">
        {balances.map((b, i) => (
          <div key={i} className="rounded-xl border bg-white p-3 text-sm">
            <b>{b.tutor_name || tx("Tutor", "معلم")}</b>
            <div>
              {tx("Hours", "ساعات")}: {b.remaining_live_hours} · {tx("Reviews", "مراجعات")}: {b.remaining_recitation_reviews}
            </div>
          </div>
        ))}
      </div>
      <ul className="space-y-2">
        {packs.map((p) => (
          <li key={p.id} className="flex items-center justify-between rounded-xl border bg-white px-4 py-3 text-sm">
            <span>
              <b>{p.title}</b> · {p.quantity} · {p.price_label}
            </span>
            <button type="button" className="rounded-lg bg-[#11818f] px-3 py-1 font-bold text-white" onClick={() => void buy(p.marketplace_product_id)}>
              {tx("Buy", "اشترِ")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
