import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

const DOW = [
  { id: 0, label: "Mon" },
  { id: 1, label: "Tue" },
  { id: 2, label: "Wed" },
  { id: 3, label: "Thu" },
  { id: 4, label: "Fri" },
  { id: 5, label: "Sat" },
  { id: 6, label: "Sun" },
];

type Slot = { dow: number; start: string; end: string };

type Meeting = {
  id: number;
  parent_email: string;
  child_name?: string | null;
  format: string;
  starts_at?: string | null;
  timezone?: string;
  online_url?: string | null;
  status: string;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

export function ParentMeetingsPanel({ mode = "tutor" }: { mode?: "tutor" | "school" }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [timezone, setTimezone] = useState("UTC");
  const [note, setNote] = useState("");
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    parent_email: "",
    child_name: "",
    format: mode === "school" ? "at_school" : "in_person",
    starts_at: "",
    online_url: "",
    note: "",
  });

  const formatOptions = useMemo(
    () =>
      mode === "school"
        ? [
            { value: "at_school", label: "At school" },
            { value: "online", label: "Online" },
          ]
        : [
            { value: "in_person", label: "In person" },
            { value: "online", label: "Online" },
          ],
    [mode],
  );

  const load = async () => {
    const meetRes = await fetch(`${API_BASE}/modules/ops/meetings/mine`, { headers: headers() });
    if (meetRes.ok) setMeetings((await meetRes.json()) as Meeting[]);
    if (mode === "tutor") {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, { headers: headers() });
      if (!res.ok) throw new Error(`Profile failed (${res.status})`);
      const p = (await res.json()) as Record<string, unknown>;
      setNote(String(p.availability_note || ""));
      setTimezone(String(p.timezone || "UTC"));
      setSlots(Array.isArray(p.availability_slots) ? (p.availability_slots as Slot[]) : []);
    }
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
  }, [mode]);

  const toggleDow = (dow: number) => {
    const existing = slots.filter((s) => s.dow === dow);
    if (existing.length) {
      setSlots((prev) => prev.filter((s) => s.dow !== dow));
      return;
    }
    setSlots((prev) => [...prev, { dow, start: "16:00", end: "17:00" }].sort((a, b) => a.dow - b.dow || a.start.localeCompare(b.start)));
  };

  const updateSlot = (dow: number, patch: Partial<Slot>) => {
    setSlots((prev) => prev.map((s) => (s.dow === dow ? { ...s, ...patch } : s)));
  };

  const saveSlots = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/ops/tutor/profile`, {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({
          availability_note: note,
          availability_slots: slots,
          timezone,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).detail || "Save failed");
      toast.success("Availability saved");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const sendMeeting = async () => {
    if (!form.parent_email.trim() || !form.starts_at) {
      toast.error("Parent email and start time required");
      return;
    }
    setBusy(true);
    try {
      const starts = new Date(form.starts_at);
      const res = await fetch(`${API_BASE}/modules/ops/meetings`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          parent_email: form.parent_email.trim(),
          child_name: form.child_name.trim() || null,
          format: form.format,
          starts_at: starts.toISOString(),
          timezone,
          online_url: form.format === "online" ? form.online_url.trim() || null : null,
          note: form.note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Send failed");
      toast.success("Meeting sent — parent will confirm in app + email");
      setForm({
        parent_email: "",
        child_name: "",
        format: mode === "school" ? "at_school" : "in_person",
        starts_at: "",
        online_url: "",
        note: "",
      });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Send failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Availability & meetings</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set weekly slots, then send a parents’ evening invite. Parent confirms in the app.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load().catch((e) => toast.error(String(e)))}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {mode === "tutor" ? (
        <div className="space-y-4 rounded-2xl border bg-card p-4">
          <div className="flex flex-wrap gap-2">
            {DOW.map((d) => {
              const on = slots.some((s) => s.dow === d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggleDow(d.id)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium ${on ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-background text-muted-foreground"}`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {slots.map((s) => (
              <div key={s.dow} className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm">
                <span className="w-10 font-semibold">{DOW.find((d) => d.id === s.dow)?.label}</span>
                <input
                  type="time"
                  className="rounded-md border px-2 py-1"
                  value={s.start}
                  onChange={(e) => updateSlot(s.dow, { start: e.target.value })}
                />
                <span>—</span>
                <input
                  type="time"
                  className="rounded-md border px-2 py-1"
                  value={s.end}
                  onChange={(e) => updateSlot(s.dow, { end: e.target.value })}
                />
              </div>
            ))}
          </div>
          <label className="block text-sm">
            Timezone
            <input className="mt-1 w-full max-w-xs rounded-md border px-3 py-2" value={timezone} onChange={(e) => setTimezone(e.target.value)} placeholder="Europe/London" />
          </label>
          <label className="block text-sm">
            Notes
            <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <Button disabled={busy} onClick={() => void saveSlots()}>
            <Save className="h-4 w-4" /> Save availability
          </Button>
        </div>
      ) : (
        <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
          School teachers send meetings within school hours. Pick a time below (school timezone applies for at-school meetings).
        </p>
      )}

      <div className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-2">
        <h2 className="md:col-span-2 text-lg font-semibold">Send parents’ evening</h2>
        <label className="text-sm">
          Parent email *
          <input className="mt-1 w-full rounded-md border px-3 py-2" value={form.parent_email} onChange={(e) => setForm({ ...form, parent_email: e.target.value })} />
        </label>
        <label className="text-sm">
          Child name
          <input className="mt-1 w-full rounded-md border px-3 py-2" value={form.child_name} onChange={(e) => setForm({ ...form, child_name: e.target.value })} />
        </label>
        <label className="text-sm">
          Format
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
            {formatOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Start (your local) *
          <input
            type="datetime-local"
            className="mt-1 w-full rounded-md border px-3 py-2"
            value={form.starts_at}
            onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
          />
        </label>
        {form.format === "online" ? (
          <label className="text-sm md:col-span-2">
            Online meeting URL
            <input className="mt-1 w-full rounded-md border px-3 py-2" value={form.online_url} onChange={(e) => setForm({ ...form, online_url: e.target.value })} placeholder="https://…" />
          </label>
        ) : null}
        <label className="text-sm md:col-span-2">
          Note
          <textarea className="mt-1 w-full rounded-md border px-3 py-2" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </label>
        <Button disabled={busy} onClick={() => void sendMeeting()}>
          <CalendarPlus className="h-4 w-4" /> Send to parent
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Parent</th>
              <th className="px-3 py-2">Child</th>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Format</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {meetings.map((m) => (
              <tr key={m.id} className="border-b last:border-0">
                <td className="px-3 py-2">{m.parent_email}</td>
                <td className="px-3 py-2">{m.child_name || "—"}</td>
                <td className="px-3 py-2 text-xs">{m.starts_at?.slice(0, 16) || "—"}</td>
                <td className="px-3 py-2">{m.format}</td>
                <td className="px-3 py-2">{m.status}</td>
              </tr>
            ))}
            {!meetings.length ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  No meetings sent yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
