import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { QuranSessionView } from "@/components/quran/QuranSessionView";
import { QuranFontPicker } from "@/components/quran/QuranFontPicker";
import { QuranPlanWizard } from "@/components/quran/QuranPlanWizard";
import { StudentRecitationPanel } from "@/components/quran/QuranRecitationPanel";
import { quranApi, type QuranChapter } from "@/lib/quran-api";
import { tx, useLang } from "@/lib/i18n";
import "@/styles/quran-studio.css";

export type QuranTab = "overview" | "today" | "plan" | "progress" | "homework" | "review";

const TABS: Array<{ id: QuranTab; label: string; ar: string }> = [
  { id: "overview", label: "Overview", ar: "نظرة عامة" },
  { id: "today", label: "Today", ar: "اليوم" },
  { id: "plan", label: "Plan", ar: "الخطة" },
  { id: "progress", label: "Progress", ar: "التقدم" },
  { id: "review", label: "Review", ar: "المراجعة" },
  { id: "homework", label: "Homework", ar: "الواجبات" },
];

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const STATUS_AR: Record<string, string> = {
  completed: "مكتملة",
  done: "مكتملة",
  in_progress: "قيد التنفيذ",
  started: "بدأت",
  pending: "بانتظار البدء",
  new: "جديد",
  recent: "حديث",
  older: "أقدم",
  learning: "قيد التعلم",
  mastered: "متقن",
  review: "مراجعة",
  needs_revision: "يحتاج مراجعة",
  needs_relearning: "يحتاج إعادة تعلم",
  assigned: "مُسند",
  submitted: "مُرسل",
};
/** Status / queue keys from the API, shown in the current UI language. */
const statusText = (s: string) => tx(s.replaceAll("_", " "), STATUS_AR[s] ?? s);

export function StudentQuran({
  initialTab = "overview",
  initialSessionId = null,
}: {
  initialTab?: QuranTab;
  initialSessionId?: number | null;
}) {
  const navigate = useNavigate();
  const { lang: uiLang } = useLang();
  const [tab, setTab] = useState<QuranTab>(initialTab);
  const [sessionId, setSessionId] = useState<number | null>(initialSessionId);

  const [plan, setPlan] = useState<{
    loaded: boolean;
    personalOk: boolean;
    programme: Record<string, unknown> | null;
  }>({ loaded: false, personalOk: false, programme: null });
  const [wizardOpen, setWizardOpen] = useState(false);
  const [contentKey, setContentKey] = useState(0);
  const loadPlan = async () => {
    try {
      const s = await quranApi.me.status();
      setPlan({
        loaded: true,
        personalOk: Boolean(s.personal_ok),
        programme: (s.programme as Record<string, unknown> | null) || null,
      });
    } catch {
      setPlan((p) => ({ ...p, loaded: true }));
    }
  };
  useEffect(() => {
    void loadPlan();
  }, []);
  // No personal plan yet: the wizard replaces every tab except school homework.
  const showWizard =
    plan.loaded && plan.personalOk && tab !== "homework" && (wizardOpen || !plan.programme);
  const wizardDone = async () => {
    setWizardOpen(false);
    await loadPlan();
    setContentKey((k) => k + 1);
    setTab("overview");
  };

  useEffect(() => setTab(initialTab), [initialTab]);
  useEffect(() => setSessionId(initialSessionId), [initialSessionId]);

  const openSession = (id: number) => {
    setSessionId(id);
    void navigate({
      to: "/dashboard/$page",
      params: { page: "quran" },
      search: { sid: id },
      replace: true,
    });
  };

  const closeSession = () => {
    setSessionId(null);
    void navigate({
      to: "/dashboard/$page",
      params: { page: "quran" },
      search: { qtab: "today" },
      replace: true,
    });
  };

  return (
    <div className="quran-studio quran-embed -mx-4 -mb-4 md:-mx-8" dir={uiLang === "ar" ? "rtl" : "ltr"}>
      {!sessionId ? (
        <div className="border-b border-[var(--q-line)] bg-[color-mix(in_srgb,var(--q-panel)_92%,transparent)] px-4 pt-2 md:px-8">
          <div className="mb-3">
            <h1 className="text-xl font-extrabold text-[var(--q-ink)]">{tx("Quran", "القرآن")}</h1>
            <p className="text-sm text-[var(--q-muted)]">{tx("Memorisation · revision · school homework", "الحفظ · المراجعة · واجبات المدرسة")}</p>
          </div>
          <div className="quran-top-bar">
            <div className="quran-top-tabs" role="tablist" aria-label={tx("Quran sections", "أقسام القرآن")}>
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={tab === t.id ? "on" : ""}
                  onClick={() => setTab(t.id)}
                >
                  {tx(t.label, t.ar)}
                </button>
              ))}
            </div>
            <QuranFontPicker />
          </div>
        </div>
      ) : null}
      <div key={contentKey} className={sessionId ? "px-4 py-3 md:px-6" : "px-4 py-5 md:px-8"}>
        {sessionId ? (
          <QuranSessionView sessionId={sessionId} onClose={closeSession} />
        ) : showWizard ? (
          <QuranPlanWizard
            programme={wizardOpen ? plan.programme : null}
            onDone={() => void wizardDone()}
            {...(wizardOpen ? { onCancel: () => setWizardOpen(false) } : {})}
          />
        ) : (
          <>
            {tab === "overview" ? <OverviewTab onGo={setTab} onOpenSession={openSession} /> : null}
            {tab === "today" ? <TodayTab onOpenSession={openSession} /> : null}
            {tab === "plan" ? (
              <PlanSummary
                programme={plan.programme}
                onEdit={() => setWizardOpen(true)}
                onChanged={() => void loadPlan()}
              />
            ) : null}
            {tab === "progress" ? <ProgressTab /> : null}
            {tab === "review" ? <StudentRecitationPanel /> : null}
            {tab === "homework" ? <HomeworkTab /> : null}
          </>
        )}
      </div>
    </div>
  );
}

function OverviewTab({
  onGo,
  onOpenSession,
}: {
  onGo: (t: QuranTab) => void;
  onOpenSession: (id: number) => void;
}) {
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [today, setToday] = useState<Record<string, unknown> | null>(null);
  const [chapters, setChapters] = useState<QuranChapter[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);

  const refresh = async () => {
    const [s, r, t, c] = await Promise.all([
      quranApi.me.status(),
      quranApi.me.reciters().catch(() => ({ reciters: [] as Array<Record<string, unknown>> })),
      quranApi.me.today().catch(() => null),
      quranApi.me.chapters().catch(() => ({ chapters: [] as QuranChapter[] })),
    ]);
    setStatus(s);
    setReciters(r.reciters || []);
    setToday(t);
    setChapters(c.chapters || []);
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const programme = status?.programme as Record<string, unknown> | null | undefined;
  const session = (today?.session || null) as Record<string, unknown> | null;
  const currentReciterId = Number(programme?.reciter_id || "") || "";

  const changeReciter = async (reciterId: number) => {
    setBusy(true);
    setError("");
    try {
      await quranApi.me.adjust({ reciter_id: reciterId });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sessionOpen =
    session?.id && !["completed", "done"].includes(String(session.status || "").toLowerCase());

  // What the student is working on now, taken from the real plan and today's session.
  const chapterByNo = new Map(chapters.map((c) => [c.chapter_number, c]));
  const payload = (session?.payload || {}) as Record<string, unknown>;
  const keysOf = (k: string) => ((payload[k] as string[] | undefined) || []).filter(Boolean);
  const focusKeys = keysOf("new").length ? keysOf("new") : keysOf("all");
  const parse = (k: string) => k.split(":").map(Number) as [number, number];
  let focusChapter = 0;
  let ayahFrom = 0;
  let ayahTo = 0;
  if (focusKeys.length) {
    focusChapter = parse(focusKeys[0]!)[0];
    const nums = focusKeys.map(parse).filter(([c]) => c === focusChapter).map(([, v]) => v);
    ayahFrom = Math.min(...nums);
    ayahTo = Math.max(...nums);
  } else if (programme?.goal_kind === "surah" && programme.goal_chapter) {
    focusChapter = Number(programme.goal_chapter);
  }
  const goalKind = String(programme?.goal_kind || "");
  const goalLabel =
    goalKind === "juz"
      ? tr(`Juz ${programme?.goal_juz}`, `الجزء ${programme?.goal_juz}`)
      : goalKind === "juz_amma"
        ? tr("Juz Amma", "جزء عمّ")
        : goalKind === "full"
          ? tr("The whole Quran", "القرآن كاملاً")
          : "";
  const focusInfo = focusChapter ? chapterByNo.get(focusChapter) : undefined;
  const lessonInfo = today?.lesson as { number?: number; total?: number } | undefined;
  const startsOn = String(programme?.starts_on || "");
  const notStarted = Boolean(startsOn) && startsOn > new Date().toISOString().slice(0, 10);

  const continueSession = async () => {
    if (status && !status.personal_ok) {
      setError(String(status.personal_reason || tx("Quran personal mode is locked.", "وضع القرآن الشخصي مقفل.")));
      return;
    }
    if (!programme) {
      setError(tx("Create a personal plan first (Plan tab), then continue memorisation.", "أنشئ خطة شخصية أولًا (تبويب الخطة)، ثم تابع الحفظ."));
      onGo("plan");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // Never reopen a finished session — step buttons are locked there.
      if (sessionOpen) {
        onOpenSession(Number(session!.id));
        return;
      }
      // A finished lesson today → continue with the next chunk of the surah.
      const started = session?.id ? await quranApi.me.nextLesson() : await quranApi.me.startSession();
      const sid = (started.session as { id?: number } | undefined)?.id;
      if (!sid) {
        setError(tx("Session started but no session id returned. Please retry.", "بدأت الجلسة لكن لم يصل رقمها. حاول مرة أخرى."));
        return;
      }
      onOpenSession(Number(sid));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {error ? <p className="muted" style={{ color: "var(--q-rose)" }}>{error}</p> : null}
      {status && !status.personal_ok ? (
        <div className="card-pad">
          <h2>{tx("Quran locked", "القرآن مقفل")}</h2>
          <p className="muted">{String(status.personal_reason || tx("Quran is not available yet.", "القرآن غير متاح بعد."))}</p>
        </div>
      ) : null}

      <div className="self-quran-hero">
        <div className="eyebrow">{programme ? tr("Your current lesson", "درسك الحالي") : tr("Your plan", "خطتك")}</div>
        <h2 className="self-surah" lang="ar" dir="rtl">
          {programme
            ? focusInfo
              ? `سورة ${focusInfo.name_arabic}`
              : goalLabel || "…"
            : tx("Memorisation plan", "خطة الحفظ")}
        </h2>
        <p className="muted" style={{ textAlign: "right", direction: "rtl" }}>
          {programme
            ? [
                focusInfo ? (isAr ? `سورة ${focusInfo.name_arabic}` : focusInfo.name_simple) : null,
                ayahFrom ? tr(`ayah ${ayahFrom}–${ayahTo}`, `الآيات ${ayahFrom}–${ayahTo}`) : null,
                lessonInfo?.total ? tr(`lesson ${lessonInfo.number} of ${lessonInfo.total}`, `الدرس ${lessonInfo.number} من ${lessonInfo.total}`) : null,
                goalLabel ? tr(`goal: ${goalLabel}`, `الهدف: ${goalLabel}`) : null,
                String(programme.status) === "paused" ? tr("paused", "متوقفة مؤقتاً") : null,
                notStarted ? tr(`starts on ${startsOn}`, `تبدأ في ${startsOn}`) : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : tr("Create a personal plan to start", "أنشئ خطة شخصية للبدء")}
        </p>
        <div className="row" style={{ marginTop: 16 }}>
          <div>
            <small className="muted">{tx("Today's session", "جلسة اليوم")}</small>
            <b style={{ display: "block" }}>
              {session ? `${tx("Session", "الجلسة")} #${String(session.id)} · ${statusText(String(session.status))}` : tx("No session yet", "لا توجد جلسة بعد")}
            </b>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => void continueSession()}
          >
            {busy
              ? tx("Opening…", "جارٍ الفتح…")
              : sessionOpen
                ? tx("Continue memorisation", "تابع الحفظ")
                : session?.id
                  ? tx("Next lesson ▶", "الدرس التالي ◀")
                  : tx("Start memorisation", "ابدأ الحفظ")}
          </button>
        </div>
        {!programme ? (
          <p className="muted" style={{ marginTop: 10, textAlign: "center" }}>
            {tx("Tip: open", "نصيحة: افتح")} <button type="button" className="btn soft" style={{ marginInline: 4 }} onClick={() => onGo("plan")}>{tx("Plan", "الخطة")}</button> {tx("first if Continue asks you to.", "أولًا إذا طُلب منك ذلك.")}
          </p>
        ) : null}
      </div>

      <div className="card-pad">
        <div className="list-item">
          <div className="list-body">
            <b>{tx("Today / revision", "اليوم / المراجعة")}</b>
            <small>{tx("New ayahs + revision queue", "آيات جديدة + قائمة المراجعة")}</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("today")}>
            {tx("Open", "فتح")}
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>{tx("Personal plan", "الخطة الشخصية")}</b>
            <small>{tx("Days, goal, reciter", "الأيام، الهدف، القارئ")}</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("plan")}>
            {tx("Open", "فتح")}
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>{tx("Progress", "التقدم")}</b>
            <small>{tx("Ayah mastery", "إتقان الآيات")}</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("progress")}>
            {tx("Open", "فتح")}
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>{tx("School homework", "واجبات المدرسة")}</b>
            <small>{tx("Teacher assignments", "واجبات المعلم")}</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("homework")}>
            {tx("Open", "فتح")}
          </button>
        </div>

        {status?.personal_ok && reciters.length ? (
          <div style={{ marginTop: 12 }}>
            <label htmlFor="dash-quran-reciter" className="muted" style={{ display: "block", marginBottom: 6 }}>
              {tx("Reciter", "القارئ")}
            </label>
            <select
              id="dash-quran-reciter"
              className="self-reciter"
              disabled={busy || !programme}
              value={currentReciterId}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v) void changeReciter(v);
              }}
            >
              {!currentReciterId ? <option value="">{tx("Default (Maher)", "الافتراضي (ماهر)")}</option> : null}
              {reciters.map((r) => (
                <option key={String(r.id)} value={Number(r.id)}>
                  {String(r.name_en)}
                  {r.is_default ? tx(" · default", " · افتراضي") : ""}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TodayTab({ onOpenSession }: { onOpenSession: (id: number) => void }) {
  const [today, setToday] = useState<Record<string, unknown> | null>(null);
  const [revision, setRevision] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([quranApi.me.today(), quranApi.me.revision()])
      .then(([t, r]) => {
        setToday(t);
        setRevision(r);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const queue = (today?.queue || {}) as Record<string, unknown>;
  const session = today?.session as { id?: number; status?: string } | null;
  const sessionOpen =
    session?.id && !["completed", "done"].includes(String(session.status || "").toLowerCase());

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      if (sessionOpen) {
        onOpenSession(Number(session!.id));
        return;
      }
      const out = await quranApi.me.startSession();
      const sid = Number((out.session as { id: number }).id);
      onOpenSession(sid);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sessionFinished = Boolean(session?.id) && !sessionOpen;
  const lessonInfo = today?.lesson as { number?: number; total?: number } | undefined;
  const lessonNumber = Number(lessonInfo?.number || 1);
  const lessonTotal = Number(lessonInfo?.total || 0);
  const startNext = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await quranApi.me.nextLesson();
      const sid = Number((out.session as { id: number }).id);
      onOpenSession(sid);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-extrabold">
        {tx("Today's revision", "مراجعة اليوم")}
        {lessonTotal > 0 ? (
          <span className="lesson-chip" dir="ltr" style={{ marginInlineStart: 10 }}>
            {tx("Lesson", "الدرس")} {lessonNumber} / {lessonTotal}
          </span>
        ) : null}
      </h2>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!today?.programme ? (
        <p className="text-sm text-muted-foreground">{tx("No plan yet — open the Plan tab to create one.", "لا توجد خطة بعد — افتح تبويب الخطة لإنشائها.")}</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["new", "recent", "older"] as const).map((k) => (
              <div key={k} className="card-pad" style={{ marginTop: 0 }}>
                <div className="text-xs uppercase text-muted-foreground">{statusText(k)}</div>
                <div className="mt-1 font-mono text-sm">{((queue[k] as string[]) || []).join(", ") || "—"}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {sessionFinished ? (
              <>
                <Button disabled={busy} onClick={() => void startNext()}>
                  {tx("Next lesson ▶", "الدرس التالي ◀")}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void start()}>
                  {tx("Repeat this lesson", "أعد هذا الدرس")}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => void start()}>
                {sessionOpen ? tx("Continue today's session", "تابع جلسة اليوم") : tx("Start today's session", "ابدأ جلسة اليوم")}
              </Button>
            )}
            {sessionOpen ? (
              <Button variant="outline" onClick={() => onOpenSession(Number(session!.id))}>
                {tx("Open session", "افتح الجلسة")} #{session!.id}
              </Button>
            ) : null}
          </div>
        </>
      )}
      <div className="card-pad">
        <h2>{tx("Overdue queue", "المراجعات المتأخرة")}</h2>
        <ul className="mt-2 space-y-1 text-sm font-mono">
          {((revision?.due as Array<Record<string, unknown>>) || []).slice(0, 30).map((d) => (
            <li key={String(d.verse_key)}>
              {String(d.verse_key)} · {statusText(String(d.status))} · {tx("due", "موعدها")} {String(d.due_at || "")}
            </li>
          ))}
          {!((revision?.due as unknown[]) || []).length ? (
            <li className="text-muted-foreground">{tx("Nothing overdue", "لا توجد مراجعات متأخرة")}</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

function PlanSummary({
  programme,
  onEdit,
  onChanged,
}: {
  programme: Record<string, unknown> | null;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chapterName, setChapterName] = useState("");

  useEffect(() => {
    const n = Number(programme?.goal_chapter || 0);
    if (programme?.goal_kind !== "surah" || !n) return;
    void quranApi.me
      .chapters()
      .then((c) => {
        const ch = (c.chapters || []).find((x) => x.chapter_number === n);
        if (ch) setChapterName(isAr ? `سورة ${ch.name_arabic}` : ch.name_simple);
      })
      .catch(() => undefined);
  }, [programme?.goal_kind, programme?.goal_chapter, isAr]);

  if (!programme) return null;
  const paused = String(programme.status) === "paused";
  const days = (Array.isArray(programme.days) ? (programme.days as number[]) : []).map((d) =>
    isAr ? ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"][d] : DAY_LABELS[d],
  );
  const kind = String(programme.goal_kind || "surah");
  const goal =
    kind === "juz"
      ? tr(`Juz ${programme.goal_juz}`, `الجزء ${programme.goal_juz}`)
      : kind === "juz_amma"
        ? tr("Juz Amma", "جزء عمّ")
        : kind === "full"
          ? tr("The whole Quran", "القرآن كاملاً")
          : chapterName || tr(`Surah ${programme.goal_chapter}`, `سورة ${programme.goal_chapter}`);
  const priors = (programme.priors as Array<Record<string, unknown>>) || [];

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      if (paused) await quranApi.me.resume();
      else await quranApi.me.pause();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const rows: Array<[string, string]> = [
    [tr("Goal", "الهدف"), goal],
    [tr("Track", "المسار"), String(programme.track || "self_study").replaceAll("_", " ")],
    [tr("Learning days", "أيام التعلم"), days.join(" · ") || "—"],
    [tr("Daily session", "مدة الحصة"), tr(`${programme.session_minutes} min`, `${programme.session_minutes} دقيقة`)],
    [tr("New ayahs per study day", "آيات جديدة في كل يوم"), String(programme.target_ayahs ?? "—")],
    [tr("Start date", "تاريخ البدء"), String(programme.starts_on || "—")],
    [tr("Reminder", "التذكير"), String(programme.reminder_time || tr("None", "بدون"))],
    [tr("Already memorised", "المحفوظ السابق"), priors.length ? tr(`${priors.length} surahs/ranges`, `${priors.length} سورة/نطاق`) : tr("None", "لا شيء")],
  ];

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-3xl border border-[#dce7e3] bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold">{tr("My personal plan", "خطتي الشخصية")}</h2>
          <span
            className="rounded-full px-3 py-0.5 text-xs font-bold"
            style={paused ? { background: "#fff8e5", color: "#8a6a12" } : { background: "#e6f5f6", color: "#0c5f6a" }}
          >
            {paused ? tr("Paused", "متوقفة مؤقتاً") : tr("Active", "نشطة")}
          </span>
        </div>
        <dl className="mt-4 divide-y divide-[#edf1ef]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
              <dt className="text-[#5d746c]">{k}</dt>
              <dd className="font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
        {error ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{error}</p> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl px-5 py-2.5 font-bold text-white"
            style={{ background: "#11818f", boxShadow: "0 4px 0 #0c5f6a" }}
          >
            {tr("Edit plan", "تعديل الخطة")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggle()}
            className="rounded-xl border border-[#d9e5e1] bg-white px-5 py-2.5 font-bold text-[#31575a]"
          >
            {paused ? tr("Resume plan", "استئناف الخطة") : tr("Pause plan", "إيقاف مؤقت")}
          </button>
        </div>
        <p className="mt-3 text-xs text-[#5d746c]">
          {tr(
            "Editing keeps everything you have memorised. Only future lessons change.",
            "التعديل يحتفظ بكل ما حفظته. تتغير الحصص القادمة فقط.",
          )}
        </p>
      </div>
    </div>
  );
}

function ProgressTab() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void quranApi.me
      .progress()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const byStatus = (data?.by_status || {}) as Record<string, number>;
  const byChapter = (data?.by_chapter || []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-extrabold">{tx("Progress", "التقدم")}</h2>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <p className="text-sm text-muted-foreground">{tx("Total ayahs tracked:", "إجمالي الآيات المتابعة:")} {String(data?.total_cards ?? 0)}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(byStatus).map(([k, v]) => (
          <div key={k} className="rounded-lg border px-3 py-2 text-sm">
            <span className="font-medium">{statusText(k)}</span>: {v}
          </div>
        ))}
      </div>
      <div className="overflow-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-start text-xs text-muted-foreground">
              <th className="p-3 text-start">{tx("Surah", "السورة")}</th>
              <th className="p-3 text-start">{tx("Total", "المجموع")}</th>
              <th className="p-3 text-start">{tx("Mastered", "متقن")}</th>
              <th className="p-3 text-start">{tx("Learning", "قيد التعلم")}</th>
            </tr>
          </thead>
          <tbody>
            {byChapter.map((r) => (
              <tr key={String(r.chapter_number)} className="border-b">
                <td className="p-3">{String(r.chapter_number)}</td>
                <td className="p-3">{String(r.total)}</td>
                <td className="p-3">{String(r.mastered)}</td>
                <td className="p-3">{String(r.learning)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HomeworkTab() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    void quranApi.student
      .mine()
      .then((r) => {
        setRows(r.assignments || []);
        setReadOnly(Boolean(r.read_only));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold">{tx("Quran homework", "واجبات القرآن")}</h2>
        <p className="text-sm text-muted-foreground">
          {readOnly ? tx("Parent view (read only)", "عرض ولي الأمر (للقراءة فقط)") : tx("Memorisation and recitation sessions", "جلسات الحفظ والتسميع")}
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!rows.length && !error ? (
        <p className="text-sm text-muted-foreground">{tx("No Quran homework has been published yet.", "لا توجد واجبات قرآن منشورة حالياً.")}</p>
      ) : null}
      <div className="space-y-3">
        {rows.map((a) => {
          const session = a.session as Record<string, unknown> | null;
          const assessment = a.assessment as Record<string, unknown> | null;
          return (
            <div key={String(a.id)} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{String(a.title)}</div>
                  <div className="mt-1 text-xs text-muted-foreground" dir="ltr">
                    {tx("Surah", "سورة")} {String(a.chapter_number)} · {tx("ayah", "الآيات")} {String(a.ayah_from)}–{String(a.ayah_to)} ·{" "}
                    {String(a.class_name || "")}
                  </div>
                  <div className="mt-1 text-xs">
                    {session ? `${tx("Session:", "الجلسة:")} ${statusText(String(session.status))} / ${String(session.current_step)}` : tx("Not started", "لم تبدأ")}
                    {assessment ? ` · ${tx("Assessment:", "التقييم:")} ${statusText(String(assessment.status))}` : ""}
                  </div>
                </div>
                <Button asChild size="sm">
                  <Link to="/study/quran/homework/$id" params={{ id: String(a.id) }}>
                    {tx("Open", "فتح")}
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
