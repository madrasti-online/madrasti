import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { quranApi, type QuranChapter } from "@/lib/quran-api";
import { useLang } from "@/lib/i18n";
import quranIcon from "@/assets/self-study/quran-icon.jpg";

type Level = "beginner" | "some" | "advanced";
type GoalKind = "surah" | "juz_amma" | "juz" | "full";
type Prior = { chapter_number: number; ayah_from: number; ayah_to: number };

type Draft = {
  reads: "yes" | "help" | "";
  level: Level | "";
  priors: Prior[];
  goal_kind: GoalKind | "";
  goal_chapter: number;
  goal_juz: number;
  days: number[];
  minutes: number;
  starts_on: string;
  reminder: string;
  reciter_id: number | "";
  goal: "memorize" | "revision" | "consolidation" | "";
  track: "self_study" | "async_muhaffiz" | "live_muhaffiz" | "";
};

type Preview = {
  goal_ayahs: number;
  known_in_goal: number;
  remaining_ayahs: number;
  revision_pool_ayahs: number;
  starting_point: string | null;
  days: number[];
  session_minutes: number;
  weekly_minutes: number;
  target_ayahs: number;
  study_days_needed: number;
  weeks_needed: number | null;
  starts_on: string;
  first_week: Array<{ date: string; weekday: number; new_from: string | null; new_to: string | null; new_count: number }>;
  priors: Prior[];
};

const BRAND = "#11818f";
const DEEP = "#0c5f6a";
const SOFT = "#e6f5f6";

const DAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"];
/** Juz that start and end exactly on surah boundaries, so they can be picked as whole surahs. */
const JUZ_SHORTCUTS: Array<{ juz: number; from: number; to: number }> = [
  { juz: 30, from: 78, to: 114 },
  { juz: 29, from: 67, to: 77 },
  { juz: 28, from: 58, to: 66 },
];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function draftFromProgramme(p: Record<string, unknown> | null): Draft {
  const base: Draft = {
    reads: "",
    level: "",
    priors: [],
    goal_kind: "",
    goal_chapter: 1,
    goal_juz: 30,
    days: [0, 1, 2, 3, 4],
    minutes: 15,
    starts_on: todayIso(),
    reminder: "",
    reciter_id: "",
    goal: "memorize",
    track: "self_study",
  };
  if (!p) return base;
  const level = String(p.level || "");
  return {
    ...base,
    reads: p.reads_independently === true ? "yes" : p.reads_independently === false ? "help" : "",
    level: level === "beginner" || level === "some" || level === "advanced" ? level : "",
    priors: Array.isArray(p.priors) ? (p.priors as Prior[]) : [],
    goal_kind: (["surah", "juz_amma", "juz", "full"].includes(String(p.goal_kind)) ? p.goal_kind : "") as GoalKind | "",
    goal_chapter: Number(p.goal_chapter || 1),
    goal_juz: Number(p.goal_juz || 30),
    days: Array.isArray(p.days) && (p.days as number[]).length ? (p.days as number[]) : base.days,
    minutes: Number(p.session_minutes || 15),
    starts_on: String(p.starts_on || todayIso()),
    reminder: String(p.reminder_time || ""),
    reciter_id: Number(p.reciter_id || 0) || "",
    goal: (["memorize", "revision", "consolidation"].includes(String(p.goal)) ? p.goal : "memorize") as Draft["goal"],
    track: (["self_study", "async_muhaffiz", "live_muhaffiz"].includes(String(p.track))
      ? p.track
      : "self_study") as Draft["track"],
  };
}

function Choice({
  on,
  icon,
  title,
  sub,
  onClick,
}: {
  on: boolean;
  icon: string;
  title: string;
  sub?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="flex min-h-[84px] items-center gap-3 rounded-2xl border-2 bg-white p-4 text-start transition-colors"
      style={on ? { borderColor: BRAND, background: SOFT } : { borderColor: "#e2eae7" }}
    >
      <span className="w-11 text-center text-2xl" aria-hidden>
        {icon}
      </span>
      <span>
        <b className="block text-[#1a353f]">{title}</b>
        {sub ? <small className="block text-[#5d746c]">{sub}</small> : null}
      </span>
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mt-4 block">
      <span className="mb-1.5 block font-bold text-[#1a353f]">{label}</span>
      {children}
    </label>
  );
}

const inputCls = "w-full rounded-xl border border-[#d6e3df] bg-white p-3 text-[#1a353f]";

export function QuranPlanWizard({
  programme,
  onDone,
  onCancel,
}: {
  programme: Record<string, unknown> | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const editing = Boolean(programme);

  const [started, setStarted] = useState(editing);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => draftFromProgramme(programme));
  const [minutesText, setMinutesText] = useState(() => String(draftFromProgramme(programme).minutes));
  const [chapters, setChapters] = useState<QuranChapter[]>([]);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [priorQuery, setPriorQuery] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewErr, setPreviewErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [playing, setPlaying] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    void quranApi.me
      .chapters()
      .then((c) => setChapters(c.chapters || []))
      .catch(() => setChapters([]));
    void quranApi.me
      .reciters()
      .then((r) => setReciters(r.reciters || []))
      .catch(() => setReciters([]));
    return () => audioRef.current?.pause();
  }, []);

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const chapterById = useMemo(() => new Map(chapters.map((c) => [c.chapter_number, c])), [chapters]);
  const chName = (n: number) => {
    const c = chapterById.get(n);
    if (!c) return tr(`Surah ${n}`, `سورة ${n}`);
    return isAr ? `سورة ${c.name_arabic}` : `${c.name_simple}`;
  };
  const keyLabel = (key: string | null) => {
    if (!key) return "—";
    const [ch, v] = key.split(":").map(Number);
    return `${chName(ch ?? 0)} · ${tr("ayah", "آية")} ${v}`;
  };

  const togglePrior = (n: number) => {
    const has = draft.priors.some((p) => p.chapter_number === n);
    const count = chapterById.get(n)?.verses_count || 0;
    set({
      priors: has
        ? draft.priors.filter((p) => p.chapter_number !== n)
        : [...draft.priors, { chapter_number: n, ayah_from: 1, ayah_to: count || 999 }].sort(
            (a, b) => a.chapter_number - b.chapter_number,
          ),
    });
  };
  const addJuz = (from: number, to: number) => {
    const map = new Map(draft.priors.map((p) => [p.chapter_number, p]));
    for (let n = from; n <= to; n++) {
      map.set(n, { chapter_number: n, ayah_from: 1, ayah_to: chapterById.get(n)?.verses_count || 999 });
    }
    set({ priors: [...map.values()].sort((a, b) => a.chapter_number - b.chapter_number) });
  };
  const setPriorRange = (n: number, from: number, to: number) =>
    set({
      priors: draft.priors.map((p) => (p.chapter_number === n ? { ...p, ayah_from: from, ayah_to: to } : p)),
    });

  const body = () => ({
    level: draft.level || "beginner",
    goal_kind: draft.goal_kind || "surah",
    goal_chapter: draft.goal_kind === "surah" ? draft.goal_chapter : null,
    goal_juz: draft.goal_kind === "juz" ? draft.goal_juz : null,
    days: draft.days,
    session_minutes: draft.minutes,
    reminder_time: draft.reminder || null,
    reciter_id: draft.reciter_id === "" ? null : draft.reciter_id,
    priors: draft.level === "beginner" ? [] : draft.priors,
    starts_on: draft.starts_on || null,
    reads_independently: draft.reads === "" ? null : draft.reads === "yes",
    goal: draft.goal || "memorize",
    track: draft.track || "self_study",
    start_surah: draft.goal_kind === "surah" ? draft.goal_chapter : null,
    juz: draft.goal_kind === "juz" ? draft.goal_juz : null,
    days_per_week: draft.days.length,
    minutes_per_day: draft.minutes,
  });

  useEffect(() => {
    if (step !== 4) return;
    setPreview(null);
    setPreviewErr("");
    void quranApi.me
      .previewProgramme(body())
      .then((r) => setPreview(r.preview as Preview))
      .catch((e) => setPreviewErr(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const confirm = async () => {
    setSaving(true);
    setSaveErr("");
    try {
      await quranApi.me.putProgramme({ ...body(), target_ayahs: preview?.target_ayahs ?? null });
      onDone();
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const playReciter = async (id: number) => {
    audioRef.current?.pause();
    if (playing === id) {
      setPlaying(null);
      return;
    }
    try {
      const out = await quranApi.me.playerChapter(112, id);
      const url = (out.audio as { audio_url?: string } | null)?.audio_url;
      if (!url) return;
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => setPlaying(null);
      setPlaying(id);
      await a.play();
    } catch {
      setPlaying(null);
    }
  };

  const dayNames = isAr ? DAYS_AR : DAYS_EN;
  const stepNames = isAr
    ? ["مستواك", "هدف الحفظ", "وقتك", "القارئ", "خطة الحفظ"]
    : ["Your level", "Your goal", "Your time", "Reciter", "Your plan"];
  const valid =
    step === 0
      ? Boolean(draft.reads && draft.level)
      : step === 1
        ? Boolean(draft.goal_kind && draft.goal && draft.track)
        : step === 2
          ? draft.days.length > 0 && Number(minutesText) >= 5 && Number(minutesText) <= 120
          : true;

  const goalText = () => {
    if (draft.goal_kind === "surah") return chName(draft.goal_chapter);
    if (draft.goal_kind === "juz") return tr(`Juz ${draft.goal_juz}`, `الجزء ${draft.goal_juz}`);
    if (draft.goal_kind === "juz_amma") return tr("Juz Amma", "جزء عمّ");
    if (draft.goal_kind === "full") return tr("The whole Quran", "القرآن كاملاً");
    return "—";
  };

  const shell = (children: ReactNode) => (
    <div dir={isAr ? "rtl" : "ltr"} className="mx-auto max-w-3xl text-[15px] leading-relaxed text-[#1a353f]">
      {children}
    </div>
  );

  if (!started) {
    return shell(
      <div className="space-y-4">
        <div
          className="flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-3xl border border-[#e1e7de] p-7"
          style={{ background: `linear-gradient(110deg, ${SOFT}, #fff9e9)` }}
        >
          <div className="min-w-[220px] flex-1">
            <div className="text-xs text-[#5d746c]">{tr("A new journey starts today", "رحلة جديدة تبدأ اليوم")}</div>
            <h2 className="mt-1 text-2xl font-extrabold">{tr("Memorise the Quran", "حفظ القرآن الكريم")}</h2>
            <p className="mt-1 text-[#526966]">
              {tr(
                "Memorise step by step and revise what you learned.",
                "احفظ آيات القرآن خطوة بخطوة، وراجع ما تعلمته.",
              )}
            </p>
            <button
              type="button"
              onClick={() => setStarted(true)}
              className="mt-4 rounded-xl px-6 py-3 font-bold text-white"
              style={{ background: BRAND, boxShadow: `0 4px 0 ${DEEP}` }}
            >
              {tr("Set up my plan →", "ابدأ إعداد خطتي ←")}
            </button>
          </div>
          <img
            src={quranIcon}
            alt={tr("Quran Kareem", "قرآن كريم")}
            width={140}
            height={140}
            className="h-32 w-32 flex-none rounded-[30px] shadow-lg sm:h-36 sm:w-36"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#dce7e3] bg-white p-5">
            <h3 className="font-bold">🎯 {tr("A goal that suits you", "هدف يناسبك")}</h3>
            <p className="text-[#5d746c]">{tr("You choose your goal and your time.", "أنت تختار هدفك ووقتك.")}</p>
          </div>
          <div className="rounded-2xl border border-[#dce7e3] bg-white p-5">
            <h3 className="font-bold">🌱 {tr("A step every day", "خطوة كل يوم")}</h3>
            <p className="text-[#5d746c]">
              {tr("Small daily portions with regular revision.", "مقدار صغير كل يوم مع مراجعة منتظمة.")}
            </p>
          </div>
        </div>
      </div>,
    );
  }

  const filteredChapters = chapters.filter((c) => {
    const q = priorQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(c.chapter_number) === q ||
      c.name_simple.toLowerCase().includes(q) ||
      (c.name_arabic || "").includes(priorQuery.trim())
    );
  });

  let content: ReactNode = null;
  if (step === 0) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Where are you now?", "أين وصلت في حفظ القرآن؟")}</h2>
        <p className="text-[#5d746c]">{tr("There are no wrong answers.", "اختر ما يناسبك، لا توجد إجابة خاطئة.")}</p>
        <Field label={tr("Can you read the Quran on your own?", "هل تستطيع قراءة القرآن وحدك؟")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice
              on={draft.reads === "yes"}
              icon="📖"
              title={tr("Yes, I can read it", "نعم، أقرأ وحدي")}
              onClick={() => set({ reads: "yes" })}
            />
            <Choice
              on={draft.reads === "help"}
              icon="🤝"
              title={tr("I need help reading", "أحتاج مساعدة في القراءة")}
              sub={tr("We will give you smaller portions", "سنعطيك مقداراً أصغر")}
              onClick={() => set({ reads: "help" })}
            />
          </div>
        </Field>
        <Field label={tr("How much have you memorised?", "كم تحفظ من القرآن؟")}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Choice
              on={draft.level === "beginner"}
              icon="🌱"
              title={tr("Starting fresh", "أبدأ من جديد")}
              sub={tr("Not much yet", "لم أحفظ الكثير بعد")}
              onClick={() => set({ level: "beginner" })}
            />
            <Choice
              on={draft.level === "some"}
              icon="🌿"
              title={tr("Some surahs", "حفظت بعض السور")}
              sub={tr("I want to continue", "أريد أن أكمل")}
              onClick={() => set({ level: "some" })}
            />
            <Choice
              on={draft.level === "advanced"}
              icon="📚"
              title={tr("Whole parts", "أحفظ أجزاءً")}
              sub={tr("I want an advanced plan", "أريد خطة متقدمة")}
              onClick={() => set({ level: "advanced" })}
            />
          </div>
        </Field>
        {draft.level && draft.level !== "beginner" ? (
          <Field label={tr("What have you already memorised?", "ماذا تحفظ بالفعل؟")}>
            <div className="mb-2 flex flex-wrap gap-2">
              {JUZ_SHORTCUTS.map((j) => (
                <button
                  key={j.juz}
                  type="button"
                  onClick={() => addJuz(j.from, j.to)}
                  className="rounded-full border px-3 py-1.5 text-sm font-semibold"
                  style={{ borderColor: BRAND, color: DEEP }}
                >
                  + {tr(`All of Juz ${j.juz}`, `الجزء ${j.juz} كاملاً`)}
                </button>
              ))}
            </div>
            <input
              className={inputCls}
              placeholder={tr("Search surah by name or number", "ابحث عن السورة بالاسم أو الرقم")}
              value={priorQuery}
              onChange={(e) => setPriorQuery(e.target.value)}
            />
            <div className="mt-2 grid max-h-56 gap-1.5 overflow-y-auto rounded-xl border border-[#e2eae7] p-2 sm:grid-cols-2">
              {filteredChapters.map((c) => {
                const on = draft.priors.some((p) => p.chapter_number === c.chapter_number);
                return (
                  <button
                    key={c.chapter_number}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePrior(c.chapter_number)}
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-start text-sm"
                    style={on ? { background: SOFT, color: DEEP, fontWeight: 700 } : {}}
                  >
                    <span>
                      {on ? "✓ " : ""}
                      {c.chapter_number}. {isAr ? c.name_arabic : c.name_simple}
                    </span>
                    <small className="text-[#5d746c]">
                      {c.verses_count} {tr("ayahs", "آية")}
                    </small>
                  </button>
                );
              })}
            </div>
            {draft.priors.length ? (
              <div className="mt-3 space-y-2">
                <small className="text-[#5d746c]">
                  {tr(
                    "Memorised only part of a surah? Change the ayah range.",
                    "تحفظ جزءاً من السورة فقط؟ غيّر نطاق الآيات.",
                  )}
                </small>
                {draft.priors.map((p) => {
                  const max = chapterById.get(p.chapter_number)?.verses_count || p.ayah_to;
                  return (
                    <div key={p.chapter_number} className="flex flex-wrap items-center gap-2 text-sm">
                      <b className="min-w-[120px]">{chName(p.chapter_number)}</b>
                      <span>{tr("from", "من")}</span>
                      <input
                        type="number"
                        min={1}
                        max={max}
                        value={p.ayah_from}
                        onChange={(e) =>
                          setPriorRange(p.chapter_number, Math.max(1, Number(e.target.value) || 1), p.ayah_to)
                        }
                        className="w-20 rounded-lg border border-[#d6e3df] p-1.5"
                      />
                      <span>{tr("to", "إلى")}</span>
                      <input
                        type="number"
                        min={1}
                        max={max}
                        value={p.ayah_to}
                        onChange={(e) =>
                          setPriorRange(
                            p.chapter_number,
                            p.ayah_from,
                            Math.min(max, Number(e.target.value) || max),
                          )
                        }
                        className="w-20 rounded-lg border border-[#d6e3df] p-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => togglePrior(p.chapter_number)}
                        className="text-[#b33b3b]"
                        aria-label={tr("Remove", "حذف")}
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <small className="mt-2 block text-[#5d746c]">
                {tr("You can skip this if you are not sure.", "يمكنك تخطي هذا إن لم تكن متأكداً.")}
              </small>
            )}
          </Field>
        ) : null}
      </>
    );
  } else if (step === 1) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("What do you want to memorise?", "ماذا تريد أن تحفظ؟")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Choice
            on={draft.goal === "memorize"}
            icon="🌱"
            title={tr("Memorise", "حفظ")}
            sub={tr("Learn new ayahs", "تعلّم آيات جديدة")}
            onClick={() => set({ goal: "memorize" })}
          />
          <Choice
            on={draft.goal === "revision"}
            icon="🔁"
            title={tr("Revision", "مراجعة")}
            sub={tr("Keep what you know", "حافظ على ما تحفظ")}
            onClick={() => set({ goal: "revision" })}
          />
          <Choice
            on={draft.goal === "consolidation"}
            icon="🧱"
            title={tr("Consolidation", "تثبيت")}
            sub={tr("Strengthen recent work", "ثبّت ما حفظته مؤخراً")}
            onClick={() => set({ goal: "consolidation" })}
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Choice
            on={draft.track === "self_study"}
            icon="🎧"
            title={tr("Self-study", "دراسة ذاتية")}
            sub={tr("Practise on your own", "تدرّب بنفسك")}
            onClick={() => set({ track: "self_study" })}
          />
          <Choice
            on={draft.track === "async_muhaffiz"}
            icon="🎙️"
            title={tr("Muhaffiz review", "مراجعة المحفّظ")}
            sub={tr("Send recordings for feedback", "أرسل التسجيلات للملاحظات")}
            onClick={() => set({ track: "async_muhaffiz" })}
          />
          <Choice
            on={draft.track === "live_muhaffiz"}
            icon="📹"
            title={tr("Live Muhaffiz", "محفّظ مباشر")}
            sub={tr("Book live sessions", "احجز حصصاً مباشرة")}
            onClick={() => set({ track: "live_muhaffiz" })}
          />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Choice
            on={draft.goal_kind === "surah"}
            icon="📖"
            title={tr("One surah", "سورة واحدة")}
            sub={tr("A small, lovely start", "خطوة صغيرة وبداية جميلة")}
            onClick={() => set({ goal_kind: "surah" })}
          />
          <Choice
            on={draft.goal_kind === "juz_amma"}
            icon="🌙"
            title={tr("Juz Amma", "جزء عمّ")}
            sub={tr("The short surahs", "السور القصيرة")}
            onClick={() => set({ goal_kind: "juz_amma" })}
          />
          <Choice
            on={draft.goal_kind === "juz"}
            icon="📚"
            title={tr("A specific Juz", "جزء محدد")}
            sub={tr("Pick the Juz number", "اختر رقم الجزء")}
            onClick={() => set({ goal_kind: "juz" })}
          />
          <Choice
            on={draft.goal_kind === "full"}
            icon="✨"
            title={tr("The whole Quran", "القرآن كاملاً")}
            sub={tr("A long journey in stages", "رحلة طويلة على مراحل")}
            onClick={() => set({ goal_kind: "full" })}
          />
        </div>
        {draft.goal_kind === "surah" ? (
          <Field label={tr("Surah", "السورة")}>
            <select
              className={inputCls}
              value={draft.goal_chapter}
              onChange={(e) => set({ goal_chapter: Number(e.target.value) })}
            >
              {(chapters.length
                ? chapters
                : Array.from({ length: 114 }, (_, i) => ({ chapter_number: i + 1 }) as QuranChapter)
              ).map((c) => (
                <option key={c.chapter_number} value={c.chapter_number}>
                  {c.chapter_number}. {c.name_simple ? (isAr ? c.name_arabic : c.name_simple) : chName(c.chapter_number)}
                  {c.verses_count ? ` · ${c.verses_count} ${tr("ayahs", "آية")}` : ""}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {draft.goal_kind === "juz" ? (
          <Field label={tr("Juz number", "رقم الجزء")}>
            <select
              className={inputCls}
              value={draft.goal_juz}
              onChange={(e) => set({ goal_juz: Number(e.target.value) })}
            >
              {Array.from({ length: 30 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {tr(`Juz ${i + 1}`, `الجزء ${i + 1}`)}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </>
    );
  } else if (step === 2) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("When would you like to learn?", "متى تحب أن تتعلم؟")}</h2>
        <p className="text-[#5d746c]">
          {tr("Pick a time that suits you, even a short one.", "اختر وقتاً مناسباً لك، حتى لو كان قليلاً.")}
        </p>
        <Field label={tr("Learning days", "أيام التعلم")}>
          <div className="flex flex-wrap gap-2">
            {dayNames.map((name, i) => {
              const on = draft.days.includes(i);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    set({ days: on ? draft.days.filter((d) => d !== i) : [...draft.days, i].sort((a, b) => a - b) })
                  }
                  className="rounded-xl px-3.5 py-2.5"
                  style={
                    on
                      ? { background: SOFT, border: `2px solid ${BRAND}`, color: DEEP }
                      : { background: "#fff", border: "1px solid #dce5e1", color: "#36585b" }
                  }
                >
                  {name}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label={tr("Daily session length", "مدة الحصة اليومية")}>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              [10, tr("10 min", "10 دقائق"), tr("A light start", "بداية خفيفة")],
              [15, tr("15 min", "15 دقيقة"), tr("Short and useful", "وقت قصير ومفيد")],
              [20, tr("20 min", "20 دقيقة"), tr("Balanced", "وقت متوازن")],
              [30, tr("30 min", "30 دقيقة"), tr("Longer practice", "وقت أطول للتعلم")],
            ].map(([m, title, sub]) => (
              <Choice
                key={String(m)}
                on={draft.minutes === m}
                icon="⏱"
                title={String(title)}
                sub={String(sub)}
                onClick={() => {
                  set({ minutes: Number(m) });
                  setMinutesText(String(m));
                }}
              />
            ))}
          </div>
          <label className="mt-3 block text-sm font-bold text-[#1a353f]">
            {tr("Or type your own minutes", "أو اكتب دقائقك")}
            <input
              className={`${inputCls} mt-2`}
              type="number"
              min={5}
              max={120}
              inputMode="numeric"
              value={minutesText}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 3);
                setMinutesText(digits);
                const next = Number(digits);
                if (digits && Number.isFinite(next)) set({ minutes: next });
              }}
            />
            <span className="mt-1 block text-xs font-normal text-[#5d746c]">
              {tr("Choose 5 to 120 minutes a day.", "اختر من ٥ إلى ١٢٠ دقيقة في اليوم.")}
            </span>
          </label>
        </Field>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label={tr("Start date", "تاريخ البدء")}>
            <input
              type="date"
              className={inputCls}
              min={todayIso()}
              value={draft.starts_on}
              onChange={(e) => set({ starts_on: e.target.value || todayIso() })}
            />
          </Field>
          <Field label={tr("Reminder time (optional)", "وقت التذكير (اختياري)")}>
            <input
              type="time"
              className={inputCls}
              value={draft.reminder}
              onChange={(e) => set({ reminder: e.target.value })}
            />
          </Field>
        </div>
        <p className="mt-4 rounded-xl border border-[#efe3bb] bg-[#fff8e5] p-3 text-sm">
          {tr(
            "You don't need to choose how many ayahs to learn. We work it out from your level, your time and the length of the ayahs.",
            "لا تحتاج لاختيار عدد الآيات. نحسبه لك حسب مستواك ووقتك وطول الآيات.",
          )}
        </p>
      </>
    );
  } else if (step === 3) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Choose your reciter", "اختر القارئ")}</h2>
        <p className="text-[#5d746c]">
          {tr("You will listen to this reciter before repeating each ayah.", "ستستمع لهذا القارئ قبل ترديد كل آية.")}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Choice
            on={draft.reciter_id === ""}
            icon="🎧"
            title={tr("Default reciter", "القارئ الافتراضي")}
            onClick={() => set({ reciter_id: "" })}
          />
          {reciters.map((r) => {
            const id = Number(r.id);
            return (
              <div key={id} className="relative">
                <Choice
                  on={draft.reciter_id === id}
                  icon="🎙"
                  title={String((isAr ? r.name_ar : r.name_en) || r.name_en || "")}
                  onClick={() => set({ reciter_id: id })}
                />
                <button
                  type="button"
                  onClick={() => void playReciter(id)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 rounded-full border bg-white px-3 py-1 text-xs font-bold"
                  style={{ borderColor: BRAND, color: DEEP }}
                >
                  {playing === id ? tr("■ Stop", "■ إيقاف") : tr("▶ Listen", "▶ استمع")}
                </button>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-[#5d746c]">
          {tr(
            "Each lesson follows the same steps: revision, listen, repeat, memorise, record, compare and check yourself.",
            "كل حصة تمر بنفس الخطوات: مراجعة، استماع، ترديد، حفظ، تسجيل، مقارنة، ثم تقييم نفسك.",
          )}
        </p>
      </>
    );
  } else {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Your plan is ready to review", "خطتك جاهزة للمعاينة")}</h2>
        <p className="text-[#5d746c]">
          {tr("Check your choices before you start. You can go back and change anything.", "راجع اختياراتك قبل أن تبدأ. يمكنك الرجوع وتغيير أي شيء.")}
        </p>
        {previewErr ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{previewErr}</p> : null}
        {!preview && !previewErr ? <p className="mt-3 text-[#5d746c]">{tr("Calculating…", "جارٍ الحساب…")}</p> : null}
        {preview ? (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Tile label={tr("Your goal", "هدفك")} value={goalText()} sub={`${preview.goal_ayahs} ${tr("ayahs", "آية")}`} />
              <Tile
                label={tr("Starting point", "نقطة البداية")}
                value={preview.starting_point ? keyLabel(preview.starting_point) : tr("Already memorised", "محفوظ بالكامل")}
              />
              <Tile
                label={tr("Each study day", "في كل يوم دراسة")}
                value={`${preview.target_ayahs} ${tr("new ayahs", "آيات جديدة")}`}
                sub={tr("plus revision of what you know", "مع مراجعة ما تحفظه")}
              />
              <Tile
                label={tr("How long it may take", "المدة المتوقعة")}
                value={
                  preview.weeks_needed
                    ? tr(`About ${preview.weeks_needed} weeks`, `حوالي ${preview.weeks_needed} أسبوع`)
                    : "—"
                }
                sub={
                  preview.weeks_needed
                    ? tr(
                        `${preview.study_days_needed} study days if you keep to your schedule`,
                        `${preview.study_days_needed} يوم دراسة إذا التزمت بجدولك`,
                      )
                    : undefined
                }
              />
            </div>
            <div>
              <b className="mb-2 block">{tr("Already memorised", "المحفوظ السابق")}</b>
              {preview.priors.length ? (
                <div className="flex flex-wrap gap-2 text-sm">
                  {preview.priors.map((p) => (
                    <span key={p.chapter_number} className="rounded-full px-3 py-1" style={{ background: SOFT, color: DEEP }}>
                      {chName(p.chapter_number)} {p.ayah_from}–{p.ayah_to}
                    </span>
                  ))}
                </div>
              ) : (
                <small className="text-[#5d746c]">{tr("Nothing yet — we start together.", "لا شيء بعد — سنبدأ معاً.")}</small>
              )}
              {preview.revision_pool_ayahs ? (
                <small className="mt-1 block text-[#5d746c]">
                  {tr(
                    `${preview.revision_pool_ayahs} memorised ayahs go into your revision schedule.`,
                    `${preview.revision_pool_ayahs} آية محفوظة تدخل جدول المراجعة.`,
                  )}
                </small>
              ) : null}
            </div>
            <div>
              <b className="mb-2 block">{tr("Your week", "أسبوعك")}</b>
              <div className="flex flex-wrap gap-2">
                {dayNames.map((name, i) => {
                  const on = preview.days.includes(i);
                  return (
                    <span
                      key={name}
                      className="min-w-[64px] flex-1 rounded-xl px-1 py-2 text-center text-xs"
                      style={on ? { background: SOFT, color: DEEP } : { background: "#f2f5f4" }}
                    >
                      {name}
                      <br />
                      {on ? tr(`${preview.session_minutes} min`, `${preview.session_minutes} د`) : tr("Rest", "راحة")}
                    </span>
                  );
                })}
              </div>
            </div>
            <div>
              <b className="mb-2 block">{tr("Your first week", "أسبوعك الأول")}</b>
              <ul className="divide-y divide-[#edf1ef] rounded-xl border border-[#dce7e3] bg-white">
                {preview.first_week.map((d) => (
                  <li key={d.date} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <span className="font-semibold">
                      {dayNames[d.weekday]} <small className="font-normal text-[#5d746c]">{d.date}</small>
                    </span>
                    <span>
                      {d.new_count
                        ? `${keyLabel(d.new_from)} → ${d.new_to?.split(":")[1] ?? ""} (${d.new_count})`
                        : tr("Revision only", "مراجعة فقط")}
                    </span>
                  </li>
                ))}
              </ul>
              <small className="mt-1 block text-[#5d746c]">
                {tr(
                  "If a lesson is hard, revision comes first and new ayahs wait.",
                  "إذا كان الدرس صعباً تأتي المراجعة أولاً وتنتظر الآيات الجديدة.",
                )}
              </small>
            </div>
          </div>
        ) : null}
        {saveErr ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{saveErr}</p> : null}
      </>
    );
  }

  return shell(
    <div className="rounded-3xl border border-[#dce7e3] bg-white p-5 shadow-[0_9px_35px_#214b4010] sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="rounded-full px-3 py-0.5 text-xs" style={{ background: SOFT, color: DEEP }}>
          {editing ? tr("Edit plan", "تعديل الخطة") : tr("Set up my plan", "إعداد خطتي")} · {step + 1}{" "}
          {tr("of", "من")} 5
        </span>
        {editing || onCancel ? (
          <button
            type="button"
            onClick={() => (onCancel ? onCancel() : setStarted(false))}
            className="rounded-xl border border-[#d9e5e1] bg-white px-4 py-2 font-bold text-[#31575a]"
          >
            {tr("Cancel", "إلغاء")}
          </button>
        ) : null}
      </div>
      <div className="my-5 flex gap-1.5" aria-hidden>
        {stepNames.map((n, i) => (
          <span key={n} className="h-[7px] flex-1 rounded-full" style={{ background: i <= step ? BRAND : "#e6ece9" }} />
        ))}
      </div>
      <div className="mb-2 text-xs text-[#5d746c]">{stepNames[step]}</div>
      {content}
      <div className="mt-6 flex justify-between gap-3 border-t border-[#edf1ef] pt-5">
        <button
          type="button"
          onClick={() => (step > 0 ? setStep(step - 1) : editing ? onCancel?.() : setStarted(false))}
          className="rounded-xl border border-[#d9e5e1] bg-white px-5 py-2.5 font-bold text-[#31575a]"
        >
          {step === 0 ? tr("Back", "رجوع") : tr("Previous", "السابق")}
        </button>
        <button
          type="button"
          disabled={!valid || saving || (step === 4 && !preview)}
          onClick={() => (step < 4 ? setStep(step + 1) : void confirm())}
          className="rounded-xl px-6 py-2.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
          style={{ background: BRAND, boxShadow: `0 4px 0 ${DEEP}` }}
        >
          {step === 4
            ? saving
              ? tr("Saving…", "جارٍ الحفظ…")
              : tr("Confirm my plan", "اعتماد الخطة")
            : tr("Next →", "التالي ←")}
        </button>
      </div>
    </div>,
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return (
    <div className="rounded-2xl border border-[#dce7e3] bg-white p-4">
      <small className="text-[#5d746c]">{label}</small>
      <div className="text-lg font-bold" style={{ color: DEEP }}>
        {value}
      </div>
      {sub ? <small className="text-[#5d746c]">{sub}</small> : null}
    </div>
  );
}
