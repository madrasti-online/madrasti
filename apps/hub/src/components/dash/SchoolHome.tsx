import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  BookOpen,
  Users,
  UserCog,
  PoundSterling,
  RefreshCw,
  Megaphone,
  CheckCircle2,
  ArrowRight,
  Inbox,
  CircleAlert,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { KpiGrid, type KpiItem } from "@/components/dash/KpiCard";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

const trendConfig = {
  amount: { label: "Paid fees", color: "hsl(152 45% 42%)" },
} satisfies ChartConfig;

const feeHealthConfig = {
  paid: { label: "Paid", color: "hsl(152 45% 42%)" },
  due: { label: "Due", color: "hsl(32 90% 55%)" },
} satisfies ChartConfig;

const attendanceConfig = {
  present: { label: "Present", color: "hsl(152 45% 42%)" },
  absent: { label: "Absent", color: "hsl(0 70% 60%)" },
  late: { label: "Late", color: "hsl(32 90% 55%)" },
} satisfies ChartConfig;

export function SchoolHome() {
  const [orgName, setOrgName] = useState<string | null>(null);
  const [currency, setCurrency] = useState("GBP");
  const [students, setStudents] = useState(0);
  const [classes, setClasses] = useState(0);
  const [staff, setStaff] = useState(0);
  const [feesDue, setFeesDue] = useState(0);
  const [feesPaid, setFeesPaid] = useState(0);
  const [trend, setTrend] = useState<{ label: string; amount: number }[]>([]);
  const [health, setHealth] = useState({ paid: 0, due: 0, present: 0, absent: 0, late: 0 });
  const [announcements, setAnnouncements] = useState<Record<string, unknown>[]>([]);
  const [staffRows, setStaffRows] = useState<Record<string, unknown>[]>([]);
  const [enrolRequests, setEnrolRequests] = useState<
    {
      id: number;
      requester_name: string;
      requester_email: string;
      requester_mobile: string;
      preferred_contact: string;
      status: string;
    }[]
  >([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [ov, an, st, er] = await Promise.all([
      fetch(`${API_BASE}/modules/ops/overview`, { headers: headers() }),
      fetch(`${API_BASE}/modules/announcements`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/school/staff`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/school/enrol-requests?status=new`, { headers: headers() }),
    ]);
    if (ov.ok) {
      const data = (await ov.json()) as Record<string, unknown>;
      setOrgName(data.org_name ? String(data.org_name) : null);
      setCurrency(String(data.currency || "GBP").toUpperCase());
      setStudents(Number(data.students || 0));
      setClasses(Number(data.classes || 0));
      setStaff(Number(data.staff || 0));
      setFeesDue(Number(data.fees_due || 0));
      setFeesPaid(Number(data.fees_paid || 0));
      const t = Array.isArray(data.trend_7d) ? (data.trend_7d as { label: string; amount: number }[]) : [];
      setTrend(t.map((d) => ({ label: d.label, amount: Number(d.amount || 0) })));
      const h = (data.health as Record<string, number> | undefined) || {};
      setHealth({
        paid: Number(h.paid || 0),
        due: Number(h.due || 0),
        present: Number(h.present || 0),
        absent: Number(h.absent || 0),
        late: Number(h.late || 0),
      });
    }
    if (an.ok) setAnnouncements((((await an.json()) as Record<string, unknown>[]) || []).slice(0, 6));
    if (st.ok) setStaffRows((((await st.json()) as Record<string, unknown>[]) || []).slice(0, 6));
    if (er.ok) {
      setEnrolRequests((((await er.json()) as typeof enrolRequests) || []).slice(0, 8));
    } else {
      setEnrolRequests([]);
    }
    setLoading(false);
  };

  const markEnrolDone = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/ops/school/enrol-requests/${id}/done`, {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) throw new Error(`Failed (${res.status})`);
      toast.success("Marked done");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    }
  };

  useEffect(() => {
    void load().catch((e) => {
      setLoading(false);
      toast.error(e instanceof Error ? e.message : "Load failed");
    });
  }, []);

  const glance: KpiItem[] = [
    {
      key: "students",
      label: "Students · active",
      value: loading ? "…" : String(students),
      hint: "Enrolled profiles",
      icon: Users,
      tone: "emerald",
    },
    {
      key: "classes",
      label: "Classes · live",
      value: loading ? "…" : String(classes),
      hint: "Class groups",
      icon: BookOpen,
      tone: "blue",
    },
    {
      key: "fees-due",
      label: "Fees due",
      value: loading ? "…" : `${currency} ${feesDue.toFixed(2)}`,
      hint: "Due & overdue invoices",
      icon: CircleAlert,
      tone: "amber",
    },
    {
      key: "fees-paid",
      label: "Fees paid",
      value: loading ? "…" : `${currency} ${feesPaid.toFixed(2)}`,
      hint: "Collected invoices",
      icon: PoundSterling,
      tone: "gold",
    },
    {
      key: "staff",
      label: "Staff · team",
      value: loading ? "…" : String(staff),
      hint: "School memberships",
      icon: UserCog,
      tone: "teal",
    },
    {
      key: "enquiries",
      label: "New enquiries",
      value: loading ? "…" : String(enrolRequests.length),
      hint: "Awaiting follow-up",
      icon: Inbox,
      tone: enrolRequests.length ? "rose" : "slate",
    },
  ];

  const feeSlices = useMemo(
    () =>
      [
        { key: "paid", name: "Paid", value: health.paid, color: "var(--color-paid)" },
        { key: "due", name: "Due", value: health.due, color: "var(--color-due)" },
      ].filter((x) => x.value > 0),
    [health],
  );
  const feeTotal = health.paid + health.due;

  const attendanceSlices = useMemo(
    () =>
      [
        { key: "present", name: "Present", value: health.present, color: "var(--color-present)" },
        { key: "absent", name: "Absent", value: health.absent, color: "var(--color-absent)" },
        { key: "late", name: "Late", value: health.late, color: "var(--color-late)" },
      ].filter((x) => x.value > 0),
    [health],
  );
  const attendanceTotal = health.present + health.absent + health.late;

  const chartTrend =
    trend.length > 0
      ? trend
      : ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"].map((label) => ({ label, amount: 0 }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-500">
        <div>
          <h1 className="text-3xl font-bold">School home</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {orgName ? `${orgName} · ` : ""}Today at a glance
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {enrolRequests.length ? (
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-primary" />
              <div className="font-semibold">New enquiries · {enrolRequests.length}</div>
            </div>
            <Link
              to="/dashboard/$page"
              params={{ page: "enquiries" }}
              className="text-sm font-semibold text-primary hover:underline"
            >
              Open Enquiries
            </Link>
          </div>
          <div className="divide-y">
            {enrolRequests.slice(0, 3).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-medium">{r.requester_name}</div>
                  <div className="text-sm text-muted-foreground">
                    {r.requester_mobile} · {r.requester_email} · prefer {r.preferred_contact}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => void markEnrolDone(r.id)}>
                  Done
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <KpiGrid items={glance} columns="sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" loading={loading} />

      <div className="grid gap-4 lg:grid-cols-3 animate-in fade-in slide-in-from-bottom-3 duration-700">
        <div className="rounded-2xl border bg-card p-4 shadow-sm lg:col-span-2">
          <div className="mb-1 text-base font-semibold">Paid fees trend</div>
          <div className="mb-3 text-sm text-muted-foreground">Last 7 days · paid invoices</div>
          <ChartContainer config={trendConfig} className="aspect-[2.2/1] w-full">
            <AreaChart data={chartTrend} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="schoolFeeFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-amount)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--color-amount)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => `${Number(v).toFixed(0)}`} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Area
                type="monotone"
                dataKey="amount"
                stroke="var(--color-amount)"
                fill="url(#schoolFeeFill)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </AreaChart>
          </ChartContainer>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-1 text-base font-semibold">Fee health</div>
          <div className="mb-3 text-sm text-muted-foreground">Paid vs due invoices</div>
          <div className="flex items-center gap-4">
            <ChartContainer config={feeHealthConfig} className="aspect-square h-[150px] w-[150px] shrink-0">
              <PieChart>
                <Pie
                  data={feeSlices.length ? feeSlices : [{ key: "empty", name: "None", value: 1, color: "hsl(215 16% 90%)" }]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={46}
                  outerRadius={64}
                  strokeWidth={0}
                >
                  {(feeSlices.length ? feeSlices : [{ key: "empty", color: "hsl(215 16% 90%)" }]).map((slice) => (
                    <Cell key={String(slice.key)} fill={String(slice.color)} />
                  ))}
                </Pie>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              </PieChart>
            </ChartContainer>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="text-3xl font-semibold tabular-nums">{feeTotal}</div>
              <div className="space-y-1.5 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[hsl(152_45%_42%)]" /> Paid · {health.paid}
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[hsl(32_90%_55%)]" /> Due · {health.due}
                </div>
                <div className="pt-1 text-xs">
                  Collected {currency} {feesPaid.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 animate-in fade-in slide-in-from-bottom-3 duration-700" style={{ animationDelay: "80ms" }}>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-1 flex items-center gap-2 text-base font-semibold">
            <CheckCircle2 className="h-4 w-4 text-primary" /> Attendance health
          </div>
          <div className="mb-3 text-sm text-muted-foreground">Present · absent · late marks</div>
          <div className="flex items-center gap-4">
            <ChartContainer config={attendanceConfig} className="aspect-square h-[150px] w-[150px] shrink-0">
              <PieChart>
                <Pie
                  data={
                    attendanceSlices.length
                      ? attendanceSlices
                      : [{ key: "empty", name: "None", value: 1, color: "hsl(215 16% 90%)" }]
                  }
                  dataKey="value"
                  nameKey="name"
                  innerRadius={46}
                  outerRadius={64}
                  strokeWidth={0}
                >
                  {(attendanceSlices.length ? attendanceSlices : [{ key: "empty", color: "hsl(215 16% 90%)" }]).map(
                    (slice) => (
                      <Cell key={String(slice.key)} fill={String(slice.color)} />
                    ),
                  )}
                </Pie>
                <ChartTooltip content={<ChartTooltipContent hideLabel />} />
              </PieChart>
            </ChartContainer>
            <div className="space-y-1.5 text-sm text-muted-foreground">
              <div className="text-3xl font-semibold tabular-nums text-foreground">{attendanceTotal}</div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[hsl(152_45%_42%)]" /> Present · {health.present}
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[hsl(0_70%_60%)]" /> Absent · {health.absent}
              </div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[hsl(32_90%_55%)]" /> Late · {health.late}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <Megaphone className="h-4 w-4 text-primary" /> Announcements
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "announcements" }}>All</Link>
            </Button>
          </div>
          <div className="space-y-2">
            {announcements.map((a, i) => (
              <div
                key={String(a.id ?? i)}
                className="rounded-xl border bg-background px-3 py-2 text-sm animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="font-medium">{String(a.title || "Announcement")}</div>
                <div className="text-xs text-muted-foreground line-clamp-2">
                  {String(a.body || a.content || a.message || "")}
                </div>
              </div>
            ))}
            {!announcements.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No announcements yet.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 animate-in fade-in slide-in-from-bottom-3 duration-700" style={{ animationDelay: "120ms" }}>
        <div className="rounded-2xl border bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold">
              <UserCog className="h-4 w-4 text-primary" /> Staff
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/$page" params={{ page: "staff" }}>Manage</Link>
            </Button>
          </div>
          <div className="space-y-2">
            {staffRows.map((s, i) => (
              <div key={String(s.id ?? s.email ?? i)} className="flex justify-between gap-2 rounded-xl border bg-background px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">{String(s.full_name || s.name || s.email || "Staff")}</div>
                  <div className="truncate text-xs text-muted-foreground">{String(s.email || "")}</div>
                </div>
                <span className="shrink-0 text-xs font-semibold capitalize">{String(s.role || "")}</span>
              </div>
            ))}
            {!staffRows.length && (
              <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                No staff listed yet.
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-3 content-start sm:grid-cols-2">
          {[
            { page: "students", title: "Students", sub: "Open profiles & classes", icon: Users },
            { page: "classes", title: "Classes", sub: "Groups & schedules", icon: BookOpen },
            { page: "attendance", title: "Attendance", sub: "Take & review marks", icon: CheckCircle2 },
            { page: "finance", title: "Finance", sub: "Invoices & payments", icon: PoundSterling },
          ].map((item, i) => (
            <Link
              key={item.page}
              to="/dashboard/$page"
              params={{ page: item.page }}
              className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary animate-in fade-in slide-in-from-bottom-2 fill-mode-both"
              style={{ animationDelay: `${150 + i * 60}ms` }}
            >
              <item.icon className="h-5 w-5 text-primary" />
              <div>
                <div className="font-semibold">{item.title}</div>
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  {item.sub} <ArrowRight className="h-3 w-3" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
