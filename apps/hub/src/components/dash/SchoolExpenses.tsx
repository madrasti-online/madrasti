import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

const CATEGORIES = ["Rent", "Salaries", "Utilities", "Supplies", "Transport", "Maintenance", "Insurance", "Other"];
const METHODS = ["Cash", "Bank transfer", "Card", "Other"];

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
    if (!res.ok) throw new Error(data.detail || `Load failed (${res.status})`);
    setRows(data as Expense[]);
  };

  useEffect(() => {
    void load("").catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const save = async () => {
    if (!form.expense_on || !form.payee.trim() || !form.description.trim() || !form.amount) {
      toast.error("Date, payee, description and amount are required");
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
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success(editing == null ? `Saved ${data.expense_no}` : "Expense updated");
      setForm(empty);
      setEditing(null);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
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
        throw new Error(data.detail || `Delete failed (${res.status})`);
      }
      toast.success(`${row.expense_no} removed`);
      if (editing === row.id) {
        setEditing(null);
        setForm(empty);
        setOpen(false);
      }
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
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
          <Plus className="h-4 w-4" /> Add expense
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border px-3 py-2 text-sm" value={category} onChange={(e) => { setCategory(e.target.value); void load(e.target.value).catch((err) => toast.error(String(err))); }}>
          <option value="">All categories</option>
          {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
        </select>
        <span className="text-sm text-muted-foreground">{rows.length} records · {total.toFixed(2)}</span>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">No.</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Payee</th>
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Method</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{row.expense_no}</td>
                <td className="px-3 py-2">{row.expense_on}</td>
                <td className="px-3 py-2">{row.category}</td>
                <td className="px-3 py-2">{row.payee}</td>
                <td className="px-3 py-2">{row.description}</td>
                <td className="px-3 py-2">{row.payment_method}</td>
                <td className="px-3 py-2">{row.amount_label}</td>
                <td className="px-3 py-2">
                  <button type="button" className="mr-3 text-primary" onClick={() => { setEditing(row.id); setForm({ expense_on: row.expense_on, category: row.category, payee: row.payee, description: row.description, amount: String(row.amount), payment_method: row.payment_method, reference: row.reference || "", notes: row.notes || "" }); setOpen(true); }}>Edit</button>
                  <button type="button" className="text-destructive" onClick={() => void remove(row)}>Delete</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">No expenses recorded</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{editing == null ? "Add expense" : "Edit expense"}</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            Date
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="date" value={form.expense_on} onChange={(e) => setForm({ ...form, expense_on: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Category
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Method
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
              {METHODS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">
            Payee
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.payee} onChange={(e) => setForm({ ...form, payee: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Description
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Amount
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Reference
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            Notes
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <Button disabled={busy} onClick={() => void save()}>{editing == null ? "Save expense" : "Update expense"}</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
