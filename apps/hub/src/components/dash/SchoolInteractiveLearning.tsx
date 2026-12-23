import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { studyApi } from "@/lib/study-api";
import { tx, useLang } from "@/lib/i18n";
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

function tabLabel(id: Tab): string {
  switch (id) {
    case "overview":
      return tx("Overview", "نظرة عامة");
    case "library":
      return tx("Learning library", "مكتبة التعلم");
    case "games":
      return tx("Games library", "مكتبة الألعاب");
    case "builder":
      return tx("Homework builder", "منشئ الواجبات");
    case "homework":
      return tx("School homework", "واجبات المدرسة");
    case "curriculum":
      return tx("School curriculum", "منهج المدرسة");
    case "monitor":
      return tx("Homework monitor", "متابعة الواجبات");
    case "reports":
      return tx("Student reports", "تقارير الطلاب");
    case "subscription":
      return tx("Subscription", "الاشتراك");
  }
}

function kindLabel(kind: unknown): string {
  const value = String(kind || "");
  if (value === "lesson") return tx("lesson", "درس");
  if (value === "activity") return tx("activity", "نشاط");
  if (value === "custom_written") return tx("written response", "إجابة مكتوبة");
  return value;
}

function statusLabel(value: unknown): string {
  const v = String(value || "");
  if (v === "Published" || v === "published") return tx("Published", "منشور");
  if (v === "Draft" || v === "draft") return tx("Draft", "مسودة");
  if (v === "locked") return tx("locked", "مقفل");
  if (v === "open") return tx("open", "مفتوح");
  if (v === "export_only") return tx("export only", "تصدير فقط");
  if (v === "true") return tx("true", "نعم");
  if (v === "false") return tx("false", "لا");
  if (v === "returned") return tx("returned", "أُعيد");
  if (v === "needs_revision") return tx("needs revision", "يحتاج مراجعة");
  if (v === "not_started") return tx("not started", "لم يبدأ");
  if (v === "in_progress") return tx("in progress", "قيد التنفيذ");
  if (v === "completed") return tx("completed", "مكتمل");
  return v;
}

async function fetchSchoolHomework(): Promise<Record<string, unknown>[]> {
  const t = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/learning/homework`, {
    headers: t ? { Authorization: `Bearer ${t}` } : {},
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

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
  useLang();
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
  const [schoolHomework, setSchoolHomework] = useState<Record<string, unknown>[]>([]);
  const [curricula, setCurricula] = useState<Record<string, unknown>[]>([]);
  const [classes, setClasses] = useState<{ id: number; name: string }[]>([]);
  const [selected, setSelected] = useState<Record<string, unknown>[]>([]);
  const [title, setTitle] = useState(() => tx("Week 50 homework", "واجب الأسبوع 50"));
  const [instructions, setInstructions] = useState("");
  const [classId, setClassId] = useState<number | "">("");
  const [monitorId, setMonitorId] = useState<number | null>(null);
  const [monitor, setMonitor] = useState<Record<string, unknown> | null>(null);
  const [reviewFor, setReviewFor] = useState<number | null>(null);
  const [reviewGrade, setReviewGrade] = useState("");
  const [reviewFeedback, setReviewFeedback] = useState("");
  const [reviewStatus, setReviewStatus] = useState<"returned" | "needs_revision">("returned");
  const [q, setQ] = useState("");
  const [libCategory, setLibCategory] = useState("");
  const [libAge, setLibAge] = useState("");
  const [libDifficulty, setLibDifficulty] = useState("");
  const [libLevel, setLibLevel] = useState("");
  const [libUnit, setLibUnit] = useState("");
  const [libContentType, setLibContentType] = useState("");
  const [libAudio, setLibAudio] = useState("");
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
      const [cls, schoolHw] = await Promise.all([fetchClasses(), fetchSchoolHomework()]);
      setClasses(cls);
      setSchoolHomework(schoolHw);
      if (cls[0] && !classId) setClassId(cls[0].id);
      if (st.mode === "locked" || !st.school_surfaces_enabled) return;
      const [lib, gamesLib, hw, cur] = await Promise.all([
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
      ]);
      setLibrary((lib.items as Record<string, unknown>[]) || []);
      setGames((gamesLib.items as Record<string, unknown>[]) || []);
      setHomework(hw);
      setCurricula(cur);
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
    toast.success(tx("Added to homework", "أُضيف إلى الواجب"));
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
      toast.error(tx("Choose a class and add at least one item", "اختر صفاً وأضف عنصراً واحداً على الأقل"));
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
      toast.success(publish ? tx("Homework assigned", "تم تعيين الواجب") : tx("Saved as draft", "حُفظ كمسودة"));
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

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return library.filter((l) => {
      if (libCategory && String(l.category || "") !== libCategory) return false;
      if (!s) return true;
      const hay = `${l.title || ""} ${l.category || ""} ${l.external_id || ""}`.toLowerCase();
      return hay.includes(s);
    });
  }, [library, q, libCategory]);

  return (
    <div className="space-y-4" dir="ltr">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{tx("Interactive Learning", "التعلم التفاعلي")}</h1>
          <p className="text-sm text-muted-foreground">{tx("Shared school library and homework builder", "مكتبة المدرسة المشتركة ومنشئ الواجبات")}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => goTab(t)}>
            {tabLabel(t.id)}
          </Button>
        ))}
      </div>

      {tab !== "homework" && (locked || status?.school_surfaces_enabled === false) ? (
        <div className="rounded-xl border bg-card p-6 space-y-3">
          <h2 className="font-bold text-lg">{tx("Subscription required", "الاشتراك مطلوب")}</h2>
          <p className="text-sm text-muted-foreground">
            {tx(
              "Interactive Learning is a paid module. Open Modules to read what it includes and subscribe.",
              "التعلم التفاعلي وحدة مدفوعة. افتح الوحدات لقراءة ما تتضمنه والاشتراك.",
            )}
          </p>
          <div className="text-sm">
            {tx("Status", "الحالة")}: {statusLabel(status?.mode || "locked")} · {tx("School surfaces", "واجهات المدرسة")}:{" "}
            {statusLabel(String(status?.school_surfaces_enabled ?? false))}
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard/$page" params={{ page: "modules" }}>
              {tx("Modules / subscription", "الوحدات / الاشتراك")}
            </Link>
          </Button>
        </div>
      ) : null}

      {!locked && status?.school_surfaces_enabled !== false && tab === "overview" ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">{tx("Library items", "عناصر المكتبة")}</div>
            <div className="text-3xl font-bold">{library.length}</div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">{tx("School homework", "واجبات المدرسة")}</div>
            <div className="text-3xl font-bold">{homework.length}</div>
          </div>
          <div className="rounded-xl border p-4">
            <div className="text-xs text-muted-foreground">{tx("Subscription", "الاشتراك")}</div>
            <div className="text-lg font-bold">{statusLabel(status?.mode)}</div>
            <div className="text-xs text-muted-foreground">{tx("Renews", "يتجدد")}: {String(status?.renews_on || "—")}</div>
          </div>
        </div>
      ) : null}

      {!locked && tab === "library" ? (
        <div className="space-y-3" dir="rtl">
          <CategoryStrip
            active={libCategory}
            onChange={setLibCategory}
            allLabel={tx("All categories", "كل الأقسام")}
            allCount={library.length}
            counts={categoryCounts}
            showAll
          />
          <div className="filterbar panel mb-3 flex flex-wrap gap-2" dir="rtl">
            <input
              className="min-w-[160px] flex-1 rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Search by title…", "بحث بالعنوان…")}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libCategory}
              onChange={(e) => setLibCategory(e.target.value)}
            >
              <option value="">{tx("All categories", "كل الأقسام")} ({library.length})</option>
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
              <option value="">{tx("Age band", "الفئة العمرية")}</option>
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
              <option value="">{tx("Difficulty", "الصعوبة")}</option>
              <option value="easy">{tx("easy", "سهل")}</option>
              <option value="medium">{tx("medium", "متوسط")}</option>
              <option value="hard">{tx("hard", "صعب")}</option>
            </select>
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Level (L1…)", "المستوى (L1…)")}
              value={libLevel}
              onChange={(e) => setLibLevel(e.target.value)}
            />
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Unit", "الوحدة")}
              value={libUnit}
              onChange={(e) => setLibUnit(e.target.value)}
            />
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder={tx("Content type", "نوع المحتوى")}
              value={libContentType}
              onChange={(e) => setLibContentType(e.target.value)}
            />
            <select
              className="rounded-md border px-2 py-2 text-sm"
              value={libAudio}
              onChange={(e) => setLibAudio(e.target.value)}
            >
              <option value="">{tx("Audio", "الصوت")}</option>
              <option value="none">{tx("none", "بدون")}</option>
              <option value="optional">{tx("optional", "اختياري")}</option>
              <option value="required">{tx("required", "مطلوب")}</option>
            </select>
            <Button variant="outline" onClick={() => void load()}>
              {tx("Refresh", "تحديث")}
            </Button>
            <span className="text-xs text-muted-foreground self-center whitespace-nowrap">
              {filtered.length} {tx("lessons", "درس")}
            </span>
          </div>
          <div className="library-grid">
            {filtered.map((l) => (
              <article className="book" key={String(l.id)}>
                <div className={`cover ${String(l.cover_url || "").trim() ? "" : "cover-category"}`.trim()}>
                  <img src={lessonCoverUrl(l)} alt={String(l.title || "")} loading="lazy" />
                </div>
                <div className="book-title-block" style={categoryTitleStyle(String(l.category || ""))}>
                  <h3>{String(l.title)}</h3>
                </div>
                <div className="book-info">
                  <p>
                    {String(l.category)} · {String(l.age_band)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {tx("Pages", "الصفحات")}: {Number(l.page_count || 0)} · {tx("Games", "الألعاب")}: {Number(l.activity_count || 0)} ·{" "}
                    {l.estimated_minutes ? `${l.estimated_minutes} ${tx("min", "د")}` : "—"} · {statusLabel(l.status || "published")}
                  </p>
                  <div className="book-footer">
                    <Button size="sm" variant="outline" asChild>
                      <a href={`/study/lesson/${l.id}?from=school`}>{tx("Preview", "معاينة")}</a>
                    </Button>
                    <Button size="sm" disabled={Boolean(exportOnly)} onClick={() => addItem(l)}>
                      {tx("Add full lesson", "إضافة الدرس كاملاً")}
                    </Button>
                  </div>
                </div>
              </article>
            ))}
            {!filtered.length ? (
              <p className="text-sm text-muted-foreground">
                {tx(
                  "No lessons assigned to your school yet. Studio trial lessons stay hidden from teachers until an admin approves and assigns them.",
                  "لا دروس موزّعة على مدرستك بعد. دروس الاستوديو التجريبية لا تظهر للمعلمين حتى يعتمدها المشرف ويوزّعها.",
                )}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {!locked && tab === "games" ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {tx(
              "Standalone games only. Story-linked games are assigned with the full lesson.",
              "ألعاب مستقلة فقط. تُعيَّن الألعاب المرتبطة بالقصة مع الدرس كاملاً.",
            )}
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
                    {tx("From lesson", "من الدرس")}: {String(g.lesson_title)}
                    {g.context_required ? ` · ${tx("needs story context", "تحتاج سياق القصة")}` : ""}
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
                      {tx("Add to homework", "إضافة إلى الواجب")}
                    </Button>
                  </div>
                </div>
              </article>
            ))}
            {!games.length ? <p className="text-sm text-muted-foreground">{tx("No standalone games published yet.", "لا توجد ألعاب مستقلة منشورة بعد.")}</p> : null}
          </div>
        </div>
      ) : null}

      {!locked && tab === "builder" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border p-4 space-y-3">
            <h2 className="font-bold">{tx("Homework setup", "إعداد الواجب")}</h2>
            {exportOnly ? (
              <p className="text-sm text-destructive">{tx("Subscription ended — new homework cannot be created.", "انتهى الاشتراك — لا يمكن إنشاء واجب جديد.")}</p>
            ) : null}
            <label className="text-sm block">
              {tx("Title", "العنوان")}
              <input className="mt-1 w-full rounded-md border px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="text-sm block">
              {tx("Instructions", "التعليمات")}
              <textarea className="mt-1 w-full rounded-md border px-3 py-2" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </label>
            <label className="text-sm block">
              {tx("Class", "الصف")}
              <select className="mt-1 w-full rounded-md border px-3 py-2" value={classId} onChange={(e) => setClassId(Number(e.target.value))}>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="space-y-2">
              <div className="font-semibold text-sm">{tx("Selected items", "العناصر المحددة")} ({selected.length})</div>
              {selected.map((it, idx) => (
                <div key={String(it.key)} className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm">
                  <span className="font-medium">{String(it.title)}</span>
                  <span className="text-xs text-muted-foreground">{kindLabel(it.kind)}</span>
                  <label className="flex items-center gap-2 text-xs">
                    {tx("Required", "مطلوب")}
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
                    {tx("Remove", "إزالة")}
                  </Button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || Boolean(exportOnly)} variant="outline" onClick={() => void createHomework(false)}>
                {tx("Save draft", "حفظ مسودة")}
              </Button>
              <Button disabled={busy || Boolean(exportOnly)} onClick={() => void createHomework(true)}>
                {tx("Assign now", "تعيين الآن")}
              </Button>
            </div>
          </div>
          <div className="rounded-xl border p-4">
            <h2 className="font-bold mb-2">{tx("Student preview", "معاينة الطالب")}</h2>
            <div className="space-y-2 text-sm">
              <div className="text-lg font-extrabold">{title}</div>
              <p className="text-muted-foreground">{instructions || "—"}</p>
              <ol className="list-decimal pl-5 space-y-1">
                {selected.map((it) => (
                  <li key={String(it.key)}>
                    {String(it.title)} {it.required ? tx("(required)", "(مطلوب)") : tx("(optional)", "(اختياري)")}
                  </li>
                ))}
                <li>{tx("Written response (optional)", "إجابة مكتوبة (اختياري)")}</li>
              </ol>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "homework" ? (
        <div className="space-y-2">
          <NewHomeworkForm
            onCreated={() => {
              void fetchSchoolHomework().then(setSchoolHomework);
            }}
          />
          {schoolHomework.map((h) => (
            <div key={`school-${String(h.id)}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div>
                <div className="font-semibold">{String(h.title)}</div>
                <div className="text-xs text-muted-foreground">
                  {String(h.class_name || statusLabel(h.status))} · {statusLabel(h.status)}
                </div>
              </div>
            </div>
          ))}
          {homework.map((h) => (
            <div key={String(h.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div>
                <div className="font-semibold">{String(h.title)}</div>
                <div className="text-xs text-muted-foreground">
                  {statusLabel(h.status)} · {tx("items", "عناصر")} {((h.items as unknown[]) || []).length}
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => void openMonitor(Number(h.id))}>
                {tx("Monitor", "متابعة")}
              </Button>
            </div>
          ))}
          {!homework.length && !schoolHomework.length ? <p className="text-sm text-muted-foreground">{tx("No homework yet.", "لا توجد واجبات بعد.")}</p> : null}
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
                  toast.success(tx("School curriculum created", "تم إنشاء منهج المدرسة"));
                  return load();
                })
                .catch((e) => toast.error(String(e)))
            }
          >
            {tx("Create curriculum pack from library", "إنشاء حزمة منهج من المكتبة")}
          </Button>
          {curricula.map((c) => (
            <div key={String(c.id)} className="rounded-xl border p-3">
              <div className="font-semibold">{String(c.name)}</div>
              <div className="text-xs text-muted-foreground">{((c.items as unknown[]) || []).length} {tx("items", "عناصر")}</div>
            </div>
          ))}
        </div>
      ) : null}

      {!locked && (tab === "monitor" || tab === "reports") ? (
        <div className="space-y-3">
          {tab === "reports" ? (
            <p className="text-sm text-muted-foreground">{tx("Student reports by homework — pick an assignment to see details.", "تقارير الطلاب حسب الواجب — اختر تكليفاً لعرض التفاصيل.")}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {homework.map((h) => (
              <Button key={String(h.id)} size="sm" variant={monitorId === Number(h.id) ? "default" : "outline"} onClick={() => void openMonitor(Number(h.id))}>
                {String(h.title)}
              </Button>
            ))}
          </div>
          {!monitorId ? <p className="text-sm text-muted-foreground">{tx("Choose a homework assignment.", "اختر واجباً.")}</p> : null}
          {monitor ? (
            <>
              <h2 className="font-bold">{String(monitor.title)}</h2>
              <div className="grid gap-2 md:grid-cols-4 text-sm">
                <div className="rounded-lg border p-3">{tx("Assigned", "معيَّن")}: {String(monitor.assigned_students)}</div>
                <div className="rounded-lg border p-3">{tx("Not started", "لم يبدأ")}: {String(monitor.not_started)}</div>
                <div className="rounded-lg border p-3">{tx("In progress", "قيد التنفيذ")}: {String(monitor.in_progress)}</div>
                <div className="rounded-lg border p-3">{tx("Completed", "مكتمل")}: {String(monitor.completed)} ({String(monitor.completion_percent)}%)</div>
              </div>
              <div className="studio-table overflow-auto rounded-xl border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted text-left">
                      <th className="p-2">{tx("Student", "الطالب")}</th>
                      <th className="p-2">{tx("Status", "الحالة")}</th>
                      <th className="p-2">{tx("Items", "العناصر")}</th>
                      <th className="p-2">{tx("Mark", "الدرجة")}</th>
                      <th className="p-2">{tx("Action", "إجراء")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((monitor.students as Record<string, unknown>[]) || []).map((s) => {
                      const sub = s.submission as Record<string, unknown> | null | undefined;
                      const sid = Number(s.student_id);
                      return (
                        <tr key={String(s.student_id)} className="border-t align-top">
                          <td className="p-2">{String(s.name)}</td>
                          <td className="p-2">{statusLabel(s.state)}</td>
                          <td className="p-2">{((s.items as unknown[]) || []).length}</td>
                          <td className="p-2">
                            {sub ? (
                              <div className="space-y-0.5">
                                <div>{sub.status ? statusLabel(sub.status) : "—"}</div>
                                {sub.grade ? <div className="text-xs text-muted-foreground">{tx("Grade", "الدرجة")}: {String(sub.grade)}</div> : null}
                                {sub.feedback ? <div className="text-xs text-muted-foreground">{String(sub.feedback)}</div> : null}
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="p-2">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || !monitorId}
                              onClick={() => {
                                setReviewFor(sid);
                                setReviewGrade(sub?.grade ? String(sub.grade) : "");
                                setReviewFeedback(sub?.feedback ? String(sub.feedback) : "");
                                setReviewStatus(
                                  sub?.status === "needs_revision" ? "needs_revision" : "returned",
                                );
                              }}
                            >
                              {tx("Review", "مراجعة")}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {reviewFor != null && monitorId ? (
                <div className="rounded-xl border p-4 space-y-3 max-w-lg">
                  <h3 className="font-semibold text-sm">{tx("Return mark to student", "إعادة الدرجة إلى الطالب")}</h3>
                  <label className="block text-sm">
                    {tx("Grade", "الدرجة")}
                    <input
                      className="mt-1 w-full rounded-md border px-3 py-2"
                      value={reviewGrade}
                      onChange={(e) => setReviewGrade(e.target.value)}
                      placeholder={tx("e.g. 8/10 or Good", "مثال: 8/10 أو جيد")}
                    />
                  </label>
                  <label className="block text-sm">
                    {tx("Feedback", "الملاحظات")}
                    <textarea
                      className="mt-1 w-full rounded-md border px-3 py-2 min-h-[80px]"
                      value={reviewFeedback}
                      onChange={(e) => setReviewFeedback(e.target.value)}
                      placeholder={tx("What to improve", "ما يحتاج إلى تحسين")}
                    />
                  </label>
                  <label className="block text-sm">
                    {tx("Status", "الحالة")}
                    <select
                      className="mt-1 w-full rounded-md border px-3 py-2"
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value as "returned" | "needs_revision")}
                    >
                      <option value="returned">{tx("Returned", "أُعيد")}</option>
                      <option value="needs_revision">{tx("Needs revision", "يحتاج مراجعة")}</option>
                    </select>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={busy}
                      onClick={() => {
                        void (async () => {
                          setBusy(true);
                          try {
                            await studyApi.school.reviewStudent(monitorId, {
                              student_id: reviewFor,
                              grade: reviewGrade.trim() || undefined,
                              feedback: reviewFeedback.trim() || undefined,
                              status: reviewStatus,
                            });
                            toast.success(tx("Mark returned to student and parent", "أُعيدت الدرجة إلى الطالب وولي الأمر"));
                            setReviewFor(null);
                            setMonitor(await studyApi.school.monitor(monitorId));
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : tx("Review failed", "فشلت المراجعة"));
                          } finally {
                            setBusy(false);
                          }
                        })();
                      }}
                    >
                      {tx("Save mark", "حفظ الدرجة")}
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setReviewFor(null)}>
                      {tx("Cancel", "إلغاء")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "subscription" ? (
        <div className="rounded-xl border p-4 space-y-2 text-sm">
          <div>{tx("Mode", "الوضع")}: <strong>{statusLabel(status?.mode || "—")}</strong></div>
          <div>{tx("Option attached", "الخيار مرفق")}: {statusLabel(String(status?.has_option))}</div>
          <div>{tx("Package", "الباقة")}: {String(status?.package_name || status?.package_code || "—")}</div>
          <div>{tx("Renews", "يتجدد")}: {String(status?.renews_on || "—")}</div>
          <div>{tx("Days left", "الأيام المتبقية")}: {String(status?.days_until_renewal ?? "—")}</div>
          <p className="text-muted-foreground">
            {tx(
              "Pricing is controlled from the platform packages and the interactive_learning option.",
              "تُضبط الأسعار من باقات المنصة وخيار التعلم التفاعلي.",
            )}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function NewHomeworkForm({ onCreated }: { onCreated: () => void }) {
  useLang();
  const [classes, setClasses] = useState<{ id: number; name: string }[]>([]);
  const [classId, setClassId] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchClasses().then((rows) => {
      setClasses(rows);
      if (rows[0]) setClassId(String(rows[0].id));
    });
  }, []);

  const submit = async () => {
    if (!classId || !title.trim()) {
      toast.error(tx("Choose a class and enter a title", "اختر صفاً وأدخل عنواناً"));
      return;
    }
    setBusy(true);
    try {
      const t = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/learning/homework`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
        body: JSON.stringify({
          class_group_id: Number(classId),
          title: title.trim(),
          instructions: instructions.trim() || null,
          due_on: dueOn || null,
          submission_type: "file",
          status: "Published",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : tx("Could not create homework", "تعذّر إنشاء الواجب"));
      toast.success(tx("Homework published", "نُشر الواجب"));
      setTitle("");
      setInstructions("");
      onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 grid gap-2 rounded-xl border p-3 md:grid-cols-2">
      <div className="md:col-span-2 text-sm font-semibold">{tx("New homework", "واجب جديد")}</div>
      <select className="rounded-lg border px-3 py-2 text-sm" value={classId} onChange={(e) => setClassId(e.target.value)}>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <input className="rounded-lg border px-3 py-2 text-sm" placeholder={tx("Title", "العنوان")} value={title} onChange={(e) => setTitle(e.target.value)} />
      <input className="rounded-lg border px-3 py-2 text-sm" type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      <input className="rounded-lg border px-3 py-2 text-sm" placeholder={tx("Instructions", "التعليمات")} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      <Button size="sm" disabled={busy} onClick={() => void submit()}>
        {tx("Publish homework", "نشر الواجب")}
      </Button>
    </div>
  );
}
