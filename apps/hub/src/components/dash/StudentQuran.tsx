import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { QuranSessionView } from "@/components/quran/QuranSessionView";
import { QuranFontPicker } from "@/components/quran/QuranFontPicker";
import { quranApi } from "@/lib/quran-api";
import "@/styles/quran-studio.css";

export type QuranTab = "overview" | "today" | "plan" | "progress" | "homework";

const TABS: Array<{ id: QuranTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "today", label: "Today" },
  { id: "plan", label: "Plan" },
  { id: "progress", label: "Progress" },
  { id: "homework", label: "Homework" },
];

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function StudentQuran({
  initialTab = "overview",
  initialSessionId = null,
}: {
  initialTab?: QuranTab;
  initialSessionId?: number | null;
}) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<QuranTab>(initialTab);
  const [sessionId, setSessionId] = useState<number | null>(initialSessionId);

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
    <div className="quran-studio quran-embed -mx-4 -mb-4 md:-mx-8" dir="ltr">
      {!sessionId ? (
        <div className="border-b border-[var(--q-line)] bg-[color-mix(in_srgb,var(--q-panel)_92%,transparent)] px-4 pt-2 md:px-8">
          <div className="mb-3">
            <h1 className="text-xl font-extrabold text-[var(--q-ink)]">Quran</h1>
            <p className="text-sm text-[var(--q-muted)]">Memorisation · revision · school homework</p>
          </div>
          <div className="quran-top-bar">
            <div className="quran-top-tabs" role="tablist" aria-label="Quran sections">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={tab === t.id ? "on" : ""}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <QuranFontPicker />
          </div>
        </div>
      ) : null}
      <div className={sessionId ? "px-4 py-3 md:px-6" : "px-4 py-5 md:px-8"}>
        {sessionId ? (
          <QuranSessionView sessionId={sessionId} onClose={closeSession} />
        ) : (
          <>
            {tab === "overview" ? <OverviewTab onGo={setTab} onOpenSession={openSession} /> : null}
            {tab === "today" ? <TodayTab onOpenSession={openSession} /> : null}
            {tab === "plan" ? <PlanTab /> : null}
            {tab === "progress" ? <ProgressTab /> : null}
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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    const [s, r, t] = await Promise.all([
      quranApi.me.status(),
      quranApi.me.reciters().catch(() => ({ reciters: [] as Array<Record<string, unknown>> })),
      quranApi.me.today().catch(() => null),
    ]);
    setStatus(s);
    setReciters(r.reciters || []);
    setToday(t);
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

  const continueSession = async () => {
    if (status && !status.personal_ok) {
      setError(String(status.personal_reason || "Quran personal mode is locked."));
      return;
    }
    if (!programme) {
      setError("Create a Personal plan first (Plan tab), then continue memorisation.");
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
        setError("Session started but no session id returned. Please retry.");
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
          <h2>Quran locked</h2>
          <p className="muted">{String(status.personal_reason || "Quran is not available yet.")}</p>
        </div>
      ) : null}

      <div className="self-quran-hero">
        <div className="eyebrow">Current Surah</div>
        <h2 className="self-surah" lang="ar" dir="rtl">
          الفاتحة
        </h2>
        <p className="muted" style={{ textAlign: "center" }}>
          {programme
            ? `${String(programme.status)} · ${String(programme.goal_kind || "personal plan")}`
            : "Create a personal plan to start"}
        </p>
        <div className="row" style={{ marginTop: 16 }}>
          <div>
            <small className="muted">Today&apos;s session</small>
            <b style={{ display: "block" }}>
              {session ? `Session #${String(session.id)} · ${String(session.status)}` : "No session yet"}
            </b>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => void continueSession()}
          >
            {busy
              ? "Opening…"
              : sessionOpen
                ? "Continue memorisation"
                : session?.id
                  ? "Next lesson ▶"
                  : "Start memorisation"}
          </button>
        </div>
        {!programme ? (
          <p className="muted" style={{ marginTop: 10, textAlign: "center" }}>
            Tip: open <button type="button" className="btn soft" style={{ marginInline: 4 }} onClick={() => onGo("plan")}>Plan</button> first if Continue asks you to.
          </p>
        ) : null}
      </div>

      <div className="card-pad">
        <div className="list-item">
          <div className="list-body">
            <b>Today / revision</b>
            <small>New ayahs + SRS queue</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("today")}>
            Open
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>Personal plan</b>
            <small>Days, goal, reciter</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("plan")}>
            Open
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>Progress</b>
            <small>Ayah mastery</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("progress")}>
            Open
          </button>
        </div>
        <div className="list-item">
          <div className="list-body">
            <b>School homework</b>
            <small>Teacher assignments</small>
          </div>
          <button type="button" className="btn soft" onClick={() => onGo("homework")}>
            Open
          </button>
        </div>

        {status?.personal_ok && reciters.length ? (
          <div style={{ marginTop: 12 }}>
            <label htmlFor="dash-quran-reciter" className="muted" style={{ display: "block", marginBottom: 6 }}>
              Reciter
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
              {!currentReciterId ? <option value="">Default (Maher)</option> : null}
              {reciters.map((r) => (
                <option key={String(r.id)} value={Number(r.id)}>
                  {String(r.name_en)}
                  {r.is_default ? " · default" : ""}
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
        Today&apos;s revision
        {lessonTotal > 0 ? (
          <span className="lesson-chip" dir="ltr" style={{ marginInlineStart: 10 }}>
            Lesson {lessonNumber} / {lessonTotal}
          </span>
        ) : null}
      </h2>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!today?.programme ? (
        <p className="text-sm text-muted-foreground">No programme yet — open the Plan tab to create one.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["new", "recent", "older"] as const).map((k) => (
              <div key={k} className="card-pad" style={{ marginTop: 0 }}>
                <div className="text-xs uppercase text-muted-foreground">{k}</div>
                <div className="mt-1 font-mono text-sm">{((queue[k] as string[]) || []).join(", ") || "—"}</div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {sessionFinished ? (
              <>
                <Button disabled={busy} onClick={() => void startNext()}>
                  Next lesson ▶
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void start()}>
                  Repeat this lesson
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => void start()}>
                {sessionOpen ? "Continue today's session" : "Start today's session"}
              </Button>
            )}
            {sessionOpen ? (
              <Button variant="outline" onClick={() => onOpenSession(Number(session!.id))}>
                Open session #{session!.id}
              </Button>
            ) : null}
          </div>
        </>
      )}
      <div className="card-pad">
        <h2>Overdue queue</h2>
        <ul className="mt-2 space-y-1 text-sm font-mono">
          {((revision?.due as Array<Record<string, unknown>>) || []).slice(0, 30).map((d) => (
            <li key={String(d.verse_key)}>
              {String(d.verse_key)} · {String(d.status)} · due {String(d.due_at || "")}
            </li>
          ))}
          {!((revision?.due as unknown[]) || []).length ? (
            <li className="text-muted-foreground">Nothing overdue</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}

function PlanTab() {
  const [programme, setProgramme] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [chapters, setChapters] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    level: "beginner",
    goal_kind: "surah",
    goal_chapter: 1,
    goal_juz: 30,
    days: [0, 1, 2, 3, 4, 5, 6] as number[],
    session_minutes: 15,
    target_ayahs: 5,
    new_limit: 5,
    reciter_id: "" as number | "",
    reminder_time: "17:00",
  });

  const refresh = async () => {
    const [p, r, c] = await Promise.all([
      quranApi.me.getProgramme(),
      quranApi.me.reciters().catch(() => ({ reciters: [] })),
      quranApi.me.chapters().catch(() => ({ chapters: [] })),
    ]);
    setProgramme(p.programme);
    setReciters(r.reciters || []);
    setChapters((c.chapters || []) as Array<Record<string, unknown>>);
    if (p.programme) {
      const prog = p.programme;
      setForm((f) => ({
        ...f,
        level: String(prog.level || "beginner"),
        goal_kind: String(prog.goal_kind || "surah"),
        goal_chapter: Number(prog.goal_chapter || 1),
        goal_juz: Number(prog.goal_juz || 30),
        days: Array.isArray(prog.days) ? (prog.days as number[]) : f.days,
        session_minutes: Number(prog.session_minutes || 15),
        target_ayahs: Number(prog.target_ayahs || 5),
        new_limit: Number(prog.new_limit || 5),
        reciter_id: (prog.reciter_id as number) || "",
        reminder_time: String(prog.reminder_time || "17:00"),
      }));
    }
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const save = async () => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await quranApi.me.putProgramme({
        ...form,
        reciter_id: form.reciter_id === "" ? null : form.reciter_id,
        priors: [],
      });
      await refresh();
      setNotice(programme ? "Plan saved." : "Plan created. Open Today to start.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const chapter =
    chapters.find((ch) => Number(ch.chapter_number) === Number(form.goal_chapter)) || null;
  const daySummary =
    form.days.length === 7
      ? "Every day"
      : form.days.length
        ? form.days.map((d) => DAY_LABELS[d]).join(" · ")
        : "No days selected";

  return (
    <div className="plan-wrap">
      <div className="plan-hero">
        <div className="eyebrow">{programme ? "Your plan" : "Set up your plan"}</div>
        <h2 className="self-surah" lang="ar" dir="rtl">
          {chapter ? String(chapter.name_arabic || chapter.name_simple) : "خطة الحفظ"}
        </h2>
        <p className="muted self-quran-meta">
          {form.goal_kind === "juz"
            ? `Juz ${form.goal_juz}`
            : chapter
              ? `${String(chapter.name_simple)} · Surah ${form.goal_chapter}`
              : `Surah ${form.goal_chapter}`}
          {" · "}
          {form.session_minutes} min
          {" · "}
          {daySummary}
        </p>
      </div>

      {error ? (
        <div className="session-banner bad" role="alert">
          <div>
            <b>Could not save plan</b>
            <p>{error}</p>
          </div>
        </div>
      ) : null}
      {notice ? <div className="session-banner ok">{notice}</div> : null}

      <div className="plan-grid">
        <section className="plan-card">
          <div className="eyebrow">Goal</div>
          <h3>What are you memorising?</h3>
          <div className="plan-fields">
            <label className="plan-field">
              <span>Level</span>
              <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>
            <label className="plan-field">
              <span>Goal type</span>
              <select
                value={form.goal_kind}
                onChange={(e) => setForm({ ...form, goal_kind: e.target.value })}
              >
                <option value="surah">Surah</option>
                <option value="juz">Juz</option>
              </select>
            </label>
            {form.goal_kind === "juz" ? (
              <label className="plan-field">
                <span>Juz number</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.goal_juz}
                  onChange={(e) => setForm({ ...form, goal_juz: Number(e.target.value) })}
                />
              </label>
            ) : (
              <label className="plan-field plan-field-wide">
                <span>Surah</span>
                <select
                  value={form.goal_chapter}
                  onChange={(e) => setForm({ ...form, goal_chapter: Number(e.target.value) })}
                >
                  {chapters.length
                    ? chapters.map((ch) => (
                        <option key={String(ch.chapter_number)} value={Number(ch.chapter_number)}>
                          {Number(ch.chapter_number)}. {String(ch.name_simple)} —{" "}
                          {String(ch.name_arabic || "")}
                        </option>
                      ))
                    : Array.from({ length: 114 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          Surah {i + 1}
                        </option>
                      ))}
                </select>
              </label>
            )}
          </div>
        </section>

        <section className="plan-card">
          <div className="eyebrow">Routine</div>
          <h3>When and how long?</h3>
          <div className="plan-fields">
            <label className="plan-field">
              <span>Session minutes</span>
              <input
                type="number"
                min={5}
                max={120}
                value={form.session_minutes}
                onChange={(e) => setForm({ ...form, session_minutes: Number(e.target.value) })}
              />
            </label>
            <label className="plan-field">
              <span>New ayahs / day</span>
              <input
                type="number"
                min={1}
                max={40}
                value={form.target_ayahs}
                onChange={(e) =>
                  setForm({
                    ...form,
                    target_ayahs: Number(e.target.value),
                    new_limit: Number(e.target.value),
                  })
                }
              />
            </label>
            <label className="plan-field">
              <span>Reminder</span>
              <input
                type="time"
                value={form.reminder_time}
                onChange={(e) => setForm({ ...form, reminder_time: e.target.value })}
              />
            </label>
            <div className="plan-field plan-field-wide">
              <span>Learning days</span>
              <div className="plan-days">
                {DAY_LABELS.map((label, i) => {
                  const on = form.days.includes(i);
                  return (
                    <button
                      key={label}
                      type="button"
                      className={on ? "on" : ""}
                      onClick={() =>
                        setForm({
                          ...form,
                          days: on
                            ? form.days.filter((d) => d !== i)
                            : [...form.days, i].sort((a, b) => a - b),
                        })
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        <section className="plan-card">
          <div className="eyebrow">Voice</div>
          <h3>Reciter</h3>
          <div className="plan-fields">
            <label className="plan-field plan-field-wide">
              <span>Preferred reciter</span>
              <select
                value={form.reciter_id}
                onChange={(e) =>
                  setForm({ ...form, reciter_id: e.target.value ? Number(e.target.value) : "" })
                }
              >
                <option value="">Platform default</option>
                {reciters.map((r) => (
                  <option key={String(r.id)} value={Number(r.id)}>
                    {String(r.name_en)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
      </div>

      <div className="plan-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : programme ? "Save plan" : "Create plan"}
        </button>
        {!form.days.length ? (
          <span className="muted">Pick at least one learning day.</span>
        ) : (
          <span className="muted">Changes apply to your next memorisation session.</span>
        )}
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
      <h2 className="text-lg font-extrabold">Progress</h2>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <p className="text-sm text-muted-foreground">Total cards: {String(data?.total_cards ?? 0)}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(byStatus).map(([k, v]) => (
          <div key={k} className="rounded-lg border px-3 py-2 text-sm">
            <span className="font-medium">{k}</span>: {v}
          </div>
        ))}
      </div>
      <div className="overflow-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="p-3">Surah</th>
              <th className="p-3">Total</th>
              <th className="p-3">Mastered</th>
              <th className="p-3">Learning</th>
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
    <div className="space-y-4" dir="rtl">
      <div>
        <h2 className="text-lg font-extrabold">واجبات القرآن</h2>
        <p className="text-sm text-muted-foreground">
          {readOnly ? "عرض ولي الأمر (للقراءة فقط)" : "جلسات الحفظ والتسميع"}
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!rows.length && !error ? (
        <p className="text-sm text-muted-foreground">لا توجد واجبات قرآن منشورة حالياً.</p>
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
                    Surah {String(a.chapter_number)} · ayah {String(a.ayah_from)}–{String(a.ayah_to)} ·{" "}
                    {String(a.class_name || "")}
                  </div>
                  <div className="mt-1 text-xs">
                    {session ? `Session: ${String(session.status)} / ${String(session.current_step)}` : "Not started"}
                    {assessment ? ` · Assessment: ${String(assessment.status)}` : ""}
                  </div>
                </div>
                <Button asChild size="sm">
                  <Link to="/study/quran/homework/$id" params={{ id: String(a.id) }}>
                    فتح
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
