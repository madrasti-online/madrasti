import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { tx } from "@/lib/i18n";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { CategoryStrip } from "@/components/study/CategoryStrip";
import { LIBRARY_CATEGORIES, categoryTitleStyle, lessonCoverUrl } from "@/lib/category-covers";
import "@/styles/study-studio.css";

type Tab =
  | "overview"
  | "library"
  | "games"
  | "builder"
  | "homework"
  | "curriculum"
  | "monitor"
  | "reports"
  | "subscription";

const TABS: { id: Tab; label: string; page?: string }[] = [
  { id: "overview", label: "Overview", page: "ilOverview" },
  { id: "library", label: "Learning library", page: "ilLibrary" },
  { id: "games", label: "Games library" },
  { id: "builder", label: "Homework builder", page: "ilBuilder" },
  { id: "homework", label: "School homework", page: "ilHomework" },
  { id: "curriculum", label: "School curriculum", page: "ilCurriculum" },
  { id: "monitor", label: "Homework monitor", page: "ilMonitor" },
  { id: "reports", label: "Student reports", page: "ilReports" },
  { id: "subscription", label: "Subscription", page: "ilSubscription" },
];

const PAGE_TO_TAB: Record<string, Tab> = {
  overview: "overview",
  library: "library",
  builder: "builder",
  homework: "homework",
  curriculum: "curriculum",
  monitor: "monitor",
  reports: "reports",
  subscription: "subscription",
};

async function fetchClasses(): Promise<{ id: number; name: string }[]> {
  const t = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/academic/classes`, {
    headers: t ? { Authorization: `Bearer ${t}` } : {},
  });
  if (!res.ok) return [];
  const data = await res.json();
  const rows = Array.isArray(data) ? data : data.items || data.classes || [];
  return rows.map((c: Record<string, unknown>) => ({ id: Number(c.id), name: String(c.name || c.title || c.id) }));
}

export function SchoolInteractiveLearning({
  page,
  fullNav = false,
}: {
  page?: string;
  /** School admin gets overview/curriculum/reports/subscription chips */
  fullNav?: boolean;
}) {
  const navigate = useNavigate();
  const initial = (page && PAGE_TO_TAB[page] ? PAGE_TO_TAB[page] : "library") as Tab;
  const [tab, setTab] = useState<Tab>(initial);
  const visibleTabs = useMemo(
    () =>
      fullNav
        ? TABS
        : TABS.filter((t) => ["library", "games", "builder", "homework", "monitor"].includes(t.id)),
    [fullNav],
  );
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [library, setLibrary] = useState<Record<string, unknown>[]>([]);
  const [games, setGames] = useState<Record<string, unknown>[]>([]);
  const [homework, setHomework] = useState<Record<string, unknown>[]>([]);
  const [curricula, setCurricula] = useState<Record<string, unknown>[]>([]);
  const [classes, setClasses] = useState<{ id: number; name: string }[]>([]);
  const [selected, setSelected] = useState<Record<string, unknown>[]>([]);
  const [title, setTitle] = useState("Week 50 homework");
  const [instructions, setInstructions] = useState("");
  const [classId, setClassId] = useState<number | "">("");
  const [monitorId, setMonitorId] = useState<number | null>(null);
  const [monitor, setMonitor] = useState<Record<string, unknown> | null>(null);
  const [q, setQ] = useState("");
  const [libCategory, setLibCategory] = useState("");
  const [libAge, setLibAge] = useState("");
  const [libDifficulty, setLibDifficulty] = useState("");
  const [libLevel, setLibLevel] = useState("");
  const [libUnit, setLibUnit] = useState("");
  const [libContentType, setLibContentType] = useState("");
  const [libAudio, setLibAudio] = useState("");
  const [libNewOnly, setLibNewOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  const locked = status && status.mode === "locked";
  const exportOnly = status && status.mode === "export_only";

  useEffect(() => {
    if (page && PAGE_TO_TAB[page]) setTab(PAGE_TO_TAB[page]);
  }, [page]);

  const goTab = (t: (typeof TABS)[number]) => {
    setTab(t.id);
    if (t.page) {
      void navigate({ to: "/dashboard/$page", params: { page: t.page } });
    }
  };

  const load = async () => {
    try {
      const st = await studyApi.school.status();
      setStatus(st);
      if (st.mode === "locked" || !st.school_surfaces_enabled) return;
      const [lib, gamesLib, hw, cur, cls] = await Promise.all([
        studyApi.school.library({
          q: q || undefined,
          age_band: libAge || undefined,
          difficulty: libDifficulty || undefined,
          level_id: libLevel || undefined,
          unit: libUnit || undefined,
          content_type: libContentType || undefined,
          audio_availability: libAudio || undefined,
        }),
        studyApi.school.games({ q: q || undefined }),
        studyApi.school.homeworkList(),
        studyApi.school.curricula(),
        fetchClasses(),
      ]);
      setLibrary((lib.items as Record<string, unknown>[]) || []);
      setGames((gamesLib.items as Record<string, unknown>[]) || []);
      setHomework(hw);
      setCurricula(cur);
      setClasses(cls);
      if (cls[0] && !classId) setClassId(cls[0].id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addItem = (lesson: Record<string, unknown>, activity?: Record<string, unknown>) => {
    const key = `${activity ? "a" : "l"}-${activity?.id || lesson.id}-${Date.now()}`;
    const item = activity
      ? {
          key,
          kind: "activity",
          lesson_id: Number(lesson.id),
          activity_id: Number(activity.id),
          lesson_version: Number(lesson.current_version || 1),
          required: true,
          title: String(activity.title),
          depends_on_lesson: activity.depends_on_lesson !== false,
        }
      : {
          key,
          kind: "lesson",
          lesson_id: Number(lesson.id),
          lesson_version: Number(lesson.current_version || 1),
          required: true,
          title: String(lesson.title),
        };
    setSelected((prev) => [...prev, item]);
    toast.success("Added to homework");
  };

  const move = (idx: number, dir: -1 | 1) => {
    setSelected((prev) => {
      const j = idx + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const createHomework = async (publish: boolean) => {
    if (!classId || !selected.length) {
      toast.error("Choose a class and add at least one item");
      return;
    }
    setBusy(true);
    try {
      const custom = {
        key: `custom-${Date.now()}`,
        kind: "custom_written",
        required: false,
        title: "Written response",
        instructions: "Write your answer or upload your work as instructed.",
      };
      const created = await studyApi.school.createHomework({
        class_group_id: Number(classId),
        title,
        description: instructions,
        instructions,
        status: publish ? "Published" : "Draft",
        submission_type: "file",
        items: [...selected, custom],
      });
      toast.success(publish ? "Homework assigned" : "Saved as draft");
      setTab("homework");
      void navigate({ to: "/dashboard/$page", params: { page: "ilHomework" } });
      await load();
      if (created.id) {
        setMonitorId(Number(created.id));
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const openMonitor = async (id: number) => {
    setMonitorId(id);
    setTab("monitor");
    void navigate({ to: "/dashboard/$page", params: { page: "ilMonitor" } });
    try {
      setMonitor(await studyApi.school.monitor(id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const categoryCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const l of library) {
      const c = String(l.category || "").trim();
      if (!c) continue;
      m[c] = (m[c] || 0) + 1;
    }
    return m;
  }, [library]);

  /** Lessons the school added to its curriculum (all curricula, no duplicates) — the teacher picks from these. */
  const curriculumLessons = useMemo(() => {
    const seen = new Set<number>();
    const out: Record<string, unknown>[] = [];
    for (const c of curricula) {
      for (const raw of (c.items as unknown[]) || []) {
        const it = (typeof raw === "object" && raw ? raw : { lesson_id: raw }) as Record<string, unknown>;
        const id = Number(it.lesson_id);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(
          library.find((l) => Number(l.id) === id) || {
            id,
            title: String(it.title || `#${id}`),
            current_version: 1,
          },
        );
      }
    }
    return out;
  }, [curricula, library]);

  /** Add (or remove) a library lesson in the school's curriculum; the card colour follows. */
  const toggleCurriculum = async (lesson: Record<string, unknown>) => {
    const id = Number(lesson.id);
    const next = !lesson.in_curriculum;
    setLibrary((list) => list.map((x) => (Number(x.id) === id ? { ...x, in_curriculum: next } : x)));
    try {
      await studyApi.school.setCurriculumLesson({ lesson_id: id, action: next ? "add" : "remove" });
      toast.success(
        next
          ? tx("Lesson added to your school curriculum", "أُضيف الدرس إلى منهج المدرسة")
          : tx("Lesson removed from your school curriculum", "أُزيل الدرس من منهج المدرسة"),
      );
      void studyApi.school.curricula().then(setCurricula).catch(() => undefined);
    } catch (e) {
      setLibrary((list) => list.map((x) => (Number(x.id) === id ? { ...x, in_curriculum: !next } : x)));
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return library.filter((l) => {
      if (libCategory && String(l.category || "") !== libCategory) return false;
      if (libNewOnly && !l.is_new) return false;
      if (!s) return true;
      const hay = `${l.title || ""} ${l.category || ""} ${l.external_id || ""}`.toLowerCase();
      return hay.includes(s);
    });
  }, [library, q, libCategory, libNewOnly]);

  return (
    <div className="space-y-4" dir="ltr">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">Interactive Learning</h1>
          <p className="text-sm text-muted-foreground">Shared school library and homework builder</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => goTab(t)}>
            {t.label}
          </Button>
        ))}
      </div>

      {locked || status?.school_surfaces_enabled === false ? (
        <div className="rounded-xl border bg-card p-6 space-y-3">
          <h2 className="font-bold text-lg">Subscription required</h2>
          <p className="text-sm text-muted-foreground">
            Interactive Learning is locked for this school. Enable the <code>interactive_learning</code> package option
            and <code>STUDY_SCHOOL_SURFACES_ENABLED</code> for testing.
          </p>
          <div className="text-sm">
            Status: {String(status?.mode || "locked")} · School surfaces:{" "}
            {String(status?.school_surfaces_enabled ?? false)}
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "modules" }}>
              Modules / subscription
            </Link>
          </Button>
        </div>
      ) : null}

      {!locked && status?.school_surfaces_enabled !== false && tab === "overview" ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">Library items</div>
            <div className="text-3xl font-bold">{library.length}</div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">School homework</div>
            <div className="text-3xl font-bold">{homework.length}</div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">Subscription</div>
            <div className="text-lg font-bold">{String(status?.mode)}</div>
            <div className="text-xs text-muted-foreground">Renews: {String(status?.renews_on || "—")}</div>
          </div>
        </div>
      ) : null}

      {!locked && tab === "library" ? (
        <div className="space-y-3" dir="rtl">
          <CategoryStrip
            active={libCategory}
            onChange={setLibCategory}
            allLabel="كل الأقسام"
            allCount={library.length}
            counts={categoryCounts}
            showAll
          />
          <div className="filterbar panel mb-3 flex flex-wrap gap-2" dir="rtl">
            <input
              className="min-w-[160px] flex-1 rounded-md border px-3 py-2 text-sm"
              placeholder="بحث بالعنوان…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libCategory}
              onChange={(e) => setLibCategory(e.target.value)}
            >
              <option value="">كل الأقسام ({library.length})</option>
              {LIBRARY_CATEGORIES.map((c) => (
                <option key={c.id} value={c.label}>
                  {c.label} ({categoryCounts[c.label] || 0})
                </option>
              ))}
            </select>
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libAge}
              onChange={(e) => setLibAge(e.target.value)}
            >
              <option value="">الفئة العمرية</option>
              {["4-6", "7-9", "10-12", "13-16"].map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libDifficulty}
              onChange={(e) => setLibDifficulty(e.target.value)}
            >
              <option value="">الصعوبة</option>
              {["easy", "medium", "hard"].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="المستوى (L1…)"
              value={libLevel}
              onChange={(e) => setLibLevel(e.target.value)}
            />
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="الوحدة"
              value={libUnit}
              onChange={(e) => setLibUnit(e.target.value)}
            />
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="نوع المحتوى"
              value={libContentType}
              onChange={(e) => setLibContentType(e.target.value)}
            />
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libAudio}
              onChange={(e) => setLibAudio(e.target.value)}
            >
              <option value="">الصوت</option>
              <option value="none">none</option>
              <option value="optional">optional</option>
              <option value="required">required</option>
            </select>
            <label className="flex items-center gap-1 self-center whitespace-nowrap text-sm">
              <input type="checkbox" checked={libNewOnly} onChange={(e) => setLibNewOnly(e.target.checked)} />
              {tx("New / updated only", "جديد / محدَّث فقط")} ({library.filter((l) => Boolean(l.is_new)).length})
            </label>
            <Button variant="outline" onClick={() => void load()}>
              تحديث
            </Button>
            <span className="text-xs text-muted-foreground self-center whitespace-nowrap">{filtered.length} درس</span>
          </div>
          <div className="library-grid">
            {filtered.map((l) => (
              <article className={`book${fullNav && l.in_curriculum ? " book--in-curriculum" : ""}`} key={String(l.id)}>
                <div className={`cover ${String(l.cover_url || "").trim() ? "" : "cover-category"}`.trim()}>
                  <img src={lessonCoverUrl(l)} alt={String(l.title || "")} loading="lazy" />
                  {fullNav && l.in_curriculum ? (
                    <span className="curriculum-badge">{tx("In curriculum ✓", "في المنهج ✓")}</span>
                  ) : null}
                </div>
                <div className="book-title-block" style={categoryTitleStyle(String(l.category || ""))}>
                  <h3>{String(l.title)}</h3>
                </div>
                <div className="book-info">
                  <p>
                    {String(l.category)} · {String(l.age_band)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Pages: {Number(l.page_count || 0)} · Games: {Number(l.activity_count || 0)} ·{" "}
                    {l.estimated_minutes ? `${l.estimated_minutes} min` : "—"} · {String(l.status || "published")}
                  </p>
                  <div className="book-footer">
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/study/lesson/${l.id}?from=school`}>Preview</a>
                    </Button>
                    {fullNav ? (
                      <Button
                        size="sm"
                        variant={l.in_curriculum ? "secondary" : "default"}
                        disabled={Boolean(exportOnly)}
                        onClick={() => void toggleCurriculum(l)}
                      >
                        {l.in_curriculum
                          ? tx("In curriculum ✓ — Remove", "✓ في المنهج — إزالة")
                          : tx("Add to curriculum", "أضف للمنهج")}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant={
                          selected.some((s) => s.kind === "lesson" && Number(s.lesson_id) === Number(l.id))
                            ? "secondary"
                            : "default"
                        }
                        disabled={
                          Boolean(exportOnly) ||
                          selected.some((s) => s.kind === "lesson" && Number(s.lesson_id) === Number(l.id))
                        }
                        onClick={() => addItem(l)}
                      >
                        {selected.some((s) => s.kind === "lesson" && Number(s.lesson_id) === Number(l.id))
                          ? tx("Added ✓", "تمت الإضافة ✓")
                          : tx("Add to homework", "أضف للواجب")}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}
            {!filtered.length ? (
              <p className="text-sm text-muted-foreground">
                {fullNav
                  ? "لا دروس موزّعة على مدرستك بعد. دروس الاستوديو التجريبية لا تظهر للمعلمين حتى يعتمدها المشرف ويوزّعها."
                  : tx(
                      "No lessons yet. Your school admin has not added any lessons to the school curriculum.",
                      "لا توجد دروس بعد. لم يضف مشرف المدرسة أي دروس إلى منهج المدرسة.",
                    )}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {!locked && tab === "games" ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Standalone games only. Story-linked games are assigned with the full lesson.
          </p>
          <div className="library-grid">
            {games.map((g) => (
              <article className="book" key={`g-${String(g.id)}`}>
                <div className={`cover ${String(g.cover_url || "").trim() ? "" : "cover-category"}`.trim()}>
                  <img
                    src={lessonCoverUrl({ cover_url: g.cover_url, category: g.category || g.lesson_category })}
                    alt={String(g.title || "")}
                    loading="lazy"
                  />
                </div>
                <div
                  className="book-title-block"
                  style={categoryTitleStyle(String(g.category || g.lesson_category || ""))}
                >
                  <h3>{String(g.title)}</h3>
                </div>
                <div className="book-info">
                  <p className="text-xs">{String(g.availability)}</p>
                  <p className="text-xs text-muted-foreground">
                    From lesson: {String(g.lesson_title)}
                    {g.context_required ? " · needs story context" : ""}
                  </p>
                  <div className="book-footer">
                    <Button
                      size="sm"
                      disabled={Boolean(exportOnly)}
                      onClick={() =>
                        addItem(
                          {
                            id: g.lesson_id,
                            title: g.lesson_title,
                            current_version: g.lesson_version,
                          },
                          {
                            id: g.id,
                            title: g.title,
                            depends_on_lesson: g.depends_on_lesson,
                          },
                        )
                      }
                    >
                      Add to homework
                    </Button>
                  </div>
                </div>
              </article>
            ))}
            {!games.length ? <p className="text-sm text-muted-foreground">No standalone games published yet.</p> : null}
          </div>
        </div>
      ) : null}

      {!locked && tab === "builder" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border p-4 space-y-3">
            <h2 className="font-bold">Homework setup</h2>
            {exportOnly ? (
              <p className="text-sm text-destructive">Subscription ended — new homework cannot be created.</p>
            ) : null}
            <label className="text-sm block">
              Title
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="text-sm block">
              Instructions
              <textarea className="mt-1 w-full rounded-md border px-3 py-2" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </label>
            <label className="text-sm block">
              Class
              <select className="mt-1 w-full rounded-md border px-3 py-2" value={classId} onChange={(e) => setClassId(Number(e.target.value))}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-2">
              <div className="font-semibold text-sm">
                {tx("School curriculum", "منهج المدرسة")} ({curriculumLessons.length})
              </div>
              {curriculumLessons.length ? (
                curriculumLessons.map((l) => {
                  const added = selected.some((s) => s.kind === "lesson" && Number(s.lesson_id) === Number(l.id));
                  return (
                    <div
                      key={`cur-${String(l.id)}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm"
                    >
                      <span className="font-medium">{String(l.title)}</span>
                      <Button
                        size="sm"
                        variant={added ? "secondary" : "outline"}
                        disabled={added || Boolean(exportOnly)}
                        onClick={() => addItem(l)}
                      >
                        {added ? tx("Added ✓", "تمت الإضافة ✓") : tx("Add to homework", "أضف للواجب")}
                      </Button>
                    </div>
                  );
                })
              ) : (
                <p className="text-sm text-muted-foreground">
                  {tx(
                    "Your school curriculum is empty. Add lessons from the Learning library first.",
                    "منهج المدرسة فارغ. أضف دروسًا من مكتبة التعلم أولًا.",
                  )}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-sm">Selected items ({selected.length})</div>
              {selected.map((it, idx) => (
                <div key={String(it.key)} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm">
                  <span className="font-medium">{String(it.title)}</span>
                  <span className="text-xs text-muted-foreground">{String(it.kind)}</span>
                  <label className="flex items-center gap-2 text-xs">
                    Required
                    <Switch
                      checked={Boolean(it.required)}
                      onCheckedChange={(v) =>
                        setSelected((prev) => prev.map((x, i) => (i === idx ? { ...x, required: v } : x)))
                      }
                    />
                  </label>
                  <Button size="sm" variant="outline" onClick={() => move(idx, -1)}>
                    ↑
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => move(idx, 1)}>
                    ↓
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setSelected((prev) => prev.filter((_, i) => i !== idx))}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || Boolean(exportOnly)} variant="outline" onClick={() => void createHomework(false)}>
                Save draft
              </Button>
              <Button disabled={busy || Boolean(exportOnly)} onClick={() => void createHomework(true)}>
                Assign now
              </Button>
            </div>
          </div>
          <div className="rounded-xl border p-4">
            <h2 className="font-bold mb-2">Student preview</h2>
            <div className="space-y-2 text-sm">
              <div className="text-lg font-extrabold">{title}</div>
              <p className="text-muted-foreground">{instructions || "—"}</p>
              <ol className="list-decimal pl-5 space-y-1">
                {selected.map((it) => (
                  <li key={String(it.key)}>
                    {String(it.title)} {it.required ? "(required)" : "(optional)"}
                  </li>
                ))}
                <li>Written response (optional)</li>
              </ol>
            </div>
          </div>
        </div>
      ) : null}

      {!locked && tab === "homework" ? (
        <div className="space-y-2">
          {homework.map((h) => (
            <div key={String(h.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div>
                <div className="font-semibold">{String(h.title)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(h.status)} · items {((h.items as unknown[]) || []).length}
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => void openMonitor(Number(h.id))}>
                Monitor
              </Button>
            </div>
          ))}
          {!homework.length ? <p className="text-sm text-muted-foreground">No homework yet.</p> : null}
        </div>
      ) : null}

      {!locked && tab === "curriculum" ? (
        <div className="space-y-3">
          <Button
            onClick={() =>
              void studyApi.school
                .createCurriculum({
                  name: `Curriculum ${new Date().getFullYear()}`,
                  items: library.slice(0, 5).map((l) => ({ kind: "lesson", lesson_id: l.id, title: l.title })),
                })
                .then(() => {
                  toast.success("School curriculum created");
                  return load();
                })
                .catch((e) => toast.error(String(e)))
            }
          >
            Create curriculum pack from library
          </Button>
          {curricula.map((c) => (
            <div key={String(c.id)} className="rounded-xl border p-3">
              <div className="font-semibold">{String(c.name)}</div>
              <div className="text-xs text-muted-foreground">{((c.items as unknown[]) || []).length} items</div>
              <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm" dir="rtl">
                {((c.items as unknown[]) || []).map((raw, i) => {
                  const it = (typeof raw === "object" && raw ? raw : { lesson_id: raw }) as Record<string, unknown>;
                  return (
                    <li key={`${String(c.id)}-${i}`}>
                      <a className="underline" href={`/study/lesson/${String(it.lesson_id)}?from=school`}>
                        {String(it.title || `#${String(it.lesson_id)}`)}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </div>
      ) : null}

      {!locked && (tab === "monitor" || tab === "reports") ? (
        <div className="space-y-3">
          {tab === "reports" ? (
            <p className="text-sm text-muted-foreground">Student reports by homework — pick an assignment to see details.</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {homework.map((h) => (
              <Button key={String(h.id)} size="sm" variant={monitorId === Number(h.id) ? "default" : "outline"} onClick={() => void openMonitor(Number(h.id))}>
                {String(h.title)}
              </Button>
            ))}
          </div>
          {!monitorId ? <p className="text-sm text-muted-foreground">Choose a homework assignment.</p> : null}
          {monitor ? (
            <>
              <h2 className="font-bold">{String(monitor.title)}</h2>
              <div className="grid gap-2 md:grid-cols-4 text-sm">
                <div className="rounded-lg border p-3">Assigned: {String(monitor.assigned_students)}</div>
                <div className="rounded-lg border p-3">Not started: {String(monitor.not_started)}</div>
                <div className="rounded-lg border p-3">In progress: {String(monitor.in_progress)}</div>
                <div className="rounded-lg border p-3">Completed: {String(monitor.completed)} ({String(monitor.completion_percent)}%)</div>
              </div>
              <div className="overflow-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted text-left">
                      <th className="p-2">Student</th>
                      <th className="p-2">Status</th>
                      <th className="p-2">Items</th>
                      <th className="p-2">File submission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((monitor.students as Record<string, unknown>[]) || []).map((s) => (
                      <tr key={String(s.student_id)} className="border-t">
                        <td className="p-2">{String(s.name)}</td>
                        <td className="p-2">{String(s.state)}</td>
                        <td className="p-2">{((s.items as unknown[]) || []).length}</td>
                        <td className="p-2">
                          {s.submission ? String((s.submission as Record<string, unknown>).status) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "subscription" ? (
        <div className="rounded-xl border p-4 space-y-2 text-sm">
          <div>Mode: <strong>{String(status?.mode || "—")}</strong></div>
          <div>Option attached: {String(status?.has_option)}</div>
          <div>Package: {String(status?.package_name || status?.package_code || "—")}</div>
          <div>Renews: {String(status?.renews_on || "—")}</div>
          <div>Days left: {String(status?.days_until_renewal ?? "—")}</div>
          <p className="text-muted-foreground">
            Pricing is controlled from the platform packages and the interactive_learning option.
          </p>
        </div>
      ) : null}
    </div>
  );
}
