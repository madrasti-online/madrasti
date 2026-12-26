import { useEffect, useState } from "react";
import { Radio, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";

type LiveSession = {
  id: number;
  session_id?: number;
  class_id?: number | null;
  offering_id?: number | null;
  title: string;
  room_name: string;
  school_name?: string | null;
  host_name?: string | null;
  status: string;
  scheduled_start?: string | null;
};

type Meeting = {
  id: number;
  child_name?: string | null;
  parent_email?: string;
  teacher_name?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  timezone?: string | null;
  format?: string;
  status: string;
  online_url?: string | null;
  note?: string | null;
  can_join?: boolean;
};

const STATUS_AR: Record<string, string> = { live: "مباشرة", scheduled: "مجدولة", ended: "انتهت", Pending: "بانتظار التأكيد", Confirmed: "مؤكد" };
const isAssessment = (m: Meeting) => (m.note || "").trim().toLowerCase().startsWith("assessment");
/** API status keys shown in the current UI language. */
const statusLabel = (s: string) => tx(s, STATUS_AR[s] ?? s);

export function ParentLiveClasses() {
  useLang();
  const [rows, setRows] = useState<LiveSession[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const load = async () => {
    const [res, meetRes] = await Promise.all([
      fetch(`${API_BASE}/modules/classroom/sessions/live`, { headers: headers() }),
      fetch(`${API_BASE}/modules/ops/parent/meetings`, { headers: headers() }),
    ]);
    if (!res.ok) throw new Error(`${tx("Sessions failed", "تعذّر تحميل الحصص")} (${res.status}) — ${tx("sign in again", "سجّل الدخول مجددًا")}`);
    setRows((await res.json()) as LiveSession[]);
    if (meetRes.ok) setMeetings(((await meetRes.json()) as Meeting[]) || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل")));
  }, []);

  const decideMeeting = async (id: number, status: "Confirmed" | "Declined") => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/parent/meetings/${id}`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { detail?: string }).detail || tx("Update failed", "تعذّر التحديث"));
      toast.success(status === "Confirmed" ? tx("Meeting confirmed — join link sent", "تم تأكيد الموعد — أُرسل رابط الانضمام") : tx("Meeting declined", "تم رفض الموعد"));
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Update failed", "تعذّر التحديث"));
    } finally {
      setBusyId(null);
    }
  };

  const joinAssessment = async (meetingId: number) => {
    setBusyId(meetingId);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/meetings/${meetingId}/join`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Join failed", "تعذّر الانضمام"));
      if (data.classroom_url) window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام"));
    } finally {
      setBusyId(null);
    }
  };

  const join = async (sessionId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ role: "student" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("Join failed", "تعذّر الانضمام")} (${res.status})`);
      if (data.classroom_url) {
        window.open(data.classroom_url as string, "_blank");
        toast.success(tx("Opening classroom…", "جارٍ فتح الفصل…"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام"));
    }
  };

  const live = rows.filter((r) => r.status === "live");
  const scheduled = rows.filter((r) => r.status === "scheduled");
  const pendingMeetings = meetings.filter((m) => m.status === "Pending" && !isAssessment(m));
  const assessmentMeetings = meetings.filter((m) => isAssessment(m) && m.status !== "Declined" && m.status !== "Cancelled");
  const confirmedMeetings = meetings.filter((m) => m.status === "Confirmed" && !isAssessment(m));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Live classes", "الحصص المباشرة")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{tx("Assessment meetings, scheduled and live sessions.", "مواعيد التقييم والحصص المجدولة والمباشرة.")}</p>
          <p className="mt-2 text-sm">
            <Link to="/dashboard/$page" params={{ page: "reportSafety" }} className="font-semibold text-primary hover:underline">
              {tx("Report a safety concern", "الإبلاغ عن مخاوف تتعلق بالسلامة")}
            </Link>
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> {tx("Refresh", "تحديث")}
        </Button>
      </div>

      {assessmentMeetings.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{tx("Assessment", "التقييم")}</h2>
          <div className="space-y-2 rounded-2xl border bg-card p-3">
            {assessmentMeetings.map((m) => {
              const when = m.starts_at ? new Date(m.starts_at) : null;
              return (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium">{tx("Assessment", "التقييم")}</div>
                  <div>{tx("Student", "الطالب")}: {m.child_name || "—"}</div>
                  <div>{tx("Tutor", "المعلم")}: {m.teacher_name || "—"}</div>
                  <div>{tx("Date", "التاريخ")}: {when ? when.toLocaleDateString() : "—"}</div>
                  <div>{tx("Time", "الوقت")}: {when ? when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}{m.timezone ? ` · ${m.timezone}` : ""}</div>
                  <div>{tx("Why", "السبب")}: {m.note || tx("Assessment before the tutor approves the class", "تقييم قبل موافقة المعلم على الصف")}</div>
                </div>
                {m.can_join ? (
                  <Button size="sm" disabled={busyId === m.id} onClick={() => void joinAssessment(m.id)}>
                    {tx("Join video call", "انضم لمكالمة الفيديو")}
                  </Button>
                ) : null}
              </div>
              );
            })}
          </div>
        </section>
      )}

      {(pendingMeetings.length > 0 || confirmedMeetings.length > 0) && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{tx("Meetings", "المواعيد")}</h2>
          <div className="space-y-2 rounded-2xl border bg-card p-3">
            {pendingMeetings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{m.child_name || tx("Meeting", "موعد")} · {tx("Pending confirm", "بانتظار التأكيد")}</div>
                  <div className="text-xs text-muted-foreground">
                    {m.starts_at ? new Date(m.starts_at).toLocaleString() : "—"} · {m.format || ""}
                    {m.note ? ` · ${m.note}` : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busyId === m.id} onClick={() => void decideMeeting(m.id, "Confirmed")}>
                    {tx("Confirm", "تأكيد")}
                  </Button>
                  <Button size="sm" variant="outline" disabled={busyId === m.id} onClick={() => void decideMeeting(m.id, "Declined")}>
                    {tx("Decline", "رفض")}
                  </Button>
                </div>
              </div>
            ))}
            {confirmedMeetings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{m.child_name || tx("Meeting", "موعد")} · {tx("Confirmed", "مؤكد")}</div>
                  <div className="text-xs text-muted-foreground">
                    {m.starts_at ? new Date(m.starts_at).toLocaleString() : "—"} · {m.format || ""}
                  </div>
                </div>
                {m.online_url ? (
                  <Button size="sm" onClick={() => window.open(m.online_url!, "_blank")}>
                    {tx("Join", "انضم")}
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{tx("Live now", "مباشر الآن")}</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">{tx("Class", "الحصة")}</th>
                <th className="px-3 py-2">{tx("Details", "التفاصيل")}</th>
                <th className="px-3 py-2">{tx("Host", "المضيف")}</th>
                <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {live.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {tx("Class", "الحصة")} #{r.class_id || r.offering_id || "—"} · {tx("Session", "الجلسة")} #{r.session_id || r.id}
                    <div>{tx("Room", "الغرفة")} {r.room_name}</div>
                  </td>
                  <td className="px-3 py-2">{r.host_name || r.school_name || "—"}</td>
                  <td className="px-3 py-2">{statusLabel(r.status)}</td>
                  <td className="px-3 py-2 text-end">
                    <Button size="sm" onClick={() => void join(r.id)}>
                      <Radio className="h-4 w-4" /> {tx("Join", "انضم")}
                    </Button>
                  </td>
                </tr>
              ))}
              {!live.length ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">{tx("No live classes right now", "لا توجد حصص مباشرة الآن")}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{tx("Scheduled", "المجدولة")}</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">{tx("Class", "الحصة")}</th>
                <th className="px-3 py-2">{tx("When", "الموعد")}</th>
                <th className="px-3 py-2">{tx("Details", "التفاصيل")}</th>
                <th className="px-3 py-2">{tx("Host", "المضيف")}</th>
              </tr>
            </thead>
            <tbody>
              {scheduled.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2">{r.scheduled_start ? new Date(r.scheduled_start).toLocaleString() : "—"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {tx("Class", "الحصة")} #{r.class_id || r.offering_id || "—"} · {tx("Session", "الجلسة")} #{r.session_id || r.id}
                  </td>
                  <td className="px-3 py-2">{r.host_name || r.school_name || "—"}</td>
                </tr>
              ))}
              {!scheduled.length ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">{tx("No scheduled sessions", "لا توجد حصص مجدولة")}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
