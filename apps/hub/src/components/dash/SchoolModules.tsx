import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Bank = {
  ready: boolean;
  account_name: string;
  bank_name: string;
  sort_code: string;
  account_number: string;
  iban: string;
  instructions: string;
};

type RequestRow = {
  id: number;
  product_code: string;
  status: string;
  amount_gbp: number;
  payment_reference: string;
  bank?: Bank;
};

type Invoice = {
  id: number;
  period_start: string;
  hours: number;
  amount_gbp: number;
  status: string;
  due_on: string;
};

type Snap = {
  active_students: number;
  core_price_gbp: number;
  interactive_price_gbp: number;
  live_hour_price_gbp: number;
  core_open: boolean;
  interactive_open: boolean;
  live_open: boolean;
  live_agreed: boolean;
  bank: Bank;
  invoices: Invoice[];
  requests: RequestRow[];
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function SchoolModules() {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<RequestRow | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/billing`, { headers: headers() });
    if (!res.ok) throw new Error("Could not load billing");
    setSnap((await res.json()) as Snap);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const post = async (path: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops${path}`, { method: "POST", headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed");
      if (data.payment_reference) setPay(data as RequestRow);
      toast.success(data.payment_reference ? "Awaiting transfer" : "Saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const bank = pay?.bank || snap?.bank;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Billing</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Billing" description="Bank transfer for school products.">
        <p>Core and interactive learning open after Madrasti marks the transfer received.</p>
        <p>Live classroom opens when you agree to the month-end invoice. Pay that invoice by bank transfer.</p>
        <p>Use the payment reference on the transfer.</p>
      </GuideDrawer>

      {snap ? (
        <>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Core</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {snap.active_students} active students · £{Number(snap.core_price_gbp).toFixed(2)} / year
            </p>
            <p className="mt-2 text-sm">{snap.core_open ? "Open" : "Closed"}</p>
            {!snap.core_open ? (
              <Button className="mt-3" disabled={busy} onClick={() => void post("/school/billing/core")}>
                Request core
              </Button>
            ) : null}
          </section>

          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Interactive learning</h2>
            <p className="mt-1 text-sm text-muted-foreground">£{Number(snap.interactive_price_gbp).toFixed(2)} / year</p>
            <p className="mt-2 text-sm">{snap.interactive_open ? "Open" : "Closed"}</p>
            {!snap.interactive_open ? (
              <Button className="mt-3" disabled={busy} onClick={() => void post("/school/billing/interactive")}>
                Request interactive learning
              </Button>
            ) : null}
          </section>

          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Live classroom</h2>
            <p className="mt-1 text-sm text-muted-foreground">£{Number(snap.live_hour_price_gbp).toFixed(2)} / hour, invoiced at month end</p>
            <p className="mt-2 text-sm">{snap.live_open ? "Open" : snap.live_agreed ? "Agreed" : "Not agreed"}</p>
            {!snap.live_agreed ? (
              <Button className="mt-3" disabled={busy} onClick={() => void post("/school/billing/live")}>
                Agree and subscribe
              </Button>
            ) : null}
            <ul className="mt-3 space-y-2 text-sm">
              {snap.invoices.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {inv.period_start} · {inv.hours} h · £{Number(inv.amount_gbp).toFixed(2)} · {inv.status} · due {inv.due_on}
                  </span>
                  {inv.status !== "paid" ? (
                    <Button size="sm" disabled={busy} onClick={() => void post(`/school/billing/invoices/${inv.id}/pay`)}>
                      Pay invoice
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          {pay && bank ? (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Awaiting transfer</h2>
              <p className="mt-2">Amount £{Number(pay.amount_gbp).toFixed(2)}</p>
              <p>Reference {pay.payment_reference}</p>
              <p>{bank.account_name}</p>
              <p>{bank.bank_name}</p>
              <p>{bank.sort_code}</p>
              <p>{bank.account_number}</p>
              <p>{bank.iban}</p>
              <p>{bank.instructions}</p>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
