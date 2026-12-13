import { useEffect, useState } from "react";
import { Plus, Radio, RefreshCw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";
import { Link } from "@tanstack/react-router";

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

const STATUS_AR: Record<string, string> = { live: "مباشرة", scheduled: "مجدولة", ended: "انتهت", Pending: "بانتظار التأكيد", Confirmed: "مؤكد" };
/** API status keys shown in the current UI language. */
const statusLabel = (s: string) => tx(s, STATUS_AR[s] ?? s);

export function SchoolLive() {
  useLang();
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
    if (!sRes.ok) throw new Error(`${tx("Sessions failed", "تعذّر تحميل الحصص")} (${sRes.status})`);
    const list = (await sRes.json()) as LiveSession[];
    setRows(list);
    if (cRes.ok) setClasses((await cRes.json()) as ClassRow[]);
    const focus = selectedId && list.some((r) => r.id === selectedId) ? selectedId : list[0]?.id;
    if (focus) await loadJoins(focus);
  };

  useEffect(() => {
    void load().catch((e) => toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل")));
  }, []);

  const create = async () => {
    if (!form.title.trim()) {
      toast.error(tx("Title required", "العنوان مطلوب"));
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
        const detail = typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("Create failed", "تعذّر الإنشاء")} (${res.status})`;
        throw new Error(detail);
      }
      toast.success(`${tx("Created", "تم إنشاء")} ${data.title}`);
      const reopenOnline = form.start_now && form.delivery_mode === "online";
      setForm({ title: "", class_group_id: "", start_now: true, delivery_mode: "online" });
      await load();
      if (reopenOnline) await join(data.id, "teacher");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Create failed", "تعذّر الإنشاء"));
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
        const detail = typeof data.detail === "string" ? data.detail : data.detail?.message || `${tx("Join failed", "تعذّر الانضمام")} (${res.status})`;
        throw new Error(detail);
      }
      if (data.classroom_url) {
        window.open(data.classroom_url as string, "_blank", "noopener,noreferrer");
        toast.success(tx("Opening classroom…", "جارٍ فتح الفصل…"));
      } else {
        toast.message(tx("In-school class — no live room", "حصة حضورية في المدرسة — لا توجد غرفة مباشرة"));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Join failed", "تعذّر الانضمام"));
    }
  };

  const end = async (sessionId: number) => {
    try {
      const res = await fetch(`${API_BASE}/modules/classroom/sessions/${sessionId}/end`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ mark_rest_absent: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `${tx("End failed", "تعذّر الإنهاء")} (${res.status})`);
      const absent = Number(data.marked_absent || 0);
      toast.success(
        absent
          ? `${tx("Ended", "تم إنهاء")} ${data.title} · ${absent} ${tx("marked absent", "عُلّموا غائبين")}`
          : `${tx("Ended", "تم إنهاء")} ${data.title}`,
      );
      await load();
      if (selectedId === sessionId) void loadJoins(sessionId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("End failed", "تعذّر الإنهاء"));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{tx("Live classes", "الحصص المباشرة")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tx("Schedule or start a LiveKit session — opens the classroom app in a new tab.", "جدولة جلسة مباشرة أو بدؤها — يُفتح الفصل في تبويب جديد.")}
          </p>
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

      <div className="rounded-2xl border bg-card p-4">
        <h2 className="font-semibold">{tx("New session", "حصة جديدة")}</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <input
            className="rounded-md border px-3 py-2 text-sm sm:col-span-2"
            placeholder={tx("Title — e.g. Tajweed Intensive", "العنوان — مثال: تجويد مكثّف")}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <select
            className="rounded-md border px-3 py-2 text-sm"
            value={form.class_group_id}
            onChange={(e) => setForm({ ...form, class_group_id: e.target.value })}
          >
            <option value="">{tx("No class link", "بدون ربط بصف")}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>{tx("Online (live video)", "عبر الإنترنت (فيديو مباشر)")}</span>
            <Switch
              checked={form.delivery_mode === "online"}
              onCheckedChange={(v) => setForm({ ...form, delivery_mode: v ? "online" : "in_school" })}
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
            <span>{tx("Start now and open classroom", "ابدأ الآن وافتح الفصل")}</span>
            <Switch
              checked={form.start_now}
              disabled={form.delivery_mode !== "online"}
              onCheckedChange={(v) => setForm({ ...form, start_now: v })}
            />
          </label>
        </div>
        <Button className="mt-3" disabled={busy} onClick={() => void create()}>
          <Plus className="h-4 w-4" /> {tx("Create session", "إنشاء حصة")}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[760px] text-start text-sm">
          <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">{tx("Session", "الحصة")}</th>
              <th className="px-3 py-2">{tx("Host", "المضيف")}</th>
              <th className="px-3 py-2">{tx("Status", "الحالة")}</th>
              <th className="px-3 py-2">{tx("Joins", "الحضور")}</th>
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
                <td className="px-3 py-2">{statusLabel(r.status)}</td>
                <td className="px-3 py-2">{r.join_count ?? 0}</td>
                <td className="px-3 py-2 text-end">
                  <div className="flex justify-end gap-2">
                    {r.status !== "ended" ? (
                      <Button size="sm" onClick={(e) => { e.stopPropagation(); void join(r.id, "teacher"); }}>
                        <Radio className="h-4 w-4" /> {tx("Join", "انضم")}
                      </Button>
                    ) : null}
                    {r.status === "live" || r.status === "scheduled" ? (
                      <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); void end(r.id); }}>
                        <Square className="h-4 w-4" /> {tx("End", "إنهاء")}
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                  {tx("No live sessions yet", "لا توجد حصص مباشرة بعد")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {selectedId ? (
        <div className="rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">{tx("Recent joins", "آخر المنضمّين")}</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {joins.map((j) => (
              <li key={j.id} className="flex justify-between gap-3 border-b py-1.5 last:border-0">
                <span>
                  {j.display_name} <span className="text-muted-foreground">· {j.role === "teacher" ? tx("teacher", "معلم") : j.role === "student" ? tx("student", "طالب") : j.role}</span>
                </span>
                <span className="text-xs text-muted-foreground">{j.joined_at ? new Date(j.joined_at).toLocaleString() : ""}</span>
              </li>
            ))}
            {joins.length === 0 ? <li className="text-muted-foreground">{tx("No joins logged yet", "لم يُسجَّل أي انضمام بعد")}</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
