import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Supplier = { id: number; name: string; email?: string | null; phone?: string | null; frappe_supplier?: string | null };
type Log = { id: number; action: string; doctype?: string | null; remote_name?: string | null; ok: boolean; detail?: string | null; created_at?: string | null };
type Overview = { income: number; expenses: number; outstanding_fees: number; net: number; currency: string; frappe_company?: string | null };

export function SchoolAccounting() {
  useLang();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [name, setName] = useState("");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const [o, s, l] = await Promise.all([
      fetch(`${API_BASE}/modules/hr_finance/overview`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/suppliers`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/sync/logs`, { headers: headers() }),
    ]);
    const od = await o.json();
    const sd = await s.json();
    const ld = await l.json();
    if (!o.ok) throw new Error(od.detail || "Overview failed");
    if (!s.ok) throw new Error(sd.detail || "Suppliers failed");
    if (!l.ok) throw new Error(ld.detail || "Logs failed");
    setOverview(od as Overview);
    setSuppliers(sd as Supplier[]);
    setLogs(ld as Log[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const money = (n: number) =>
    new Intl.NumberFormat("en-GB", { style: "currency", currency: (overview?.currency || "gbp").toUpperCase() }).format(n);

  const addSupplier = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/suppliers`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed");
      setName("");
      setSupplierOpen(false);
      toast.success("Supplier added");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const run = async (path: string, label: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/${path}`, { method: "POST", headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${label} failed`);
      toast.success(label);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `${label} failed`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{tx("Accounting", "المحاسبة")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tx("Income, expenses, suppliers and optional books sync.", "الإيرادات والمصروفات والموردون ومزامنة الدفاتر.")}</p>
      </div>
      {overview ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Income", money(overview.income)],
            ["Expenses", money(overview.expenses)],
            ["Receivable", money(overview.outstanding_fees)],
            ["Net", money(overview.net)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-bold">{value}</div>
            </div>
          ))}
        </div>
      ) : null}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Books sync</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {overview?.frappe_company ? `Company: ${overview.frappe_company}` : "No company provisioned yet"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void run("sync/provision", "Company provisioned")}>Provision company</Button>
          <Button variant="outline" disabled={busy} onClick={() => void run("sync/employees", "Employees synced")}>Sync employees</Button>
          <Button variant="outline" disabled={busy} onClick={() => void run("sync/invoices", "Invoices mirrored")}>Mirror paid invoices</Button>
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Suppliers</h2>
          <Button size="sm" onClick={() => { setName(""); setSupplierOpen(true); }}>
            <Plus className="h-4 w-4" /> Add supplier
          </Button>
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {suppliers.map((s) => (
            <li key={s.id} className="flex justify-between border-b pb-2 last:border-0">
              <span>{s.name}</span>
              <span className="text-muted-foreground">{s.frappe_supplier || ""}</span>
            </li>
          ))}
          {suppliers.length === 0 ? <li className="text-muted-foreground">No suppliers</li> : null}
        </ul>
      </section>
      <Sheet open={supplierOpen} onOpenChange={setSupplierOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>Add supplier</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            Name
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void addSupplier()}>Save supplier</Button>
        </SheetContent>
      </Sheet>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">Sync log</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 border-b pb-2 last:border-0">
              <span>{l.action} {l.doctype ? `· ${l.doctype}` : ""} {l.ok ? "" : "· failed"}</span>
              <span className="text-muted-foreground">{l.created_at?.slice(0, 16)}</span>
            </li>
          ))}
          {logs.length === 0 ? <li className="text-muted-foreground">No sync activity</li> : null}
        </ul>
      </section>
    </div>
  );
}
