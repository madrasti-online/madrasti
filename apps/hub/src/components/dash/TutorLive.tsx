import { useEffect, useMemo, useState } from "react";
import { Clock, Eye, EyeOff, Radio, RefreshCw, Save, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";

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
  const [title, setTitle] = useState("Live class");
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
      toast.error(e instanceof Error ? e.message : "Load failed");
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
      toast.error("Password must be at least 4 characters");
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
          typeof data.detail === "string" ? data.detail : data.detail?.message || "Save failed";
        throw new Error(detail);
      }
      if (data.classroom_password) setPassword(String(data.classroom_password));
      toast.success("Classroom password saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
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
          typeof data.detail === "string" ? data.detail : data.detail?.message || `End failed (${res.status})`;
        throw new Error(detail);
      }
      toast.success(`Session ended · notified ${String(data.notified ?? 0)} parent(s)`);
      setEndOpen(null);
      setEndReason("");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "End failed");
    } finally {
      setEndBusy(false);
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
          typeof data.detail === "string" ? data.detail : data.detail?.message || `Join failed (${res.status})`;
        throw new Error(detail);
      }
      const url = data.classroom_url as string | undefined;
      if (!url) throw new Error("No classroom URL");
      window.open(url, "_blank");
      toast.success("Opening classroom…");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Join failed");
    }
  };

  const start = async (forcedOfferingId?: number) => {
    setBusy(true);
    try {
      const token = getAccessToken();
      if (!token) throw new Error("Sign in as a tutor first");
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
            : data.detail?.message || `Start failed (${res.status})`;
        throw new Error(detail);
      }
      const url =
        (data.classroom_url as string) ||
        `${CLASSROOM_URL}/room/${encodeURIComponent(data.room_name)}`;
      window.open(url, "_blank");
      toast.success(
        `Live · Class #${data.class_id || data.offering_id || oid || "—"} · Session #${data.session_id || data.id}`,
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Start failed");
    } finally {
      setBusy(false);
    }
  };

  const sessionCountdown = (s: SessionRow) => {
    if (s.status === "live") return { label: "Live now", left: 0, ready: true };
    if (!s.scheduled_start) return { label: "—", left: null as number | null, ready: false };
    const startAt = new Date(s.scheduled_start).getTime();
    const left = startAt - now;
    return {
      label: left <= 0 ? "Starting" : formatCountdown(left),
      left,
      ready: left <= JOIN_EARLY_MS,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Live classroom</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Join when the clock hits zero — or Go live to open the room for your class.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" title="Settings" aria-label="Settings" onClick={() => setSettingsOpen(true)}>
            <Settings className="h-4 w-4" />
          </Button>
          <Button variant="outline" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Refresh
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
              {live.length ? "Live now" : "Next class — time left to join"}
            </div>
            {live[0] ? (
              <>
                <div className="mt-1 truncate text-2xl font-bold">{live[0].title}</div>
                <div className="text-sm text-muted-foreground">
                  Class #{live[0].class_id || live[0].offering_id || "—"} · Session #{live[0].session_id || live[0].id}
                </div>
              </>
            ) : nextUp ? (
              <>
                <div className="mt-1 truncate text-2xl font-bold">{nextUp.title}</div>
                <div className="text-sm text-muted-foreground">
                  {nextUp.scheduled_start ? new Date(nextUp.scheduled_start).toLocaleString() : "—"}
                  {" · "}Class #{nextUp.class_id || nextUp.offering_id || "—"}
                </div>
              </>
            ) : (
              <div className="mt-1 text-lg text-muted-foreground">No upcoming class — create one with days/times</div>
            )}
          </div>
          <div className="text-end">
            <div
              className={`font-mono text-4xl font-bold tabular-nums tracking-tight ${
                live.length || nextJoinReady ? "text-emerald-600" : "text-foreground"
              }`}
            >
              {live.length ? "LIVE" : nextLeft != null ? formatCountdown(Math.max(0, nextLeft)) : "--:--:--"}
            </div>
            <div className="mt-2 flex justify-end gap-2">
              {live[0] ? (
                <>
                  <Button onClick={() => void openSession(live[0].session_id || live[0].id)}>
                    <Radio className="h-4 w-4" /> Open classroom
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setEndOpen(live[0]);
                      setEndReason("");
                    }}
                  >
                    Force end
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
                  <Radio className="h-4 w-4" /> Join / Go live
                </Button>
              ) : nextUp?.offering_id || nextUp?.class_id ? (
                <Button variant="outline" disabled={busy} onClick={() => void start(Number(nextUp!.offering_id || nextUp!.class_id))}>
                  Go live early
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-lg space-y-3 rounded-2xl border bg-card p-4">
        <label className="block text-sm font-semibold">
          Class to join
          <select
            className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
            value={offeringId}
            onChange={(e) => {
              setOfferingId(e.target.value);
              const found = offerings.find((o) => String(o.id) === e.target.value);
              if (found) setTitle(found.title);
            }}
          >
            <option value="">One-off (no class roster)</option>
            {offerings.map((o) => (
              <option key={o.id} value={o.id}>
                #{o.id} · {o.title}
              </option>
            ))}
          </select>
        </label>
        <input
          className="w-full rounded-md border px-3 py-2 text-sm"
          placeholder="Session title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button disabled={busy} onClick={() => void start()}>
          <Radio className="h-4 w-4" /> Go live — open classroom
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Live classrooms</h2>
          <div className="mt-3 space-y-2">
            {live.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-emerald-700">LIVE</span>
                    <span className="truncate font-medium">{s.title}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Class #{s.class_id || s.offering_id || "—"} · Session #{s.session_id || s.id} · Room {s.room_name || "—"}
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" onClick={() => void openSession(s.session_id || s.id)}>
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setEndOpen(s);
                      setEndReason("");
                    }}
                  >
                    Force end
                  </Button>
                </div>
              </div>
            ))}
            {!live.length ? <p className="text-sm text-muted-foreground">No live sessions</p> : null}
          </div>
        </section>
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Scheduled — countdown</h2>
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
                      {" · "}Class #{s.class_id || s.offering_id || "—"} · Session #{s.session_id || s.id}
                    </div>
                  </div>
                  {s.offering_id || s.class_id ? (
                    <Button
                      size="sm"
                      variant={cd.ready ? "default" : "outline"}
                      disabled={busy}
                      onClick={() => void start(Number(s.offering_id || s.class_id))}
                    >
                      {cd.ready ? "Join" : "Go live"}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => void openSession(s.session_id || s.id)}>
                      Open
                    </Button>
                  )}
                </div>
              );
            })}
            {!scheduled.length ? <p className="text-sm text-muted-foreground">No scheduled sessions</p> : null}
          </div>
        </section>
      </div>

      <Sheet open={!!endOpen} onOpenChange={(o) => !o && setEndOpen(null)}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>Force end live class</SheetTitle>
          </SheetHeader>
          <p className="text-sm text-muted-foreground">
            Ends <strong>{endOpen?.title}</strong> now and notifies confirmed parents in this class only.
          </p>
          <label className="text-sm font-semibold">
            Emergency reason
            <textarea
              className="mt-1 w-full rounded-md border px-3 py-2 font-normal"
              rows={3}
              value={endReason}
              onChange={(e) => setEndReason(e.target.value)}
              placeholder="e.g. Connection issues — class will be rescheduled"
            />
          </label>
          <Button variant="destructive" disabled={endBusy} onClick={() => void forceEnd()}>
            Force end & notify
          </Button>
        </SheetContent>
      </Sheet>

      <Sheet open={settingsOpen} onOpenChange={setSettingsOpen}>
        <SheetContent className="flex w-full flex-col gap-3 overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="text-start">
            <SheetTitle>Classroom settings</SheetTitle>
          </SheetHeader>
          <label className="text-sm font-semibold">
            Classes password
            <div className="relative mt-1">
              <input
                className="w-full rounded-md border px-3 py-2 pe-10 font-mono font-normal text-sm"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={loading ? "Loading…" : "Your teacher code"}
                autoComplete="off"
              />
              <button
                type="button"
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </label>
          <p className="text-xs text-muted-foreground">Teacher code for the lobby (min 4 characters). Students do not need this.</p>
          <Button disabled={savingPw || loading} onClick={() => void savePassword()}>
            <Save className="h-4 w-4" /> Save password
          </Button>
        </SheetContent>
      </Sheet>

      <GuideDrawer
        open={guideOpen}
        onOpenChange={setGuideOpen}
        title="Live classroom"
        description="Clock and join"
      >
        <p>
          The big clock shows time left until your next class. Within 15 minutes you can{" "}
          <strong className="text-foreground">Join</strong>; otherwise use{" "}
          <strong className="text-foreground">Go live</strong> to open the room early.
        </p>
        <p>
          <strong className="text-foreground">Settings</strong> (gear) holds your classroom password.
        </p>
        <p>Pick a class under Class to join, then Go live to open the classroom and notify confirmed parents.</p>
      </GuideDrawer>
    </div>
  );
}
