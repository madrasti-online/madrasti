import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Calendar,
  Bell,
  RefreshCw,
  Users,
  Wallet,
  ClipboardList,
  ArrowRight,
  type LucideIcon,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type GlanceCard = {
  key: string;
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  card: string;
  bubble: string;
  iconWrap: string;
  iconColor: string;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const trendConfig = {
  amount: { label: "Profit", color: "hsl(152 45% 42%)" },
} satisfies ChartConfig;

const healthConfig = {
  confirmed: { label: "Confirmed", color: "hsl(152 45% 42%)" },
  pending: { label: "Pending", color: "hsl(32 90% 55%)" },
  cancelled: { label: "Cancelled", color: "hsl(215 16% 72%)" },
} satisfies ChartConfig;

export function TutorHome() {
  const [profit, setProfit] = useState<Record<string, unknown> | null>(null);
  const [bookings, setBookings] = useState<Record<string, unknown>[]>([]);
  const [meetings, setMeetings] = useState<Record<string, unknown>[]>([]);
  const [classes, setClasses] = useState<Record<string, unknown>[]>([]);
  const [notifications, setNotifications] = useState<Record<string, unknown>[]>([]);
  const [studentsN, setStudentsN] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [pr, bk, mt, of, nf, st] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/tutor/profit`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/tutor/bookings`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/meetings/mine`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/tutor/offerings`, { headers: headers() }),
      fetch(`${API_BASE}/modules/learning/notifications?limit=8`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/tutor/students`, { headers: headers() }),
    ]);
    if (pr.ok) setProfit((await pr.json()) as Record<string, unknown>);
    if (bk.ok) setBookings(((await bk.json()) as Record<string, unknown>[]) || []);
    if (mt.ok) setMeetings(((await mt.json()) as Record<string, unknown>[]) || []);
    if (of.ok) setClasses(((await of.json()) as Record<string, unknown>[]) || []);
    if (nf.ok) setNotifications(((await nf.json()) as Record<string, unknown>[]) || []);
    if (st.ok) setStudentsN((((await st.json()) as unknown[]) || []).length);
    setLoading(false);
  };

  useEffect(() => {
    void load().catch((e) => {
      setLoading(false);
      toast.error(e instanceof Error ? e.message : "Load failed");
    });
  }, []);

  const pending = bookings.filter((b) => b.status === "Pending");
  const upcomingMeetings = meetings.slice(0, 5);
  const liveClasses = classes.filter((c) => c.status === "Live").slice(0, 6);
  const currency = String(profit?.currency || "GBP");
  const confirmed = Number(profit?.confirmed_bookings ?? 0);
  const pendingN = Number(profit?.pending_bookings ?? pending.length);
  const cancelledN = Number(profit?.cancelled_bookings ?? 0);
  const totalProfit = Number(profit?.estimated_total || 0);

  const glance: GlanceCard[] = [
    {
      key: "profit",
      label: "Profit · confirmed",
      value: loading ? "…" : `${currency} ${totalProfit.toFixed(2)}`,
      hint: "Confirmed bookings only",
      icon: Wallet,
      card: "bg-[#e8f6ee]",
      bubble: "bg-[#cfead9]",
      iconWrap: "bg-[#d7efe2]",
      iconColor: "text-[#2f6b4f]",
    },
    {
      key: "bookings",
      label: "Bookings · all",
      value: loading ? "…" : String(confirmed + pendingN + cancelledN || bookings.length),
      hint: `${confirmed} confirmed`,
      icon: ClipboardList,
      card: "bg-[#e8f0fb]",
      bubble: "bg-[#d3e2f6]",
      iconWrap: "bg-[#dbe7f8]",
      iconColor: "text-[#3b5f8a]",
    },
    {
      key: "attention",
      label: "Needs attention",
      value: loading ? "…" : String(pendingN),
      hint: "Pending requests",
      icon: Bell,
      card: "bg-[#f7efe4]",
      bubble: "bg-[#ecdcc8]",
      iconWrap: "bg-[#f0e4d4]",
      iconColor: "text-[#8a5a2b]",
    },
    {
      key: "classes",
      label: "Live classes",
      value: loading ? "…" : String(liveClasses.length || classes.filter((c) => c.status === "Live").length),
      hint: `${studentsN} students`,
      icon: BookOpen,
      card: "bg-[#e6f4f4]",
      bubble: "bg-[#cfe7e7]",
      iconWrap: "bg-[#d7ecec]",
      iconColor: "text-[#2f6b6b]",
    },
  ];

  const trend = useMemo(() => {
    const raw = Array.isArray(profit?.trend_7d) ? (profit!.trend_7d as { label: string; amount: number }[]) : [];
    if (raw.length) return raw.map((d) => ({ label: d.label, amount: Number(d.amount || 0) }));
    return ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"].map((label) => ({ label, amount: 0 }));
  }, [profit]);

  const health = useMemo(() => {
    const h = (profit?.health as Record<string, number> | undefined) || {
      confirmed,
      pending: pendingN,
      cancelled: cancelledN,
      total: confirmed + pendingN + cancelledN,
    };
    return [
      { key: "confirmed", name: "Confirmed", value: Number(h.confirmed || 0), color: "var(--color-confirmed)" },
      { key: "pending", name: "Pending", value: Number(h.pending || 0), color: "var(--color-pending)" },
      { key: "cancelled", name: "Cancelled", value: Number(h.cancelled || 0), color: "var(--color-cancelled)" },
    ].filter((x) => x.value > 0);
  }, [profit, confirmed, pendingN, cancelledN]);

  const healthTotal = confirmed + pendingN + cancelledN;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Tutor home</h1>
          <p className="mt-1 text-sm text-muted-foreground">Today at a glance</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {glance.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.key} className={`relative overflow-hidden rounded-2xl ${card.card} p-4 shadow-sm`}>
              <div className={`pointer-events-none absolute -end-8 -top-10 h-28 w-28 rounded-full ${card.bubble}`} aria-hidden />
              <div className={`relative mb-4 grid h-9 w-9 place-items-center rounded-xl ${card.iconWrap}`}>
                <Icon className={`h-4 w-4 ${card.iconColor}`} />
              </div>
              <div className="relative text-sm text-muted-foreground">{card.label}</div>
              <div className="relative mt-1 text-3xl font-semibold tracking-tight tabular-nums text-foreground">{card.value}</div>
              <div className="relative mt-2 text-xs text-muted-foreground">{card.hint}</div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4 shadow-sm lg:col-span-2">
          <div className="mb-1 text-base font-semibold">Profit trend</div>
          <div className="mb-3 text-sm text-muted-foreground">Last 7 days · confirmed bookings</div>
          <ChartContainer config={trendConfig} className="aspect-[2.2/1] w-full">
            <AreaChart data={trend} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-amount)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--color-amount)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={48}
                tickFormatter={(v) => `${Number(v).toFixed(0)}`}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                type="monotone"
                dataKey="amount"
                stroke="var(--color-amount)"
                fill="url(#profitFill)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </AreaChart>
          </ChartContainer>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-1 text-base font-semibold">Booking health</div>
          <div className="mb-3 text-sm text-muted-foreground">Confirmed vs pending</div>
          <div className="flex items-center gap-4">
            <ChartContainer config={healthConfig} className="aspect-square h-[160px] w-[160px] shrink-0">
              <PieChart>
                <Pie
                  data={health.length ? health : [{ key: "empty", name: "None", value: 1, color: "hsl(215 16% 90%)" }]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={68}
                  strokeWidth={0}
                >
                  {(health.length ? health : [{ key: "empty", color: "hsl(215 16% 90%)" }]).map((slice) => (
                    <Cell key={String(slice.key)} fill={"color" in slice ? String(slice.color) : "hsl(215 16% 90%)"} />
                  ))}
                </Pie>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              </PieChart>
            </ChartContainer>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-3xl font-semibold tabular-nums">{healthTotal || 0}</div>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="h-2.5 w-2.5 rounded-full bg-[hsl(152_45%_42%)]" />
                  Confirmed · {confirmed}
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="h-2.5 w-2.5 rounded-full bg-[hsl(32_90%_55%)]" />
                  Pending · {pendingN}
                </div>
                {cancelledN > 0 && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <span className="h-2.5 w-2.5 rounded-full bg-[hsl(215_16%_72%)]" />
                    Cancelled · {cancelledN}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="font-semibold">Requests & tasks</div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "bookings" }}>All bookings</Link>
            </Button>
          </div>
          <div className="space-y-2">
            {pending.slice(0, 5).map((b) => (
              <div key={String(b.id)} className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{String(b.student_name)}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {String(b.offering)} · {String(b.requested_slot || "No slot")}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Pending</span>
              </div>
            ))}
            {!pending.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No pending booking requests.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <Bell className="h-4 w-4 text-primary" /> Notifications
          </div>
          <div className="space-y-2">
            {notifications.slice(0, 5).map((n) => (
              <div key={String(n.id)} className="rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="font-medium">{String(n.title)}</div>
                <div className="text-xs text-muted-foreground">
                  {n.body ? String(n.body) : String(n.kind || "")}
                </div>
              </div>
            ))}
            {!notifications.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No notifications yet.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <Calendar className="h-4 w-4 text-primary" /> Calendar · meetings
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "availability" }}>Availability</Link>
            </Button>
          </div>
          <div className="space-y-2">
            {upcomingMeetings.map((m) => (
              <div key={String(m.id)} className="rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="font-medium">{String(m.child_name || m.parent_email || "Meeting")}</div>
                <div className="text-xs text-muted-foreground">
                  {m.starts_at ? new Date(String(m.starts_at)).toLocaleString() : "—"} · {String(m.format || "")} · {String(m.status || "")}
                </div>
              </div>
            ))}
            {!upcomingMeetings.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No meetings yet — send one from Availability.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <BookOpen className="h-4 w-4 text-primary" /> Live classes
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "classes" }}>Manage</Link>
            </Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {liveClasses.map((c) => (
              <div key={String(c.id)} className="rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="font-medium">{String(c.title)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(c.schedule || c.level || "—")}
                  {c.price_gbp != null ? ` · £${c.price_gbp}` : ""}
                </div>
              </div>
            ))}
            {!liveClasses.length && (
              <p className="col-span-2 rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No live classes yet.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link to="/dashboard/$page" params={{ page: "students" }} className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary">
          <Users className="h-5 w-5 text-primary" />
          <div>
            <div className="font-semibold">Students</div>
            <div className="text-xs text-muted-foreground">Search & open details</div>
          </div>
        </Link>
        <Link to="/dashboard/$page" params={{ page: "bookings" }} className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary">
          <ClipboardList className="h-5 w-5 text-primary" />
          <div>
            <div className="font-semibold">Bookings</div>
            <div className="text-xs text-muted-foreground">Confirm or cancel requests</div>
          </div>
        </Link>
        <Link to="/dashboard/$page" params={{ page: "profit" }} className="flex items-center gap-3 rounded-2xl border bg-card p-4 transition hover:border-primary">
          <Wallet className="h-5 w-5 text-primary" />
          <div>
            <div className="font-semibold">Profit</div>
            <div className="text-xs text-muted-foreground flex items-center gap-1">Open details <ArrowRight className="h-3 w-3" /></div>
          </div>
        </Link>
      </div>
    </div>
  );
}
