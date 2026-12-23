import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Ban,
  BellRing,
  CheckCircle2,
  Download,
  FileText,
  MoreHorizontal,
  Pencil,
  Percent,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Smartphone,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Chip, Empty, Field, Loading, PageHero, Panel, Stat, downloadCsv, fmtDate, selectCls, useLoad, type Tone } from "@/components/dash/school/kit";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { mod, st } from "@/lib/tutor-tools-api";

type Invoice = {
  id: number;
  invoice_no: string;
  family_name: string;
  payer_email: string;
  student_id: number | null;
  student_name: string | null;
  description: string;
  amount_gbp: number;
  discount_amount: number;
  refund_amount: number;
  net_amount: number;
  amount_label: string;
  gross_label: string;
  discount_label?: string | null;
  refund_label?: string | null;
  receipt_no?: string | null;
  due_on?: string | null;
  status: string;
  payment_provider?: string | null;
  payment_ref?: string | null;
  paid_at?: string | null;
  notes?: string | null;
  issued_on?: string | null;
  class_id: number | null;
  class_name: string | null;
  semester_id: number | null;
  semester_name: string | null;
  reminders_sent: number;
  last_reminded_at?: string | null;
  parent_on_app: boolean;
  days_overdue: number;
};
type Klass = { id: number; name: string; year_label?: string | null; fees: number[]; student_count: number };
type Semester = { id: number; name: string; sort_order: number; year_label: string; year_current: boolean; current: boolean; start_date?: string | null };
type StudentLite = { id: number; name: string; class_id: number | null; class_name: string | null; guardian_name?: string | null; guardian_email?: string | null };
type Board = {
  currency: string;
  invoices: Invoice[];
  summary: { open_label: string; open_count: number; overdue_label: string; overdue_count: number; paid_label: string; paid_count: number; month_label: string };
  classes: Klass[];
  semesters: Semester[];
  students: StudentLite[];
};

const STATUS: Record<string, { en: string; ar: string; tone: Tone }> = {
  Due: { en: "Due", ar: "مستحقة", tone: "amber" },
  Overdue: { en: "Overdue", ar: "متأخرة", tone: "rose" },
  "Awaiting wire": { en: "Awaiting transfer", ar: "بانتظار التحويل", tone: "blue" },
  Paid: { en: "Paid", ar: "مدفوعة", tone: "emerald" },
  Cancelled: { en: "Cancelled", ar: "ملغاة", tone: "slate" },
  Refunded: { en: "Refunded", ar: "مستردة", tone: "violet" },
};
const OPEN = ["Due", "Overdue", "Awaiting wire"];
const METHODS: [string, string, string][] = [
  ["cash", "Cash", "نقدًا"],
  ["bank_transfer", "Bank transfer", "تحويل بنكي"],
  ["card", "Card (in person)", "بطاقة (حضوريًا)"],
  ["cheque", "Cheque", "شيك"],
  ["other", "Other", "أخرى"],
];
const PROVIDERS: [string, string, string][] = [
  ...METHODS,
  ["stripe", "Stripe", "Stripe"],
  ["paypal", "PayPal", "PayPal"],
];

type Filter = "all" | "open" | "overdue" | "paid" | "closed";

export function SchoolFeesPro() {
  const { lang } = useLang();
  const board = useLoad(() => st<Board>("/fees"), []);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("");
  const [sem, setSem] = useState("");
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [adjust, setAdjust] = useState<{ inv: Invoice; kind: "discount" | "refund" | "cancel" } | null>(null);
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const b = board.data;

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (b?.invoices ?? []).filter((i) => {
      if (filter === "open" && !OPEN.includes(i.status)) return false;
      if (filter === "overdue" && i.status !== "Overdue") return false;
      if (filter === "paid" && i.status !== "Paid") return false;
      if (filter === "closed" && !["Cancelled", "Refunded"].includes(i.status)) return false;
      if (cls && String(i.class_id) !== cls) return false;
      if (sem && String(i.semester_id) !== sem) return false;
      if (!term) return true;
      return [i.invoice_no, i.student_name, i.family_name, i.payer_email, i.description].some((v) => (v || "").toLowerCase().includes(term));
    });
  }, [b, filter, q, cls, sem]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await board.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remind = (i: Invoice) => act(() => st(`/fees/invoices/${i.id}/remind`, { method: "POST" }), tx("Reminder sent", "تم إرسال التذكير"));
  const remindAll = () =>
    act(async () => {
      const r = await st<{ reminded: number }>("/fees/remind-overdue", { method: "POST" });
      toast.message(tx(`${r.reminded} families reminded`, `تم تذكير ${r.reminded} عائلة`));
    }, tx("Overdue reminders sent", "تم إرسال تذكيرات المتأخرات"));

  const methodLabel = (value?: string | null) => {
    const hit = PROVIDERS.find(([k, en]) => k === value || en === value);
    return hit ? tx(hit[1], hit[2]) : value || "";
  };

  const exportCsv = () =>
    downloadCsv(`fees-${new Date().toISOString().slice(0, 10)}.csv`, [
      [
        tx("invoice", "الفاتورة"),
        tx("issued", "الإصدار"),
        tx("student", "الطالب"),
        tx("class", "الصف"),
        tx("semester", "الفصل"),
        tx("family", "العائلة"),
        tx("email", "البريد"),
        tx("description", "الوصف"),
        tx("gross", "الإجمالي"),
        tx("discount", "الخصم"),
        tx("net", "الصافي"),
        tx("refund", "الاسترداد"),
        tx("due", "الاستحقاق"),
        tx("status", "الحالة"),
        tx("paid_at", "تاريخ الدفع"),
        tx("method", "الطريقة"),
        tx("receipt", "الإيصال"),
      ],
      ...rows.map((i) => {
        const stLabel = STATUS[i.status];
        return [i.invoice_no, i.issued_on, i.student_name, i.class_name, i.semester_name, i.family_name, i.payer_email, i.description, i.amount_gbp, i.discount_amount, i.net_amount, i.refund_amount, i.due_on, stLabel ? tx(stLabel.en, stLabel.ar) : i.status, i.paid_at?.slice(0, 10), methodLabel(i.payment_provider), i.receipt_no];
      }),
    ]);

  const s = b?.summary;
  const statusChip = (st0: string) => {
    const m = STATUS[st0] ?? { en: st0, ar: st0, tone: "slate" as Tone };
    return <Chip tone={m.tone}>{tx(m.en, m.ar)}</Chip>;
  };

  return (
    <div className="space-y-6">
      <PageHero
        icon={Wallet}
        tone="amber"
        title={tx("Fees & invoices", "الرسوم والفواتير")}
        subtitle={tx("Bill a whole class for a semester, record cash or bank payments, and remind families in one click.", "أصدر فواتير صف كامل للفصل، وسجّل الدفع النقدي أو البنكي، وذكّر العائلات بضغطة واحدة.")}
        actions={
          <>
            <GuideButton onClick={() => setGuideOpen(true)} />
            <Button variant="outline" size="sm" onClick={exportCsv} disabled={!rows.length}>
              <Download className="h-4 w-4" /> {tx("CSV", "CSV")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => void remindAll()} disabled={busy || !s?.overdue_count}>
              <BellRing className="h-4 w-4" /> {tx("Remind overdue", "ذكّر المتأخرين")}
            </Button>
            <Button size="sm" onClick={() => setCreating(true)} disabled={!b}>
              <Plus className="h-4 w-4" /> {tx("New invoices", "فواتير جديدة")}
            </Button>
          </>
        }
      >
        {s ? (
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label={tx(`Outstanding · ${s.open_count}`, `مستحق · ${s.open_count}`)} value={s.open_label} tone="amber" icon={Wallet} onClick={() => setFilter("open")} active={filter === "open"} />
            <Stat label={tx(`Overdue · ${s.overdue_count}`, `متأخر · ${s.overdue_count}`)} value={s.overdue_label} tone="rose" icon={AlertTriangle} onClick={() => setFilter("overdue")} active={filter === "overdue"} />
            <Stat label={tx(`Collected · ${s.paid_count}`, `محصّل · ${s.paid_count}`)} value={s.paid_label} tone="emerald" icon={CheckCircle2} onClick={() => setFilter("paid")} active={filter === "paid"} />
            <Stat label={tx("Collected this month", "المحصّل هذا الشهر")} value={s.month_label} tone="teal" icon={Receipt} />
          </div>
        ) : null}
      </PageHero>

      <Panel>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border p-0.5">
            {(
              [
                ["all", "All", "الكل"],
                ["open", "To collect", "للتحصيل"],
                ["overdue", "Overdue", "متأخرة"],
                ["paid", "Paid", "مدفوعة"],
                ["closed", "Cancelled / refunded", "ملغاة / مستردة"],
              ] as [Filter, string, string][]
            ).map(([k, en, ar]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={cn("rounded-md px-3 py-1.5 text-xs font-medium transition", filter === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:bg-muted")}
              >
                {tx(en, ar)}
              </button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Search invoice, student, family…", "ابحث برقم الفاتورة أو الطالب أو العائلة…")} className="ps-8" />
          </div>
          <select className={selectCls} value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="">{tx("All classes", "كل الصفوف")}</option>
            {(b?.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select className={selectCls} value={sem} onChange={(e) => setSem(e.target.value)}>
            <option value="">{tx("All semesters", "كل الفصول")}</option>
            {(b?.semesters ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.year_label}
              </option>
            ))}
          </select>
        </div>

        {board.loading && !b ? (
          <Loading />
        ) : !rows.length ? (
          <Empty
            icon={FileText}
            title={b?.invoices.length ? tx("No invoices match", "لا توجد فواتير مطابقة") : tx("No invoices yet", "لا توجد فواتير بعد")}
            hint={tx("Create invoices for a whole class or for chosen students.", "أنشئ فواتير لصف كامل أو لطلاب محددين.")}
            action={
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" /> {tx("New invoices", "فواتير جديدة")}
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 text-start">{tx("Invoice", "الفاتورة")}</th>
                  <th className="px-3 py-2.5 text-start">{tx("Student", "الطالب")}</th>
                  <th className="px-3 py-2.5 text-start">{tx("Family", "العائلة")}</th>
                  <th className="px-3 py-2.5 text-end">{tx("Amount", "المبلغ")}</th>
                  <th className="px-3 py-2.5 text-start">{tx("Due", "الاستحقاق")}</th>
                  <th className="px-3 py-2.5 text-start">{tx("Status", "الحالة")}</th>
                  <th className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((i) => {
                  const open = OPEN.includes(i.status);
                  return (
                    <tr key={i.id} className="cursor-pointer transition hover:bg-muted/30" onClick={() => setViewing(i)}>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-xs font-semibold">{i.invoice_no}</div>
                        <div className="max-w-[220px] truncate text-xs text-muted-foreground">{i.description}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{i.student_name || "—"}</div>
                        <div className="text-xs text-muted-foreground">{[i.class_name, i.semester_name].filter(Boolean).join(" · ") || "—"}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">{i.family_name}</span>
                          {i.parent_on_app ? <Smartphone className="h-3.5 w-3.5 text-emerald-600" aria-label={tx("on app", "على التطبيق")} /> : null}
                        </div>
                        <div className="text-xs text-muted-foreground">{i.payer_email}</div>
                      </td>
                      <td className="px-3 py-2.5 text-end">
                        <div className="font-semibold tabular-nums">{i.amount_label}</div>
                        {i.discount_amount ? <div className="text-xs text-muted-foreground line-through">{i.gross_label}</div> : null}
                        {i.refund_amount ? <div className="text-xs text-violet-600">−{i.refund_label}</div> : null}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-xs">{fmtDate(i.due_on, lang)}</div>
                        {i.days_overdue ? <div className="text-xs font-semibold text-rose-600">{tx(`${i.days_overdue} days late`, `متأخرة ${i.days_overdue} يوم`)}</div> : null}
                        {i.reminders_sent ? <div className="text-[11px] text-muted-foreground">{tx(`${i.reminders_sent} reminders`, `${i.reminders_sent} تذكير`)}</div> : null}
                      </td>
                      <td className="px-3 py-2.5">{statusChip(i.status)}</td>
                      <td className="px-3 py-2.5 text-end" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {open ? (
                            <Button size="sm" variant="outline" className="h-8" onClick={() => setPaying(i)}>
                              <CheckCircle2 className="h-4 w-4" /> {tx("Paid", "دُفعت")}
                            </Button>
                          ) : null}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="sm" variant="ghost" className="h-8 w-8 p-0">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setViewing(i)}>
                                <FileText className="h-4 w-4" /> {tx("View", "عرض")}
                              </DropdownMenuItem>
                              {i.status === "Due" || i.status === "Overdue" ? (
                                <DropdownMenuItem onClick={() => void remind(i)}>
                                  <BellRing className="h-4 w-4" /> {tx("Send reminder", "أرسل تذكيرًا")}
                                </DropdownMenuItem>
                              ) : null}
                              {open ? (
                                <>
                                  <DropdownMenuItem onClick={() => setEditing(i)}>
                                    <Pencil className="h-4 w-4" /> {tx("Edit", "تعديل")}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={() => setAdjust({ inv: i, kind: "discount" })}>
                                    <Percent className="h-4 w-4" /> {tx("Discount / bursary", "خصم / منحة")}
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="text-rose-600" onClick={() => setAdjust({ inv: i, kind: "cancel" })}>
                                    <Ban className="h-4 w-4" /> {tx("Cancel invoice", "إلغاء الفاتورة")}
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                              {i.status === "Paid" ? (
                                <DropdownMenuItem onClick={() => setAdjust({ inv: i, kind: "refund" })}>
                                  <RotateCcw className="h-4 w-4" /> {tx("Refund", "استرداد")}
                                </DropdownMenuItem>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("Fees guide", "دليل الرسوم")}
        description={tx("How invoices reach families, and how to record payments.", "كيف تصل الفواتير إلى العائلات وكيف تسجّل المدفوعات.")}
      >
        <p>
          {tx(
            "Invoices go to the parent email on the student's profile. Parents on the app see them under Invoices & payments and can pay online; for cash or bank transfers press “Paid” to record it and email a receipt.",
            "تُرسل الفواتير إلى بريد وليّ الأمر في ملف الطالب. يراها الأهل على التطبيق في «الفواتير والمدفوعات» ويمكنهم الدفع أونلاين؛ للدفع النقدي أو البنكي اضغط «دُفعت» لتسجيله وإرسال إيصال.",
          )}
        </p>
      </GuideDrawer>

      {b ? <NewInvoicesDialog open={creating} board={b} onClose={() => setCreating(false)} onDone={() => void board.reload()} /> : null}
      <MarkPaidDialog inv={paying} onClose={() => setPaying(null)} onDone={() => void board.reload()} />
      <EditDialog inv={editing} onClose={() => setEditing(null)} onDone={() => void board.reload()} />
      <AdjustDialog target={adjust} onClose={() => setAdjust(null)} onDone={() => void board.reload()} />
      <ViewDialog inv={viewing} onClose={() => setViewing(null)} statusChip={statusChip} />
    </div>
  );
}

function NewInvoicesDialog({ open, board, onClose, onDone }: { open: boolean; board: Board; onClose: () => void; onDone: () => void }) {
  const { lang } = useLang();
  const currentSem = board.semesters.find((s) => s.current) ?? board.semesters.find((s) => s.year_current) ?? board.semesters[0];
  const [mode, setMode] = useState<"class" | "students">("class");
  const [classId, setClassId] = useState("");
  const [semId, setSemId] = useState(currentSem ? String(currentSem.id) : "");
  const [useClassFee, setUseClassFee] = useState(true);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [email, setEmail] = useState(true);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [pickClass, setPickClass] = useState("");
  const [term, setTerm] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; total_label: string; skipped: { name: string; reason: string }[] } | null>(null);

  const sem = board.semesters.find((s) => String(s.id) === semId);
  const klass = board.classes.find((c) => String(c.id) === classId);
  const classFee = klass && sem ? klass.fees[Math.max(0, (sem.sort_order || 1) - 1)] : undefined;

  const targets = useMemo(() => {
    if (mode === "class") return board.students.filter((s) => klass && s.class_id === klass.id);
    return board.students.filter((s) => picked.has(s.id));
  }, [mode, klass, picked, board.students]);
  const noEmail = targets.filter((s) => !s.guardian_email);

  const pickList = board.students.filter(
    (s) => (!pickClass || String(s.class_id) === pickClass) && (!term || s.name.toLowerCase().includes(term.toLowerCase()) || (s.guardian_name || "").toLowerCase().includes(term.toLowerCase())),
  );

  const feeFor = (s: StudentLite) => {
    if (useClassFee && sem) {
      const c = board.classes.find((x) => x.id === s.class_id);
      const f = c?.fees[Math.max(0, (sem.sort_order || 1) - 1)];
      if (f && f > 0) return f;
    }
    return Number(amount) > 0 ? Number(amount) : 0;
  };
  const total = targets.filter((s) => s.guardian_email).reduce((sum, s) => sum + feeFor(s), 0);
  const fmt = (n: number) => new Intl.NumberFormat(lang === "ar" ? "ar" : "en-GB", { style: "currency", currency: (board.currency || "gbp").toUpperCase() }).format(n);

  const submit = async () => {
    setBusy(true);
    try {
      const r = await st<NonNullable<typeof result>>("/fees/invoices", {
        method: "POST",
        body: JSON.stringify({
          mode,
          class_id: mode === "class" ? Number(classId) : null,
          student_ids: mode === "students" ? [...picked] : [],
          semester_id: semId ? Number(semId) : null,
          use_class_fee: useClassFee,
          amount: amount ? Number(amount) : null,
          description: description || null,
          due_on: due || null,
          notes: notes || null,
          send_email: email,
        }),
      });
      setResult(r);
      toast.success(tx(`${r.created} invoices created · ${r.total_label}`, `تم إنشاء ${r.created} فاتورة · ${r.total_label}`));
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setResult(null);
    setPicked(new Set());
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? close() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tx("New invoices", "فواتير جديدة")}</DialogTitle>
          <DialogDescription>{tx("One invoice per student, sent to the parent email.", "فاتورة لكل طالب تُرسل إلى بريد وليّ الأمر.")}</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <div className="text-lg font-semibold">{tx(`${result.created} invoices created`, `تم إنشاء ${result.created} فاتورة`)}</div>
              <div className="text-sm">{result.total_label}</div>
            </div>
            {result.skipped.length ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <div className="font-semibold">{tx("Skipped", "تم التخطي")}</div>
                {result.skipped.map((s, i) => (
                  <div key={i}>
                    {s.name} — {s.reason === "no_parent_email" ? tx("no parent email", "بدون بريد وليّ أمر") : tx("no amount (set the class fee or an amount)", "بدون مبلغ (حدّد رسوم الصف أو مبلغًا)")}
                  </div>
                ))}
              </div>
            ) : null}
            <DialogFooter>
              <Button onClick={close}>{tx("Done", "تم")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["class", Users, "Whole class", "صف كامل"],
                  ["students", CheckCircle2, "Choose students", "اختر الطلاب"],
                ] as const
              ).map(([k, I, en, ar]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMode(k)}
                  className={cn("flex items-center gap-2 rounded-xl border p-3 text-sm font-medium transition", mode === k ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted")}
                >
                  <I className="h-4 w-4 text-primary" /> {tx(en, ar)}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {mode === "class" ? (
                <Field label={tx("Class", "الصف")}>
                  <select className={cn(selectCls, "w-full")} value={classId} onChange={(e) => setClassId(e.target.value)}>
                    <option value="">{tx("Choose a class…", "اختر صفًا…")}</option>
                    {board.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.student_count})
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label={tx("Semester", "الفصل الدراسي")}>
                <select className={cn(selectCls, "w-full")} value={semId} onChange={(e) => setSemId(e.target.value)}>
                  <option value="">{tx("— Not for a semester —", "— ليست لفصل —")}</option>
                  {board.semesters.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name} · {x.year_label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {mode === "students" ? (
              <div className="rounded-xl border">
                <div className="flex flex-wrap items-center gap-2 border-b p-2">
                  <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={tx("Search…", "ابحث…")} className="h-8 max-w-[200px]" />
                  <select className={cn(selectCls, "h-8")} value={pickClass} onChange={(e) => setPickClass(e.target.value)}>
                    <option value="">{tx("All classes", "كل الصفوف")}</option>
                    {board.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="ghost" className="h-8" onClick={() => setPicked(new Set([...picked, ...pickList.map((s) => s.id)]))}>
                    {tx("Select shown", "حدّد المعروض")}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8" onClick={() => setPicked(new Set())}>
                    {tx("Clear", "إلغاء")}
                  </Button>
                  <Chip tone="emerald" className="ms-auto">{picked.size}</Chip>
                </div>
                <div className="max-h-56 divide-y overflow-y-auto">
                  {pickList.map((s) => {
                    const on = picked.has(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={cn("flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-muted/40", on && "bg-primary/5", !s.guardian_email && "opacity-60")}
                        onClick={() => {
                          const n = new Set(picked);
                          if (n.has(s.id)) n.delete(s.id);
                          else n.add(s.id);
                          setPicked(n);
                        }}
                      >
                        {on ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full border" />}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium">{s.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {s.class_name || tx("No class", "بدون صف")} · {s.guardian_email || tx("no parent email", "بدون بريد وليّ أمر")}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border p-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Switch checked={useClassFee} onCheckedChange={setUseClassFee} disabled={!sem} />
                  {tx("Use each class's semester fee", "استخدم رسوم الفصل المحددة لكل صف")}
                </label>
                {useClassFee && sem && mode === "class" ? (
                  <div className="text-xs text-muted-foreground">
                    {classFee ? tx(`Class fee for ${sem.name}: ${fmt(classFee)}`, `رسوم الصف لـ ${sem.name}: ${fmt(classFee)}`) : tx("This class has no fee set for that semester — enter an amount below.", "لا توجد رسوم لهذا الصف في هذا الفصل — أدخل مبلغًا في الأسفل.")}
                  </div>
                ) : null}
              </div>
              <Field label={useClassFee && sem ? tx("Amount if no class fee", "المبلغ عند عدم وجود رسوم للصف") : tx("Amount per student", "المبلغ لكل طالب")}>
                <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
              </Field>
              <Field label={tx("Due date", "تاريخ الاستحقاق")}>
                <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </Field>
              <Field label={tx("Description", "الوصف")} className="sm:col-span-2">
                <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={sem ? tx(`${sem.name} fees${klass ? ` — ${klass.name}` : ""}`, `رسوم ${sem.name}${klass ? ` — ${klass.name}` : ""}`) : tx("e.g. School trip", "مثال: رحلة مدرسية")} />
              </Field>
              <Field label={tx("Note for parents (optional)", "ملاحظة للأهل (اختياري)")} className="sm:col-span-2">
                <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <Switch checked={email} onCheckedChange={setEmail} /> {tx("Email each invoice to the parent", "أرسل كل فاتورة إلى بريد وليّ الأمر")}
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 p-3 text-sm">
              <div>
                <span className="font-semibold">{tx(`${targets.length - noEmail.length} invoices`, `${targets.length - noEmail.length} فاتورة`)}</span>
                <span className="text-muted-foreground"> · {fmt(total)}</span>
                {noEmail.length ? <div className="text-xs text-amber-700">{tx(`${noEmail.length} without parent email will be skipped`, `سيتم تخطي ${noEmail.length} بدون بريد وليّ أمر`)}</div> : null}
              </div>
              <Button disabled={busy || targets.length === noEmail.length || (mode === "class" && !classId)} onClick={() => void submit()}>
                <Receipt className="h-4 w-4" /> {tx("Create invoices", "إنشاء الفواتير")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MarkPaidDialog({ inv, onClose, onDone }: { inv: Invoice | null; onClose: () => void; onDone: () => void }) {
  useLang();
  const [method, setMethod] = useState("cash");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!inv) return;
    setBusy(true);
    try {
      await st(`/fees/invoices/${inv.id}/mark-paid`, { method: "POST", body: JSON.stringify({ method, reference: ref || null, paid_on: date || null, notes: notes.trim() || null }) });
      toast.success(tx("Payment recorded — receipt emailed", "تم تسجيل الدفع — وأُرسل الإيصال"));
      setRef("");
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!inv} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tx("Record payment", "تسجيل الدفع")}</DialogTitle>
          <DialogDescription>
            {inv?.invoice_no} · {inv?.student_name} · <b>{inv?.amount_label}</b>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {METHODS.map(([k, en, ar]) => (
              <button key={k} type="button" onClick={() => setMethod(k)} className={cn("rounded-lg border px-2 py-2 text-xs font-medium transition", method === k ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "hover:bg-muted")}>
                {tx(en, ar)}
              </button>
            ))}
          </div>
          <Field label={tx("Reference (optional)", "المرجع (اختياري)")}>
            <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder={tx("Receipt book no., bank ref…", "رقم دفتر الإيصالات أو مرجع البنك…")} />
          </Field>
          <Field label={tx("Paid on", "تاريخ الدفع")}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={tx("Receipt notes", "ملاحظات الإيصال")}>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={tx("Cash received, bank slip…", "استلام نقدي أو إيصال بنكي…")} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={busy} onClick={() => void save()}>
            <CheckCircle2 className="h-4 w-4" /> {tx("Mark as paid", "تأكيد الدفع")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ inv, onClose, onDone }: { inv: Invoice | null; onClose: () => void; onDone: () => void }) {
  useLang();
  const [form, setForm] = useState({ description: "", amount: "", due_on: "", notes: "" });
  const [last, setLast] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (inv && inv.id !== last) {
    setLast(inv.id);
    setForm({ description: inv.description, amount: String(inv.amount_gbp), due_on: inv.due_on || "", notes: inv.notes || "" });
  }
  const save = async () => {
    if (!inv) return;
    setBusy(true);
    try {
      await st(`/fees/invoices/${inv.id}`, {
        method: "PATCH",
        body: JSON.stringify({ description: form.description, amount: Number(form.amount), due_on: form.due_on || null, notes: form.notes }),
      });
      toast.success(tx("Invoice updated", "تم تحديث الفاتورة"));
      onDone();
      setLast(null);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!inv} onOpenChange={(o) => (!o ? (setLast(null), onClose()) : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {tx("Edit", "تعديل")} {inv?.invoice_no}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label={tx("Description", "الوصف")}>
            <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx("Amount", "المبلغ")}>
              <Input type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label={tx("Due date", "تاريخ الاستحقاق")}>
              <Input type="date" value={form.due_on} onChange={(e) => setForm({ ...form, due_on: e.target.value })} />
            </Field>
          </div>
          <Field label={tx("Notes", "ملاحظات")}>
            <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={busy} onClick={() => void save()}>
            {tx("Save", "حفظ")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({ target, onClose, onDone }: { target: { inv: Invoice; kind: "discount" | "refund" | "cancel" } | null; onClose: () => void; onDone: () => void }) {
  useLang();
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const inv = target?.inv;
  const kind = target?.kind;
  const save = async () => {
    if (!inv || !kind) return;
    setBusy(true);
    try {
      if (kind === "cancel") await st(`/fees/invoices/${inv.id}/cancel`, { method: "POST", body: JSON.stringify({ reason: note || null }) });
      else if (kind === "discount") await mod("fees", `/invoices/${inv.id}/discount`, { method: "POST", body: JSON.stringify({ discount_amount: Number(value || 0) }) });
      else await mod("fees", `/invoices/${inv.id}/refund`, { method: "POST", body: JSON.stringify({ refund_amount: Number(value), notes: note || null }) });
      toast.success(kind === "cancel" ? tx("Invoice cancelled", "تم إلغاء الفاتورة") : kind === "discount" ? tx("Discount applied", "تم تطبيق الخصم") : tx("Refund recorded", "تم تسجيل الاسترداد"));
      setValue("");
      setNote("");
      onDone();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const title = kind === "cancel" ? tx("Cancel invoice", "إلغاء الفاتورة") : kind === "discount" ? tx("Discount / bursary", "خصم / منحة") : tx("Refund", "استرداد");
  return (
    <Dialog open={!!target} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {inv?.invoice_no} · {inv?.student_name} · {inv?.gross_label}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {kind !== "cancel" ? (
            <Field label={kind === "discount" ? tx("Discount amount (total)", "قيمة الخصم (الإجمالية)") : tx("Refund amount", "مبلغ الاسترداد")}>
              <Input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "discount" ? String(inv?.discount_amount || "") : String(inv?.net_amount || "")} />
            </Field>
          ) : (
            <p className="text-sm text-muted-foreground">{tx("The family will no longer see this invoice as due.", "لن تظهر هذه الفاتورة للعائلة كمستحقة بعد الآن.")}</p>
          )}
          {kind !== "discount" ? (
            <Field label={tx("Reason (optional)", "السبب (اختياري)")}>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant={kind === "cancel" ? "destructive" : "default"} disabled={busy || (kind === "refund" && !(Number(value) > 0))} onClick={() => void save()}>
            {title}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ViewDialog({ inv, onClose, statusChip }: { inv: Invoice | null; onClose: () => void; statusChip: (s: string) => ReactNode }) {
  const { lang } = useLang();
  const row = (k: string, v?: string | number | null) =>
    v || v === 0 ? (
      <div className="flex justify-between gap-3 py-1.5 text-sm">
        <span className="text-muted-foreground">{k}</span>
        <span className="text-end font-medium">{v}</span>
      </div>
    ) : null;
  return (
    <Dialog open={!!inv} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {inv?.invoice_no} {inv ? statusChip(inv.status) : null}
          </DialogTitle>
          <DialogDescription>{inv?.description}</DialogDescription>
        </DialogHeader>
        {inv ? (
          <div className="divide-y">
            {row(tx("Student", "الطالب"), inv.student_name)}
            {row(tx("Class", "الصف"), inv.class_name)}
            {row(tx("Semester", "الفصل"), inv.semester_name)}
            {row(tx("Family", "العائلة"), inv.family_name)}
            {row(tx("Email", "البريد"), inv.payer_email)}
            {row(tx("Issued", "تاريخ الإصدار"), fmtDate(inv.issued_on, lang))}
            {row(tx("Due", "الاستحقاق"), fmtDate(inv.due_on, lang))}
            {row(tx("Amount", "المبلغ"), inv.gross_label)}
            {row(tx("Discount", "الخصم"), inv.discount_label)}
            {row(tx("To pay", "الصافي"), inv.amount_label)}
            {row(tx("Refunded", "المسترد"), inv.refund_label)}
            {row(tx("Paid on", "تاريخ الدفع"), inv.paid_at ? fmtDate(inv.paid_at, lang) : null)}
            {row(tx("Method", "الطريقة"), (() => {
              const hit = PROVIDERS.find(([k, en]) => k === inv.payment_provider || en === inv.payment_provider);
              return hit ? tx(hit[1], hit[2]) : inv.payment_provider;
            })())}
            {row(tx("Reference", "المرجع"), inv.status === "Paid" ? inv.payment_ref : null)}
            {row(tx("Receipt", "الإيصال"), inv.receipt_no)}
            {row(tx("Reminders sent", "التذكيرات المرسلة"), inv.reminders_sent || null)}
            {inv.notes ? <div className="whitespace-pre-wrap py-2 text-xs text-muted-foreground">{inv.notes}</div> : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
