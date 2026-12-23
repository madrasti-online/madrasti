import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { quranApi, type QuranChapter } from "@/lib/quran-api";
import { tx, useLang } from "@/lib/i18n";

type Tab = "overview" | "assign" | "homework" | "review";

const TABS_FULL: { id: Tab; label: string; page: string }[] = [
  { id: "overview", label: "Overview", page: "quranSchool" },
  { id: "assign", label: "Assign ayah", page: "quranAssign" },
  { id: "homework", label: "Homework", page: "quranHomework" },
  { id: "review", label: "Review", page: "quranReview" },
];

const TABS_TEACHER: { id: Tab; label: string; page: string }[] = [
  { id: "assign", label: "Assign ayah", page: "quranAssign" },
  { id: "homework", label: "Homework", page: "quranHomework" },
  { id: "review", label: "Review", page: "quranReview" },
];

function pageToTab(page?: string, fullNav?: boolean): Tab {
  const tabs = fullNav ? TABS_FULL : TABS_TEACHER;
  return tabs.find((t) => t.page === page || t.id === page)?.id || (fullNav ? "overview" : "assign");
}

async function fetchClasses(): Promise<{ id: number; name: string }[]> {
  const t = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/academic/classes`, {
    headers: t ? { Authorization: `Bearer ${t}` } : {},
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data) ? data : data.classes || data.items || [];
  return rows.map((c: { id: number; name?: string; title?: string }) => ({
    id: c.id,
    name: c.name || c.title || `Class ${c.id}`,
  }));
}

export function SchoolQuran({ page, fullNav = false }: { page?: string; fullNav?: boolean }) {
  useLang();
  const navigate = useNavigate();
  const tabs = fullNav ? TABS_FULL : TABS_TEACHER;
  const [tab, setTab] = useState<Tab>(pageToTab(page, fullNav));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [chapters, setChapters] = useState<QuranChapter[]>([]);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [classes, setClasses] = useState<{ id: number; name: string }[]>([]);
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [monitorId, setMonitorId] = useState<number | null>(null);
  const [monitor, setMonitor] = useState<{
    assignment: Record<string, unknown>;
    students: Array<Record<string, unknown>>;
  } | null>(null);
  const [feedback, setFeedback] = useState("");
  const [recUrls, setRecUrls] = useState<Record<number, string>>({});
  const [form, setForm] = useState({
    title: "",
    instructions: "",
    class_group_id: 0,
    chapter_number: 1,
    ayah_from: 1,
    ayah_to: 7,
    reciter_id: "" as number | "",
    mode: "listening",
    status: "Published",
    due_on: "",
  });

  const locked = status?.mode && status.mode !== "open";

  const goTab = (t: (typeof tabs)[number]) => {
    setTab(t.id);
    void navigate({ to: "/dashboard/$page", params: { page: t.page } });
  };

  const refresh = async () => {
    setError(null);
    try {
      const st = await quranApi.school.status();
      setStatus(st);
      if (st.mode === "open") {
        const [ch, rec, hw, cls] = await Promise.all([
          quranApi.school.chapters().catch(() => ({ chapters: [] as QuranChapter[] })),
          quranApi.school.reciters().catch(() => ({ reciters: [] })),
          quranApi.school.homeworkList().catch(() => ({ assignments: [] })),
          fetchClasses(),
        ]);
        setChapters(ch.chapters);
        setReciters(rec.reciters);
        setAssignments(hw.assignments);
        setClasses(cls);
        setForm((f) => ({
          ...f,
          class_group_id: f.class_group_id || cls[0]?.id || 0,
          chapter_number: f.chapter_number || ch.chapters[0]?.chapter_number || 1,
          ayah_to: f.ayah_to || ch.chapters[0]?.verses_count || 7,
        }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    setTab(pageToTab(page, fullNav));
  }, [page, fullNav]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const loadMonitor = async (assignmentId: number) => {
    setBusy(true);
    setError(null);
    try {
      const m = await quranApi.school.monitor(assignmentId);
      setMonitorId(assignmentId);
      setMonitor(m);
      // Prefetch submitted recording blobs for authenticated playback
      const urls: Record<number, string> = {};
      for (const st of m.students) {
        const recording = st.recording as { id?: number } | null;
        if (!recording?.id) continue;
        const t = getAccessToken();
        const res = await fetch(`${API_BASE}/modules/quran/recordings/${recording.id}/audio`, {
          headers: t ? { Authorization: `Bearer ${t}` } : {},
        });
        if (res.ok) urls[recording.id] = URL.createObjectURL(await res.blob());
      }
      setRecUrls((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return urls;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const assess = async (sessionId: number, status: string) => {
    setBusy(true);
    setError(null);
    try {
      await quranApi.school.assess(sessionId, {
        status,
        feedback: feedback || undefined,
        allow_resubmit: status !== "mastered",
      });
      if (monitorId) await loadMonitor(monitorId);
      setFeedback("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const selectedChapter = chapters.find((c) => c.chapter_number === form.chapter_number);

  const createHomework = async (status: "Draft" | "Published" = "Published") => {
    setBusy(true);
    setError(null);
    try {
      await quranApi.school.createHomework({
        title: form.title || `Surah ${form.chapter_number} ${form.ayah_from}–${form.ayah_to}`,
        instructions: form.instructions || undefined,
        class_group_id: form.class_group_id,
        chapter_number: form.chapter_number,
        ayah_from: form.ayah_from,
        ayah_to: form.ayah_to,
        reciter_id: typeof form.reciter_id === "number" ? form.reciter_id : undefined,
        mode: form.mode,
        status,
        due_on: form.due_on || undefined,
      });
      setTab("homework");
      void navigate({ to: "/dashboard/$page", params: { page: "quranHomework" } });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5" dir="auto">
      <div>
        <p className="text-xs text-muted-foreground">Learning / Quran</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{tx("Quran homework", "واجبات القرآن")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Assign Surah/ayah ranges for listening or sync memorisation.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => goTab(t)}>
            {t.label}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">{error}</div>
      ) : null}

      {locked ? (
        <div className="rounded-xl border bg-card p-5 text-sm text-muted-foreground">
          <div className="font-semibold text-foreground">Quran is locked for schools</div>
          <p className="mt-2">{String(status?.reason || "Ask the platform admin to enable Quran for schools.")}</p>
        </div>
      ) : null}

      {!locked && tab === "overview" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">Status</div>
            <div className="mt-1 text-xl font-bold">{String(status?.mode || "—")}</div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">Library chapters</div>
            <div className="mt-1 text-xl font-bold">
              {String((status?.library as { chapters?: number } | undefined)?.chapters ?? 0)}
            </div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">Assignments</div>
            <div className="mt-1 text-xl font-bold">{String(status?.assignments ?? assignments.length)}</div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">School</div>
            <div className="mt-1 text-sm font-semibold">{String(status?.organisation_name || "—")}</div>
          </div>
        </div>
      ) : null}

      {!locked && tab === "assign" ? (
        <div className="rounded-xl border bg-card p-5 space-y-4">
          <h2 className="text-lg font-semibold">Assign ayah range</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Title</span>
              <input
                className="rounded-md border bg-background px-3 py-2"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Memorise Al-Fatihah"
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Class</span>
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={form.class_group_id}
                onChange={(e) => setForm({ ...form, class_group_id: Number(e.target.value) })}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Surah</span>
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={form.chapter_number}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  const ch = chapters.find((c) => c.chapter_number === n);
                  setForm({
                    ...form,
                    chapter_number: n,
                    ayah_from: 1,
                    ayah_to: Math.min(ch?.verses_count || 7, 7),
                  });
                }}
              >
                {chapters.map((c) => (
                  <option key={c.chapter_number} value={c.chapter_number}>
                    {c.chapter_number}. {c.name_simple} ({c.verses_count})
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Mode</span>
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={form.mode}
                onChange={(e) => setForm({ ...form, mode: e.target.value })}
              >
                <option value="listening">Listening</option>
                <option value="sync_memorisation">Sync memorisation</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Ayah from</span>
              <input
                type="number"
                min={1}
                max={selectedChapter?.verses_count || 286}
                className="rounded-md border bg-background px-3 py-2"
                value={form.ayah_from}
                onChange={(e) => setForm({ ...form, ayah_from: Number(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Ayah to</span>
              <input
                type="number"
                min={1}
                max={selectedChapter?.verses_count || 286}
                className="rounded-md border bg-background px-3 py-2"
                value={form.ayah_to}
                onChange={(e) => setForm({ ...form, ayah_to: Number(e.target.value) })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Reciter</span>
              <select
                className="rounded-md border bg-background px-3 py-2"
                value={form.reciter_id}
                onChange={(e) => setForm({ ...form, reciter_id: e.target.value ? Number(e.target.value) : "" })}
              >
                <option value="">Optional</option>
                {reciters.map((r) => (
                  <option key={String(r.id)} value={Number(r.id)}>
                    {String(r.name_en)}
                    {r.enabled_sync_memorisation ? " · sync" : " · listen"}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-medium">Due date</span>
              <input
                type="date"
                className="rounded-md border bg-background px-3 py-2"
                value={form.due_on}
                onChange={(e) => setForm({ ...form, due_on: e.target.value })}
              />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Instructions</span>
            <textarea
              className="min-h-[80px] rounded-md border bg-background px-3 py-2"
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || !form.class_group_id} onClick={() => void createHomework("Published")}>
              Publish homework
            </Button>
            <Button
              disabled={busy || !form.class_group_id}
              variant="outline"
              onClick={() => void createHomework("Draft")}
            >
              Save draft
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Publishing notifies students (and linked parents) in-app. Sync memorisation requires a coverage-verified
            reciter.
          </p>
        </div>
      ) : null}

      {!locked && tab === "homework" ? (
        <div className="overflow-auto rounded-xl border">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <th className="p-3">Title</th>
                <th className="p-3">Range</th>
                <th className="p-3">Mode</th>
                <th className="p-3">Status</th>
                <th className="p-3">Due</th>
              </tr>
            </thead>
            <tbody>
              {assignments.length === 0 ? (
                <tr>
                  <td className="p-4 text-muted-foreground" colSpan={5}>
                    No Quran homework yet.
                  </td>
                </tr>
              ) : (
                assignments.map((a) => (
                  <tr key={String(a.id)} className="border-b">
                    <td className="p-3 font-medium">{String(a.title)}</td>
                    <td className="p-3 font-mono text-xs">
                      {String(a.chapter_number)}:{String(a.ayah_from)}–{String(a.ayah_to)}
                    </td>
                    <td className="p-3">{String(a.mode)}</td>
                    <td className="p-3">{String(a.status)}</td>
                    <td className="p-3">{String(a.due_on || "—")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {!locked && tab === "review" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {assignments
              .filter((a) => String(a.status) === "Published")
              .map((a) => (
                <Button
                  key={String(a.id)}
                  size="sm"
                  variant={monitorId === Number(a.id) ? "default" : "outline"}
                  disabled={busy}
                  onClick={() => void loadMonitor(Number(a.id))}
                >
                  {String(a.title)}
                </Button>
              ))}
          </div>
          {!monitor ? (
            <p className="text-sm text-muted-foreground">Select a published assignment to review submissions.</p>
          ) : (
            <div className="space-y-3">
              <div className="text-sm font-semibold">
                {String(monitor.assignment.title)} — {monitor.students.length} students
              </div>
              <label className="grid max-w-xl gap-1 text-sm">
                <span className="font-medium">Feedback (applied on next assess)</span>
                <textarea
                  className="min-h-[70px] rounded-md border bg-background px-3 py-2"
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                />
              </label>
              {monitor.students.map((st) => {
                const session = st.session as { id?: number; status?: string } | null;
                const recording = st.recording as { id?: number } | null;
                const assessment = st.assessment as { status?: string; feedback?: string } | null;
                return (
                  <div key={String(st.student_id)} className="rounded-xl border p-4 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold">{String(st.student_name)}</div>
                        <div className="text-xs text-muted-foreground">
                          {String(st.state)}
                          {assessment?.status ? ` · ${assessment.status}` : ""}
                        </div>
                        {assessment?.feedback ? <p className="mt-1 text-xs">{assessment.feedback}</p> : null}
                      </div>
                      {session?.id && (st.state === "submitted" || st.state === "needs_resubmit" || st.state === "assessed") ? (
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" disabled={busy} onClick={() => void assess(Number(session.id), "mastered")}>
                            Mastered
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void assess(Number(session.id), "needs_revision")}
                          >
                            Needs revision
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void assess(Number(session.id), "needs_relearning")}
                          >
                            Needs relearning
                          </Button>
                        </div>
                      ) : null}
                    </div>
                    {recording?.id && recUrls[recording.id] ? (
                      <audio className="mt-3 w-full" controls src={recUrls[recording.id]} />
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Students open sessions at <code>/study/quran/homework</code>. Recordings are private (auth-gated).
          </p>
        </div>
      ) : null}
    </div>
  );
}
