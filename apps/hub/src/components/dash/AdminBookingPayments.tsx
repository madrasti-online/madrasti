import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleAlert, CircleCheck, PoundSterling, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type Row = {
  booking_id: number;
  student_name?: string | null;
  parent_email?: string | null;
  offering?: string | null;
  amount: number;
  currency: string;
  status: string;
  payment_status: string;
  created_at?: string | null;
  tutor_id?: number;
  tutor_name?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function AdminBookingPayments() {
  const [items, setItems] = useState<Row[]>([]);
  const [filter, setFilter] = useState<"All" | "Paid" | "Unpaid">("All");
  const [summary, setSummary] = useState({ paid_count: 0, unpaid_count: 0, paid_amount: 0, unpaid_amount: 0 });
  const [guideOpen, setGuideOpen] = useState(false);

  const load = async () => {
    const q = filter === "All" ? "" : `?payment_status=${encodeURIComponent(filter)}`;
    const res = await fetch(`${API_BASE}/modules/ops/admin/booking-payments${q}`, { headers: headers() });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Load failed");
    setItems((data.items || []) as Row[]);
    setSummary({
      paid_count: Number(data.paid_count || 0),
      unpaid_count: Number(data.unpaid_count || 0),
      paid_amount: Number(data.paid_amount || 0),
      unpaid_amount: Number(data.unpaid_amount || 0),
    });
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [filter]);

  const kpiItems: KpiItem[] = useMemo(
    () => [
      {
        key: "paid-n",
        label: "Paid students",
        value: String(summary.paid_count),
        hint: "Confirmed bookings",
        icon: CircleCheck,
        tone: "emerald",
      },
      {
        key: "unpaid-n",
        label: "Unpaid / pending",
        value: String(summary.unpaid_count),
        hint: "Still open",
        icon: CircleAlert,
        tone: "amber",
      },
      {
        key: "paid-amt",
        label: "Paid amount",
        value: `£${summary.paid_amount.toFixed(2)}`,
        hint: "Gross collected",
        icon: PoundSterling,
        tone: "gold",
      },
      {
        key: "unpaid-amt",
        label: "Unpaid amount",
        value: `£${summary.unpaid_amount.toFixed(2)}`,
        hint: "Outstanding",
        icon: PoundSterling,
        tone: "rose",
      },
    ],
    [summary],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Student payments</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Paid £{summary.paid_amount.toFixed(2)} · Unpaid £{summary.unpaid_amount.toFixed(2)}
          </p>
        </div>
        <div className="flex gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>
      </div>

      <KpiGrid items={kpiItems} columns="sm:grid-cols-2 lg:grid-cols-4" />

      <div className="flex flex-wrap gap-2">
        {(["All", "Paid", "Unpaid"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
            {f}
          </Button>
        ))}
        <Button asChild size="sm" variant="ghost">
          <Link to="/dashboard/$page" params={{ page: "cashouts" }}>
            Tutor cashouts
          </Link>
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Student</th>
              <th className="px-3 py-2">Tutor / class</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Payment</th>
              <th className="px-3 py-2">When</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.booking_id} className="border-b last:border-0">
                <td className="px-3 py-2">
                  <div className="font-medium">{r.student_name || "—"}</div>
                  <div className="text-xs text-muted-foreground">{r.parent_email || ""}</div>
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{r.tutor_name || `Tutor #${r.tutor_id || "—"}`}</div>
                  <div className="text-xs text-muted-foreground">{r.offering || "—"}</div>
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {r.currency} {Number(r.amount || 0).toFixed(2)}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      r.payment_status === "Paid"
                        ? "bg-emerald-50 text-emerald-800"
                        : r.payment_status === "Unpaid"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {r.payment_status}
                  </span>
                  <div className="mt-1 text-[11px] text-muted-foreground">Booking · {r.status}</div>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">
                  {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                </td>
              </tr>
            ))}
            {!items.length && (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  No bookings in this filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Student payments">
        <p>
          Paid = the student is registered after Madrasti confirmed the class payment. Unpaid = waiting for tutor approval or waiting for payment.
        </p>
        <p>
          Parents pay Madrasti, not the tutor. Mark the transfer received in Billing. After commission, the tutor claims the remaining balance from cashouts.
        </p>
        <p>
          <Link to="/dashboard/$page" params={{ page: "schoolModules" }}>
            Open Billing to mark class transfers received
          </Link>
        </p>
      </GuideDrawer>
    </div>
  );
}
