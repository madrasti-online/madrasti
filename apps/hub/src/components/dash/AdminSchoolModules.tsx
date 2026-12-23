import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Rate = { code: string; name: string; price_gbp: number; unit: string };
type Req = {
  id: number;
  product_code: string;
  status: string;
  amount_gbp: number;
  payment_reference: string;
  organisation_id: number | null;
  payer_user_id: number | null;
  school_name?: string;
  payer_email?: string;
  payer_name?: string;
};

const PRODUCT_NAMES: Record<string, string> = {
  school_core: "Core",
  school_subscribe: "School subscribe",
  interactive_learning: "Interactive learning",
  live_invoice: "Live classroom invoice",
  arabic_hours: "Arabic hours",
  recording_hours: "Recording hours",
};

function productName(code: string) {
  return PRODUCT_NAMES[code] || code;
}

function statusLabel(status: string) {
  if (status === "awaiting") return "Waiting for transfer";
  if (status === "received") return "Marked received";
  if (status === "rejected") return "Rejected";
  return status;
}

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function AdminSchoolModules() {
  const [rates, setRates] = useState<Rate[]>([]);
  const [rows, setRows] = useState<Req[]>([]);
  const [trialOn, setTrialOn] = useState(false);
  const [trialDays, setTrialDays] = useState(30);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = async () => {
    const [rateRes, reqRes, trialRes] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/admin/billing/rates`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/billing/requests`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/billing/trial`, { headers: headers() }),
    ]);
    if (!rateRes.ok || !reqRes.ok || !trialRes.ok) throw new Error("Could not load billing");
    setRates((await rateRes.json()) as Rate[]);
    setRows((await reqRes.json()) as Req[]);
    const trial = (await trialRes.json()) as { enabled: boolean; days: number };
    setTrialOn(Boolean(trial.enabled));
    setTrialDays(Number(trial.days || 30));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const save = async (row: Rate) => {
    setBusy(row.code);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/billing/rates/${encodeURIComponent(row.code)}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ price_gbp: Number(row.price_gbp) }),
      });
      if (!res.ok) throw new Error("Save failed");
      toast.success("Saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(null);
    }
  };

  const decide = async (id: number, action: "received" | "reject") => {
    setBusy(String(id));
    try {
      const res = await fetch(`${API_BASE}/modules/ops/admin/billing/requests/${id}/${action}`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error("Update failed");
      toast.success(action === "received" ? "Marked received" : "Rejected");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Billing</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Billing" description="Prices and bank transfers.">
        <p>Turn bank transfer on in Settings and save the bank details before payers can request a transfer.</p>
        <p>Mark received only after the money arrives. Access opens at that moment.</p>
        <p>Turn the free trial on and set the number of days. A school can start it once. The trial opens core modules only.</p>
      </GuideDrawer>

      <section className="space-y-3 rounded-2xl border bg-card p-4">
        <h2 className="text-xl font-semibold">Free trial</h2>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Allow a free trial</span>
          <Switch checked={trialOn} onCheckedChange={setTrialOn} />
        </label>
        <label className="block text-sm">
          Trial days
          <input
            className="mt-1 w-28 rounded-md border px-3 py-2"
            type="number"
            min="1"
            max="90"
            value={trialDays}
            onChange={(e) => setTrialDays(Number(e.target.value))}
          />
        </label>
        <Button
          disabled={busy === "trial"}
          onClick={() => {
            setBusy("trial");
            void fetch(`${API_BASE}/modules/ops/admin/billing/trial`, {
              method: "PATCH",
              headers: headers(),
              body: JSON.stringify({ enabled: trialOn, days: trialDays }),
            })
              .then(async (res) => {
                if (!res.ok) throw new Error("Save failed");
                toast.success("Saved");
                await load();
              })
              .catch((e) => toast.error(e instanceof Error ? e.message : "Save failed"))
              .finally(() => setBusy(null));
          }}
        >
          Save trial
        </Button>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Prices</h2>
        {rates.map((row) => (
          <div key={row.code} className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
            <div className="min-w-48 flex-1">
              <div className="font-medium">{row.name}</div>
              <div className="text-xs text-muted-foreground">{row.unit}</div>
            </div>
            <label className="text-sm">
              £
              <input
                className="ms-2 w-28 rounded-md border px-3 py-2"
                type="number"
                min="0"
                step="0.01"
                value={row.price_gbp}
                onChange={(e) =>
                  setRates((prev) => prev.map((item) => (item.code === row.code ? { ...item, price_gbp: Number(e.target.value) } : item)))
                }
              />
            </label>
            <Button disabled={busy === row.code} onClick={() => void save(row)}>
              Save
            </Button>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Transfers</h2>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No transfer requests.</p> : null}
        {rows.map((row) => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-sm">
            <div>
              <div className="font-medium">
                {row.payment_reference} · {productName(row.product_code)} · £{Number(row.amount_gbp).toFixed(2)}
              </div>
              <div className="text-muted-foreground">
                {row.school_name || "School"} · {row.payer_name || row.payer_email || "Payer"} · {statusLabel(row.status)}
              </div>
              {row.payer_email ? <div className="text-muted-foreground">{row.payer_email}</div> : null}
            </div>
            {row.status === "awaiting" ? (
              <div className="flex gap-2">
                <Button disabled={busy === String(row.id)} onClick={() => void decide(row.id, "received")}>
                  Mark received
                </Button>
                <Button variant="outline" disabled={busy === String(row.id)} onClick={() => void decide(row.id, "reject")}>
                  Reject
                </Button>
              </div>
            ) : null}
          </div>
        ))}
      </section>
    </div>
  );
}
