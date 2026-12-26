import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Rate = { code: string; name: string; description?: string; price_gbp: number; unit: string };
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
  created_at?: string | null;
};
type PendingInvoice = {
  organisation_id: number;
  school_name: string;
  period_start: string;
  period_end: string;
  hours: number;
  hour_price_gbp: number;
  amount_gbp: number;
  invoices_on: string;
  status: string;
};
type LiveInvoice = {
  id: number;
  invoice_no: string;
  school_name: string;
  period_start: string;
  period_end: string;
  hours: number;
  amount_gbp: number;
  status: string;
  due_on: string;
  payment_reference: string;
};

const PRODUCT_NAMES: Record<string, string> = {
  school_core: "Core",
  school_subscribe: "School subscribe",
  interactive_learning: "Interactive learning",
  live_invoice: "Live classroom invoice",
  arabic_hours: "Arabic hours",
  recording_hours: "Recording hours",
  tutor_booking: "Tutor class",
};

function productName(code: string) {
  return PRODUCT_NAMES[code] || code;
}

function productGroup(code: string) {
  if (code === "listing") return "Free";
  if (code.startsWith("core_")) return "Core";
  if (code === "interactive_learning" || code === "live_class_hour") return "Add-on";
  return "Hours";
}

function billedAs(unit: string) {
  if (unit === "year") return "Per year";
  if (unit === "hour") return "Per hour";
  return unit;
}

function statusLabel(status: string) {
  if (status === "awaiting") return "Waiting for transfer";
  if (status === "received") return "Marked received";
  if (status === "rejected") return "Rejected";
  if (status === "cancelled") return "Cancelled";
  if (status === "pending") return "Pending invoice";
  if (status === "issued") return "Issued";
  if (status === "overdue") return "Overdue";
  if (status === "paid") return "Paid";
  return status;
}

function money(value: number) {
  return `£${Number(value || 0).toFixed(2)}`;
}

function day(value: string | null | undefined) {
  if (!value) return "—";
  return value.slice(0, 10);
}

function statusClass(status: string) {
  if (status === "awaiting" || status === "pending" || status === "issued") return "bg-amber-100 text-amber-800";
  if (status === "received" || status === "paid") return "bg-emerald-100 text-emerald-800";
  if (status === "overdue" || status === "rejected" || status === "cancelled") return "bg-rose-100 text-rose-800";
  return "bg-slate-100 text-slate-700";
}

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

export function AdminSchoolModules() {
  const [tab, setTab] = useState("pricing");
  const [rates, setRates] = useState<Rate[]>([]);
  const [rows, setRows] = useState<Req[]>([]);
  const [pending, setPending] = useState<PendingInvoice[]>([]);
  const [invoices, setInvoices] = useState<LiveInvoice[]>([]);
  const [trialOn, setTrialOn] = useState(false);
  const [trialDays, setTrialDays] = useState(30);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const [rateRes, reqRes, trialRes, invRes] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/admin/billing/rates`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/billing/requests`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/billing/trial`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/admin/billing/invoices`, { headers: headers() }),
    ]);
    if (!rateRes.ok || !reqRes.ok || !trialRes.ok || !invRes.ok) throw new Error("Could not load billing");
    setRates((await rateRes.json()) as Rate[]);
    setRows((await reqRes.json()) as Req[]);
    const trial = (await trialRes.json()) as { enabled: boolean; days: number };
    setTrialOn(Boolean(trial.enabled));
    setTrialDays(Number(trial.days || 30));
    const board = (await invRes.json()) as { pending: PendingInvoice[]; invoices: LiveInvoice[] };
    setPending(board.pending || []);
    setInvoices(board.invoices || []);
    setLoaded(true);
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

  const waiting = rows.filter((row) => row.status === "awaiting").length;
  const pendingCount = pending.length + waiting;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Billing</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Billing" description="Product prices, invoices, and bank transfers.">
        <p>Product pricing sets the yearly Core bands, add-ons, and hour rates. Save each price after you change it.</p>
        <p>Pending invoicing shows this month’s live classroom hours. The invoice is issued on the first day of the next month.</p>
        <p>Mark a transfer received only after the money arrives. Match it with the payment reference. Access opens at that moment.</p>
        <p>Turn the free trial on and set the number of days. A school can start it once. The trial opens core modules only.</p>
      </GuideDrawer>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="pricing">Product pricing</TabsTrigger>
          <TabsTrigger value="invoicing">
            Invoicing{pendingCount ? ` (${pendingCount})` : ""}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pricing" className="mt-5 space-y-5">
          <section className="space-y-3 rounded-2xl border bg-card p-4">
            <h2 className="text-lg font-semibold">Free trial</h2>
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

          <section className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Group</th>
                  <th className="px-3 py-2">Billed</th>
                  <th className="px-3 py-2">Price</th>
                  <th className="px-3 py-2"> </th>
                </tr>
              </thead>
              <tbody>
                {rates.map((row) => (
                  <tr key={row.code} className="border-b align-top last:border-0">
                    <td className="px-3 py-3">
                      <div className="font-medium">{row.name}</div>
                      {row.description ? <div className="text-xs text-muted-foreground">{row.description}</div> : null}
                    </td>
                    <td className="px-3 py-3">{productGroup(row.code)}</td>
                    <td className="px-3 py-3">{billedAs(row.unit)}</td>
                    <td className="px-3 py-3">
                      <label className="inline-flex items-center gap-2">
                        <span>£</span>
                        <input
                          className="w-28 rounded-md border px-3 py-2"
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.price_gbp}
                          onChange={(e) =>
                            setRates((prev) =>
                              prev.map((item) => (item.code === row.code ? { ...item, price_gbp: Number(e.target.value) } : item)),
                            )
                          }
                        />
                      </label>
                    </td>
                    <td className="px-3 py-3">
                      <Button size="sm" disabled={busy === row.code} onClick={() => void save(row)}>
                        Save
                      </Button>
                    </td>
                  </tr>
                ))}
                {loaded && rates.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-muted-foreground" colSpan={5}>
                      No product prices yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </section>
        </TabsContent>

        <TabsContent value="invoicing" className="mt-5 space-y-6">
          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">Pending invoicing</h2>
              <p className="text-sm text-muted-foreground">Live classroom hours used this month. A class counts after 8 minutes from the start. The invoice is issued after the month ends.</p>
            </div>
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">School</th>
                    <th className="px-3 py-2">Period</th>
                    <th className="px-3 py-2">Hours</th>
                    <th className="px-3 py-2">Rate</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Invoices on</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((row) => (
                    <tr key={row.organisation_id} className="border-b last:border-0">
                      <td className="px-3 py-3 font-medium">{row.school_name || "School"}</td>
                      <td className="px-3 py-3">
                        {day(row.period_start)} to {day(row.period_end)}
                      </td>
                      <td className="px-3 py-3">{row.hours}</td>
                      <td className="px-3 py-3">{money(row.hour_price_gbp)}</td>
                      <td className="px-3 py-3 font-medium">{money(row.amount_gbp)}</td>
                      <td className="px-3 py-3">{day(row.invoices_on)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(row.status)}`}>
                          {statusLabel(row.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {loaded && pending.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-muted-foreground" colSpan={7}>
                        No live classroom hours are waiting to be invoiced.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Invoices</h2>
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Invoice</th>
                    <th className="px-3 py-2">School</th>
                    <th className="px-3 py-2">Period</th>
                    <th className="px-3 py-2">Hours</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Due</th>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="px-3 py-3 font-medium">{row.invoice_no}</td>
                      <td className="px-3 py-3">{row.school_name || "School"}</td>
                      <td className="px-3 py-3">
                        {day(row.period_start)} to {day(row.period_end)}
                      </td>
                      <td className="px-3 py-3">{row.hours}</td>
                      <td className="px-3 py-3 font-medium">{money(row.amount_gbp)}</td>
                      <td className="px-3 py-3">{day(row.due_on)}</td>
                      <td className="px-3 py-3">{row.payment_reference || "—"}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(row.status)}`}>
                          {statusLabel(row.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {loaded && invoices.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-muted-foreground" colSpan={8}>
                        No invoices issued yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold">Bank transfers</h2>
              <p className="text-sm text-muted-foreground">Match the payment reference on the transfer, then mark it received.</p>
            </div>
            <div className="overflow-x-auto rounded-2xl border bg-card">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">School</th>
                    <th className="px-3 py-2">Payer</th>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Amount</th>
                    <th className="px-3 py-2">Requested</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2"> </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b align-top last:border-0">
                      <td className="px-3 py-3 font-medium">{row.payment_reference}</td>
                      <td className="px-3 py-3">{row.school_name || "—"}</td>
                      <td className="px-3 py-3">
                        <div>{row.payer_name || "Payer"}</div>
                        {row.payer_email ? <div className="text-xs text-muted-foreground">{row.payer_email}</div> : null}
                      </td>
                      <td className="px-3 py-3">{productName(row.product_code)}</td>
                      <td className="px-3 py-3 font-medium">{money(row.amount_gbp)}</td>
                      <td className="px-3 py-3">{day(row.created_at)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusClass(row.status)}`}>
                          {statusLabel(row.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {row.status === "awaiting" ? (
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" disabled={busy === String(row.id)} onClick={() => void decide(row.id, "received")}>
                              Mark received
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === String(row.id)}
                              onClick={() => void decide(row.id, "reject")}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                  {loaded && rows.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-muted-foreground" colSpan={8}>
                        No bank transfers yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
