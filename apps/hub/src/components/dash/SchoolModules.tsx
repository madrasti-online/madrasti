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
  { code: "core_100", max: 100, label: "Up to 100" },
  { code: "core_200", max: 200, label: "101 to 200" },
  { code: "core_300", max: 300, label: "201 to 300" },
  { code: "core_500", max: 500, label: "301 to 500" },
  { code: "core_501", max: null, label: "501 or more" },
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
  const rows = [
    ["Account name", bank.account_name],
    ["Bank", bank.bank_name],
    ["Sort code", bank.sort_code],
    ["Account number", bank.account_number],
    ["IBAN", bank.iban],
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
  return (
    <div className="overflow-hidden rounded-2xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-start">
          <tr>
            <th className="px-4 py-3 font-semibold">Item</th>
            <th className="px-4 py-3 font-semibold">Amount</th>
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
                {line.code === "live" ? `${money(line.amount)} / hour` : money(line.amount)}
              </td>
              {onRemove ? (
                <td className="px-4 py-3 text-end">
                  {line.removable ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => onRemove(line.code)}>
                      Remove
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
    if (!res.ok) throw new Error("Could not load modules");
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
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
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
        throw new Error("Could not cancel. Try again.");
      }
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not cancel");
      toast.success(
        data.cancel_mode === "period" && data.cancel_at
          ? `Cancellation saved. Access stays until ${data.cancel_at}.`
          : "Subscription cancelled.",
      );
      setPay(null);
      setReview(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not cancel");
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
        throw new Error(res.ok ? "Could not subscribe" : "Could not subscribe. Try again.");
      }
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not subscribe");
      const payment = (data.payment as RequestRow | undefined) || (data.payment_reference ? (data as RequestRow) : null);
      if (payment?.payment_reference) {
        setPay(payment);
        setReview(false);
      }
      toast.success(
        data.trial_ends_on
          ? `Welcome. Free trial ends ${data.trial_ends_on}. No card needed.`
          : payment?.payment_reference
            ? "Subscription saved. Pay with the reference shown."
            : data.live_agreed
              ? "Live classroom is enabled. Nothing is charged until classes are used."
              : "Saved",
      );
      await load();
      if (payment?.payment_reference) setPay(payment);
      else setReview(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not subscribe");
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
        name: "Website listing and announcements",
        detail: "Free",
        amount: 0,
        removable: false,
      },
    ];
    if (!snap.core_open) {
      lines.push({
        code: "core",
        name: "Core",
        detail: `${selectedStudents} students · yearly`,
        amount: corePrice,
        removable: false,
      });
    }
    if (interactive && !snap.interactive_open) {
      lines.push({
        code: "interactive",
        name: "Interactive learning",
        detail: "Yearly add-on",
        amount: interactiveRate,
        removable: true,
      });
    }
    if (enableLive) {
      lines.push({
        code: "live",
        name: "Live classroom",
        detail: "Enabled now. Month-end invoice for hours used. Not paid until used.",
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
        name: "Core",
        detail: `${Number(meta.chosen_students || selectedStudents)} students · yearly`,
        amount: Number(meta.core_amount || (pay.product_code === "school_core" ? pay.amount_gbp : corePrice)),
        removable: false,
      });
    }
    if (pay.product_code === "interactive_learning" || meta.interactive) {
      lines.push({
        code: "interactive",
        name: "Interactive learning",
        detail: "Yearly add-on",
        amount: Number(meta.interactive_amount || (pay.product_code === "interactive_learning" ? pay.amount_gbp : interactiveRate)),
        removable: false,
      });
    }
    if (meta.live || snap.live_agreed) {
      lines.push({
        code: "live",
        name: "Live classroom",
        detail: "Enabled. Month-end invoice for hours used.",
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
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Modules" description="Core modules and add-ons.">
        <p>Choose Core and any add-ons, then click Subscribe. The next screen shows the table. You can remove an add-on before you subscribe again.</p>
        <p>The second Subscribe opens bank transfer. Put the payment reference on the transfer. Core and yearly add-ons stay closed until the transfer is marked received.</p>
        <p>The same reference and bank details are emailed to the school. The reference is the first 2 letters of the first two words of the school name, then a 4-digit payment number.</p>
        <p>Cancel an unpaid subscription straight away. If it is already paid, cancel stops the next payment period and access stays until the current period ends.</p>
        <p>Live classroom shows the cost per hour. Enabling it is an agreement to pay the invoice issued at the end of the month for hours used. Nothing is charged until classes are used.</p>
        <p>The free trial needs no card. Reminders go out 2 weeks, 1 week, and 1 day before it ends.</p>
      </GuideDrawer>

      {snap ? (
        <>
          {snap.cancel_scheduled && snap.cancel_at ? (
            <section className="rounded-2xl border bg-card p-5">
              <h2 className="text-xl font-semibold">Cancellation scheduled</h2>
              <p className="mt-2 text-sm">Access stays open until {snap.cancel_at}. The next payment period will not be charged.</p>
            </section>
          ) : null}

          {snap.can_cancel && !pay ? (
            <section className="rounded-2xl border bg-card p-5">
              <h2 className="text-xl font-semibold">Cancel subscription</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {snap.cancel_mode === "period"
                  ? "Access stays open until the current paid period ends. The next period will not be charged."
                  : "This subscription is not paid. Cancel closes it now."}
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                disabled={busy}
                onClick={() => void cancelSubscription()}
              >
                Cancel subscription
              </Button>
            </section>
          ) : null}

          {snap.trial_active && snap.trial_ends_on ? (
            <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <h2 className="text-xl font-semibold">Welcome to your free trial</h2>
              <p className="mt-2 text-sm">
                Core is open until {snap.trial_ends_on}. No card was needed. Add-ons stay separate.
              </p>
            </section>
          ) : null}

          {pay ? (
            <section className="rounded-[1.75rem] border bg-card p-5">
              <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                    SUBSCRIBE
                  </span>
                  <h2 className="mt-3 text-3xl font-extrabold">Payment</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Choose bank transfer, then pay with the reference below.</p>
                </div>
                <aside className="min-w-[220px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground" dir="ltr">
                  <p className="text-sm font-semibold opacity-90">Total to pay</p>
                  <p className="mt-1 text-5xl font-extrabold leading-none">{money(Number(pay.amount_gbp))}</p>
                </aside>
              </div>
              <div className="mt-5">
                <LinesTable lines={paymentLines()} />
              </div>
              <div className="mt-5 rounded-2xl border border-primary bg-primary/5 p-4">
                <p className="text-sm font-semibold text-primary">Payment method</p>
                <p className="mt-1 text-lg font-extrabold">Bank transfer</p>
              </div>
              <div className="mt-5 rounded-2xl border bg-background p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Payment reference</p>
                <p className="text-4xl font-extrabold" dir="ltr">{pay.payment_reference}</p>
                <p className="mt-2 text-sm">Put this reference on the bank transfer so it can be matched to this school.</p>
                {bank?.ready ? (
                  <>
                    <BankLines bank={bank} />
                    {bank.instructions ? <p className="mt-3 text-sm text-muted-foreground">{bank.instructions}</p> : null}
                  </>
                ) : (
                  <p className="mt-3 text-sm">Bank account details are not saved yet. Keep this reference.</p>
                )}
                <p className="mt-4 text-sm font-medium">Waiting for the transfer to be marked received.</p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4 h-12 rounded-2xl px-6 text-base font-semibold"
                  disabled={busy}
                  onClick={() => void cancelSubscription()}
                >
                  Cancel subscription
                </Button>
                <p className="mt-2 text-sm text-muted-foreground">This subscription is not paid. Cancel closes it now.</p>
              </div>
              {snap.trial_available ? (
                <div className="mt-5 rounded-2xl border p-4">
                  <p className="font-semibold">Free trial</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Open Core for {snap.trial?.days || 30} days with no card.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                    disabled={busy}
                    onClick={() => void post("/school/billing/trial")}
                  >
                    Start {snap.trial?.days || 30}-day free trial
                  </Button>
                </div>
              ) : null}
            </section>
          ) : review ? (
            <section className="rounded-[1.75rem] border bg-card p-5">
              <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                    SUBSCRIBE
                  </span>
                  <h2 className="mt-3 text-3xl font-extrabold">Review your subscription</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Remove an add-on if you do not want it. Then click Subscribe.</p>
                </div>
                <aside className="min-w-[220px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground" dir="ltr">
                  <p className="text-sm font-semibold opacity-90">Yearly total</p>
                  <p className="mt-1 text-5xl font-extrabold leading-none">{money(yearlyTotal)}</p>
                  {enableLive ? (
                    <p className="mt-3 text-sm opacity-90">Live classroom is {money(liveRate)} per hour, invoiced at month end.</p>
                  ) : null}
                </aside>
              </div>
              <div className="mt-5">
                <LinesTable lines={chosenLines()} onRemove={removeAddon} />
              </div>
              {enableLive ? (
                <label className="mt-4 flex items-center justify-between gap-4 rounded-2xl border p-4">
                  <span>
                    <span className="block font-semibold">Agree to pay the live classroom invoice</span>
                    <span className="block text-sm text-muted-foreground">
                      At the end of each month the system issues an invoice for hours used, at {money(liveRate)} per hour. Nothing is charged until classes are used.
                    </span>
                  </span>
                  <Switch checked={liveAgree} onCheckedChange={setLiveAgree} />
                </label>
              ) : null}
              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="h-12 rounded-2xl px-6 text-base font-semibold" onClick={() => setReview(false)}>
                  Back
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
                  Subscribe
                </Button>
              </div>
            </section>
          ) : (
            <>
                  <section className="rounded-[1.75rem] border bg-card p-5">
                <div className="flex flex-wrap items-start gap-4 rtl:flex-row-reverse">
                  <div className="min-w-0 flex-1">
                    <span className="inline-flex rounded-full bg-primary px-4 py-1.5 text-sm font-extrabold tracking-wide text-primary-foreground">
                      SUBSCRIBE
                    </span>
                    <h2 className="mt-3 text-3xl font-extrabold">{snap.core_open ? "Your school modules" : "Choose Core and add-ons"}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {snap.active_students} active students now. Pick the student band, then turn on any add-on.
                    </p>
                  </div>
                  <aside className="min-w-[240px] rounded-[1.5rem] bg-primary p-5 text-primary-foreground shadow-sm" dir="ltr">
                    <p className="text-sm font-semibold opacity-90">Yearly total</p>
                    <p className="mt-1 text-5xl font-extrabold leading-none">{money(yearlyTotal)}</p>
                    <p className="mt-3 text-sm opacity-90">
                      {snap.core_open ? "Core is open." : `Core ${money(corePrice)} / year`}
                      {chargeInteractive ? ` · Interactive ${money(interactiveRate)}` : ""}
                    </p>
                    {enableLive ? (
                      <p className="mt-2 text-sm opacity-90">Live classroom {money(liveRate)} / hour, paid after use.</p>
                    ) : null}
                  </aside>
                </div>

                {!snap.core_open ? (
                  <div className="mt-5 overflow-hidden rounded-2xl border">
                    <div className="border-b px-4 py-3">
                      <p className="font-semibold">Core</p>
                      <p className="text-sm text-muted-foreground">Website listing and announcements stay free. Core follows active students.</p>
                      <label className="mt-3 block text-sm font-medium">
                        Student count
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
                          <th className="px-4 py-2 font-semibold">Active students</th>
                          <th className="px-4 py-2 font-semibold">Core per year</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CORE_BANDS.map((row) => (
                          <tr
                            key={row.code}
                            className={`cursor-pointer ${row.code === band ? "bg-primary/10" : "hover:bg-muted/40"}`}
                            onClick={() => chooseBand(row.max)}
                          >
                        <td className="px-4 py-2" dir="ltr">{row.label}</td>
                        <td className="px-4 py-2 font-semibold" dir="ltr">{money(price(row.code, 0))}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="mt-5 text-sm font-semibold">Core is open{snap.trial_ends_on ? ` until ${snap.trial_ends_on}` : ""}.</p>
                )}

                <div className="mt-5 space-y-3">
                  <h3 className="text-lg font-semibold">Add-on modules</h3>
                  <label className="flex items-center justify-between gap-4 rounded-2xl border p-4">
                    <span>
                      <span className="block font-semibold">Interactive learning</span>
                      <span className="block text-sm text-muted-foreground" dir="ltr">{money(interactiveRate)} / year</span>
                    </span>
                    <Switch checked={interactive} onCheckedChange={setInteractive} disabled={snap.interactive_open} />
                  </label>
                  <div className="rounded-2xl border p-4">
                    <label className="flex items-start justify-between gap-4">
                      <span>
                        <span className="block font-semibold">Live classroom</span>
                        <span className="mt-1 block text-3xl font-extrabold" dir="ltr">{money(liveRate)} / hour</span>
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
                    <p className="text-lg font-extrabold">Free trial</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Open Core for {snap.trial?.days || 30} days. No card needed.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-3 h-12 rounded-2xl px-6 text-base font-semibold"
                      disabled={busy}
                      onClick={() => void post("/school/billing/trial")}
                    >
                      Start {snap.trial?.days || 30}-day free trial
                    </Button>
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button
                    className="h-12 rounded-2xl bg-primary px-8 text-base font-extrabold text-primary-foreground shadow-sm hover:bg-primary/90"
                    disabled={busy || !canSubscribe}
                    onClick={() => setReview(true)}
                  >
                    Subscribe
                  </Button>
                </div>
              </section>

              {snap.groups.map((group) => (
                <section key={group.code} className="space-y-3">
                  <h2 className="text-xl font-semibold">{group.name}</h2>
                  <div className="grid gap-3 md:grid-cols-2">
                    {group.items.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setOpenCode(openCode === item.code ? null : item.code)}
                        className={`rounded-2xl border bg-card p-4 text-start ${openCode === item.code ? "border-primary" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="font-semibold">{item.name}</span>
                          <span className="text-xs font-semibold">{item.open ? "Open" : "Closed"}</span>
                        </div>
                        {openCode === item.code ? <p className="mt-2 text-sm text-muted-foreground">{item.description}</p> : null}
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
                      {inv.period_start} · {inv.hours} h · £{Number(inv.amount_gbp).toFixed(2)} · {inv.status} · due {inv.due_on}
                    </span>
                    {inv.status !== "paid" ? (
                      <Button size="sm" disabled={busy} onClick={() => void post(`/school/billing/invoices/${inv.id}/pay`)}>
                        Pay invoice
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
