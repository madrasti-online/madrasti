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

type Item = { code: string; name: string; description: string; open: boolean };
type Group = { code: string; name: string; items: Item[] };

type Snap = {
  active_students: number;
  core_price_gbp: number;
  interactive_price_gbp: number;
  live_hour_price_gbp: number;
  core_open: boolean;
  interactive_open: boolean;
  live_open: boolean;
  live_agreed: boolean;
  trial_available: boolean;
  trial_active: boolean;
  trial_ends_on: string | null;
  trial?: { enabled: boolean; days: number };
  bank: Bank;
  invoices: Invoice[];
  requests: RequestRow[];
  groups: Group[];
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
  const [openCode, setOpenCode] = useState<string | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/billing`, { headers: headers() });
    if (!res.ok) throw new Error("Could not load modules");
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
      toast.success(data.trial_ends_on ? `Trial ends ${data.trial_ends_on}` : data.payment_reference ? "Awaiting transfer" : "Saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  };

  const bank = pay?.bank || snap?.bank;
  const selected = snap?.groups.flatMap((group) => group.items).find((item) => item.code === openCode) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Modules</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Modules" description="Core modules and add-ons.">
        <p>Free modules stay open. Core modules open after the free trial or after Madrasti marks the transfer received.</p>
        <p>Add-on modules are separate. Click a module to read what it includes.</p>
        <p>Live classroom is invoiced at the end of the month. Pay that invoice by bank transfer.</p>
      </GuideDrawer>

      {snap ? (
        <>
          <section className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold">Core</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {snap.active_students} active students · £{Number(snap.core_price_gbp).toFixed(2)} / year
            </p>
            <p className="mt-2 text-sm">
              {snap.trial_active && snap.trial_ends_on ? `Trial ends ${snap.trial_ends_on}` : snap.core_open ? "Open" : "Closed"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {snap.trial_available ? (
                <Button disabled={busy} onClick={() => void post("/school/billing/trial")}>
                  Start {snap.trial?.days || 30}-day free trial
                </Button>
              ) : null}
              {!snap.core_open ? (
                <Button variant="outline" disabled={busy} onClick={() => void post("/school/billing/core")}>
                  Request core
                </Button>
              ) : null}
            </div>
          </section>

          {snap.groups.map((group) => (
            <section key={group.code} className="space-y-3">
              <h2 className="text-xl font-semibold">{group.name}</h2>
              <div className="grid gap-3 md:grid-cols-2">
                {group.items.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setOpenCode(openCode === item.code ? null : item.code)}
                    className={`rounded-2xl border bg-card p-4 text-start ${openCode === item.code ? "border-primary" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold">{item.name}</span>
                      <span className="text-xs font-semibold">{item.open ? "Open" : "Closed"}</span>
                    </div>
                    {openCode === item.code ? <p className="mt-2 text-sm text-muted-foreground">{item.description}</p> : null}
                  </button>
                ))}
              </div>
            </section>
          ))}

          {selected?.code === "interactive_learning" && !snap.interactive_open ? (
            <Button disabled={busy} onClick={() => void post("/school/billing/interactive")}>
              Request interactive learning · £{Number(snap.interactive_price_gbp).toFixed(2)} / year
            </Button>
          ) : null}
          {selected?.code === "live_classes" && !snap.live_agreed ? (
            <Button disabled={busy} onClick={() => void post("/school/billing/live")}>
              Agree and subscribe · £{Number(snap.live_hour_price_gbp).toFixed(2)} / hour
            </Button>
          ) : null}

          {snap.requests.filter((row) => row.status === "awaiting").length ? (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Awaiting transfer</h2>
              <ul className="mt-3 space-y-3">
                {snap.requests
                  .filter((row) => row.status === "awaiting")
                  .map((row) => (
                    <li key={row.id}>
                      <p>
                        {row.product_code} · £{Number(row.amount_gbp).toFixed(2)} · {row.payment_reference}
                      </p>
                      {row.bank?.ready ? (
                        <p className="text-muted-foreground">
                          {row.bank.account_name} · {row.bank.bank_name} · {row.bank.sort_code} · {row.bank.account_number}
                        </p>
                      ) : null}
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}

          {snap.invoices.length ? (
            <section className="rounded-2xl border bg-card p-4">
              <h2 className="font-semibold">Live classroom invoices</h2>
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
          ) : null}

          {pay && bank?.ready ? (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Bank details</h2>
              <p className="mt-2">Reference {pay.payment_reference}</p>
              <p>{bank.iban}</p>
              <p>{bank.instructions}</p>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
