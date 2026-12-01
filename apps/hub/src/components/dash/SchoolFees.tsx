import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Invoice = {
  id: number;
  invoice_no: string;
  family_name: string;
  payer_email: string;
  student_name?: string | null;
  description: string;
  amount_label: string;
  due_on?: string | null;
  status: string;
};

type Summary = {
  collected_gbp: number;
  outstanding_gbp: number;
  overdue_gbp: number;
  invoice_count: number;
  currency?: string;
  collected_label?: string;
  outstanding_label?: string;
  overdue_label?: string;
};

export function SchoolFees() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    family_name: "",
    payer_email: "",
    student_name: "",
    description: "",
    amount_gbp: "",
    due_on: "",
  });

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [iRes, sRes] = await Promise.all([
      fetch(`${API_BASE}/modules/fees/invoices`, { headers: headers() }),
      fetch(`${API_BASE}/modules/fees/invoices/summary`, { headers: headers() }),
    ]);
    if (!iRes.ok) throw new Error(`Invoices failed (${iRes.status}) — sign in as school staff`);
    if (!sRes.ok) throw new Error(`Summary failed (${sRes.status})`);
    setRows((await iRes.json()) as Invoice[]);
    setSummary((await sRes.json()) as Summary);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const create = async () => {
    if (!form.family_name || !form.payer_email || !form.description || !form.amount_gbp) {
      toast.error("Family, email, description and amount are required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/fees/invoices`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          family_name: form.family_name,
          payer_email: form.payer_email,
          student_name: form.student_name || null,
          description: form.description,
          amount_gbp: form.amount_gbp,
          due_on: form.due_on || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Create failed (${res.status})`);
      toast.success(`Created ${data.invoice_no}`);
      setForm({ family_name: "", payer_email: "", student_name: "", description: "", amount_gbp: "", due_on: "" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Finance</h1>
          <p className="mt-1 text-sm text-muted-foreground">School fee invoices — parents pay online via Stripe, PayPal, or simulate.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {summary ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["Collected", summary.collected_label || `£${summary.collected_gbp.toFixed(2)}`],
            ["Outstanding", summary.outstanding_label || `£${summary.outstanding_gbp.toFixed(2)}`],
            ["Overdue", summary.overdue_label || `£${summary.overdue_gbp.toFixed(2)}`],
            ["Invoices", String(summary.invoice_count)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card px-4 py-3">
              <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-semibold">{value}</div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Create invoice</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Amounts use the school currency{summary?.currency ? ` (${summary.currency.toUpperCase()})` : ""}. Changing currency later does not convert old invoices.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Family name" value={form.family_name} onChange={(e) => setForm({ ...form, family_name: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Payer email" value={form.payer_email} onChange={(e) => setForm({ ...form, payer_email: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder="Student (optional)" value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm sm:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" placeholder={`Amount${summary?.currency ? ` (${summary.currency.toUpperCase()})` : ""}`} value={form.amount_gbp} onChange={(e) => setForm({ ...form, amount_gbp: e.target.value })} />
          <input className="rounded-md border px-3 py-2 text-sm" type="date" value={form.due_on} onChange={(e) => setForm({ ...form, due_on: e.target.value })} />
        </div>
        <Button className="mt-3" disabled={busy} onClick={() => void create()}>
          <Plus className="h-4 w-4" /> Create invoice
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[800px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Family</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Due</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{r.invoice_no}</td>
                <td className="px-3 py-2">
                  {r.family_name}
                  <div className="text-xs text-muted-foreground">{r.payer_email}</div>
                  {r.student_name ? <div className="text-xs text-muted-foreground">{r.student_name}</div> : null}
                </td>
                <td className="px-3 py-2">{r.description}</td>
                <td className="px-3 py-2">{r.amount_label}</td>
                <td className="px-3 py-2">{r.due_on || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No invoices yet
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
