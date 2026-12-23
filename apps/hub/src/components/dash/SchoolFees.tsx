import { useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Invoice = {
  id: number;
  invoice_no: string;
  family_name: string;
  payer_email: string;
  student_name?: string | null;
  description: string;
  amount_label: string;
  amount_gbp?: number;
  receipt_no?: string | null;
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

const emptyForm = {
  family_name: "",
  payer_email: "",
  student_name: "",
  description: "",
  amount_gbp: "",
  due_on: "",
};

export function SchoolFees() {
  useLang();
  const [rows, setRows] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState<Invoice | null>(null);
  const [discountAmount, setDiscountAmount] = useState("");
  const [form, setForm] = useState(emptyForm);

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
      if (!res.ok) throw new Error(data.detail || "Create failed");
      toast.success(`Created ${data.invoice_no}`);
      setForm(emptyForm);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const applyDiscount = async () => {
    if (!discountOpen) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/fees/invoices/${discountOpen.id}/discount`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ discount_amount: discountAmount || "0" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Discount failed");
      toast.success("Discount applied");
      setDiscountOpen(null);
      setDiscountAmount("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Discount failed");
    } finally {
      setBusy(false);
    }
  };

  const refund = async (row: Invoice) => {
    const raw = window.prompt(`Refund amount for ${row.invoice_no}`, String(row.amount_gbp ?? ""));
    if (raw == null) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/fees/invoices/${row.id}/refund`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ refund_amount: raw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Refund failed");
      toast.success("Refund recorded");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Refund failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Student fees", "رسوم الطلاب")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Invoices parents pay online.", "فواتير يدفعها أولياء الأمور.")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button onClick={() => { setForm(emptyForm); setOpen(true); }}>
            <Plus className="h-4 w-4" /> Create invoice
          </Button>
        </div>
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
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">
                  {r.invoice_no}
                  {r.receipt_no ? <div className="text-xs text-muted-foreground">{r.receipt_no}</div> : null}
                </td>
                <td className="px-3 py-2">
                  {r.family_name}
                  <div className="text-xs text-muted-foreground">{r.payer_email}</div>
                  {r.student_name ? <div className="text-xs text-muted-foreground">{r.student_name}</div> : null}
                </td>
                <td className="px-3 py-2">{r.description}</td>
                <td className="px-3 py-2">{r.amount_label}</td>
                <td className="px-3 py-2">{r.due_on || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2">
                  {r.status === "Due" || r.status === "Overdue" ? (
                    <button type="button" className="text-primary" onClick={() => { setDiscountOpen(r); setDiscountAmount(""); }}>Discount</button>
                  ) : null}
                  {r.status === "Paid" ? (
                    <button type="button" className="text-destructive" onClick={() => void refund(r)}>Refund</button>
                  ) : null}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No invoices yet</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>Create invoice</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            Family name
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.family_name} onChange={(e) => setForm({ ...form, family_name: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Payer email
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.payer_email} onChange={(e) => setForm({ ...form, payer_email: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Student
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.student_name} onChange={(e) => setForm({ ...form, student_name: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Description
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Amount{summary?.currency ? ` (${summary.currency.toUpperCase()})` : ""}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0.01" step="0.01" value={form.amount_gbp} onChange={(e) => setForm({ ...form, amount_gbp: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Due date
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="date" value={form.due_on} onChange={(e) => setForm({ ...form, due_on: e.target.value })} />
          </label>
          <Button disabled={busy} onClick={() => void create()}>Save invoice</Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!discountOpen} onOpenChange={(o) => !o && setDiscountOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>Discount {discountOpen?.invoice_no}</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">{discountOpen?.student_name || discountOpen?.family_name}</p>
          <label className="text-sm font-semibold">
            Discount amount
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0" step="0.01" value={discountAmount} onChange={(e) => setDiscountAmount(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void applyDiscount()}>Apply discount</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
