import { useMemo, type ComponentType } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  GraduationCap,
  Inbox,
  Link2,
  Mail,
  Megaphone,
  MessageSquare,
  PoundSterling,
  RefreshCw,
  School,
  Sparkles,
  Trophy,
  UserCog,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { Chip, PageHero, Panel, toneClasses, useLoad, type Tone } from "@/components/dash/school/kit";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { mod, st } from "@/lib/tutor-tools-api";

type Icon = ComponentType<{ className?: string }>;

type HomeData = {
  org: { id: number; name: string; name_ar?: string | null; logo_url?: string | null };
  role: string | null;
  year: { id: number; label: string } | null;
  semester: { id: number; name: string } | null;
  counts: {
    students: number;
    classes: number;
    staff: number;
    teachers: number;
    parents_on_app: number;
    parents_invited: number;
    parent_emails: number;
    invoices: number;
    open_invoices: number;
  };
  money: { due_label: string; overdue_label: string; paid_label: string };
  setup: { key: string; done: boolean; page: string; count?: number; pending?: number; missing?: string[] }[];
  setup_done: number;
  attention: { key: string; count: number; page: string; tone: Tone; amount_label?: string; names?: string[] }[];
};

type Overview = {
  trend_7d?: { label: string; amount: number }[];
  health?: { paid?: number; due?: number; present?: number; absent?: number; late?: number };
};

type Announcement = { id?: number; title?: string; body?: string; content?: string; message?: string };

const SETUP: Record<string, { en: string; ar: string; hintEn: string; hintAr: string; icon: Icon }> = {
  profile: { en: "Complete the school profile", ar: "أكمل ملف المدرسة", hintEn: "Email, phone, address, logo and description", hintAr: "البريد والهاتف والعنوان والشعار والوصف", icon: School },
  year: { en: "Academic year & semesters", ar: "العام الدراسي والفصول", hintEn: "Terms drive fees, grades and report cards", hintAr: "الفصول تُستخدم للرسوم والدرجات والشهادات", icon: CalendarDays },
  staff: { en: "Invite teachers", ar: "ادعُ المعلمين", hintEn: "Teachers take attendance and record grades", hintAr: "المعلمون يسجّلون الحضور والدرجات", icon: UserCog },
  classes: { en: "Create classes and give each a teacher", ar: "أنشئ الصفوف وعيّن معلمًا لكل صف", hintEn: "Set the semester fee on each class", hintAr: "حدّد رسوم الفصل لكل صف", icon: BookOpen },
  students: { en: "Add students", ar: "أضف الطلاب", hintEn: "One by one, or import a CSV / Excel sheet", hintAr: "واحدًا واحدًا أو استورد ملف CSV / Excel", icon: GraduationCap },
  class_assign: { en: "Put every student in a class", ar: "ضع كل طالب في صف", hintEn: "Select students and assign them in one go", hintAr: "اختر الطلاب وعيّن الصف دفعة واحدة", icon: Link2 },
  parents: { en: "Add a parent email for every student", ar: "أضف بريد وليّ الأمر لكل طالب", hintEn: "The parent email links the child to the family", hintAr: "بريد وليّ الأمر يربط الطالب بعائلته", icon: Mail },
  parent_app: { en: "Invite parents to the app", ar: "ادعُ أولياء الأمور إلى التطبيق", hintEn: "Parents see classes, invoices, grades and messages", hintAr: "يرى الأهل الصفوف والفواتير والدرجات والرسائل", icon: UserPlus },
  timetable: { en: "Build the weekly timetable", ar: "أنشئ الجدول الأسبوعي", hintEn: "Parents and teachers see it straight away", hintAr: "يظهر للأهل والمعلمين مباشرة", icon: CalendarDays },
  fees: { en: "Issue the first fee invoices", ar: "أصدر أول فواتير الرسوم", hintEn: "Bill a whole class for a semester in one click", hintAr: "اصدر فواتير صف كامل للفصل بضغطة واحدة", icon: Wallet },
  attendance: { en: "Take attendance", ar: "سجّل الحضور", hintEn: "Daily register per class", hintAr: "سجل يومي لكل صف", icon: ClipboardCheck },
  grades: { en: "Record grades", ar: "سجّل الدرجات", hintEn: "Tests and homework feed the report cards", hintAr: "الاختبارات والواجبات تُبنى منها الشهادات", icon: Trophy },
};

const ATTN: Record<string, { en: string; ar: string; icon: Icon; cta: [string, string] }> = {
  overdue: { en: "overdue invoices", ar: "فواتير متأخرة", icon: AlertTriangle, cta: ["Send reminders", "أرسل تذكيرات"] },
  attendance_today: { en: "classes without attendance today", ar: "صفوف بدون حضور اليوم", icon: ClipboardCheck, cta: ["Take attendance", "سجّل الحضور"] },
  unread: { en: "unread parent messages", ar: "رسائل أهل غير مقروءة", icon: MessageSquare, cta: ["Open inbox", "افتح الرسائل"] },
  enquiries: { en: "new enrolment enquiries", ar: "طلبات تسجيل جديدة", icon: Inbox, cta: ["Create students", "أنشئ الطلاب"] },
  registrations: { en: "activity registrations to review", ar: "تسجيلات أنشطة للمراجعة", icon: Trophy, cta: ["Review", "راجِع"] },
  no_class: { en: "students without a class", ar: "طلاب بدون صف", icon: Link2, cta: ["Assign class", "عيّن الصف"] },
  no_parent: { en: "students without a parent email", ar: "طلاب بدون بريد وليّ أمر", icon: Mail, cta: ["Add parents", "أضف الأهل"] },
  not_invited: { en: "parents not invited to the app", ar: "أولياء أمور لم تتم دعوتهم", icon: UserPlus, cta: ["Invite parents", "ادعُ الأهل"] },
  confirmations: { en: "messages waiting for parent confirmation", ar: "رسائل بانتظار تأكيد الأهل", icon: CheckCircle2, cta: ["View", "عرض"] },
  no_teacher: { en: "classes without a teacher", ar: "صفوف بدون معلم", icon: UserCog, cta: ["Assign teacher", "عيّن المعلم"] },
};

const trendConfig = { amount: { label: "Paid", color: "hsl(152 45% 42%)" } } satisfies ChartConfig;
const pieConfig = {
  paid: { label: "Paid", color: "hsl(152 45% 42%)" },
  due: { label: "Due", color: "hsl(32 90% 55%)" },
  present: { label: "Present", color: "hsl(152 45% 42%)" },
  absent: { label: "Absent", color: "hsl(0 70% 60%)" },
  late: { label: "Late", color: "hsl(32 90% 55%)" },
} satisfies ChartConfig;

function Donut({ slices, total, label }: { slices: { key: string; name: string; value: number; color: string }[]; total: number; label: string }) {
  const data = slices.filter((s) => s.value > 0);
  const shown = data.length ? data : [{ key: "empty", name: "—", value: 1, color: "hsl(215 16% 90%)" }];
  return (
    <div className="flex items-center gap-4">
      <ChartContainer config={pieConfig} className="aspect-square h-[130px] w-[130px] shrink-0">
        <PieChart>
          <Pie data={shown} dataKey="value" nameKey="name" innerRadius={40} outerRadius={58} strokeWidth={0}>
            {shown.map((s) => (
              <Cell key={s.key} fill={s.color} />
            ))}
          </Pie>
          <ChartTooltip content={<ChartTooltipContent hideLabel />} />
        </PieChart>
      </ChartContainer>
      <div className="min-w-0 space-y-1.5 text-sm text-muted-foreground">
        <div className="text-2xl font-semibold tabular-nums text-foreground">{total}</div>
        <div className="text-xs">{label}</div>
        {slices.map((s) => (
          <div key={s.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {s.name} · {s.value}
          </div>
        ))}
      </div>
    </div>
  );
}

type BillingGate = { core_open: boolean; trial_available?: boolean };

export function SchoolHome() {
  const { lang } = useLang();
  const billing = useLoad(() => mod<BillingGate>("ops", "/school/billing"), []);
  const coreOpen = Boolean(billing.data?.core_open);
  const home = useLoad(() => (coreOpen ? st<HomeData>("/home") : Promise.resolve(null)), [coreOpen]);
  const overview = useLoad(() => (coreOpen ? mod<Overview>("ops", "/overview") : Promise.resolve(null)), [coreOpen]);
  const news = useLoad(() => mod<Announcement[]>("announcements", ""), []);
  const h = home.data;
  const ov = overview.data;

  const reload = () => {
    void home.reload();
    void overview.reload();
    void news.reload();
  };

  const kpis: KpiItem[] = h
    ? [
        { key: "students", label: tx("Students", "الطلاب"), value: String(h.counts.students), hint: tx(`${h.counts.classes} classes`, `${h.counts.classes} صفوف`), icon: Users, tone: "emerald", to: "linking" },
        { key: "parents", label: tx("Parents on the app", "أهل على التطبيق"), value: `${h.counts.parents_on_app}/${h.counts.parent_emails}`, hint: tx(`${h.counts.parents_invited} invited`, `${h.counts.parents_invited} مدعوون`), icon: UserPlus, tone: "blue", to: "linking" },
        { key: "due", label: tx("Fees outstanding", "رسوم مستحقة"), value: h.money.due_label, hint: tx(`${h.counts.open_invoices} open invoices`, `${h.counts.open_invoices} فواتير مفتوحة`), icon: Wallet, tone: "amber", to: "finance" },
        { key: "paid", label: tx("Fees collected", "رسوم محصّلة"), value: h.money.paid_label, hint: tx("Paid invoices", "فواتير مدفوعة"), icon: PoundSterling, tone: "gold", to: "finance" },
        { key: "staff", label: tx("Staff", "الطاقم"), value: String(h.counts.staff), hint: tx(`${h.counts.teachers} teachers`, `${h.counts.teachers} معلمين`), icon: UserCog, tone: "teal", to: "staff" },
        { key: "classes", label: tx("Classes", "الصفوف"), value: String(h.counts.classes), hint: h.year ? h.year.label : tx("No academic year", "لا يوجد عام دراسي"), icon: BookOpen, tone: "violet", to: "classes" },
      ]
    : [];

  const setupPct = h ? Math.round((h.setup_done / Math.max(1, h.setup.length)) * 100) : 0;
  const nextStep = h?.setup.find((s) => !s.done);
  const health = ov?.health ?? {};
  const trend = useMemo(
    () => (ov?.trend_7d?.length ? ov.trend_7d.map((d) => ({ label: d.label, amount: Number(d.amount || 0) })) : []),
    [ov],
  );
  const schoolName = h ? (lang === "ar" && h.org.name_ar ? h.org.name_ar : h.org.name) : "";
  const greeting = (() => {
    const hr = new Date().getHours();
    if (hr < 12) return tx("Good morning", "صباح الخير");
    if (hr < 18) return tx("Good afternoon", "مساء الخير");
    return tx("Good evening", "مساء الخير");
  })();

  const quick: { page: string; en: string; ar: string; icon: Icon; tone: Tone }[] = [
    { page: "linking", en: "Students & families", ar: "الطلاب والعائلات", icon: Link2, tone: "emerald" },
    { page: "finance", en: "Fees & invoices", ar: "الرسوم والفواتير", icon: Wallet, tone: "amber" },
    { page: "attendance", en: "Attendance", ar: "الحضور", icon: ClipboardCheck, tone: "blue" },
    { page: "timetable", en: "Timetable", ar: "الجدول", icon: CalendarDays, tone: "violet" },
    { page: "grades", en: "Grades & reports", ar: "الدرجات والشهادات", icon: Trophy, tone: "teal" },
    { page: "messages", en: "Messages", ar: "الرسائل", icon: MessageSquare, tone: "rose" },
  ];

  if (billing.loading) {
    return <p className="text-sm text-muted-foreground">{tx("Loading school dashboard…", "جارٍ تحميل لوحة المدرسة…")}</p>;
  }

  if (billing.error) {
    return <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{billing.error}</div>;
  }

  if (billing.data && !billing.data.core_open) {
    return (
      <div className="space-y-6">
        <section className="rounded-[1.75rem] border bg-card p-6">
          <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
            {tx("SUBSCRIBE", "اشترك")}
          </span>
          <h1 className="mt-4 text-3xl font-extrabold">{tx("Subscribe to open the school dashboard", "اشترك لفتح لوحة المدرسة")}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {tx(
              "Core is closed. Open Modules, choose Core and any add-ons, then click Subscribe. Review the table, then subscribe to pay.",
              "النواة مغلقة. افتح الوحدات، اختر عدد الطلاب، ثم اضغط اشترك. صفحة الدفع تأتي بعد ذلك.",
            )}
          </p>
          <Button asChild className="mt-5 h-12 rounded-2xl bg-primary px-8 text-base font-extrabold text-primary-foreground shadow-sm hover:bg-primary/90">
            <Link to="/dashboard/$page" params={{ page: "modules" }}>
              {tx("Go to Subscribe", "اذهب إلى الاشتراك")}
            </Link>
          </Button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHero
        icon={School}
        title={h ? `${greeting} — ${schoolName}` : tx("School home", "الرئيسية")}
        subtitle={
          h ? (
            <span className="flex flex-wrap items-center gap-2">
              {h.year ? <Chip tone="emerald">{tx("Year", "العام")} {h.year.label}</Chip> : null}
              {h.semester ? <Chip tone="blue">{h.semester.name}</Chip> : null}
              <span>{new Date().toLocaleDateString(lang === "ar" ? "ar" : "en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
            </span>
          ) : (
            tx("Today at a glance", "نظرة على اليوم")
          )
        }
        actions={
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className={cn("h-4 w-4", home.loading && "animate-spin")} /> {tx("Refresh", "تحديث")}
          </Button>
        }
      >
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {quick.map((q) => {
            const t = toneClasses(q.tone);
            return (
              <Link
                key={q.page}
                to="/dashboard/$page"
                params={{ page: q.page }}
                className="group flex items-center gap-2 rounded-xl border bg-card/80 px-3 py-2.5 text-sm font-medium shadow-sm backdrop-blur transition hover:-translate-y-0.5 hover:border-primary"
              >
                <span className={cn("grid h-7 w-7 place-items-center rounded-lg", t.chip)}>
                  <q.icon className="h-4 w-4" />
                </span>
                <span className="truncate">{tx(q.en, q.ar)}</span>
              </Link>
            );
          })}
        </div>
      </PageHero>

      {home.error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{home.error}</div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title={tx("Needs attention", "يحتاج إلى متابعة")}
          icon={AlertTriangle}
          hint={tx("Click a card to fix it", "اضغط على أي بطاقة لمعالجتها")}
        >
          {h && h.attention.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <Sparkles className="h-5 w-5" /> {tx("All clear — nothing needs your attention right now.", "كل شيء على ما يرام — لا يوجد ما يحتاج متابعة الآن.")}
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {(h?.attention ?? []).map((a) => {
                const meta = ATTN[a.key];
                if (!meta) return null;
                const t = toneClasses(a.tone);
                return (
                  <Link
                    key={a.key}
                    to="/dashboard/$page"
                    params={{ page: a.page }}
                    className={cn("group flex gap-3 rounded-xl border bg-gradient-to-br to-transparent p-3 transition hover:-translate-y-0.5 hover:shadow", t.soft, t.ring)}
                  >
                    <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", t.icon)}>
                      <meta.icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xl font-bold tabular-nums">{a.count}</span>
                        <span className="text-sm font-medium">{tx(meta.en, meta.ar)}</span>
                      </div>
                      {a.amount_label ? <div className="text-xs font-semibold">{a.amount_label}</div> : null}
                      {a.names?.length ? <div className="truncate text-xs text-muted-foreground">{a.names.join(" · ")}</div> : null}
                      <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary">
                        {tx(meta.cta[0], meta.cta[1])} <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                      </div>
                    </div>
                  </Link>
                );
              })}
              {!h ? <div className="col-span-full h-24 animate-pulse rounded-xl bg-muted" /> : null}
            </div>
          )}
        </Panel>

        <Panel
          className="lg:col-span-2"
          title={tx("Setup checklist", "قائمة التجهيز")}
          icon={CheckCircle2}
          hint={h ? tx(`${h.setup_done} of ${h.setup.length} steps done`, `${h.setup_done} من ${h.setup.length} خطوات مكتملة`) : undefined}
          action={h ? <Chip tone={setupPct === 100 ? "emerald" : "amber"}>{setupPct}%</Chip> : null}
        >
          <Progress value={setupPct} className="mb-3 h-2" />
          {nextStep ? (
            <Link
              to="/dashboard/$page"
              params={{ page: nextStep.page }}
              className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"
            >
              <span>
                {tx("Next step:", "الخطوة التالية:")} {tx(SETUP[nextStep.key]?.en ?? nextStep.key, SETUP[nextStep.key]?.ar ?? nextStep.key)}
              </span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </Link>
          ) : null}
          <ol className="max-h-[340px] space-y-1 overflow-y-auto pe-1">
            {(h?.setup ?? []).map((s) => {
              const meta = SETUP[s.key];
              if (!meta) return null;
              return (
                <li key={s.key}>
                  <Link
                    to="/dashboard/$page"
                    params={{ page: s.page }}
                    className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-muted"
                  >
                    {s.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground/50" />}
                    <div className="min-w-0 flex-1">
                      <div className={cn("text-sm font-medium", s.done && "text-muted-foreground line-through decoration-muted-foreground/40")}>{tx(meta.en, meta.ar)}</div>
                      {!s.done ? <div className="truncate text-xs text-muted-foreground">{tx(meta.hintEn, meta.hintAr)}</div> : null}
                    </div>
                    {!s.done && s.pending ? <Chip tone="amber">{s.pending}</Chip> : s.count ? <Chip>{s.count}</Chip> : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        </Panel>
      </div>

      <KpiGrid items={kpis} columns="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" loading={home.loading && !h} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={tx("Fees collected · last 7 days", "الرسوم المحصّلة · آخر 7 أيام")} icon={PoundSterling}>
          <ChartContainer config={trendConfig} className="aspect-[2.4/1] w-full">
            <AreaChart data={trend.length ? trend : [{ label: "", amount: 0 }]} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="schoolFeeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-amount)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--color-amount)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => `${Number(v).toFixed(0)}`} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area type="monotone" dataKey="amount" stroke="var(--color-amount)" fill="url(#schoolFeeFill)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ChartContainer>
        </Panel>
        <div className="grid gap-4">
          <Panel title={tx("Invoices", "الفواتير")} icon={Wallet}>
            <Donut
              total={(health.paid ?? 0) + (health.due ?? 0)}
              label={tx("Paid vs due", "مدفوعة مقابل مستحقة")}
              slices={[
                { key: "paid", name: tx("Paid", "مدفوعة"), value: health.paid ?? 0, color: "hsl(152 45% 42%)" },
                { key: "due", name: tx("Due", "مستحقة"), value: health.due ?? 0, color: "hsl(32 90% 55%)" },
              ]}
            />
          </Panel>
          <Panel title={tx("Attendance", "الحضور")} icon={ClipboardCheck}>
            <Donut
              total={(health.present ?? 0) + (health.absent ?? 0) + (health.late ?? 0)}
              label={tx("Marks recorded", "سجلات الحضور")}
              slices={[
                { key: "present", name: tx("Present", "حاضر"), value: health.present ?? 0, color: "hsl(152 45% 42%)" },
                { key: "absent", name: tx("Absent", "غائب"), value: health.absent ?? 0, color: "hsl(0 70% 60%)" },
                { key: "late", name: tx("Late", "متأخر"), value: health.late ?? 0, color: "hsl(32 90% 55%)" },
              ]}
            />
          </Panel>
        </div>
      </div>

      <Panel
        title={tx("Announcements", "الإعلانات")}
        icon={Megaphone}
        action={
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard/$page" params={{ page: "announcements" }}>
              {tx("All", "الكل")}
            </Link>
          </Button>
        }
      >
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {(news.data ?? []).slice(0, 6).map((a, i) => (
            <div key={String(a.id ?? i)} className="rounded-xl border bg-background px-3 py-2 text-sm">
              <div className="font-medium">{a.title || tx("Announcement", "إعلان")}</div>
              <div className="line-clamp-2 text-xs text-muted-foreground">{a.body || a.content || a.message || ""}</div>
            </div>
          ))}
          {news.data && !news.data.length ? (
            <p className="col-span-full rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              {tx("No announcements yet.", "لا توجد إعلانات بعد.")}
            </p>
          ) : null}
        </div>
      </Panel>
    </div>
  );
}
