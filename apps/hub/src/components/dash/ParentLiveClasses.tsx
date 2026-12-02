import { useEffect, useState } from "react";
import { Radio, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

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
  starts_at?: string | null;
  format?: string;
  status: string;
  online_url?: string | null;
  note?: string | null;
};

export function ParentLiveClasses() {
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
    if (!res.ok) throw new Error(`Sessions failed (${res.status}) — sign in as parent`);
    setRows((await res.json()) as LiveSession[]);
    if (meetRes.ok) setMeetings(((await meetRes.json()) as Meeting[]) || []);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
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
      if (!res.ok) throw new Error((data as { detail?: string }).detail || "Update failed");
      toast.success(status === "Confirmed" ? "Meeting confirmed — join link sent" : "Meeting declined");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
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
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : data.detail?.message || `Join failed (${res.status})`);
      if (data.classroom_url) {
        window.open(data.classroom_url as string, "_blank");
        toast.success("Opening classroom…");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Join failed");
    }
  };

  const live = rows.filter((r) => r.status === "live");
  const scheduled = rows.filter((r) => r.status === "scheduled");
  const pendingMeetings = meetings.filter((m) => m.status === "Pending");
  const confirmedMeetings = meetings.filter((m) => m.status === "Confirmed");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Live classes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Assessment meetings, scheduled and live sessions.</p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {(pendingMeetings.length > 0 || confirmedMeetings.length > 0) && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Assessment / meetings</h2>
          <div className="space-y-2 rounded-2xl border bg-card p-3">
            {pendingMeetings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{m.child_name || "Meeting"} · Pending confirm</div>
                  <div className="text-xs text-muted-foreground">
                    {m.starts_at ? new Date(m.starts_at).toLocaleString() : "—"} · {m.format || ""}
                    {m.note ? ` · ${m.note}` : ""}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busyId === m.id} onClick={() => void decideMeeting(m.id, "Confirmed")}>
                    Confirm
                  </Button>
                  <Button size="sm" variant="outline" disabled={busyId === m.id} onClick={() => void decideMeeting(m.id, "Declined")}>
                    Decline
                  </Button>
                </div>
              </div>
            ))}
            {confirmedMeetings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">{m.child_name || "Meeting"} · Confirmed</div>
                  <div className="text-xs text-muted-foreground">
                    {m.starts_at ? new Date(m.starts_at).toLocaleString() : "—"} · {m.format || ""}
                  </div>
                </div>
                {m.online_url ? (
                  <Button size="sm" onClick={() => window.open(m.online_url!, "_blank")}>
                    Join
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Live now</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">IDs</th>
                <th className="px-3 py-2">Host</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {live.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    Class #{r.class_id || r.offering_id || "—"} · Session #{r.session_id || r.id}
                    <div>Room {r.room_name}</div>
                  </td>
                  <td className="px-3 py-2">{r.host_name || r.school_name || "—"}</td>
                  <td className="px-3 py-2">{r.status}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" onClick={() => void join(r.id)}>
                      <Radio className="h-4 w-4" /> Join
                    </Button>
                  </td>
                </tr>
              ))}
              {!live.length ? (
                <tr>
                  <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">No live classes right now</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Scheduled</h2>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Class</th>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">IDs</th>
                <th className="px-3 py-2">Host</th>
              </tr>
            </thead>
            <tbody>
              {scheduled.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-medium">{r.title}</td>
                  <td className="px-3 py-2">{r.scheduled_start ? new Date(r.scheduled_start).toLocaleString() : "—"}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    Class #{r.class_id || r.offering_id || "—"} · Session #{r.session_id || r.id}
                  </td>
                  <td className="px-3 py-2">{r.host_name || r.school_name || "—"}</td>
                </tr>
              ))}
              {!scheduled.length ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No scheduled sessions</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
