import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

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
  trial?: { enabled: boolean; days: number };
  rates?: Rate[];
  bank: Bank;
  invoices: Invoice[];
  requests: RequestRow[];
  groups: Group[];
};

const CORE_BANDS = [
  { code: "core_100", max: 100, label: "Up to 100" },
  { code: "core_200", max: 200, label: "101 to 200" },
  { code: "core_300", max: 300, label: "201 to 300" },
  { code: "core_500", max: 500, label: "301 to 500" },
  { code: "core_501", max: null, label: "501 or more" },
] as const;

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

export function SchoolModules() {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [guide, setGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState<RequestRow | null>(null);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [interactive, setInteractive] = useState(false);
  const [live, setLive] = useState(false);
  const [liveHours, setLiveHours] = useState(8);
  const [students, setStudents] = useState<number | null>(null);

  const load = async () => {
    const res = await fetch(`${API_BASE}/modules/ops/school/billing`, { headers: headers() });
    if (!res.ok) throw new Error("Could not load modules");
    const data = (await res.json()) as Snap;
    setSnap(data);
    setInteractive(Boolean(data.interactive_open));
    setLive(Boolean(data.live_agreed || data.live_open));
    setStudents((current) => (current == null ? data.active_students : Math.max(current, data.active_students)));
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const post = async (path: string, body?: Record<string, number>) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops${path}`, {
        method: "POST",
        headers: headers(),
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Request failed");
      if (data.payment_reference) setPay(data as RequestRow);
      toast.success(
        data.trial_ends_on
          ? `Welcome. Free trial ends ${data.trial_ends_on}. No card needed.`
          : data.payment_reference
            ? "Awaiting transfer"
            : "Saved",
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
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
  const chooseBand = (max: number | null) => {
    if (!snap) return;
    const top = max ?? Math.max(501, snap.active_students);
    setStudents(Math.max(snap.active_students, top));
  };
  const interactivePrice = interactive ? price("interactive_learning", Number(snap?.interactive_price_gbp) || 150) : 0;
  const yearlyTotal = corePrice + interactivePrice;
  const liveEstimate = live ? Math.max(0, liveHours) * price("live_class_hour", Number(snap?.live_hour_price_gbp) || 4) : 0;

  const steps = useMemo(() => ["Students", "Add-ons", "Total"], []);
  const bank = pay?.bank || snap?.bank;
  const selected = snap?.groups.flatMap((group) => group.items).find((item) => item.code === openCode) || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Modules</h1>
        <GuideButton onClick={() => setGuide(true)} />
      </div>
      <GuideDrawer open={guide} onOpenChange={setGuide} title="Modules" description="Core modules and add-ons.">
        <p>Free modules stay open. Core modules open after the free trial or after Madrasti marks the transfer received.</p>
        <p>The price wizard uses this school’s active students. Add-ons are separate.</p>
        <p>The free trial needs no card. Reminders go out 2 weeks, 1 week, and 1 day before it ends.</p>
        <p>Live classroom is invoiced at the end of the month. Pay that invoice by bank transfer.</p>
      </GuideDrawer>

      {snap ? (
        <>
          {snap.trial_active && snap.trial_ends_on ? (
            <section className="rounded-2xl border border-primary/30 bg-primary/5 p-5">
              <h2 className="text-xl font-semibold">Welcome to your free trial</h2>
              <p className="mt-2 text-sm">
                Core is open until {snap.trial_ends_on}. No card was needed. Add-ons stay separate. Before the trial
                ends we email 2 weeks, 1 week, and 1 day ahead.
              </p>
            </section>
          ) : null}

          <section className="rounded-[1.75rem] border bg-card p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-2xl font-extrabold">Your school price</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {snap.active_students} active students now · Core {money(corePrice)} / year
                </p>
              </div>
              <p className="text-sm font-semibold">
                {snap.trial_active && snap.trial_ends_on
                  ? `Trial ends ${snap.trial_ends_on}`
                  : snap.core_open
                    ? "Core open"
                    : "Core closed"}
              </p>
            </div>

            <ol className="mt-4 flex flex-wrap gap-2">
              {steps.map((name, index) => (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => setStep(index)}
                    className={`rounded-full px-3 py-1 text-sm font-semibold ${
                      index === step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {index + 1}. {name}
                  </button>
                </li>
              ))}
            </ol>

            {step === 0 ? (
              <div className="mt-5 overflow-hidden rounded-2xl border">
                <div className="border-b px-4 py-3">
                  <p className="font-semibold">Core</p>
                  <p className="text-sm text-muted-foreground">
                    Website listing and announcements stay free. Core follows active students.
                  </p>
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
                  <p className="mt-2 text-sm text-muted-foreground">
                    Choose a row or type a count. The band cannot be lower than this school’s active students.
                  </p>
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
                        <td className="px-4 py-2">{row.label}</td>
                        <td className="px-4 py-2 font-semibold">{money(price(row.code, 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {step === 1 ? (
              <div className="mt-5 space-y-4">
                <label className="flex items-center justify-between gap-4 rounded-2xl border p-4">
                  <span>
                    <span className="block font-semibold">Interactive learning</span>
                    <span className="block text-sm text-muted-foreground">
                      {money(price("interactive_learning", Number(snap.interactive_price_gbp) || 150))} / year
                    </span>
                  </span>
                  <Switch checked={interactive} onCheckedChange={setInteractive} disabled={snap.interactive_open} />
                </label>
                <label className="flex items-center justify-between gap-4 rounded-2xl border p-4">
                  <span>
                    <span className="block font-semibold">Live classroom</span>
                    <span className="block text-sm text-muted-foreground">
                      {money(price("live_class_hour", Number(snap.live_hour_price_gbp) || 4))} per started hour, month-end invoice
                    </span>
                  </span>
                  <Switch checked={live} onCheckedChange={setLive} disabled={snap.live_agreed} />
                </label>
                {live ? (
                  <label className="block text-sm font-medium">
                    Live hours this month
                    <input
                      className="mt-2 w-32 rounded-xl border px-3 py-2"
                      type="number"
                      min="0"
                      value={liveHours}
                      onChange={(e) => setLiveHours(Number(e.target.value))}
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            {step === 2 ? (
              <div className="mt-5 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
                <ul className="space-y-2 text-sm">
                  <li className="flex justify-between gap-4">
                    <span>Website listing and announcements</span>
                    <span>{money(0)}</span>
                  </li>
                  <li className="flex justify-between gap-4">
                    <span>
                      Core · {selectedStudents} students
                    </span>
                    <span>{money(corePrice)}</span>
                  </li>
                  {interactive ? (
                    <li className="flex justify-between gap-4">
                      <span>Interactive learning</span>
                      <span>{money(interactivePrice)}</span>
                    </li>
                  ) : null}
                  <li className="flex justify-between gap-4 border-t pt-3 text-lg font-extrabold">
                    <span>Yearly total</span>
                    <span>{money(yearlyTotal)}</span>
                  </li>
                  {live ? (
                    <li className="flex justify-between gap-4 text-muted-foreground">
                      <span>Estimated live classroom this month</span>
                      <span>{money(liveEstimate)}</span>
                    </li>
                  ) : null}
                </ul>
                <aside className="rounded-2xl bg-primary p-5 text-primary-foreground">
                  <p className="text-sm font-semibold opacity-90">Yearly total</p>
                  <p className="mt-2 text-4xl font-extrabold">{money(yearlyTotal)}</p>
                  <p className="mt-3 text-sm opacity-90">
                    {snap.trial_available
                      ? `Start the ${snap.trial?.days || 30}-day free trial with no card. Core opens now.`
                      : "Core opens after the bank transfer is marked received."}
                  </p>
                </aside>
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-2">
              {step > 0 ? (
                <Button type="button" variant="outline" onClick={() => setStep((current) => current - 1)}>
                  Back
                </Button>
              ) : null}
              {step < 2 ? (
                <Button type="button" onClick={() => setStep((current) => current + 1)}>
                  {step === 1 ? "See total" : "Next"}
                </Button>
              ) : null}
              {snap.trial_available ? (
                <Button disabled={busy} onClick={() => void post("/school/billing/trial")}>
                  Start {snap.trial?.days || 30}-day free trial
                </Button>
              ) : null}
              {!snap.core_open ? (
                <Button variant="outline" disabled={busy} onClick={() => void post("/school/billing/core", { students: selectedStudents })}>
                  Request core · {money(corePrice)}
                </Button>
              ) : null}
              {interactive && !snap.interactive_open ? (
                <Button variant="outline" disabled={busy} onClick={() => void post("/school/billing/interactive")}>
                  Request interactive learning
                </Button>
              ) : null}
              {live && !snap.live_agreed ? (
                <Button variant="outline" disabled={busy} onClick={() => void post("/school/billing/live")}>
                  Agree live classroom
                </Button>
              ) : null}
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

          {selected?.code === "interactive_learning" && !snap.interactive_open ? (
            <Button disabled={busy} onClick={() => void post("/school/billing/interactive")}>
              Request interactive learning · £{Number(snap.interactive_price_gbp).toFixed(2)} / year
            </Button>
          ) : null}
          {selected?.code === "live_classes" && !snap.live_agreed ? (
            <Button disabled={busy} onClick={() => void post("/school/billing/live")}>
              Agree and subscribe · £{Number(snap.live_hour_price_gbp).toFixed(2)} / hour
            </Button>
          ) : null}

          {snap.requests.filter((row) => row.status === "awaiting").length ? (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Awaiting transfer</h2>
              <ul className="mt-3 space-y-3">
                {snap.requests
                  .filter((row) => row.status === "awaiting")
                  .map((row) => (
                    <li key={row.id}>
                      <p>
                        {row.product_code} · £{Number(row.amount_gbp).toFixed(2)} · {row.payment_reference}
                      </p>
                      {row.bank?.ready ? (
                        <p className="text-muted-foreground">
                          {row.bank.account_name} · {row.bank.bank_name} · {row.bank.sort_code} · {row.bank.account_number}
                        </p>
                      ) : null}
                    </li>
                  ))}
              </ul>
            </section>
          ) : null}

          {snap.invoices.length ? (
            <section className="rounded-2xl border bg-card p-4">
              <h2 className="font-semibold">Live classroom invoices</h2>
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

          {pay && bank?.ready ? (
            <section className="rounded-2xl border bg-card p-4 text-sm">
              <h2 className="font-semibold">Bank details</h2>
              <p className="mt-2">Reference {pay.payment_reference}</p>
              <p>{bank.iban}</p>
              <p>{bank.instructions}</p>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
