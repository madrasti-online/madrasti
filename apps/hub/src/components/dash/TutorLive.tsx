import { useEffect, useMemo, useState } from "react";
import { Clock, Eye, EyeOff, Radio, RefreshCw, Save, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { tx, useLang } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";

const CLASSROOM_URL = (import.meta.env["VITE_CLASSROOM_URL"] as string | undefined) ?? "http://127.0.0.1:3000";
/** Allow opening the room this many ms before scheduled_start */
const JOIN_EARLY_MS = 15 * 60_000;

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

type Offering = { id: number; title: string; status?: string };
type SessionRow = {
  id: number;
  session_id?: number;
  class_id?: number | null;
  offering_id?: number | null;
  title: string;
  room_name?: string;
  status: string;
  scheduled_start?: string | null;
  classroom_url?: string | null;
};

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00:00";
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TutorLive() {
  useLang();
  const [title, setTitle] = useState(() => tx("Live class", "حصة مباشرة"));
  const [offeringId, setOfferingId] = useState("");
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [live, setLive] = useState<SessionRow[]>([]);
  const [scheduled, setScheduled] = useState<SessionRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [endOpen, setEndOpen] = useState<SessionRow | null>(null);
  const [endReason, setEndReason] = useState("");
  const [endBusy, setEndBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState<SessionRow | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyRows, setHistoryRows] = useState<{ name: string; status: string }[]>([]);
  const [historyMeta, setHistoryMeta] = useState<string>("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const [profileRes, ofRes, calRes] = await Promise.all([
        fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers: headers() }),
        fetch(`${API_BASE}/modules/ops/tutor/offerings`, { headers: headers() }),
        fetch(`${API_BASE}/modules/classroom/tutor/calendar?weeks=4`, { headers: headers() }),
      ]);
      if (profileRes.ok) {
        const data = (await profileRes.json()) as { classroom_password?: string };
        setPassword(String(data.classroom_password || ""));
      }
      if (ofRes.ok) {
        const list = ((await ofRes.json()) as Offering[]) || [];
        setOfferings(list.filter((o) => o.status !== "Archived"));
      }
      if (calRes.ok) {
        const agenda = (await calRes.json()) as { live?: SessionRow[]; scheduled?: SessionRow[] };
        setLive(agenda.live || []);
        setScheduled(agenda.scheduled || []);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const nextUp = useMemo(() => {
    const upcoming = [...scheduled]
      .filter((s) => s.scheduled_start)
      .sort((a, b) => new Date(String(a.scheduled_start)).getTime() - new Date(String(b.scheduled_start)).getTime());
    return upcoming[0] || null;
  }, [scheduled]);

  const nextStartMs = nextUp?.scheduled_start ? new Date(nextUp.scheduled_start).getTime() : null;
  const nextLeft = nextStartMs != null ? nextStartMs - now : null;
  const nextJoinReady = nextLeft != null && nextLeft <= JOIN_EARLY_MS;

  const savePassword = async () => {
    const next = password.trim();
    if (next.length < 4) {
      toast.error(tx("Password must be at least 4 characters", "يجب ألا تقل كلمة المرور عن 4 أحرف"));
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ classroom_password: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          typeof data.detail === "string" ? data.detail : data.detail?.message || tx("Save failed", "تعذّر الحفظ");
        throw new Error(detail);
      }
      if (data.classroom_password) setPassword(String(data.classroom_password));
      toast.success(tx("Classroom password saved", "تم حفظ كلمة مرور الفصل"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Save failed", "تعذّر الحفظ"));
    } finally {
      setSavingPw(false);
    }
  };

  const forceEnd = async () => {
    if (!endOpen) return;
    setEndBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${endOpen.session_id || endOpen.id}/end`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          emergency: true,
          reason: endReason.trim() || "Class ended early — emergency.",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("End failed", "تعذّر الإنهاء")} (${res.status})`;
        throw new Error(detail);
      }
      toast.success(`${tx("Session ended · notified", "انتهت الحصة · تم إخطار")} ${String(data.notified ?? 0)} ${tx("parent(s)", "من أولياء الأمور")}`);
      setEndOpen(null);
      setEndReason("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("End failed", "تعذّر الإنهاء"));
    } finally {
      setEndBusy(false);
    }
  };

  const loadAttendanceHistory = async (row: SessionRow) => {
    const sid = row.session_id || row.id;
    setHistoryOpen(row);
    setHistoryBusy(true);
    setHistoryRows([]);
    setHistoryMeta("");
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sid}/attendance-history`, {
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("Load failed", "تعذّر التحميل")} (${res.status})`;
        throw new Error(detail);
      }
      setHistoryRows((data.attendees || []) as { name: string; status: string }[]);
      setHistoryMeta(
        data.attendance_known
          ? tx("Attendance confirmed from room connections", "الحضور مؤكد من اتصالات الغرفة")
          : tx("Partial — some statuses may still be unknown", "جزئي — بعض الحالات قد تكون غير معروفة بعد"),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
      setHistoryOpen(null);
    } finally {
      setHistoryBusy(false);
    }
  };

  const openSession = async (sessionId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ role: "teacher" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail =
          typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("Join failed", "تعذّر الانضمام")} (${res.status})`;
        throw new Error(detail);
      }
      const url = data.classroom_url as string | undefined;
      if (!url) throw new Error(tx("No classroom URL", "لا يوجد رابط للفصل"));
      window.open(url, "_blank");
      toast.success(tx("Opening classroom…", "جارٍ فتح الفصل…"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام"));
    }
  };

  const start = async (forcedOfferingId?: number) => {
    setBusy(true);
    try {
      const token = getAccessToken();
      if (!token) throw new Error(tx("Sign in as a tutor first", "سجّل الدخول كمدرّس أولًا"));
      const oid = forcedOfferingId || (offeringId ? Number(offeringId) : undefined);
      const body: Record<string, unknown> = { title: title.trim() || "Live class" };
      if (oid) body.offering_id = oid;
      const res = await fetch(`${API_BASE}/modules/classroom/tutor/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail =
          typeof data.detail === "string"
            ? data.detail
            : data.detail?.message || `${tx("Start failed", "تعذّر البدء")} (${res.status})`;
        throw new Error(detail);
      }
      const url =
        (data.classroom_url as string) ||
        `${CLASSROOM_URL}/room/${encodeURIComponent(data.room_name)}`;
      window.open(url, "_blank");
      toast.success(
        `${tx("Live", "مباشر")} · ${tx("Class", "الحصة")} #${data.class_id || data.offering_id || oid || "—"} · ${tx("Session", "الجلسة")} #${data.session_id || data.id}`,
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Start failed", "تعذّر البدء"));
    } finally {
      setBusy(false);
    }
  };

  const sessionCountdown = (s: SessionRow) => {
    if (s.status === "live") return { label: tx("Live now", "مباشر الآن"), left: 0, ready: true };
    if (!s.scheduled_start) return { label: "—", left: null as number | null, ready: false };
    const startAt = new Date(s.scheduled_start).getTime();
    const left = startAt - now;
    return {
      label: left <= 0 ? tx("Starting", "تبدأ الآن") : formatCountdown(left),
      left,
      ready: left <= JOIN_EARLY_MS,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Live classroom", "الفصل المباشر")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("Join when the clock hits zero — or Go live to open the room for your class.", "انضم عندما يصل العدّاد إلى الصفر — أو اضغط «ابدأ البث» لفتح الغرفة لصفّك.")}
          </p>
          <p className="mt-2 text-sm">
            <Link to="/dashboard/$page" params={{ page: "reportSafety" }} className="font-semibold text-primary hover:underline">
              {tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}
            </Link>
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" title={tx("Settings", "الإعدادات")} aria-label={tx("Settings", "الإعدادات")} onClick={() => setSettingsOpen(true)}>
            <Settings className="h-4 w-4" />
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
          </Button>
          <GuideButton onClick={() => setGuideOpen(true)} />
        </div>
      </div>

      {/* Top clock — next class */}
      <div className="rounded-2xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Clock className="h-4 w-4" />
              {live.length ? tx("Live now", "مباشر الآن") : tx("Next class — time left to join", "الحصة القادمة — الوقت المتبقي للانضمام")}
            </div>
            {live[0] ? (
              <>
                <div className="mt-1 truncate text-2xl font-bold">{live[0].title}</div>
                <div className="text-sm text-muted-foreground">
                  {tx("Class", "الحصة")} #{live[0].class_id || live[0].offering_id || "—"} · {tx("Session", "الجلسة")} #{live[0].session_id || live[0].id}
                </div>
              </>
            ) : nextUp ? (
              <>
                <div className="mt-1 truncate text-2xl font-bold">{nextUp.title}</div>
                <div className="text-sm text-muted-foreground">
                  {nextUp.scheduled_start ? new Date(nextUp.scheduled_start).toLocaleString() : "—"}
                  {" · "}{tx("Class", "الحصة")} #{nextUp.class_id || nextUp.offering_id || "—"}
                </div>
              </>
            ) : (
              <div className="mt-1 text-lg text-muted-foreground">{tx("No upcoming class — create one with days/times", "لا توجد حصة قادمة — أنشئ واحدة بأيام وأوقات")}</div>
            )}
          </div>
          <div className="text-end">
            <div
              className={`font-mono text-4xl font-bold tabular-nums tracking-tight ${
                live.length || nextJoinReady ? "text-emerald-600" : "text-foreground"
              }`}
            >
              {live.length ? tx("LIVE", "مباشر") : nextLeft != null ? formatCountdown(Math.max(0, nextLeft)) : "--:--:--"}
            </div>
            <div className="mt-2 flex justify-end gap-2">
              {live[0] ? (
                <>
                  <Button onClick={() => void openSession(live[0].session_id || live[0].id)}>
                    <Radio className="h-4 w-4" /> {tx("Open classroom", "افتح الفصل")}
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setEndOpen(live[0]);
                      setEndReason("");
                    }}
                  >
                    {tx("Force end", "إنهاء فوري")}
                  </Button>
                </>
              ) : nextUp && nextJoinReady ? (
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (nextUp.offering_id || nextUp.class_id) void start(Number(nextUp.offering_id || nextUp.class_id));
                    else void openSession(nextUp.session_id || nextUp.id);
                  }}
                >
                  <Radio className="h-4 w-4" /> {tx("Join / Go live", "انضم / ابدأ البث")}
                </Button>
              ) : nextUp?.offering_id || nextUp?.class_id ? (
                <Button variant="outline" disabled={busy} onClick={() => void start(Number(nextUp!.offering_id || nextUp!.class_id))}>
                  {tx("Go live early", "ابدأ البث مبكرًا")}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-lg space-y-3 rounded-2xl border bg-card p-4">
        <label className="block text-sm font-semibold">
          {tx("Class to join", "الحصة المراد الانضمام إليها")}
          <select
            className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
            value={offeringId}
            onChange={(e) => {
              setOfferingId(e.target.value);
              const found = offerings.find((o) => String(o.id) === e.target.value);
              if (found) setTitle(found.title);
            }}
          >
            <option value="">{tx("One-off (no class roster)", "حصة لمرة واحدة (بدون قائمة طلاب)")}</option>
            {offerings.map((o) => (
              <option key={o.id} value={o.id}>
                #{o.id} · {o.title}
              </option>
            ))}
          </select>
        </label>
        <input
          className="w-full rounded-md border px-3 py-2 text-sm"
          placeholder={tx("Session title", "عنوان الحصة")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button disabled={busy} onClick={() => void start()}>
          <Radio className="h-4 w-4" /> {tx("Go live — open classroom", "ابدأ البث — افتح الفصل")}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">{tx("Live classrooms", "الفصول المباشرة")}</h2>
          <div className="mt-3 space-y-2">
            {live.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700">{tx("LIVE", "مباشر")}</span>
                    <span className="truncate font-medium">{s.title}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {tx("Class", "الحصة")} #{s.class_id || s.offering_id || "—"} · {tx("Session", "الجلسة")} #{s.session_id || s.id} · {tx("Room", "الغرفة")} {s.room_name || "—"}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="outline" onClick={() => void loadAttendanceHistory(s)}>
                    {tx("Attendance", "الحضور")}
                  </Button>
                  <Button size="sm" onClick={() => void openSession(s.session_id || s.id)}>
                    {tx("Open", "فتح")}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setEndOpen(s);
                      setEndReason("");
                    }}
                  >
                    {tx("Force end", "إنهاء فوري")}
                  </Button>
                </div>
              </div>
            ))}
            {!live.length ? <p className="text-sm text-muted-foreground">{tx("No live sessions", "لا توجد حصص مباشرة")}</p> : null}
          </div>
        </section>
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">{tx("Scheduled — countdown", "المجدولة — العدّاد التنازلي")}</h2>
          <div className="mt-3 space-y-2">
            {scheduled.map((s) => {
              const cd = sessionCountdown(s);
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className={`font-mono text-sm font-bold tabular-nums ${cd.ready ? "text-emerald-600" : ""}`}>
                        {cd.label}
                      </span>
                      <span className="truncate font-medium">{s.title}</span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {s.scheduled_start ? new Date(s.scheduled_start).toLocaleString() : "—"}
                      {" · "}{tx("Class", "الحصة")} #{s.class_id || s.offering_id || "—"} · {tx("Session", "الجلسة")} #{s.session_id || s.id}
                    </div>
                  </div>
                  {s.offering_id || s.class_id ? (
                    <Button
                      size="sm"
                      variant={cd.ready ? "default" : "outline"}
                      disabled={busy}
                      onClick={() => void start(Number(s.offering_id || s.class_id))}
                    >
                      {cd.ready ? tx("Join", "انضم") : tx("Go live", "ابدأ البث")}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => void openSession(s.session_id || s.id)}>
                      {tx("Open", "فتح")}
                    </Button>
                  )}
                </div>
              );
            })}
            {!scheduled.length ? <p className="text-sm text-muted-foreground">{tx("No scheduled sessions", "لا توجد حصص مجدولة")}</p> : null}
          </div>
        </section>
      </div>

      <Sheet open={!!historyOpen} onOpenChange={(o) => !o && setHistoryOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Attendance history", "سجل الحضور")}</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            {historyOpen?.title}
            {historyMeta ? ` · ${historyMeta}` : ""}
          </p>
          {historyBusy ? <p className="text-sm text-muted-foreground">{tx("Loading…", "جارٍ التحميل…")}</p> : null}
          <ul className="space-y-2 text-sm">
            {historyRows.map((a) => (
              <li key={`${a.name}-${a.status}`} className="flex justify-between gap-3 rounded-xl border px-3 py-2">
                <span className="font-medium">{a.name}</span>
                <span className="text-muted-foreground">{a.status}</span>
              </li>
            ))}
            {!historyBusy && !historyRows.length ? (
              <li className="text-muted-foreground">{tx("No attendees recorded yet", "لا يوجد حضور مسجّل بعد")}</li>
            ) : null}
          </ul>
        </SheetContent>
      </Sheet>

      <Sheet open={!!endOpen} onOpenChange={(o) => !o && setEndOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Force end live class", "إنهاء الحصة المباشرة فورًا")}</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            {tx("Ends", "ينهي")} <strong>{endOpen?.title}</strong> {tx("now and notifies confirmed parents in this class only.", "الآن ويُخطر أولياء الأمور المؤكدين في هذه الحصة فقط.")}
          </p>
          <label className="text-sm font-semibold">
            {tx("Emergency reason", "سبب الطوارئ")}
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              rows={3}
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder={tx("e.g. Connection issues — class will be rescheduled", "مثال: مشكلة في الاتصال — ستُعاد جدولة الحصة")}
            />
          </label>
          <Button variant="destructive" disabled={endBusy} onClick={() => void forceEnd()}>
            {tx("Force end & notify", "إنهاء فوري وإخطار")}
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>{tx("Classroom settings", "إعدادات الفصل")}</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            {tx("Classes password", "كلمة مرور الحصص")}
            <div className="relative mt-1">
              <input
                className="w-full rounded-md border px-3 py-2 pe-10 font-mono font-normal text-sm"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={loading ? tx("Loading…", "جارٍ التحميل…") : tx("Your teacher code", "رمز المعلم")}
                autoComplete="off"
              />
              <button
                type="button"
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? tx("Hide password", "إخفاء كلمة المرور") : tx("Show password", "إظهار كلمة المرور")}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          <p className="text-xs text-muted-foreground">{tx("Teacher code for the lobby (min 4 characters). Students do not need this.", "رمز المعلم لقاعة الانتظار (4 أحرف على الأقل). لا يحتاجه الطلاب.")}</p>
          <Button disabled={savingPw || loading} onClick={() => void savePassword()}>
            <Save className="h-4 w-4" /> {tx("Save password", "حفظ كلمة المرور")}
          </Button>
        </SheetContent>
      </Sheet>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title={tx("Live classroom", "الفصل المباشر")}
        description={tx("Clock and join", "العدّاد والانضمام")}
      >
        <p>
          {tx("The big clock shows time left until your next class. Within 15 minutes you can", "يعرض العدّاد الكبير الوقت المتبقي للحصة القادمة. خلال 15 دقيقة يمكنك")}{" "}
          <strong className="text-foreground">{tx("Join", "الانضمام")}</strong>{tx("; otherwise use", "؛ وإلا استخدم")}{" "}
          <strong className="text-foreground">{tx("Go live", "ابدأ البث")}</strong> {tx("to open the room early.", "لفتح الغرفة مبكرًا.")}
        </p>
        <p>
          <strong className="text-foreground">{tx("Settings", "الإعدادات")}</strong> {tx("(gear) holds your classroom password.", "(الترس) يحتوي على كلمة مرور الفصل.")}
        </p>
        <p>{tx("Pick a class under Class to join, then Go live to open the classroom and notify confirmed parents.", "اختر الحصة من «الحصة المراد الانضمام إليها» ثم ابدأ البث لفتح الفصل وإخطار أولياء الأمور المؤكدين.")}</p>
      </GuideDrawer>
    </div>
  );
}
