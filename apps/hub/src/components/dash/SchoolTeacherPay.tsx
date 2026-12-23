import { useEffect, useState } from "react";
import { Plus, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

const MONTHS: [string, string][] = [
  ["", ""],
  ["January", "يناير"],
  ["February", "فبراير"],
  ["March", "مارس"],
  ["April", "أبريل"],
  ["May", "مايو"],
  ["June", "يونيو"],
  ["July", "يوليو"],
  ["August", "أغسطس"],
  ["September", "سبتمبر"],
  ["October", "أكتوبر"],
  ["November", "نوفمبر"],
  ["December", "ديسمبر"],
];

type Staff = { user_id: number; full_name: string; email: string; role: string };
type Agreement = {
  id: number;
  teacher_user_id: number;
  teacher_name: string;
  pay_type: string;
  rate: number;
  start_on: string;
  is_active: boolean;
};
type Payment = {
  id: number;
  teacher_user_id: number;
  teacher_name: string;
  period_label: string;
  units: number;
  amount: number;
  amount_label: string;
  status: string;
  notes?: string | null;
};

function monthLabel(month: number) {
  const pair = MONTHS[month];
  return pair ? tx(pair[0], pair[1]) : String(month);
}

function periodLabel(raw: string) {
  const abbr = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const m = raw.trim().match(/^([A-Za-z]{3})\s+(\d{4})$/);
  if (!m) return raw;
  const token = m[1];
  const year = m[2];
  if (!token || !year) return raw;
  const idx = abbr.findIndex((a) => a.toLowerCase() === token.toLowerCase());
  return idx >= 0 ? `${monthLabel(idx + 1)} ${year}` : raw;
}

function payTypeLabel(value: string) {
  if (value === "fixed_monthly") return tx("Fixed monthly", "راتب شهري ثابت");
  if (value === "hourly") return tx("Hourly", "بالساعة");
  if (value === "per_lesson") return tx("Per lesson", "لكل حصة");
  return value.replace(/_/g, " ");
}

function payStatusLabel(status: string) {
  if (status === "Due") return tx("Due", "مستحق");
  if (status === "Paid") return tx("Paid", "مدفوع");
  if (status === "Cancelled") return tx("Cancelled", "ملغى");
  if (status === "Approved") return tx("Approved", "معتمد");
  return status;
}

function roleLabel(role: string) {
  if (role === "teacher") return tx("teacher", "معلم");
  if (role === "assistant") return tx("assistant", "مساعد");
  return role.replace(/_/g, " ");
}

export function SchoolTeacherPay() {
  useLang();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [agreements, setAgreements] = useState<Agreement[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [months, setMonths] = useState<number[]>([9, 10, 11, 12, 1, 2, 3, 4, 5, 6]);
  const [genYear, setGenYear] = useState(String(new Date().getFullYear()));
  const [genMonth, setGenMonth] = useState(String(new Date().getMonth() + 1));
  const [agreeOpen, setAgreeOpen] = useState(false);
  const [monthsOpen, setMonthsOpen] = useState(false);
  const [unitsOpen, setUnitsOpen] = useState<Payment | null>(null);
  const [unitsValue, setUnitsValue] = useState("1");
  const [form, setForm] = useState({
    teacher_user_id: "",
    pay_type: "fixed_monthly",
    rate: "",
    start_on: "",
  });
  const [busy, setBusy] = useState(false);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const token = getAccessToken();
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const load = async () => {
    const [s, a, p, m] = await Promise.all([
      fetch(`${API_BASE}/modules/hr_finance/staff-profiles`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/teacher-agreements`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/teacher-payments`, { headers: headers() }),
      fetch(`${API_BASE}/modules/hr_finance/teacher-pay-months`, { headers: headers() }),
    ]);
    const staffData = await s.json();
    const agrData = await a.json();
    const payData = await p.json();
    const monthData = await m.json();
    if (!s.ok) throw new Error(staffData.detail || tx("Staff load failed", "تعذّر تحميل الموظفين"));
    if (!a.ok) throw new Error(agrData.detail || tx("Agreements load failed", "تعذّر تحميل الاتفاقات"));
    if (!p.ok) throw new Error(payData.detail || tx("Payments load failed", "تعذّر تحميل المدفوعات"));
    if (!m.ok) throw new Error(monthData.detail || tx("Months load failed", "تعذّر تحميل الأشهر"));
    setStaff((staffData as Staff[]).filter((row) => row.role === "teacher" || row.role === "assistant"));
    setAgreements(agrData as Agreement[]);
    setPayments(payData as Payment[]);
    setMonths((monthData.months as number[]) || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const toggleMonth = (month: number, on: boolean) => {
    const next = on ? sortedUnique([...months, month]) : months.filter((m) => m !== month);
    setMonths(next);
  };

  const sortedUnique = (list: number[]) => [...new Set(list)].sort((a, b) => a - b);

  const saveMonths = async () => {
    if (!months.length) {
      toast.error(tx("Select at least one payment month", "اختر شهر دفع واحدًا على الأقل"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-pay-months`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ months }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      setMonths(data.months || months);
      toast.success(tx("Payment months saved", "تم حفظ أشهر الدفع"));
      setMonthsOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const monthsSummary = months.length
    ? months.map((m) => monthLabel(m)).join(" · ")
    : tx("None set", "غير محدد");

  const generate = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-payments/generate`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ year: Number(genYear), month: Number(genMonth) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Generate failed", "فشل الإنشاء"));
      toast.success(tx(`Generated ${data.created_count} payment(s) for ${periodLabel(String(data.period_label || ""))}`, `تم إنشاء ${data.created_count} دفعة للفترة ${periodLabel(String(data.period_label || ""))}`));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Generate failed", "فشل الإنشاء"));
    } finally {
      setBusy(false);
    }
  };

  const saveAgreement = async () => {
    if (!form.teacher_user_id || !form.rate || !form.start_on) {
      toast.error(tx("Staff, rate and start date are required", "الموظف والمعدل وتاريخ البدء مطلوبة"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-agreements`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          teacher_user_id: Number(form.teacher_user_id),
          pay_type: form.pay_type,
          rate: form.rate,
          start_on: form.start_on,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Save failed", "فشل الحفظ"));
      toast.success(tx("Agreement saved", "تم حفظ الاتفاق"));
      setForm({ teacher_user_id: "", pay_type: "fixed_monthly", rate: "", start_on: "" });
      setAgreeOpen(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "فشل الحفظ"));
    } finally {
      setBusy(false);
    }
  };

  const saveUnits = async () => {
    if (!unitsOpen) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-payments/${unitsOpen.id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ units: unitsValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Update failed", "فشل التحديث"));
      toast.success(tx(`Amount set to ${data.amount_label}`, `تم تعيين المبلغ إلى ${data.amount_label}`));
      setUnitsOpen(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Update failed", "فشل التحديث"));
    } finally {
      setBusy(false);
    }
  };

  const approve = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-payments/${id}/mark-paid`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Approve failed", "فشل الاعتماد"));
      toast.success(tx("Payment approved", "تم اعتماد الدفعة"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Approve failed", "فشل الاعتماد"));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id: number) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/hr_finance/teacher-payments/${id}/cancel`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || tx("Cancel failed", "فشل الإلغاء"));
      toast.success(tx("Payment cancelled", "تم إلغاء الدفعة"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Cancel failed", "فشل الإلغاء"));
    } finally {
      setBusy(false);
    }
  };

  const due = payments.filter((p) => p.status === "Due");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Teacher payments", "رواتب المعلمين")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("Set working months, auto-generate who to pay, then admin or accountant approves.", "حدّد أشهر العمل، ثم يُنشأ كشف المستحقين ويوافق المدير أو المحاسب.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="icon"
            title={tx("Payment months", "أشهر الدفع")}
            aria-label={tx("Payment months", "أشهر الدفع")}
            onClick={() => setMonthsOpen(true)}
          >
            <Settings className="h-4 w-4" />
          </Button>
          <Button onClick={() => { setForm({ teacher_user_id: "", pay_type: "fixed_monthly", rate: "", start_on: "" }); setAgreeOpen(true); }}>
            <Plus className="h-4 w-4" /> {tx("Add agreement", "إضافة اتفاق")}
          </Button>
        </div>
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{tx("Generate month", "إنشاء شهر")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tx("Creates due payments from active agreements. Working months:", "ينشئ الدفعات المستحقة من الاتفاقات النشطة. أشهر العمل:")} {monthsSummary}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setMonthsOpen(true)}>
            <Settings className="h-4 w-4" /> {tx("Months", "الأشهر")}
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <select className="rounded-md border px-3 py-2 text-sm" value={genMonth} onChange={(e) => setGenMonth(e.target.value)}>
            {MONTHS.slice(1).map((pair, idx) => (
              <option key={pair[0]} value={idx + 1} disabled={!months.includes(idx + 1)}>{tx(pair[0], pair[1])}</option>
            ))}
          </select>
          <input className="w-28 rounded-md border px-3 py-2 text-sm" type="number" value={genYear} onChange={(e) => setGenYear(e.target.value)} />
          <Button disabled={busy} onClick={() => void generate()}>{tx("Generate payments", "إنشاء المدفوعات")}</Button>
        </div>
      </section>

      {due.length ? (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <h2 className="font-semibold">{tx(`${due.length} awaiting approval`, `${due.length} بانتظار الاعتماد`)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Review and approve each payment.", "راجع كل دفعة واعتمدها.")}</p>
        </section>
      ) : null}

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[780px] text-start text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Staff", "الموظف")}</th>
              <th className="px-3 py-2">{tx("Period", "الفترة")}</th>
              <th className="px-3 py-2">{tx("Units", "الوحدات")}</th>
              <th className="px-3 py-2">{tx("Amount", "المبلغ")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{p.teacher_name}</td>
                <td className="px-3 py-2">{periodLabel(p.period_label)}</td>
                <td className="px-3 py-2">{p.units}</td>
                <td className="px-3 py-2">{p.amount_label}</td>
                <td className="px-3 py-2">{payStatusLabel(p.status)}</td>
                <td className="px-3 py-2">
                  {p.status === "Due" ? (
                    <div className="flex flex-wrap gap-3">
                      {p.amount <= 0 ? (
                        <button type="button" className="text-primary" onClick={() => { setUnitsOpen(p); setUnitsValue("1"); }}>{tx("Set units", "تعيين الوحدات")}</button>
                      ) : (
                        <button type="button" className="text-primary" onClick={() => void approve(p.id)}>{tx("Approve", "اعتماد")}</button>
                      )}
                      <button type="button" className="text-destructive" onClick={() => void cancel(p.id)}>{tx("Cancel", "إلغاء")}</button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
            {payments.length === 0 ? <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">{tx("No payments yet — generate a month", "لا توجد مدفوعات بعد — أنشئ شهرًا")}</td></tr> : null}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <div className="border-b px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">{tx("Agreements", "الاتفاقات")}</div>
        <table className="w-full min-w-[640px] text-start text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Staff", "الموظف")}</th>
              <th className="px-3 py-2">{tx("Type", "النوع")}</th>
              <th className="px-3 py-2">{tx("Rate", "المعدل")}</th>
              <th className="px-3 py-2">{tx("Start", "البدء")}</th>
            </tr>
          </thead>
          <tbody>
            {agreements.map((a) => (
              <tr key={a.id} className="border-b last:border-0">
                <td className="px-3 py-2 font-medium">{a.teacher_name}</td>
                <td className="px-3 py-2">{payTypeLabel(a.pay_type)}</td>
                <td className="px-3 py-2">{a.rate}</td>
                <td className="px-3 py-2">{a.start_on}</td>
              </tr>
            ))}
            {agreements.length === 0 ? <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">{tx("No agreements", "لا توجد اتفاقات")}</td></tr> : null}
          </tbody>
        </table>
      </div>

      <Sheet open={monthsOpen} onOpenChange={setMonthsOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Payment months", "أشهر الدفع")}</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">{tx("Only these months create pay runs.", "هذه الأشهر فقط تُنشئ دورات الدفع.")}</p>
          <div className="grid gap-2">
            {MONTHS.slice(1).map((pair, idx) => {
              const month = idx + 1;
              const on = months.includes(month);
              return (
                <div key={month} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2">
                  <span className="text-sm font-medium">{tx(pair[0], pair[1])}</span>
                  <Switch checked={on} onCheckedChange={(checked) => toggleMonth(month, checked)} />
                </div>
              );
            })}
          </div>
          <Button disabled={busy} onClick={() => void saveMonths()}>{tx("Save months", "حفظ الأشهر")}</Button>
        </SheetContent>
      </Sheet>

      <Sheet open={agreeOpen} onOpenChange={setAgreeOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-lg">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Add agreement", "إضافة اتفاق")}</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            {tx("Staff", "الموظف")}
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.teacher_user_id} onChange={(e) => setForm({ ...form, teacher_user_id: e.target.value })}>
              <option value="">{tx("Select", "اختر")}</option>
              {staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.full_name} · {roleLabel(s.role)}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">
            {tx("Type", "النوع")}
            <select className="mt-1 w-full rounded-md border px-3 py-2 font-normal" value={form.pay_type} onChange={(e) => setForm({ ...form, pay_type: e.target.value })}>
              <option value="fixed_monthly">{tx("Fixed monthly", "راتب شهري ثابت")}</option>
              <option value="hourly">{tx("Hourly", "بالساعة")}</option>
              <option value="per_lesson">{tx("Per lesson", "لكل حصة")}</option>
            </select>
          </label>
          <label className="text-sm font-semibold">
            {tx("Rate", "المعدل")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0.01" step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Start", "البدء")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="date" value={form.start_on} onChange={(e) => setForm({ ...form, start_on: e.target.value })} />
          </label>
          <Button disabled={busy} onClick={() => void saveAgreement()}>{tx("Save agreement", "حفظ الاتفاق")}</Button>
        </SheetContent>
      </Sheet>

      <Sheet open={!!unitsOpen} onOpenChange={(o) => !o && setUnitsOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Set units", "تعيين الوحدات")} · {unitsOpen?.teacher_name}</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">{unitsOpen ? periodLabel(unitsOpen.period_label) : ""}</p>
          <label className="text-sm font-semibold">
            {tx("Hours or lessons", "ساعات أو حصص")}
            <input className="mt-1 w-full rounded-md border px-3 py-2 font-normal" type="number" min="0.01" step="0.01" value={unitsValue} onChange={(e) => setUnitsValue(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void saveUnits()}>{tx("Save units", "حفظ الوحدات")}</Button>
        </SheetContent>
      </Sheet>
    </div>
  );
}
