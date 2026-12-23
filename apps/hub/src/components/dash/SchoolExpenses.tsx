import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

const CATEGORIES: [string, string][] = [
  ["Rent", "إيجار"],
  ["Salaries", "رواتب"],
  ["Utilities", "مرافق"],
  ["Supplies", "مستلزمات"],
  ["Transport", "نقل"],
  ["Maintenance", "صيانة"],
  ["Insurance", "تأمين"],
  ["Other", "أخرى"],
];
const METHODS: [string, string][] = [
  ["Cash", "نقدًا"],
  ["Bank transfer", "تحويل بنكي"],
  ["Card", "بطاقة"],
  ["Other", "أخرى"],
];

function optionLabel(list: [string, string][], value: string) {
  const hit = list.find(([en]) => en === value);
  return hit ? tx(hit[0], hit[1]) : value;
}

type Expense = {
  id: number;
  expense_no: string;
  expense_on: string;
  category: string;
  payee: string;
  description: string;
  amount: number;
  amount_label: string;
  payment_method: string;
  reference?: string | null;
  notes?: string | null;
};

const empty = {
  expense_on: "",
  category: "Supplies",
  payee: "",
  description: "",
  amount: "",
  payment_method: "Bank transfer",
  reference: "",
  notes: "",
};

export function SchoolExpenses() {
  useLang();
  const [rows, setRows] = useState<Expense[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState("");

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async (filter = category) => {
    const q = filter ? `?category=${encodeURIComponent(filter)}` : "";
    const res = await fetch(`${API_BASE}/modules/fees/expenses${q}`, { headers: headers() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || tx(`Load failed (${res.status})`, `فشل التحميل (${res.status})`));
    setRows(data as Expense[]);
  };

  useEffect(() => {
    void load("").catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const save = async () => {
    if (!form.expense_on || !form.payee.trim() || !form.description.trim() || !form.amount) {
      toast.error(tx("Date, payee, description and amount are required", "التاريخ والمستفيد والوصف والمبلغ مطلوبة"));
      return;
    }
    setBusy(true);
    try {
      const body = {
        expense_on: form.expense_on,
        category: form.category,
        payee: form.payee.trim(),
        description: form.description.trim(),
        amount: form.amount,
        payment_method: form.payment_method,
        reference: form.reference.trim() || null,
        notes: form.notes.trim() || null,
      };
      const res = await fetch(
        editing == null ? `${API_BASE}/modules/fees/expenses` : `${API_BASE}/modules/fees/expenses/${editing}`,
        { method: editing == null ? "POST" : "PATCH", headers: headers(), body: JSON.stringify(body) },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx(`Save failed (${res.status})`, `فشل الحفظ (${res.status})`));
      toast.success(editing == null ? tx(`Saved ${data.expense_no}`, `تم حفظ ${data.expense_no}`) : tx("Expense updated", "تم تحديث المصروف"));
      setForm(empty);
      setEditing(null);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row: Expense) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/fees/expenses/${row.id}`, { method: "DELETE", headers: headers() });
      if (!res.ok && res.status !== 204) {
        const data = await res.json();
        throw new Error(data.detail || tx(`Delete failed (${res.status})`, `فشل الحذف (${res.status})`));
      }
      toast.success(tx(`${row.expense_no} removed`, `تم حذف ${row.expense_no}`));
      if (editing === row.id) {
        setEditing(null);
        setForm(empty);
        setOpen(false);
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Delete failed", "فشل الحذف"));
    } finally {
      setBusy(false);
    }
  };

  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Expenses", "المصروفات")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Money this school has paid out.", "ما دفعته المدرسة من مصروفات.")}</p>
        </div>
        <Button onClick={() => { setEditing(null); setForm(empty); setOpen(true); }}>
          <Plus className="h-4 w-4" /> {tx("Add expense", "إضافة مصروف")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border px-3 py-2 text-sm" value={category} onChange={(e) => { setCategory(e.target.value); void load(e.target.value).catch((err) => toast.error(String(err))); }}>
          <option value="">{tx("All categories", "كل التصنيفات")}</option>
          {CATEGORIES.map(([en, ar]) => <option key={en} value={en}>{tx(en, ar)}</option>)}
        </select>
        <span className="text-sm text-muted-foreground">{tx(`${rows.length} records · ${total.toFixed(2)}`, `${rows.length} سجل · ${total.toFixed(2)}`)}</span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[860px] text-start text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("No.", "الرقم")}</th>
              <th className="px-3 py-2">{tx("Date", "التاريخ")}</th>
              <th className="px-3 py-2">{tx("Category", "التصنيف")}</th>
              <th className="px-3 py-2">{tx("Payee", "المستفيد")}</th>
              <th className="px-3 py-2">{tx("Description", "الوصف")}</th>
              <th className="px-3 py-2">{tx("Method", "الطريقة")}</th>
              <th className="px-3 py-2">{tx("Amount", "المبلغ")}</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{row.expense_no}</td>
                <td className="px-3 py-2">{row.expense_on}</td>
                <td className="px-3 py-2">{optionLabel(CATEGORIES, row.category)}</td>
                <td className="px-3 py-2">{row.payee}</td>
                <td className="px-3 py-2">{row.description}</td>
                <td className="px-3 py-2">{optionLabel(METHODS, row.payment_method)}</td>
                <td className="px-3 py-2">{row.amount_label}</td>
                <td className="px-3 py-2">
                  <button type="button" className="me-3 text-primary" onClick={() => { setEditing(row.id); setForm({ expense_on: row.expense_on, category: row.category, payee: row.payee, description: row.description, amount: String(row.amount), payment_method: row.payment_method, reference: row.reference || "", notes: row.notes || "" }); setOpen(true); }}>{tx("Edit", "تعديل")}</button>
                  <button type="button" className="text-destructive" onClick={() => void remove(row)}>{tx("Delete", "حذف")}</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">{tx("No expenses recorded", "لا توجد مصروفات مسجّلة")}</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{editing == null ? tx("Add expense", "إضافة مصروف") : tx("Edit expense", "تعديل المصروف")}</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            {tx("Date", "التاريخ")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="date" value={form.expense_on} onChange={(e) => setForm({ ...form, expense_on: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Category", "التصنيف")}
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map(([en, ar]) => <option key={en} value={en}>{tx(en, ar)}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">
            {tx("Method", "الطريقة")}
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
              {METHODS.map(([en, ar]) => <option key={en} value={en}>{tx(en, ar)}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">
            {tx("Payee", "المستفيد")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Description", "الوصف")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Amount", "المبلغ")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Reference", "المرجع")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Notes", "ملاحظات")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <Button disabled={busy} onClick={() => void save()}>{editing == null ? tx("Save expense", "حفظ المصروف") : tx("Update expense", "تحديث المصروف")}</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
