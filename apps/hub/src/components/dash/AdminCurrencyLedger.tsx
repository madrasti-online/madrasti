import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type LedgerRow = {
  currency: string;
  paid_amount: number;
  unpaid_amount: number;
  paid_count: number;
  unpaid_count: number;
  expected_profit: number;
  pending_cashouts_amount: number;
  pending_cashouts_count: number;
  paid_cashouts_amount: number;
  paid_cashouts_count: number;
  bookings_count: number;
  tutors_count: number;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

function money(cur: string, n: number) {
  return `${cur} ${Number(n || 0).toFixed(2)}`;
}

export function AdminCurrencyLedger() {
  const [items, setItems] = useState<LedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    const res = await fetch(`${API_BASE}/modules/ops/admin/currency-ledger`, { headers: headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
    setItems((data.items || []) as LedgerRow[]);
    setLoading(false);
  };

  useEffect(() => {
    void load().catch((e) => {
      setLoading(false);
      toast.error(e instanceof Error ? e.message : "Load failed");
    });
  }, []);

  const summary: KpiItem[] = [
    {
      key: "ccy",
      label: "Currencies",
      value: String(items.length),
      hint: "Active money buckets",
      tone: "teal",
    },
    {
      key: "tutors",
      label: "Tutors covered",
      value: String(items.reduce((s, r) => s + Number(r.tutors_count || 0), 0)),
      hint: "Across all currencies",
      tone: "violet",
    },
    {
      key: "bookings",
      label: "Priced bookings",
      value: String(items.reduce((s, r) => s + Number(r.bookings_count || 0), 0)),
      hint: "Paid + unpaid",
      tone: "blue",
    },
    {
      key: "pending-n",
      label: "Pending cashouts",
      value: String(items.reduce((s, r) => s + Number(r.pending_cashouts_count || 0), 0)),
      hint: "Wire queue (all ccy)",
      tone: "amber",
      to: "cashouts",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Currency ledger</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Native totals per currency — never mixed. Schools/tutors keep one currency each.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "dashboard" }}>
              Monitor
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "bookingPayments" }}>
              Student payments
            </Link>
          </Button>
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

      <KpiGrid items={summary} size="sm" columns="grid-cols-2 lg:grid-cols-4" loading={loading} />

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Currency</th>
              <th className="px-3 py-2">Paid</th>
              <th className="px-3 py-2">Unpaid</th>
              <th className="px-3 py-2">Expected profit</th>
              <th className="px-3 py-2">Pending cashouts</th>
              <th className="px-3 py-2">Paid cashouts</th>
              <th className="px-3 py-2">Bookings</th>
              <th className="px-3 py-2">Tutors</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.currency} className="border-b last:border-0">
                <td className="px-3 py-2 font-bold tracking-wide">{r.currency}</td>
                <td className="px-3 py-2 tabular-nums">
                  {money(r.currency, r.paid_amount)}
                  <div className="text-[11px] text-muted-foreground">{r.paid_count} paid</div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {money(r.currency, r.unpaid_amount)}
                  <div className="text-[11px] text-muted-foreground">{r.unpaid_count} open</div>
                </td>
                <td className="px-3 py-2 font-semibold tabular-nums text-emerald-800">
                  {money(r.currency, r.expected_profit)}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {money(r.currency, r.pending_cashouts_amount)}
                  <div className="text-[11px] text-muted-foreground">{r.pending_cashouts_count} requests</div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {money(r.currency, r.paid_cashouts_amount)}
                  <div className="text-[11px] text-muted-foreground">{r.paid_cashouts_count} paid out</div>
                </td>
                <td className="px-3 py-2 tabular-nums">{r.bookings_count}</td>
                <td className="px-3 py-2 tabular-nums">{r.tutors_count}</td>
              </tr>
            ))}
            {!loading && !items.length ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  No priced bookings or cashouts yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Currency ledger">
        <p>Admin only. Each row is one currency bucket from tutor profiles.</p>
        <p>Amounts are never converted or summed across currencies.</p>
        <p>Schools and tutors still operate in a single currency each.</p>
        <p>Use Student payments and Tutor cashouts for row-level detail inside a currency.</p>
      </GuideDrawer>
    </div>
  );
}
