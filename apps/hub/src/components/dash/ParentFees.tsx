import { useEffect, useState } from "react";
import { CreditCard, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Invoice = {
  id: number;
  invoice_no: string;
  school_name?: string | null;
  student_name?: string | null;
  description: string;
  amount_label: string;
  due_on?: string | null;
  status: string;
};

type Provider = { id: string; label: string; configured: boolean };

export function ParentFees() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [iRes, mRes] = await Promise.all([
      fetch(`${API_BASE}/modules/fees/mine`, { headers: headers() }),
      fetch(`${API_BASE}/modules/fees/methods`),
    ]);
    if (!iRes.ok) throw new Error(`Invoices failed (${iRes.status}) — sign in as parent`);
    setRows((await iRes.json()) as Invoice[]);
    if (mRes.ok) {
      const data = (await mRes.json()) as { providers: Provider[] };
      setProviders(data.providers || []);
      const list = data.providers || [];
      const preferred =
        list.find((p) => p.id === "stripe" && p.configured) ||
        list.find((p) => p.id === "paypal" && p.configured) ||
        list.find((p) => p.id === "bank_wire" && p.configured) ||
        list.find((p) => p.id === "simulate" && p.configured) ||
        list.find((p) => p.configured) ||
        list[0];
      if (preferred) setProvider(preferred.id);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const pay = async (invoiceId: number) => {
    setBusyId(invoiceId);
    try {
      const res = await fetch(`${API_BASE}/modules/fees/invoices/${invoiceId}/pay`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Pay failed (${res.status})`);
      if (data.pay_url) {
        window.location.href = data.pay_url as string;
        return;
      }
      toast.success(data.message || "Payment started");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Pay failed");
    } finally {
      setBusyId(null);
    }
  };

  const due = rows.filter((r) => r.status === "Due" || r.status === "Overdue");
  const balance = due.reduce((sum, r) => {
    const n = Number(String(r.amount_label).replace(/[£,]/g, ""));
    return sum + (Number.isFinite(n) ? n : 0);
  }, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Payments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Invoices billed to your email. Balance due: £{balance.toFixed(2)}.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Pay with</span>
        <select
          className="rounded-md border px-3 py-2 text-sm"
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.configured}>
              {p.label}{p.configured ? "" : " (not configured)"}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Due</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">
                  {r.invoice_no}
                  <div className="text-xs text-muted-foreground">{r.school_name || ""}</div>
                </td>
                <td className="px-3 py-2">
                  {r.description}
                  {r.student_name ? <div className="text-xs text-muted-foreground">{r.student_name}</div> : null}
                </td>
                <td className="px-3 py-2">{r.amount_label}</td>
                <td className="px-3 py-2">{r.due_on || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2 text-right">
                  {r.status === "Due" || r.status === "Overdue" ? (
                    <Button size="sm" disabled={busyId === r.id} onClick={() => void pay(r.id)}>
                      <CreditCard className="h-4 w-4" /> Pay now
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  No invoices for your email yet
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
