import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Banknote,
  BookOpen,
  Building2,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  GraduationCap,
  PoundSterling,
  Radio,
  RefreshCw,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Kpi = { label: string; value: string };
type Payout = {
  request_id: string;
  tutor_id: number;
  tutor_name: string;
  amount: number;
  currency: string;
  created_at?: string | null;
  status: string;
};
type Payment = {
  booking_id: number;
  student_name?: string | null;
  tutor_name?: string | null;
  offering?: string | null;
  amount: number;
  currency: string;
  payment_status: string;
};
type LiveSession = {
  id: number;
  title: string;
  started_at?: string | null;
  room_name?: string | null;
};
type LedgerRow = {
  currency: string;
  paid_amount: number;
  unpaid_amount: number;
  paid_count: number;
  unpaid_count: number;
  expected_profit: number;
  pending_cashouts_amount: number;
  pending_cashouts_count: number;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const COUNT_KPI_META: Record<string, Partial<KpiItem>> = {
  Schools: { icon: Building2, tone: "teal", hint: "Active organisations" },
  "School applications": { icon: ClipboardList, tone: "amber", hint: "Waiting for review", to: "approvals" },
  Tutors: { icon: GraduationCap, tone: "violet", hint: "Tutor profiles" },
  Users: { icon: Users, tone: "blue", hint: "Platform accounts" },
  "Live now": { icon: Radio, tone: "emerald", hint: "Sessions in progress" },
  "Live classes": { icon: BookOpen, tone: "teal", hint: "Offerings marked live" },
  "Paid students": { icon: CircleCheck, tone: "emerald", hint: "Confirmed bookings" },
  "Unpaid / pending": { icon: CircleAlert, tone: "amber", hint: "Awaiting payment" },
  "Marketplace paid": { icon: ShoppingBag, tone: "gold", hint: "Shop orders paid" },
};

const MONEY_KPI_LABELS = new Set(["Pending cashouts", "Expected profit"]);

function moneyKpiFromLedger(
  label: string,
  ledger: LedgerRow[],
  pick: (r: LedgerRow) => number,
): KpiItem {
  const rows = ledger.filter((r) => pick(r) > 0);
  const n = rows.length || ledger.length;
  if (n <= 1 && ledger[0]) {
    const r = rows[0] || ledger[0];
    return {
      key: label,
      label,
      value: `${r.currency} ${pick(r).toFixed(2)}`,
      currency: r.currency,
      hint: "Open currency ledger",
      icon: label.includes("profit") ? Wallet : Banknote,
      tone: label.includes("profit") ? "emerald" : "amber",
      to: "currencyLedger",
    };
  }
  const list = (rows.length ? rows : ledger).map((r) => r.currency).slice(0, 4).join(" · ");
  return {
    key: label,
    label,
    value: String(n),
    currency: "MULTI",
    hint: `${list || "No amounts"} · open ledger`,
    icon: label.includes("profit") ? Wallet : Banknote,
    tone: label.includes("profit") ? "emerald" : "amber",
    to: "currencyLedger",
  };
}

export function AdminMonitor() {
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [pendingPayouts, setPendingPayouts] = useState<Payout[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [live, setLive] = useState<LiveSession[]>([]);
  const [summary, setSummary] = useState({ paid_count: 0, unpaid_count: 0, paid_amount: 0, unpaid_amount: 0 });
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await fetch(`${API_BASE}/modules/ops/admin/monitor`, { headers: headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
    setKpis((data.kpis || []) as Kpi[]);
    setPendingPayouts((data.pending_payouts || []) as Payout[]);
    setPayments((data.recent_payments || []) as Payment[]);
    setLive((data.live_sessions || []) as LiveSession[]);
    setLedger((data.currency_ledger || []) as LedgerRow[]);
    const ps = (data.payment_summary || {}) as Record<string, number>;
    setSummary({
      paid_count: Number(ps.paid_count || 0),
      unpaid_count: Number(ps.unpaid_count || 0),
      paid_amount: Number(ps.paid_amount || 0),
      unpaid_amount: Number(ps.unpaid_amount || 0),
    });
    setLoading(false);
  };

  useEffect(() => {
    void load().catch((e) => {
      setLoading(false);
      toast.error(e instanceof Error ? e.message : "Load failed");
    });
  }, []);

  const pendingCcyCount = useMemo(() => {
    const set = new Set(pendingPayouts.map((p) => String(p.currency || "").toUpperCase()).filter(Boolean));
    return set.size;
  }, [pendingPayouts]);

  const kpiItems: KpiItem[] = useMemo(() => {
    const base = kpis
      .filter((k) => !MONEY_KPI_LABELS.has(k.label))
      .map((k) => {
        const meta = COUNT_KPI_META[k.label] || {};
        return {
          key: k.label,
          label: k.label,
          value: k.value,
          ...meta,
        } as KpiItem;
      });
    const money: KpiItem[] = [
      moneyKpiFromLedger("Expected profit", ledger, (r) => Number(r.expected_profit || 0)),
      moneyKpiFromLedger("Paid amount", ledger, (r) => Number(r.paid_amount || 0)),
      moneyKpiFromLedger("Unpaid amount", ledger, (r) => Number(r.unpaid_amount || 0)),
      moneyKpiFromLedger("Pending cashouts", ledger, (r) => Number(r.pending_cashouts_amount || 0)),
      {
        key: "currencies",
        label: "Currencies",
        value: String(ledger.length || pendingCcyCount || 0),
        currency: "MULTI",
        hint: "Open full ledger table",
        icon: PoundSterling,
        tone: "teal",
        to: "currencyLedger",
      },
      {
        key: "live-now-detail",
        label: "Live rooms",
        value: String(live.length),
        hint: live.length ? "Tap Live now below" : "No rooms open",
        icon: Radio,
        tone: live.length ? "emerald" : "slate",
      },
    ];
    return [...base, ...money];
  }, [kpis, ledger, live.length, pendingCcyCount]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Platform monitor</h1>
          <p className="mt-1 text-sm text-muted-foreground">Live tutors, cashouts, profit, and who paid.</p>
        </div>
        <div className="flex gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button
            variant="outline"
            onClick={() =>
              void load().catch((e) => {
                setLoading(false);
                toast.error(String(e));
              })
            }
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <KpiGrid
        items={kpiItems}
        size="sm"
        columns="grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7"
        loading={loading}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Link
          to="/dashboard/$page"
          params={{ page: "cashouts" }}
          className="flex items-center justify-between rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-[var(--shadow-soft)]"
        >
          <div>
            <div className="text-sm font-semibold">Wire cashouts</div>
            <div className="text-xs text-muted-foreground">
              {pendingPayouts.length} pending · {pendingCcyCount || "—"} currencies
            </div>
          </div>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          to="/dashboard/$page"
          params={{ page: "bookingPayments" }}
          className="flex items-center justify-between rounded-2xl border bg-[#e8f6ee] p-4 transition hover:-translate-y-0.5 hover:border-primary hover:shadow-[var(--shadow-soft)]"
        >
          <div>
            <div className="text-sm font-semibold">Student payments</div>
            <div className="text-xs text-muted-foreground">
              {summary.paid_count} paid · {summary.unpaid_count} unpaid
            </div>
          </div>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          to="/dashboard/$page"
          params={{ page: "onlineOps" }}
          className="flex items-center justify-between rounded-2xl border bg-[#e6f4f4] p-4 transition hover:-translate-y-0.5 hover:border-primary hover:shadow-[var(--shadow-soft)]"
        >
          <div>
            <div className="text-sm font-semibold">Online classes</div>
            <div className="text-xs text-muted-foreground">{live.length} live sessions now</div>
          </div>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Pending cashouts</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "cashouts" }}>
                Open
              </Link>
            </Button>
          </div>
          <div className="space-y-2">
            {pendingPayouts.slice(0, 8).map((p, i) => (
              <div
                key={`${p.tutor_id}-${p.request_id}`}
                className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2 text-sm animate-in fade-in slide-in-from-left-2 fill-mode-both"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.tutor_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.created_at ? new Date(p.created_at).toLocaleString() : "—"}
                  </div>
                </div>
                <div className="shrink-0 font-semibold tabular-nums">
                  {p.currency} {Number(p.amount).toFixed(2)}
                </div>
              </div>
            ))}
            {!pendingPayouts.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No pending cashouts.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="font-semibold">Who paid / didn’t</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "bookingPayments" }}>
                All
              </Link>
            </Button>
          </div>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {summary.paid_count} paid · {summary.unpaid_count} unpaid · {ledger.length} currencies
            </span>
            <Link to="/dashboard/$page" params={{ page: "currencyLedger" }} className="font-semibold text-primary underline-offset-2 hover:underline">
              Currency ledger
            </Link>
          </div>
          <div className="space-y-2">
            {payments.slice(0, 8).map((p, i) => (
              <div
                key={p.booking_id}
                className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2 text-sm animate-in fade-in slide-in-from-right-2 fill-mode-both"
                style={{ animationDelay: `${i * 40}ms` }}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium">{p.student_name || "Student"}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.tutor_name || "Tutor"} · {p.offering || "—"}
                  </div>
                </div>
                <div className="shrink-0 text-end">
                  <div className="tabular-nums">
                    {p.currency} {Number(p.amount).toFixed(2)}
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      p.payment_status === "Paid" ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {p.payment_status}
                  </div>
                </div>
              </div>
            ))}
            {!payments.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No recent bookings.
              </p>
            )}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">Live now</h2>
          <Button asChild variant="ghost" size="sm">
            <Link to="/dashboard/$page" params={{ page: "onlineOps" }}>
              Ops
            </Link>
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {live.map((s, i) => (
            <div
              key={s.id}
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm animate-in fade-in zoom-in-95 fill-mode-both"
              style={{ animationDelay: `${i * 50}ms` }}
            >
              <div className="font-medium">{s.title}</div>
              <div className="text-xs text-muted-foreground">
                Session #{s.id}
                {s.started_at ? ` · ${new Date(s.started_at).toLocaleString()}` : ""}
              </div>
            </div>
          ))}
          {!live.length && (
            <p className="col-span-full rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              No live sessions right now.
            </p>
          )}
        </div>
      </section>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Platform monitor">
        <p>Use this page to see tutors, live classes, unpaid students, and cashout queue.</p>
        <p>School applications counts schools waiting for approval. Open the card, then Preview to see the school page.</p>
        <p>Money KPIs are multi-currency — click Expected profit / Paid / Unpaid / Cashouts to open the Currency ledger (native amounts, no FX mix).</p>
        <p>Cashouts appear in the top bell and under Tutor cashouts — wire the money, then Mark paid to cut it from the tutor wallet.</p>
        <p>Student payments: Confirmed bookings with a price count as Paid for both admin and tutor views.</p>
      </GuideDrawer>
    </div>
  );
}
