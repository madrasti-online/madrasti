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

function syncActionLabel(action: string) {
  const map: Record<string, [string, string]> = {
    provision_company: ["Provision company", "تجهيز الشركة"],
    employee_create: ["Create employee", "إنشاء موظف"],
    invoice_mirror: ["Mirror invoice", "عكس فاتورة"],
    leave_create: ["Create leave", "إنشاء إجازة"],
  };
  const hit = map[action];
  return hit ? tx(hit[0], hit[1]) : action.replace(/_/g, " ");
}

function doctypeLabel(value: string) {
  const map: Record<string, [string, string]> = {
    Company: ["Company", "الشركة"],
    Employee: ["Employee", "الموظف"],
    "Sales Invoice": ["Sales Invoice", "فاتورة مبيعات"],
    "Leave Application": ["Leave Application", "طلب إجازة"],
  };
  const hit = map[value];
  return hit ? tx(hit[0], hit[1]) : value;
}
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
    if (!o.ok) throw new Error(od.detail || tx("Overview failed", "تعذّر تحميل الملخص"));
    if (!s.ok) throw new Error(sd.detail || tx("Suppliers failed", "تعذّر تحميل الموردين"));
    if (!l.ok) throw new Error(ld.detail || tx("Logs failed", "تعذّر تحميل السجل"));
    setOverview(od as Overview);
    setSuppliers(sd as Supplier[]);
    setLogs(ld as Log[]);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const money = (n: number) =>
    new Intl.NumberFormat(tx("en-GB", "ar"), { style: "currency", currency: (overview?.currency || "gbp").toUpperCase() }).format(n);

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
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      setName("");
      setSupplierOpen(false);
      toast.success(tx("Supplier added", "تمت إضافة المورد"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const run = async (path: string, okEn: string, okAr: string, failEn: string, failAr: string) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/${path}`, { method: "POST", headers: headers() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx(failEn, failAr));
      toast.success(tx(okEn, okAr));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx(failEn, failAr));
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
            [tx("Income", "الإيرادات"), money(overview.income)],
            [tx("Expenses", "المصروفات"), money(overview.expenses)],
            [tx("Receivable", "مستحقات"), money(overview.outstanding_fees)],
            [tx("Net", "الصافي"), money(overview.net)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">{label}</div>
              <div className="mt-1 text-2xl font-bold">{value}</div>
            </div>
          ))}
        </div>
      ) : null}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{tx("Books sync", "مزامنة الدفاتر")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {overview?.frappe_company ? tx(`Company: ${overview.frappe_company}`, `الشركة: ${overview.frappe_company}`) : tx("No company provisioned yet", "لم تُجهَّز شركة بعد")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void run("sync/provision", "Company provisioned", "تم تجهيز الشركة", "Provision failed", "فشل تجهيز الشركة")}>{tx("Provision company", "تجهيز الشركة")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => void run("sync/employees", "Employees synced", "تمت مزامنة الموظفين", "Employee sync failed", "فشلت مزامنة الموظفين")}>{tx("Sync employees", "مزامنة الموظفين")}</Button>
          <Button variant="outline" disabled={busy} onClick={() => void run("sync/invoices", "Invoices mirrored", "تم عكس الفواتير", "Invoice mirror failed", "فشل عكس الفواتير")}>{tx("Mirror paid invoices", "عكس الفواتير المدفوعة")}</Button>
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">{tx("Suppliers", "الموردون")}</h2>
          <Button size="sm" onClick={() => { setName(""); setSupplierOpen(true); }}>
            <Plus className="h-4 w-4" /> {tx("Add supplier", "إضافة مورد")}
          </Button>
        </div>
        <ul className="mt-3 space-y-2 text-sm">
          {suppliers.map((s) => (
            <li key={s.id} className="flex justify-between border-b pb-2 last:border-0">
              <span>{s.name}</span>
              <span className="text-muted-foreground">{s.frappe_supplier || ""}</span>
            </li>
          ))}
          {suppliers.length === 0 ? <li className="text-muted-foreground">{tx("No suppliers", "لا يوجد موردون")}</li> : null}
        </ul>
      </section>
      <Sheet open={supplierOpen} onOpenChange={setSupplierOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Add supplier", "إضافة مورد")}</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            {tx("Name", "الاسم")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void addSupplier()}>{tx("Save supplier", "حفظ المورد")}</Button>
        </SheetContent>
      </Sheet>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{tx("Sync log", "سجل المزامنة")}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="flex justify-between gap-3 border-b pb-2 last:border-0">
              <span>{syncActionLabel(l.action)} {l.doctype ? `· ${doctypeLabel(l.doctype)}` : ""} {l.ok ? "" : `· ${tx("failed", "فشل")}`}</span>
              <span className="text-muted-foreground">{l.created_at?.slice(0, 16)}</span>
            </li>
          ))}
          {logs.length === 0 ? <li className="text-muted-foreground">{tx("No sync activity", "لا يوجد نشاط مزامنة")}</li> : null}
        </ul>
      </section>
    </div>
  );
}
