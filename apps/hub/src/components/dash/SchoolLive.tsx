import { useEffect, useState } from "react";
import { Plus, Radio, RefreshCw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

type LiveSession = {
  id: number;
  title: string;
  room_name: string;
  host_name?: string | null;
  status: string;
  scheduled_start?: string | null;
  join_count?: number;
  classroom_url?: string | null;
  class_group_id?: number | null;
};

type ClassRow = { id: number; name: string };
type JoinRow = { id: number; display_name: string; role: string; joined_at?: string | null };

export function SchoolLive() {
  const [rows, setRows] = useState<LiveSession[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [joins, setJoins] = useState<JoinRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    title: "",
    class_group_id: "",
    start_now: true,
    delivery_mode: "online" as "online" | "in_school",
  });

  const headers = (): HeadersInit => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const t = getAccessToken();
    if (t) h.Authorization = `Bearer ${t}`;
    return h;
  };

  const loadJoins = async (sessionId: number) => {
    const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/joins`, { headers: headers() });
    if (!res.ok) return;
    setJoins((await res.json()) as JoinRow[]);
    setSelectedId(sessionId);
  };

  const load = async () => {
    const [sRes, cRes] = await Promise.all([
      fetch(`${API_BASE}/modules/classroom/sessions`, { headers: headers() }),
      fetch(`${API_BASE}/modules/academic/classes`, { headers: headers() }),
    ]);
    if (!sRes.ok) throw new Error(`Sessions failed (${sRes.status}) — sign in as school staff`);
    const list = (await sRes.json()) as LiveSession[];
    setRows(list);
    if (cRes.ok) setClasses((await cRes.json()) as ClassRow[]);
    const focus = selectedId && list.some((r) => r.id === selectedId) ? selectedId : list[0]?.id;
    if (focus) await loadJoins(focus);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, []);

  const create = async () => {
    if (!form.title.trim()) {
      toast.error("Title required");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          title: form.title.trim(),
          class_group_id: form.class_group_id ? Number(form.class_group_id) : null,
          start_now: form.start_now && form.delivery_mode === "online",
          delivery_mode: form.delivery_mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail = typeof data.detail === "string" ? data.detail : data.detail?.message || `Create failed (${res.status})`;
        throw new Error(detail);
      }
      toast.success(`Created ${data.title}`);
      const reopenOnline = form.start_now && form.delivery_mode === "online";
      setForm({ title: "", class_group_id: "", start_now: true, delivery_mode: "online" });
      await load();
      if (reopenOnline) await join(data.id, "teacher");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Create failed");
    } finally {
      setBusy(false);
    }
  };

  const join = async (sessionId: number, role: "teacher" | "student" = "teacher") => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/join`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) {
        const detail = typeof data.detail === "string" ? data.detail : data.detail?.message || `Join failed (${res.status})`;
        throw new Error(detail);
      }
      if (data.classroom_url) {
        window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
        toast.success("Opening classroom…");
      } else {
        toast.message("In-school class — no live room");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Join failed");
    }
  };

  const end = async (sessionId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/end`, {
        method: "POST",
        headers: headers(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `End failed (${res.status})`);
      toast.success(`Ended ${data.title}`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "End failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Live classes</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule or start a LiveKit session — opens the classroom app in a new tab.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      <div className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">New session</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input
            className="rounded-md border px-3 py-2 text-sm sm:col-span-2"
            placeholder="Title — e.g. Tajweed Intensive"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <select
            className="rounded-md border px-3 py-2 text-sm"
            value={form.class_group_id}
            onChange={(e) => setForm({ ...form, class_group_id: e.target.value })}
          >
            <option value="">No class link</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>Online (LiveKit)</span>
            <Switch
              checked={form.delivery_mode === "online"}
              onCheckedChange={(v) => setForm({ ...form, delivery_mode: v ? "online" : "in_school" })}
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>Start now and open classroom</span>
            <Switch
              checked={form.start_now}
              disabled={form.delivery_mode !== "online"}
              onCheckedChange={(v) => setForm({ ...form, start_now: v })}
            />
          </label>
        </div>
        <Button className="mt-3" disabled={busy} onClick={() => void create()}>
          <Plus className="h-4 w-4" /> Create session
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Session</th>
              <th className="px-3 py-2">Host</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Joins</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className={`border-b last:border-0 ${selectedId === r.id ? "bg-muted/30" : ""}`}
                onClick={() => void loadJoins(r.id)}
              >
                <td className="px-3 py-2 font-medium">
                  {r.title}
                  <div className="text-xs text-muted-foreground">{r.room_name}</div>
                </td>
                <td className="px-3 py-2">{r.host_name || "—"}</td>
                <td className="px-3 py-2">{r.status}</td>
                <td className="px-3 py-2">{r.join_count ?? 0}</td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-2">
                    {r.status !== "ended" ? (
                      <Button size="sm" onClick={(e) => { e.stopPropagation(); void join(r.id, "teacher"); }}>
                        <Radio className="h-4 w-4" /> Join
                      </Button>
                    ) : null}
                    {r.status === "live" || r.status === "scheduled" ? (
                      <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); void end(r.id); }}>
                        <Square className="h-4 w-4" /> End
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No live sessions yet
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {selectedId ? (
        <div className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Recent joins</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {joins.map((j) => (
              <li key={j.id} className="flex justify-between gap-3 border-b py-1.5 last:border-0">
                <span>
                  {j.display_name} <span className="text-muted-foreground">· {j.role}</span>
                </span>
                <span className="text-xs text-muted-foreground">{j.joined_at ? new Date(j.joined_at).toLocaleString() : ""}</span>
              </li>
            ))}
            {joins.length === 0 ? <li className="text-muted-foreground">No joins logged yet</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
