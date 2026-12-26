import { useEffect, useMemo, useState } from "react";
import { CreditCard, FileText, GraduationCap, MapPin, Phone, Mail, Printer, RefreshCw, School as SchoolIcon, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { API_BASE, mediaUrl } from "@/lib/api";
import { apiMe, getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import { ft } from "@/lib/tutor-tools-api";
import { Link } from "@tanstack/react-router";

type ClassBooking = {
  id: number;
  student_name: string;
  offering: string;
  status: string;
  price_gbp?: number | null;
  pay_url?: string | null;
  payment?: {
    status?: string;
    amount_gbp?: number;
    payment_reference?: string;
    bank?: { ready?: boolean; account_name?: string; sort_code?: string; account_number?: string; iban?: string; instructions?: string } | null;
  } | null;
};

type Invoice = {
  id: number;
  invoice_no: string;
  status: string;
  description: string;
  notes?: string | null;
  family_name: string;
  payer_email: string;
  amount_label: string;
  gross_label: string;
  discount_label?: string | null;
  refund_label?: string | null;
  balance_label: string;
  due_on?: string | null;
  issued_on?: string | null;
  paid_at?: string | null;
  receipt_no?: string | null;
  payment_provider?: string | null;
  payment_ref?: string | null;
  school: {
    id: number;
    name: string;
    name_ar?: string | null;
    address?: string | null;
    city?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    logo_url?: string | null;
  };
  student: {
    id?: number | null;
    name?: string | null;
    year_label?: string | null;
    class_name?: string | null;
    teacher_name?: string | null;
  };
  academic_year?: string | null;
  semester?: string | null;
  semester_range?: string[] | null;
};

type Provider = { id: string; label: string; configured: boolean };

const STATUS_AR: Record<string, string> = {
  Due: "مستحقة",
  Overdue: "متأخرة",
  Paid: "مدفوعة",
  Pending: "قيد الانتظار",
  Draft: "مسودة",
  Cancelled: "ملغاة",
  Refunded: "مستردة",
};

const statusTone = (s: string) =>
  s === "Paid"
    ? "bg-emerald-100 text-emerald-800"
    : s === "Overdue"
      ? "bg-red-100 text-red-800"
      : s === "Cancelled" || s === "Refunded"
        ? "bg-muted text-muted-foreground"
        : "bg-amber-100 text-amber-800";

const isOpen = (s: string) => s === "Due" || s === "Overdue";

export function ParentFees() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [rows, setRows] = useState<Invoice[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [provider, setProvider] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [filter, setFilter] = useState<"all" | "open" | "paid">("all");
  const [learnerId, setLearnerId] = useState<number | null>(null);
  const [learners, setLearners] = useState<Array<{ id: number; name: string }>>([]);
  const [hourPrice, setHourPrice] = useState<number | null>(null);
  const [hoursMsg, setHoursMsg] = useState("");
  const [hoursBank, setHoursBank] = useState("");
  const [packs, setPacks] = useState<Array<{ id: number; title?: string; price_label?: string; kind?: string; marketplace_product_id?: number | null }>>([]);
  const [packBusy, setPackBusy] = useState<number | null>(null);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [classBookings, setClassBookings] = useState<ClassBooking[]>([]);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const fmtDate = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString(isAr ? "ar" : "en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
  const statusText = (s: string) => tx(s, STATUS_AR[s] ?? s);
  const schoolName = (s: Invoice["school"]) => (isAr && s.name_ar ? s.name_ar : s.name);

  const load = async () => {
    const token = getAccessToken();
    const [list, mRes, bRes] = await Promise.all([
      ft<Invoice[]>("/parent/invoices"),
      fetch(`${API_BASE}/modules/fees/methods`),
      fetch(`${API_BASE}/modules/ops/parent/bookings`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    ]);
    setRows(list);
    if (bRes.ok) setClassBookings(((await bRes.json()) as ClassBooking[]) || []);
    if (mRes.ok) {
      const data = (await mRes.json()) as { providers: Provider[] };
      const plist = data.providers || [];
      setProviders(plist);
      const preferred =
        plist.find((p) => p.id === "stripe" && p.configured) ||
        plist.find((p) => p.id === "paypal" && p.configured) ||
        plist.find((p) => p.id === "bank_wire" && p.configured) ||
        plist.find((p) => p.id === "simulate" && p.configured) ||
        plist.find((p) => p.configured) ||
        plist[0];
      if (preferred) setProvider((cur) => cur || preferred.id);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل")));
    const token = getAccessToken();
    const headersAuth: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    void fetch(`${API_BASE}/modules/self_study/parent/children`, { headers: headersAuth })
      .then(async (res) => (res.ok ? res.json() : { children: [] }))
      .then((data: { children?: Array<{ learner: { id: number; display_name: string } }> }) => {
        const rows = (data.children || []).map((row) => ({ id: row.learner.id, name: row.learner.display_name }));
        setLearners(rows);
        setLearnerId(rows[0]?.id ?? null);
      })
      .catch(() => {
        setLearners([]);
        setLearnerId(null);
      });
    void apiMe()
      .then((me) => {
        setBuyerEmail(me?.email || "");
        setBuyerName(me?.full_name || me?.email || "");
      })
      .catch(() => undefined);
    void fetch(`${API_BASE}/modules/ops/tutor-packs`, { headers: headersAuth })
      .then(async (res) => (res.ok ? res.json() : { packs: [] }))
      .then((data: { packs?: Array<{ id: number; title?: string; price_label?: string; kind?: string; marketplace_product_id?: number | null }> }) => setPacks(data.packs || []))
      .catch(() => setPacks([]));
  }, []);

  useEffect(() => {
    if (!learnerId) {
      setHourPrice(null);
      return;
    }
    const token = getAccessToken();
    void fetch(`${API_BASE}/modules/ops/billing/hours?learner_id=${learnerId}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { arabic_hour_price_gbp?: number } | null) => setHourPrice(data?.arabic_hour_price_gbp ?? null))
      .catch(() => setHourPrice(null));
  }, [learnerId]);

  const buyHours = (payProvider: string) => {
    if (!learnerId) {
      setHoursMsg(tx("Start Arabic self study for a child first.", "ابدأ دراسة العربية الذاتية لطفل أولاً."));
      return;
    }
    setHoursBank("");
    void fetch(`${API_BASE}/modules/ops/billing/hours`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ learner_id: learnerId, hours: 1, kind: "arabic", provider: payProvider }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not start the hours payment.");
        if (data.pay_url) {
          window.location.href = data.pay_url as string;
          return;
        }
        const bank = data.bank as { ready?: boolean; account_name?: string; sort_code?: string; account_number?: string; iban?: string; instructions?: string } | undefined;
        const bankLine = bank?.ready
          ? [bank.account_name, bank.sort_code, bank.account_number, bank.iban, bank.instructions].filter(Boolean).join(" · ")
          : tx("Bank transfer details are not ready yet.", "تفاصيل التحويل البنكي غير جاهزة بعد.");
        setHoursMsg(`${data.payment_reference || "Request ready"} · £${Number(data.amount_gbp || 0).toFixed(2)}`);
        setHoursBank(bankLine);
      })
      .catch((e) => setHoursMsg(e instanceof Error ? e.message : "Could not start the hours payment."));
  };

  const buyPack = (productId: number | null | undefined) => {
    if (!productId) {
      toast.error(tx("This pack is not ready to buy.", "هذه الباقة غير جاهزة للشراء."));
      return;
    }
    const email = buyerEmail;
    if (!email) {
      toast.error(tx("Account email is required to buy a pack.", "يلزم بريد الحساب لشراء الباقة."));
      return;
    }
    setPackBusy(productId);
    void fetch(`${API_BASE}/modules/marketplace/checkout`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        product_id: productId,
        quantity: 1,
        buyer_email: email,
        buyer_name: buyerName || email,
        provider: provider || "bank_wire",
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not buy this pack.");
        if (data.pay_url) window.location.href = data.pay_url as string;
        else toast.success(data.message || tx("Checkout started", "بدأ الدفع"));
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not buy this pack."))
      .finally(() => setPackBusy(null));
  };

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
      toast.success(data.message || tx("Payment started", "بدأت عملية الدفع"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Pay failed", "فشل الدفع"));
    } finally {
      setBusyId(null);
    }
  };

  const openInv = rows.filter((r) => isOpen(r.status));
  const balanceLabel = openInv.length ? openInv.map((r) => r.balance_label).join(" + ") : "—";
  const shown = useMemo(
    () => rows.filter((r) => (filter === "all" ? true : filter === "open" ? isOpen(r.status) : r.status === "Paid")),
    [rows, filter],
  );
  const current = rows.find((r) => r.id === openId) || null;

  const printInvoice = (r: Invoice) => {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return;
    const esc = (s: unknown) => String(s ?? "—").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);
    const line = (k: string, v: unknown) => `<tr><td style="padding:6px 10px;color:#555">${esc(k)}</td><td style="padding:6px 10px;font-weight:600">${esc(v)}</td></tr>`;
    w.document.write(`<html dir="${isAr ? "rtl" : "ltr"}"><head><title>${esc(r.invoice_no)}</title></head><body style="font-family:system-ui,sans-serif;max-width:720px;margin:24px auto">
      <h2 style="margin:0">${esc(schoolName(r.school))}</h2>
      <p style="margin:4px 0 16px;color:#555">${esc([r.school.address, r.school.city].filter(Boolean).join(", "))} ${esc(r.school.phone || "")} ${esc(r.school.email || "")}</p>
      <h3>${esc(tx("Invoice", "فاتورة"))} ${esc(r.invoice_no)} — ${esc(statusText(r.status))}</h3>
      <table style="border-collapse:collapse;width:100%">
        ${line(tx("Student", "الطالب"), r.student.name)}
        ${line(tx("Class", "الصف"), [r.student.class_name, r.student.year_label].filter(Boolean).join(" · ") || "—")}
        ${line(tx("Academic year", "العام الدراسي"), r.academic_year)}
        ${line(tx("Semester", "الفصل الدراسي"), r.semester)}
        ${line(tx("Description", "الوصف"), r.description)}
        ${line(tx("Issued", "تاريخ الإصدار"), fmtDate(r.issued_on))}
        ${line(tx("Due", "الاستحقاق"), fmtDate(r.due_on))}
        ${line(tx("Amount", "المبلغ"), r.gross_label)}
        ${r.discount_label ? line(tx("Discount", "الخصم"), "-" + r.discount_label) : ""}
        ${line(tx("Total", "الإجمالي"), r.amount_label)}
        ${line(tx("Balance due", "الرصيد المستحق"), r.balance_label)}
        ${r.paid_at ? line(tx("Paid on", "تاريخ الدفع"), fmtDate(r.paid_at)) : ""}
        ${r.receipt_no ? line(tx("Receipt", "الإيصال"), r.receipt_no) : ""}
      </table>
      <script>window.onload=function(){window.print()}</script></body></html>`);
    w.document.close();
  };

  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-end font-medium">{value || "—"}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Invoices & payments", "الفواتير والمدفوعات")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("Invoices your school sent to your email. Click an invoice to see the full details.", "الفواتير التي أرسلتها مدرستك إلى بريدك. اضغط على أي فاتورة لعرض التفاصيل كاملة.")}
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">{tx("Balance due", "الرصيد المستحق")}</div>
          <div className="mt-1 text-xl font-bold" dir="ltr">{balanceLabel}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">{tx("Open invoices", "الفواتير المفتوحة")}</div>
          <div className="mt-1 text-xl font-bold">{openInv.length}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">{tx("Paid", "مدفوعة")}</div>
          <div className="mt-1 text-xl font-bold">{rows.filter((r) => r.status === "Paid").length}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "open", "paid"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
            {f === "all" ? tx("All", "الكل") : f === "open" ? tx("To pay", "للدفع") : tx("Paid", "مدفوعة")}
          </Button>
        ))}
        <span className="ms-auto text-sm text-muted-foreground">{tx("Pay with", "الدفع عبر")}</span>
        <select className="rounded-md border px-3 py-2 text-sm" value={provider} onChange={(e) => setProvider(e.target.value)}>
          {providers.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.configured}>
              {p.label}{p.configured ? "" : tx(" (not configured)", " (غير مفعّل)")}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[900px] text-start text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start">{tx("Invoice", "الفاتورة")}</th>
              <th className="px-3 py-2 text-start">{tx("School", "المدرسة")}</th>
              <th className="px-3 py-2 text-start">{tx("Student", "الطالب")}</th>
              <th className="px-3 py-2 text-start">{tx("Semester", "الفصل الدراسي")}</th>
              <th className="px-3 py-2 text-start">{tx("Amount", "المبلغ")}</th>
              <th className="px-3 py-2 text-start">{tx("Due", "الاستحقاق")}</th>
              <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="cursor-pointer border-b last:border-0 hover:bg-muted/30" onClick={() => setOpenId(r.id)}>
                <td className="px-3 py-2 font-medium">
                  <span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-primary" />{r.invoice_no}</span>
                  <div className="text-xs font-normal text-muted-foreground">{r.description}</div>
                </td>
                <td className="px-3 py-2">{schoolName(r.school)}</td>
                <td className="px-3 py-2">
                  {r.student.name || "—"}
                  <div className="text-xs text-muted-foreground">{[r.student.class_name, r.student.year_label].filter(Boolean).join(" · ")}</div>
                </td>
                <td className="px-3 py-2">
                  {r.semester || "—"}
                  <div className="text-xs text-muted-foreground">{r.academic_year || ""}</div>
                </td>
                <td className="px-3 py-2 font-medium" dir="ltr">{r.amount_label}</td>
                <td className="px-3 py-2">{fmtDate(r.due_on)}</td>
                <td className="px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>{statusText(r.status)}</span>
                </td>
                <td className="px-3 py-2 text-end" onClick={(e) => e.stopPropagation()}>
                  {isOpen(r.status) ? (
                    <Button size="sm" disabled={busyId === r.id} onClick={() => void pay(r.id)}>
                      <CreditCard className="h-4 w-4" /> {tx("Pay now", "ادفع الآن")}
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
            {shown.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  {tx("No invoices for your email yet", "لا توجد فواتير على بريدك بعد")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <section className="rounded-2xl border bg-card p-4 space-y-3">
        <h2 className="font-semibold">{tx("Tutor class payments", "مدفوعات صفوف المعلمين")}</h2>
        <p className="text-sm text-muted-foreground">
          {tx("Pay Madrasti after the tutor approves. The student is registered when Madrasti confirms the payment.", "ادفع لمدرستي بعد موافقة المعلم. يُسجَّل الطالب عندما تؤكد مدرستي الدفع.")}
        </p>
        {classBookings.filter((row) => row.payment?.status === "awaiting" || row.status === "AwaitingPayment").length ? (
          classBookings
            .filter((row) => row.payment?.status === "awaiting" || row.status === "AwaitingPayment")
            .map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
                <div>
                  <div className="font-medium">{row.student_name} · {row.offering}</div>
                  <div className="text-xs text-muted-foreground" dir="ltr">
                    {row.payment?.payment_reference || ""} · £{Number(row.payment?.amount_gbp || row.price_gbp || 0).toFixed(2)}
                  </div>
                </div>
                <Button asChild size="sm">
                  <Link to="/booking/pay" search={{ id: String(row.id) }}>
                    {tx("Pay Madrasti", "ادفع لمدرستي")}
                  </Link>
                </Button>
              </div>
            ))
        ) : (
          <p className="text-sm text-muted-foreground">{tx("No class payment is waiting.", "لا يوجد دفع صف بانتظارك.")}</p>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-4 space-y-3">
        <h2 className="font-semibold">{tx("Arabic self-study sessions", "جلسات العربية الذاتية")}</h2>
        <p className="text-sm text-muted-foreground">
          {hourPrice != null
            ? tx(`£${hourPrice.toFixed(2)} per hour from the server.`, `${hourPrice.toFixed(2)} جنيه لكل ساعة من الخادم.`)
            : tx("Hours and price come from the server.", "الساعات والسعر يأتيان من الخادم.")}
        </p>
        {learners.length ? (
          <div className="flex flex-wrap gap-2">
            {learners.map((row) => (
              <Button key={row.id} type="button" size="sm" variant={learnerId === row.id ? "default" : "outline"} onClick={() => setLearnerId(row.id)}>
                {row.name}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-sm">{tx("Start Arabic self study for a child first.", "ابدأ دراسة العربية الذاتية لطفل أولاً.")}</p>
        )}
        {hoursMsg ? <p className="text-sm">{hoursMsg}</p> : null}
        {hoursBank ? <p className="text-sm">{hoursBank}</p> : null}
        <div className="flex flex-wrap gap-2">
          {providers.filter((p) => p.configured).map((p) => (
            <Button key={p.id} type="button" variant="outline" disabled={!learnerId} onClick={() => buyHours(p.id)}>
              {tx("Buy 1 Arabic hour", "اشترِ ساعة عربية")} · {p.label}
            </Button>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4 space-y-2">
        <h2 className="font-semibold">{tx("Tutor packs", "باقات المعلمين")}</h2>
        {packs.length ? (
          packs.map((pack) => (
            <div key={pack.id} className="flex items-center justify-between gap-3 text-sm">
              <span>{pack.title || pack.kind || "Tutor pack"}</span>
              <span>{pack.price_label || tx("Price from server", "السعر من الخادم")}</span>
              <Button type="button" size="sm" disabled={packBusy === pack.marketplace_product_id} onClick={() => buyPack(pack.marketplace_product_id)}>
                {tx("Buy pack", "اشترِ الباقة")}
              </Button>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">{tx("No tutor packs listed yet.", "لا توجد باقات معلمين بعد.")}</p>
        )}
      </section>

      <Dialog open={current !== null} onOpenChange={(v) => !v && setOpenId(null)}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto" dir={isAr ? "rtl" : "ltr"}>
          {current ? (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  {mediaUrl(current.school.logo_url) ? (
                    <img src={mediaUrl(current.school.logo_url)!} alt="" className="h-12 w-12 rounded-lg border object-cover" />
                  ) : (
                    <span className="grid h-12 w-12 place-items-center rounded-lg bg-primary/10 text-primary"><SchoolIcon className="h-6 w-6" /></span>
                  )}
                  <div className="text-start">
                    <DialogTitle>{tx("Invoice", "فاتورة")} {current.invoice_no}</DialogTitle>
                    <DialogDescription>{schoolName(current.school)}</DialogDescription>
                  </div>
                  <span className={`ms-auto rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone(current.status)}`}>{statusText(current.status)}</span>
                </div>
              </DialogHeader>

              <div className="rounded-xl border p-3">
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><GraduationCap className="h-3.5 w-3.5" />{tx("Student & term", "الطالب والفصل")}</div>
                {row(tx("Student", "الطالب"), current.student.name)}
                {row(tx("Class", "الصف"), current.student.class_name)}
                {row(tx("Year group", "المرحلة"), current.student.year_label)}
                {row(tx("Teacher", "المعلم"), current.student.teacher_name)}
                {row(tx("Academic year", "العام الدراسي"), current.academic_year)}
                {row(
                  tx("Semester", "الفصل الدراسي"),
                  current.semester
                    ? `${current.semester}${current.semester_range ? ` (${fmtDate(current.semester_range[0])} – ${fmtDate(current.semester_range[1])})` : ""}`
                    : null,
                )}
              </div>

              <div className="rounded-xl border p-3">
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><FileText className="h-3.5 w-3.5" />{tx("Invoice details", "تفاصيل الفاتورة")}</div>
                {row(tx("Description", "الوصف"), current.description)}
                {row(tx("Issued", "تاريخ الإصدار"), fmtDate(current.issued_on))}
                {row(tx("Due", "الاستحقاق"), fmtDate(current.due_on))}
                {row(tx("Amount", "المبلغ"), <span dir="ltr">{current.gross_label}</span>)}
                {current.discount_label ? row(tx("Discount", "الخصم"), <span dir="ltr">-{current.discount_label}</span>) : null}
                {current.refund_label ? row(tx("Refunded", "المسترد"), <span dir="ltr">{current.refund_label}</span>) : null}
                {row(tx("Total", "الإجمالي"), <span dir="ltr" className="text-base font-bold">{current.amount_label}</span>)}
                {row(tx("Balance due", "الرصيد المستحق"), <span dir="ltr" className="font-bold">{current.balance_label}</span>)}
                {current.status === "Paid" ? (
                  <>
                    {row(tx("Paid on", "تاريخ الدفع"), fmtDate(current.paid_at))}
                    {row(tx("Paid by", "طريقة الدفع"), current.payment_provider)}
                    {row(tx("Receipt", "الإيصال"), current.receipt_no)}
                  </>
                ) : null}
                {current.notes ? row(tx("Notes", "ملاحظات"), current.notes) : null}
                {row(tx("Billed to", "الفاتورة باسم"), `${current.family_name} · ${current.payer_email}`)}
              </div>

              <div className="rounded-xl border p-3">
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"><User className="h-3.5 w-3.5" />{tx("School contact", "التواصل مع المدرسة")}</div>
                <div className="space-y-1.5 text-sm">
                  {current.school.address || current.school.city ? (
                    <div className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-muted-foreground" />{[current.school.address, current.school.city].filter(Boolean).join(", ")}</div>
                  ) : null}
                  {current.school.phone ? (
                    <a className="flex items-center gap-2 hover:underline" href={`tel:${current.school.phone}`}><Phone className="h-4 w-4 text-muted-foreground" /><span dir="ltr">{current.school.phone}</span></a>
                  ) : null}
                  {current.school.email ? (
                    <a className="flex items-center gap-2 hover:underline" href={`mailto:${current.school.email}`}><Mail className="h-4 w-4 text-muted-foreground" />{current.school.email}</a>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => printInvoice(current)}>
                  <Printer className="h-4 w-4" /> {tx("Print", "طباعة")}
                </Button>
                {isOpen(current.status) ? (
                  <Button disabled={busyId === current.id} onClick={() => void pay(current.id)}>
                    <CreditCard className="h-4 w-4" /> {tx("Pay now", "ادفع الآن")} · <span dir="ltr">{current.balance_label}</span>
                  </Button>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
