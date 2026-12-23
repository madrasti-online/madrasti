import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

type Bank = {
  ready: boolean;
  account_name: string;
  bank_name: string;
  sort_code: string;
  account_number: string;
  iban: string;
  instructions: string;
};

type RequestRow = {
  id: number;
  product_code: string;
  status: string;
  amount_gbp: number;
  payment_reference: string;
  meta?: Record<string, unknown>;
  bank?: Bank;
};

type Invoice = {
  id: number;
  period_start: string;
  hours: number;
  amount_gbp: number;
  status: string;
  due_on: string;
};

type Item = { code: string; name: string; description: string; open: boolean };
type Group = { code: string; name: string; items: Item[] };

const MODULE_GROUP_AR: Record<string, string> = {
  free: "مجاني",
  core: "الوحدات الأساسية",
  addon: "الوحدات الإضافية",
};

const MODULE_ITEM_AR: Record<string, { name: string; description: string }> = {
  listing: { name: "الظهور في الموقع", description: "صفحة المدرسة العامة على موقع مدرستي." },
  announcements: { name: "إعلانات الموقع", description: "نشر إعلانات المدرسة على صفحة الظهور في الموقع." },
  mobile_app: { name: "تطبيق الجوال", description: "إظهار قائمة هذه المدرسة وإعلاناتها في تطبيق مدرستي للجوال." },
  push: { name: "الإشعارات الفورية", description: "إرسال إشعارات المدرسة إلى أولياء الأمور والطلاب والطاقم." },
  students: { name: "الطلاب والعائلات", description: "حفظ ملفات الطلاب وربط أولياء الأمور ومشاركة رمز انضمام المدرسة." },
  classes: { name: "الصفوف", description: "إنشاء الصفوف وضبط الجدول وتسجيل الحضور والدرجات وإدارة الأنشطة." },
  staff: { name: "الطاقم", description: "دعوة المعلمين والمساعدين وتحديد أدوار الطاقم." },
  messages: { name: "الرسائل", description: "مراسلة أولياء الأمور والطاقم من صندوق المدرسة." },
  quran: { name: "قرآن المدرسة", description: "تعيين واجبات القرآن ومراجعة التلاوة ومتابعة الحفظ." },
  fees: { name: "الرسوم والفواتير", description: "إنشاء فواتير الرسوم وتسجيل مدفوعات أولياء الأمور." },
  safeguarding: { name: "حماية الطفل", description: "تعيين مسؤولي الحماية وإدارة حالات حماية الطفل في المدرسة." },
  hr_finance: { name: "الموارد البشرية والمالية", description: "إدارة شؤون الطاقم والإجازات والمصاريف ورواتب المعلمين والمحاسبة والتقارير." },
  interactive_learning: { name: "التعلم التفاعلي", description: "مكتبة التعلم المدرسي ومنشئ الواجبات والمنهج وتقارير الطلاب." },
  live_classes: { name: "الفصل المباشر", description: "حصص مباشرة عبر الإنترنت. تُحتسب الحصة بعد 8 دقائق من بدايتها، وتصدر فاتورة نهاية الشهر بالساعات المستخدمة." },
};

function moduleGroupName(group: Group): string {
  return tx(group.name, MODULE_GROUP_AR[group.code] || group.name);
}

function moduleItemName(item: Item): string {
  return tx(item.name, MODULE_ITEM_AR[item.code]?.name || item.name);
}

function moduleItemDescription(item: Item): string {
  return tx(item.description, MODULE_ITEM_AR[item.code]?.description || item.description);
}
type Rate = { code: string; price_gbp: number };

type Snap = {
  active_students: number;
  core_price_gbp: number;
  interactive_price_gbp: number;
  live_hour_price_gbp: number;
  core_open: boolean;
  interactive_open: boolean;
  live_open: boolean;
  live_agreed: boolean;
  trial_available: boolean;
  trial_active: boolean;
  trial_ends_on: string | null;
  can_cancel?: boolean;
  cancel_mode?: "now" | "period" | null;
  cancel_scheduled?: boolean;
  cancel_at?: string | null;
  trial?: { enabled: boolean; days: number };
  rates?: Rate[];
  bank: Bank;
  invoices: Invoice[];
  requests: RequestRow[];
  groups: Group[];
};

type Line = {
  code: "core" | "interactive" | "live" | "listing";
  name: string;
  detail: string;
  amount: number;
  removable: boolean;
};

const CORE_BANDS = [
  { code: "core_100", max: 100, labelEn: "Up to 100", labelAr: "حتى 100" },
  { code: "core_200", max: 200, labelEn: "101 to 200", labelAr: "من 101 إلى 200" },
  { code: "core_300", max: 300, labelEn: "201 to 300", labelAr: "من 201 إلى 300" },
  { code: "core_500", max: 500, labelEn: "301 to 500", labelAr: "من 301 إلى 500" },
  { code: "core_501", max: null, labelEn: "501 or more", labelAr: "501 فأكثر" },
] as const;

const SCHOOL_PAY = new Set(["school_core", "interactive_learning", "school_subscribe"]);

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["Authorization"] = `Bearer ${t}`;
  return h;
}

function money(value: number) {
  return `£${value.toFixed(2)}`;
}

function bandForStudents(count: number) {
  const n = Math.max(0, Math.floor(count));
  if (n <= 100) return "core_100";
  if (n <= 200) return "core_200";
  if (n <= 300) return "core_300";
  if (n <= 500) return "core_500";
  return "core_501";
}

function BankLines({ bank }: { bank: Bank }) {
  useLang();
  const rows = [
    [tx("Account name", "اسم الحساب"), bank.account_name],
    [tx("Bank", "البنك"), bank.bank_name],
    [tx("Sort code", "رمز الفرز"), bank.sort_code],
    [tx("Account number", "رقم الحساب"), bank.account_number],
    [tx("IBAN", "الآيبان"), bank.iban],
  ].filter((row) => row[1]);
  return (
    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div key={label} className="rounded-xl border bg-background px-3 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function LinesTable({
  lines,
  onRemove,
}: {
  lines: Line[];
  onRemove?: (code: Line["code"]) => void;
}) {
  useLang();
  return (
    <div className="overflow-hidden rounded-2xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-start">
          <tr>
            <th className="px-4 py-3 font-semibold">{tx("Item", "البند")}</th>
            <th className="px-4 py-3 font-semibold">{tx("Amount", "المبلغ")}</th>
            {onRemove ? <th className="px-4 py-3 font-semibold"> </th> : null}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.code} className="border-t">
              <td className="px-4 py-3">
                <span className="block font-semibold">{line.name}</span>
                <span className="block text-muted-foreground" dir="ltr">{line.detail}</span>
              </td>
              <td className="px-4 py-3 font-semibold" dir="ltr">
                {line.code === "live" ? `${money(line.amount)} / ${tx("hour", "ساعة")}` : money(line.amount)}
              </td>
              {onRemove ? (
                <td className="px-4 py-3 text-end">
                  {line.removable ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => onRemove(line.code)}>
                      {tx("Remove", "إزالة")}
                    </Button>
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SchoolModules() {
  useLang();
  const [snap, setSnap] = useState<Snap | null>(null);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<RequestRow | null>(null);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [interactive, setInteractive] = useState(false);
  const [live, setLive] = useState(false);
  const [liveAgree, setLiveAgree] = useState(false);
  const [students, setStudents] = useState<number | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/billing`, { headers: headers() });
    if (!res.ok) throw new Error(tx("Could not load modules", "تعذّر تحميل الوحدات"));
    const data = (await res.json()) as Snap;
    setSnap(data);
    setInteractive(Boolean(data.interactive_open));
    setLive(Boolean(data.live_agreed || data.live_open));
    setLiveAgree(Boolean(data.live_agreed || data.live_open));
    setStudents((current) => (current == null ? data.active_students : Math.max(current, data.active_students)));
    const waiting = data.requests.find((row) => row.status === "awaiting" && SCHOOL_PAY.has(row.product_code));
    setPay(waiting || null);
    if (waiting) setReview(false);
    return data;
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "فشل التحميل")));
  }, []);

  const cancelSubscription = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/billing/cancel`, {
        method: "POST",
        headers: headers(),
      });
      const text = await res.text();
      let data: { detail?: unknown; cancel_mode?: string; cancel_at?: string | null } = {};
      try {
        data = text ? (JSON.parse(text) as typeof data) : {};
      } catch {
        throw new Error(tx("Could not cancel. Try again.", "تعذّر الإلغاء. حاول مرة أخرى."));
      }
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Could not cancel", "تعذّر الإلغاء"));
      toast.success(
        data.cancel_mode === "period" && data.cancel_at
          ? `${tx("Cancellation saved. Access stays until", "حُفظ الإلغاء. يبقى الوصول حتى")} ${data.cancel_at}.`
          : tx("Subscription cancelled.", "أُلغي الاشتراك."),
      );
      setPay(null);
      setReview(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not cancel", "تعذّر الإلغاء"));
    } finally {
      setBusy(false);
    }
  };

  const post = async (path: string, body?: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops${path}`, {
        method: "POST",
        headers: headers(),
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let data: { detail?: unknown; payment?: RequestRow; payment_reference?: string; trial_ends_on?: string; live_agreed?: boolean } = {};
      try {
        data = text ? (JSON.parse(text) as typeof data) : {};
      } catch {
        throw new Error(res.ok ? tx("Could not subscribe", "تعذّر الاشتراك") : tx("Could not subscribe. Try again.", "تعذّر الاشتراك. حاول مرة أخرى."));
      }
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Could not subscribe", "تعذّر الاشتراك"));
      const payment = (data.payment as RequestRow | undefined) || (data.payment_reference ? (data as RequestRow) : null);
      if (payment?.payment_reference) {
        setPay(payment);
        setReview(false);
      }
      toast.success(
        data.trial_ends_on
          ? `${tx("Welcome. Free trial ends", "مرحباً. تنتهي الفترة التجريبية في")} ${data.trial_ends_on}. ${tx("No card needed.", "لا حاجة لبطاقة.")}`
          : payment?.payment_reference
            ? tx("Subscription saved. Pay with the reference shown.", "حُفظ الاشتراك. ادفع باستخدام المرجع الظاهر.")
            : data.live_agreed
              ? tx("Live classroom is enabled. Nothing is charged until classes are used.", "تم تفعيل الفصل المباشر. لا يُحصَّل شيء حتى تُستخدم الحصص.")
              : tx("Saved", "حُفظ"),
      );
      await load();
      if (payment?.payment_reference) setPay(payment);
      else setReview(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not subscribe", "تعذّر الاشتراك"));
    } finally {
      setBusy(false);
    }
  };

  const price = (code: string, fallback: number) => {
    const row = snap?.rates?.find((rate) => rate.code === code);
    return Number(row?.price_gbp ?? fallback);
  };

  const selectedStudents = snap ? Math.max(snap.active_students, students ?? snap.active_students) : 0;
  const band = bandForStudents(selectedStudents);
  const corePrice = snap ? price(band, Number(snap.core_price_gbp) || 99) : 0;
  const interactiveRate = price("interactive_learning", Number(snap?.interactive_price_gbp) || 150);
  const liveRate = price("live_class_hour", Number(snap?.live_hour_price_gbp) || 4);
  const chargeCore = Boolean(snap && !snap.core_open);
  const chargeInteractive = Boolean(snap && interactive && !snap.interactive_open);
  const enableLive = Boolean(snap && live && !snap.live_agreed && !snap.live_open);
  const yearlyTotal = (chargeCore ? corePrice : 0) + (chargeInteractive ? interactiveRate : 0);
  const canSubscribe = chargeCore || chargeInteractive || enableLive;

  const chooseBand = (max: number | null) => {
    if (!snap) return;
    const top = max ?? Math.max(501, snap.active_students);
    setStudents(Math.max(snap.active_students, top));
  };

  const chosenLines = (): Line[] => {
    if (!snap) return [];
    const lines: Line[] = [
      {
        code: "listing",
        name: tx("Website listing and announcements", "الظهور في الموقع والإعلانات"),
        detail: tx("Free", "مجاني"),
        amount: 0,
        removable: false,
      },
    ];
    if (!snap.core_open) {
      lines.push({
        code: "core",
        name: tx("Core", "الأساسي"),
        detail: `${selectedStudents} ${tx("students · yearly", "طالب · سنوي")}`,
        amount: corePrice,
        removable: false,
      });
    }
    if (interactive && !snap.interactive_open) {
      lines.push({
        code: "interactive",
        name: tx("Interactive learning", "التعلم التفاعلي"),
        detail: tx("Yearly add-on", "إضافة سنوية"),
        amount: interactiveRate,
        removable: true,
      });
    }
    if (enableLive) {
      lines.push({
        code: "live",
        name: tx("Live classroom", "الفصل المباشر"),
        detail: tx(
          "Enabled now. Month-end invoice for hours used. Not paid until used.",
          "مفعّل الآن. فاتورة نهاية الشهر للساعات المستخدمة. لا يُدفع حتى الاستخدام.",
        ),
        amount: liveRate,
        removable: true,
      });
    }
    return lines;
  };

  const paymentLines = (): Line[] => {
    if (!snap || !pay) return [];
    const meta = pay.meta || {};
    const lines: Line[] = [];
    if (pay.product_code === "school_core" || meta.core) {
      lines.push({
        code: "core",
        name: tx("Core", "الأساسي"),
        detail: `${Number(meta.chosen_students || selectedStudents)} ${tx("students · yearly", "طالب · سنوي")}`,
        amount: Number(meta.core_amount || (pay.product_code === "school_core" ? pay.amount_gbp : corePrice)),
        removable: false,
      });
    }
    if (pay.product_code === "interactive_learning" || meta.interactive) {
      lines.push({
        code: "interactive",
        name: tx("Interactive learning", "التعلم التفاعلي"),
        detail: tx("Yearly add-on", "إضافة سنوية"),
        amount: Number(meta.interactive_amount || (pay.product_code === "interactive_learning" ? pay.amount_gbp : interactiveRate)),
        removable: false,
      });
    }
    if (meta.live || snap.live_agreed) {
      lines.push({
        code: "live",
        name: tx("Live classroom", "الفصل المباشر"),
        detail: tx("Enabled. Month-end invoice for hours used.", "مفعّل. فاتورة نهاية الشهر للساعات المستخدمة."),
        amount: liveRate,
        removable: false,
      });
    }
    return lines;
  };

  const removeAddon = (code: Line["code"]) => {
    if (code === "interactive") setInteractive(false);
    if (code === "live") {
      setLive(false);
      setLiveAgree(false);
    }
  };

  const bank = pay?.bank || snap?.bank;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">{tx("Modules", "الوحدات")}</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer
        open={guide}
        onOpenChange={setGuide}
        title={tx("Modules", "الوحدات")}
        description={tx("Core modules and add-ons.", "الوحدات الأساسية والإضافات.")}
      >
        <p>{tx("Choose Core and any add-ons, then click Subscribe. The next screen shows the table. You can remove an add-on before you subscribe again.", "اختر الأساسي وأي إضافات، ثم انقر اشتراك. تعرض الشاشة التالية الجدول. يمكنك إزالة إضافة قبل الاشتراك مرة أخرى.")}</p>
        <p>{tx("The second Subscribe opens bank transfer. Put the payment reference on the transfer. Core and yearly add-ons stay closed until the transfer is marked received.", "يفتح الاشتراك الثاني التحويل البنكي. ضع مرجع الدفع على التحويل. يبقى الأساسي والإضافات السنوية مغلقة حتى يُعلَّم التحويل مستلماً.")}</p>
        <p>{tx("The same reference and bank details are emailed to the school. The reference is the first 2 letters of the first two words of the school name, then a 4-digit payment number.", "يُرسل المرجع نفسه وتفاصيل البنك إلى المدرسة بالبريد. المرجع هو أول حرفين من أول كلمتين في اسم المدرسة، ثم رقم دفع من 4 خانات.")}</p>
        <p>{tx("Cancel an unpaid subscription straight away. If it is already paid, cancel stops the next payment period and access stays until the current period ends.", "ألغِ الاشتراك غير المدفوع فوراً. إذا كان مدفوعاً، يوقف الإلغاء فترة الدفع التالية ويبقى الوصول حتى نهاية الفترة الحالية.")}</p>
        <p>{tx("Live classroom shows the cost per hour. Enabling it is an agreement to pay the invoice issued at the end of the month for hours used. Nothing is charged until classes are used.", "يعرض الفصل المباشر التكلفة لكل ساعة. تفعيله موافقة على دفع الفاتورة الصادرة في نهاية الشهر للساعات المستخدمة. لا يُحصَّل شيء حتى تُستخدم الحصص.")}</p>
        <p>{tx("The free trial needs no card. Reminders go out 2 weeks, 1 week, and 1 day before it ends.", "الفترة التجريبية المجانية لا تحتاج بطاقة. تُرسل التذكيرات قبل انتهائها بأسبوعين وأسبوع ويوم واحد.")}</p>
      </GuideDrawer>

      {snap ? (
        <>
          {snap.cancel_scheduled && snap.cancel_at ? (
            <section className="rounded-2xl border bg-card p-5">
              <h2 className="text-xl font-semibold">{tx("Cancellation scheduled", "الإلغاء مجدول")}</h2>
              <p className="mt-2 text-sm">{tx("Access stays open until", "يبقى الوصول مفتوحاً حتى")} {snap.cancel_at}. {tx("The next payment period will not be charged.", "لن تُحصَّل فترة الدفع التالية.")}</p>
            </section>
          ) : null}

          {snap.can_cancel && !pay ? (
            <section className="rounded-2xl border bg-card p-5">
              <h2 className="text-xl font-semibold">{tx("Cancel subscription", "إلغاء الاشتراك")}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {snap.cancel_mode === "period"
                  ? tx("Access stays open until the current paid period ends. The next period will not be charged.", "يبقى الوصول مفتوحاً حتى نهاية الفترة المدفوعة الحالية. لن تُحصَّل الفترة التالية.")
                  : tx("This subscription is not paid. Cancel closes it now.", "هذا الاشتراك غير مدفوع. الإلغاء يغلقه الآن.")}
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                disabled={busy}
                onClick={() => void cancelSubscription()}
              >
                {tx("Cancel subscription", "إلغاء الاشتراك")}
              </Button>
            </section>
          ) : null}

          {snap.trial_active && snap.trial_ends_on ? (
            <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <h2 className="text-xl font-semibold">{tx("Welcome to your free trial", "مرحباً بك في فترتك التجريبية المجانية")}</h2>
              <p className="mt-2 text-sm">
                {tx("Core is open until", "الأساسي مفتوح حتى")} {snap.trial_ends_on}. {tx("No card was needed. Add-ons stay separate.", "لم تكن هناك حاجة لبطاقة. تبقى الإضافات منفصلة.")}
              </p>
            </section>
          ) : null}

          {pay ? (
            <section className="rounded-[1.75rem] border bg-card p-5">
              <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                    {tx("SUBSCRIBE", "اشتراك")}
                  </span>
                  <h2 className="mt-3 text-3xl font-extrabold">{tx("Payment", "الدفع")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{tx("Choose bank transfer, then pay with the reference below.", "اختر التحويل البنكي ثم ادفع بالمرجع أدناه.")}</p>
                </div>
                <aside className="min-w-[220px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground" dir="ltr">
                  <p className="text-sm font-semibold opacity-90">{tx("Total to pay", "المجموع المستحق")}</p>
                  <p className="mt-1 text-5xl font-extrabold leading-none">{money(Number(pay.amount_gbp))}</p>
                </aside>
              </div>
              <div className="mt-5">
                <LinesTable lines={paymentLines()} />
              </div>
              <div className="mt-5 rounded-2xl border border-primary bg-primary/5 p-4">
                <p className="text-sm font-semibold text-primary">{tx("Payment method", "طريقة الدفع")}</p>
                <p className="mt-1 text-lg font-extrabold">{tx("Bank transfer", "تحويل بنكي")}</p>
              </div>
              <div className="mt-5 rounded-2xl border bg-background p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Payment reference", "مرجع الدفع")}</p>
                <p className="text-4xl font-extrabold" dir="ltr">{pay.payment_reference}</p>
                <p className="mt-2 text-sm">{tx("Put this reference on the bank transfer so it can be matched to this school.", "ضع هذا المرجع على التحويل البنكي حتى يمكن مطابقته مع هذه المدرسة.")}</p>
                {bank?.ready ? (
                  <>
                    <BankLines bank={bank} />
                    {bank.instructions ? <p className="mt-3 text-sm text-muted-foreground">{bank.instructions}</p> : null}
                  </>
                ) : (
                  <p className="mt-3 text-sm">{tx("Bank account details are not saved yet. Keep this reference.", "تفاصيل الحساب البنكي غير محفوظة بعد. احتفظ بهذا المرجع.")}</p>
                )}
                <p className="mt-4 text-sm font-medium">{tx("Waiting for the transfer to be marked received.", "بانتظار تعليم التحويل مستلماً.")}</p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 h-12 rounded-2xl px-6 text-base font-semibold"
                  disabled={busy}
                  onClick={() => void cancelSubscription()}
                >
                  {tx("Cancel subscription", "إلغاء الاشتراك")}
                </Button>
                <p className="mt-2 text-sm text-muted-foreground">{tx("This subscription is not paid. Cancel closes it now.", "هذا الاشتراك غير مدفوع. الإلغاء يغلقه الآن.")}</p>
              </div>
              {snap.trial_available ? (
                <div className="mt-5 rounded-2xl border p-4">
                  <p className="font-semibold">{tx("Free trial", "فترة تجريبية مجانية")}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {tx("Open Core for", "افتح الأساسي لمدة")} {snap.trial?.days || 30} {tx("days with no card.", "يوماً دون بطاقة.")}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                    disabled={busy}
                    onClick={() => void post("/school/billing/trial")}
                  >
                    {tx("Start", "ابدأ")} {snap.trial?.days || 30}-{tx("day free trial", "يوماً تجريبية مجانية")}
                  </Button>
                </div>
              ) : null}
            </section>
          ) : review ? (
            <section className="rounded-[1.75rem] border bg-card p-5">
              <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                    {tx("SUBSCRIBE", "اشتراك")}
                  </span>
                  <h2 className="mt-3 text-3xl font-extrabold">{tx("Review your subscription", "راجع اشتراكك")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{tx("Remove an add-on if you do not want it. Then click Subscribe.", "أزل إضافة إن لم تردها. ثم انقر اشتراك.")}</p>
                </div>
                <aside className="min-w-[220px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground" dir="ltr">
                  <p className="text-sm font-semibold opacity-90">{tx("Yearly total", "المجموع السنوي")}</p>
                  <p className="mt-1 text-5xl font-extrabold leading-none">{money(yearlyTotal)}</p>
                  {enableLive ? (
                    <p className="mt-3 text-sm opacity-90">{tx("Live classroom is", "الفصل المباشر")} {money(liveRate)} {tx("per hour, invoiced at month end.", "لكل ساعة، وتُصدر الفاتورة في نهاية الشهر.")}</p>
                  ) : null}
                </aside>
              </div>
              <div className="mt-5">
                <LinesTable lines={chosenLines()} onRemove={removeAddon} />
              </div>
              {enableLive ? (
                <label className="mt-4 flex items-center justify-between gap-4 rounded-2xl border p-4">
                  <span>
                    <span className="block font-semibold">{tx("Agree to pay the live classroom invoice", "الموافقة على دفع فاتورة الفصل المباشر")}</span>
                    <span className="block text-sm text-muted-foreground">
                      {tx("At the end of each month the system issues an invoice for hours used, at", "في نهاية كل شهر يصدر النظام فاتورة بالساعات المستخدمة، بسعر")} {money(liveRate)} {tx("per hour. Nothing is charged until classes are used.", "لكل ساعة. لا يُحصَّل شيء حتى تُستخدم الحصص.")}
                    </span>
                  </span>
                  <Switch checked={liveAgree} onCheckedChange={setLiveAgree} />
                </label>
              ) : null}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="h-12 rounded-2xl px-6 text-base font-semibold" onClick={() => setReview(false)}>
                  {tx("Back", "رجوع")}
                </Button>
                <Button
                  type="button"
                  className="h-12 rounded-2xl bg-primary px-8 text-base font-extrabold text-primary-foreground shadow-sm hover:bg-primary/90"
                  disabled={busy || !canSubscribe || (enableLive && !liveAgree)}
                  onClick={() =>
                    void post("/school/billing/subscribe", {
                      students: selectedStudents,
                      interactive: chargeInteractive,
                      live: enableLive,
                    })
                  }
                >
                  {tx("Subscribe", "اشتراك")}
                </Button>
              </div>
            </section>
          ) : (
            <>
                  <section className="rounded-[1.75rem] border bg-card p-5">
                <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                      {tx("SUBSCRIBE", "اشتراك")}
                    </span>
                    <h2 className="mt-3 text-3xl font-extrabold">{snap.core_open ? tx("Your school modules", "وحدات مدرستك") : tx("Choose Core and add-ons", "اختر الأساسي والإضافات")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {snap.active_students} {tx("active students now. Pick the student band, then turn on any add-on.", "طلاب نشطون الآن. اختر شريحة الطلاب ثم فعّل أي إضافة.")}
                    </p>
                  </div>
                  <aside className="min-w-[240px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground shadow-sm" dir="ltr">
                    <p className="text-sm font-semibold opacity-90">{tx("Yearly total", "المجموع السنوي")}</p>
                    <p className="mt-1 text-5xl font-extrabold leading-none">{money(yearlyTotal)}</p>
                    <p className="mt-3 text-sm opacity-90">
                      {snap.core_open ? tx("Core is open.", "الأساسي مفتوح.") : `${tx("Core", "الأساسي")} ${money(corePrice)} / ${tx("year", "سنة")}`}
                      {chargeInteractive ? ` · ${tx("Interactive", "تفاعلي")} ${money(interactiveRate)}` : ""}
                    </p>
                    {enableLive ? (
                      <p className="mt-2 text-sm opacity-90">{tx("Live classroom", "الفصل المباشر")} {money(liveRate)} / {tx("hour", "ساعة")}، {tx("paid after use.", "يُدفع بعد الاستخدام.")}</p>
                    ) : null}
                  </aside>
                </div>

                {!snap.core_open ? (
                  <div className="mt-5 overflow-hidden rounded-2xl border">
                    <div className="border-b px-4 py-3">
                      <p className="font-semibold">{tx("Core", "الأساسي")}</p>
                      <p className="text-sm text-muted-foreground">{tx("Website listing and announcements stay free. Core follows active students.", "الظهور في الموقع والإعلانات يبقيان مجانيين. يتبع الأساسي عدد الطلاب النشطين.")}</p>
                      <label className="mt-3 block text-sm font-medium">
                        {tx("Student count", "عدد الطلاب")}
                        <input
                          className="mt-2 w-full max-w-xs rounded-xl border bg-background px-3 py-2 text-lg"
                          type="number"
                          min={snap.active_students}
                          value={selectedStudents}
                          onChange={(e) => setStudents(Math.max(snap.active_students, Number(e.target.value) || 0))}
                        />
                      </label>
                    </div>
                    <table className="w-full text-sm">
                      <thead className="bg-muted/60 text-start">
                        <tr>
                          <th className="px-4 py-2 font-semibold">{tx("Active students", "الطلاب النشطون")}</th>
                          <th className="px-4 py-2 font-semibold">{tx("Core per year", "الأساسي سنوياً")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CORE_BANDS.map((row) => (
                          <tr
                            key={row.code}
                            className={`cursor-pointer ${row.code === band ? "bg-primary/10" : "hover:bg-muted/40"}`}
                            onClick={() => chooseBand(row.max)}
                          >
                        <td className="px-4 py-2" dir="ltr">{tx(row.labelEn, row.labelAr)}</td>
                        <td className="px-4 py-2 font-semibold" dir="ltr">{money(price(row.code, 0))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-5 text-sm font-semibold">{tx("Core is open", "الأساسي مفتوح")}{snap.trial_ends_on ? ` ${tx("until", "حتى")} ${snap.trial_ends_on}` : ""}.</p>
                )}

                <div className="mt-5 space-y-3">
                  <h3 className="text-lg font-semibold">{tx("Add-on modules", "الوحدات الإضافية")}</h3>
                  <label className="flex items-center justify-between gap-4 rounded-2xl border p-4">
                    <span>
                      <span className="block font-semibold">{tx("Interactive learning", "التعلم التفاعلي")}</span>
                      <span className="block text-sm text-muted-foreground" dir="ltr">{money(interactiveRate)} / {tx("year", "سنة")}</span>
                    </span>
                    <Switch checked={interactive} onCheckedChange={setInteractive} disabled={snap.interactive_open} />
                  </label>
                  <div className="rounded-2xl border p-4">
                    <label className="flex items-start justify-between gap-4">
                      <span>
                        <span className="block font-semibold">{tx("Live classroom", "الفصل المباشر")}</span>
                        <span className="mt-1 block text-3xl font-extrabold" dir="ltr">{money(liveRate)} / {tx("hour", "ساعة")}</span>
                        <span className="mt-2 block text-sm text-muted-foreground">
                          {tx("A class counts after 8 minutes from the start, even before it ends. At the end of each month the system issues an invoice for the hours used.", "تُحتسب الحصة بعد 8 دقائق من بدايتها حتى لو لم تنتهِ. في نهاية كل شهر يصدر النظام فاتورة بالساعات المستخدمة.")}
                        </span>
                      </span>
                      <Switch
                        checked={live}
                        onCheckedChange={(on) => {
                          setLive(on);
                          setLiveAgree(on ? liveAgree || snap.live_agreed : false);
                        }}
                        disabled={snap.live_agreed || snap.live_open}
                      />
                    </label>
                  </div>
                </div>

                {snap.trial_available ? (
                  <div className="mt-5 rounded-2xl border border-primary/30 bg-primary/5 p-4">
                    <p className="text-lg font-extrabold">{tx("Free trial", "فترة تجريبية مجانية")}</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {tx("Open Core for", "افتح الأساسي لمدة")} {snap.trial?.days || 30} {tx("days. No card needed.", "يوماً. لا حاجة لبطاقة.")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                      disabled={busy}
                      onClick={() => void post("/school/billing/trial")}
                    >
                      {tx("Start", "ابدأ")} {snap.trial?.days || 30}-{tx("day free trial", "يوماً تجريبية مجانية")}
                    </Button>
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button
                    className="h-12 rounded-2xl bg-primary px-8 text-base font-extrabold text-primary-foreground shadow-sm hover:bg-primary/90"
                    disabled={busy || !canSubscribe}
                    onClick={() => setReview(true)}
                  >
                    {tx("Subscribe", "اشتراك")}
                  </Button>
                </div>
              </section>

              {snap.groups.map((group) => (
                <section key={group.code} className="space-y-3">
                  <h2 className="text-xl font-semibold">{moduleGroupName(group)}</h2>
                  <div className="grid gap-3 md:grid-cols-2">
                    {group.items.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setOpenCode(openCode === item.code ? null : item.code)}
                        className={`rounded-2xl border bg-card p-4 text-start ${openCode === item.code ? "border-primary" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="font-semibold">{moduleItemName(item)}</span>
                          <span className="text-xs font-semibold">{item.open ? tx("Open", "مفتوح") : tx("Closed", "مغلق")}</span>
                        </div>
                        {openCode === item.code ? <p className="mt-2 text-sm text-muted-foreground">{moduleItemDescription(item)}</p> : null}
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}

          {snap.invoices.length ? (
            <section className="rounded-2xl border bg-card p-4">
              <h2 className="font-semibold">{tx("Live classroom invoices", "فواتير الحصص المباشرة")}</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {snap.invoices.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {inv.period_start} · {inv.hours} {tx("h", "س")} · £{Number(inv.amount_gbp).toFixed(2)} · {inv.status === "paid" ? tx("paid", "مدفوع") : inv.status === "due" ? tx("due", "مستحق") : inv.status} · {tx("due", "الاستحقاق")} {inv.due_on}
                    </span>
                    {inv.status !== "paid" ? (
                      <Button size="sm" disabled={busy} onClick={() => void post(`/school/billing/invoices/${inv.id}/pay`)}>
                        {tx("Pay invoice", "دفع الفاتورة")}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
