import { useEffect, useState, type ReactNode } from "react";
import arabicIcon from "@/assets/self-study/arabic-icon.jpg";
import { selfStudyApi, type ArabicPlanOverview, type ArabicPlanPreview } from "@/lib/self-study-api";
import { useLang } from "@/lib/i18n";
import { skillLabel } from "@/components/self-study/skillThemes";

export const AR_BRAND = "#6755b5";
export const AR_DEEP = "#51418e";
export const AR_SOFT = "#f0ecfc";

const DAY_IDS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAYS_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_AR = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"];

const GOALS: Array<{ id: string; icon: string; en: string; ar: string; subEn: string; subAr: string }> = [
  { id: "reading", icon: "📖", en: "Reading", ar: "القراءة", subEn: "Letters, vowels and fluent reading", subAr: "الحروف والحركات وطلاقة القراءة" },
  { id: "writing", icon: "✍️", en: "Writing", ar: "الكتابة", subEn: "Writing and spelling", subAr: "الكتابة والإملاء" },
  { id: "vocabulary", icon: "🗂", en: "Vocabulary", ar: "المفردات", subEn: "Build your word bank", subAr: "نمّ ثروتك من الكلمات" },
  { id: "grammar", icon: "🧩", en: "Grammar", ar: "القواعد", subEn: "How sentences work", subAr: "كيف تُبنى الجملة" },
  { id: "morphology", icon: "🔤", en: "Morphology", ar: "الصرف", subEn: "Word forms and patterns", subAr: "صيغ الكلمات وأوزانها" },
  { id: "listening", icon: "🎧", en: "Listening", ar: "الاستماع", subEn: "Understand spoken Arabic", subAr: "فهم العربية المسموعة" },
  { id: "comprehension", icon: "💡", en: "Comprehension", ar: "الفهم", subEn: "Understand what you read", subAr: "فهم ما تقرؤه" },
  { id: "comprehensive", icon: "🌟", en: "A bit of everything", ar: "تعلّم شامل", subEn: "A balanced path across skills", subAr: "مسار متوازن في كل المهارات" },
];

export const levelText = (v: unknown, isAr = false): string => {
  const clean = (s: string) => s.replace(/^\s*(Provisional starting point|نقطة بداية مؤقتة)\s*[:：]\s*/i, "").trim();
  if (typeof v === "string") return clean(v);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const pick = isAr ? [o["label_ar"], o["label_en"]] : [o["label_en"], o["label_ar"]];
    const val = pick.find((x) => typeof x === "string" && x) ?? o["label"] ?? o["level"] ?? o["code"] ?? o["id"] ?? "";
    return clean(String(val));
  }
  return "";
};

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Draft = {
  goals: string[];
  days: string[];
  minutes: number;
  starts_on: string;
  reminder: string;
};

function draftFrom(plan: ArabicPlanOverview["plan"], recommended: string[]): Draft {
  return {
    goals: plan?.goals?.length ? plan.goals : recommended.length ? recommended : ["comprehensive"],
    days: plan?.study_days?.length ? plan.study_days : ["mon", "tue", "wed", "thu"],
    minutes: plan?.session_minutes || 20,
    starts_on: plan?.start_on && plan.start_on >= todayIso() ? plan.start_on : todayIso(),
    reminder: plan?.reminder_time || "",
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
      className="flex min-h-[78px] items-center gap-3 rounded-2xl border-2 bg-white p-4 text-start transition-colors"
      style={on ? { borderColor: AR_BRAND, background: AR_SOFT } : { borderColor: "#e4e0f1" }}
    >
      <span className="w-10 text-center text-2xl" aria-hidden>
        {icon}
      </span>
      <span>
        <b className="block text-[#2b2547]">{title}</b>
        {sub ? <small className="block text-[#6d6890]">{sub}</small> : null}
      </span>
    </button>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string | undefined }) {
  return (
    <div className="rounded-2xl border border-[#e4e0f1] bg-white p-4">
      <small className="text-[#6d6890]">{label}</small>
      <div className="text-lg font-bold" style={{ color: AR_DEEP }}>
        {value}
      </div>
      {sub ? <small className="text-[#6d6890]">{sub}</small> : null}
    </div>
  );
}

export function ArabicPlanWizard({
  learnerId,
  overview,
  onDone,
  onCancel,
}: {
  learnerId: number;
  overview: ArabicPlanOverview;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const editing = Boolean(overview.plan);
  const placement = overview.placement;

  const [started, setStarted] = useState(editing);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(overview.plan, placement.recommended_goals));
  const [preview, setPreview] = useState<ArabicPlanPreview | null>(null);
  const [previewErr, setPreviewErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState("");

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const dayNames = isAr ? DAYS_AR : DAYS_EN;
  const stepNames = isAr
    ? ["مستواك", "أهدافك", "وقتك", "مسار التعلم", "معاينة الخطة"]
    : ["Your level", "Your goals", "Your time", "Learning path", "Plan preview"];

  const body = () => ({
    goals: draft.goals,
    study_days: draft.days,
    session_minutes: draft.minutes,
    start_on: draft.starts_on || null,
    reminder_time: draft.reminder || null,
  });

  useEffect(() => {
    if (step < 3) return;
    setPreview(null);
    setPreviewErr("");
    let live = true;
    void selfStudyApi
      .arabicPreview(learnerId, body(), lang)
      .then((r) => live && setPreview(r.preview))
      .catch((e) => live && setPreviewErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step >= 3]);

  const toggleGoal = (id: string) => {
    if (id === "comprehensive") return set({ goals: ["comprehensive"] });
    const without = draft.goals.filter((g) => g !== "comprehensive");
    set({ goals: without.includes(id) ? without.filter((g) => g !== id) : [...without, id] });
  };

  const confirm = async () => {
    setSaving(true);
    setSaveErr("");
    try {
      await selfStudyApi.arabicSave(learnerId, body());
      onDone();
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const valid = step === 1 ? draft.goals.length > 0 : step === 2 ? draft.days.length > 0 : true;
  const lastStep = 4;
  const goalName = (id: string) => {
    const g = GOALS.find((x) => x.id === id);
    return g ? tr(g.en, g.ar) : id;
  };
  const weekdayName = (iso: string) =>
    new Intl.DateTimeFormat(isAr ? "ar" : "en", { weekday: "long" }).format(new Date(`${iso}T12:00:00`));
  const sessionTitle = (w: ArabicPlanPreview["first_four_weeks"][number]) =>
    w.session_kind === "lesson"
      ? (w.titles || []).filter(Boolean).join(" + ") || tr("Lesson", "درس")
      : isAr
        ? w.title_ar || w.title_en || ""
        : w.title_en || w.title_ar || "";

  const shell = (children: ReactNode) => (
    <div dir={isAr ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl text-[15px] leading-relaxed text-[#2b2547]">
      {children}
    </div>
  );

  if (!started) {
    return shell(
      <div className="space-y-4">
        <div
          className="flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-3xl border border-[#e4e0f1] p-7"
          style={{ background: `linear-gradient(110deg, ${AR_SOFT}, #eaf4fd)` }}
        >
          <div className="min-w-[220px] flex-1">
            <div className="text-xs text-[#6d6890]">{tr("Your Arabic journey starts here", "رحلتك مع العربية تبدأ هنا")}</div>
            <h2 className="mt-1 text-2xl font-extrabold">{tr("Learn the Arabic language", "تعلّم اللغة العربية")}</h2>
            <p className="mt-1 text-[#5b5680]">
              {tr(
                "A personal path built from your placement result, with lessons approved by our educators.",
                "مسار شخصي مبني على نتيجة تحديد مستواك، بدروس معتمدة من معلمينا.",
              )}
            </p>
            <button
              type="button"
              onClick={() => setStarted(true)}
              className="mt-4 rounded-xl px-6 py-3 font-bold text-white"
              style={{ background: AR_BRAND, boxShadow: `0 4px 0 ${AR_DEEP}` }}
            >
              {tr("Set up my plan →", "ابدأ إعداد خطتي ←")}
            </button>
          </div>
          <img
            src={arabicIcon}
            alt={tr("Arabic language", "اللغة العربية")}
            width={140}
            height={140}
            className="h-32 w-32 flex-none rounded-[30px] shadow-lg sm:h-36 sm:w-36"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#e4e0f1] bg-white p-5">
            <h3 className="font-bold">🎯 {tr("Based on your level", "مبنية على مستواك")}</h3>
            <p className="text-[#6d6890]">{tr("You start where you actually are.", "تبدأ من حيث أنت فعلاً.")}</p>
          </div>
          <div className="rounded-2xl border border-[#e4e0f1] bg-white p-5">
            <h3 className="font-bold">🗓 {tr("Fits your week", "تناسب أسبوعك")}</h3>
            <p className="text-[#6d6890]">
              {tr("You choose the days and the time.", "أنت تختار الأيام والوقت.")}
            </p>
          </div>
        </div>
      </div>,
    );
  }

  let content: ReactNode = null;
  if (step === 0) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Your starting point", "نقطة انطلاقك")}</h2>
        <p className="text-[#6d6890]">
          {tr("This comes from your assessment.", "هذه النتيجة من التقييم الذي أجريته.")}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Tile label={tr("Your level", "مستواك")} value={levelText(placement.starting_level, isAr) || "—"} />
          <Tile
            label={tr("Strengths", "نقاط قوتك")}
            value={placement.strengths.length ? placement.strengths.map((s) => skillLabel(s, isAr)).join("، ") : "—"}
          />
        </div>
        <div className="mt-3 rounded-2xl border border-[#e4e0f1] bg-white p-4">
          <b>{tr("Skills that need more practice", "مهارات تحتاج مزيدًا من التدريب")}</b>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...placement.weak, ...placement.limited].length ? (
              [...placement.weak, ...placement.limited].map((s) => (
                <span key={s} className="rounded-full px-3 py-1 text-sm" style={{ background: AR_SOFT, color: AR_DEEP }}>
                  {skillLabel(s, isAr)}
                </span>
              ))
            ) : (
              <small className="text-[#6d6890]">{tr("Nothing flagged — great start.", "لا شيء ملحوظ — بداية ممتازة.")}</small>
            )}
          </div>
        </div>
        <p className="mt-4 text-sm text-[#6d6890]">
          {tr(
            "Your plan is built from this assessment. You can see the full result any time from your plan page.",
            "تُبنى خطتك من هذا التقييم. يمكنك رؤية النتيجة الكاملة في أي وقت من صفحة خطتك.",
          )}
        </p>
      </>
    );
  } else if (step === 1) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("What do you want to focus on?", "على ماذا تريد أن تركّز؟")}</h2>
        <p className="text-[#6d6890]">
          {tr("Choose one or more. We marked what your results suggest.", "اختر هدفًا أو أكثر. علّمنا ما تقترحه نتيجتك.")}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {GOALS.map((g) => (
            <div key={g.id} className="relative">
              <Choice
                on={draft.goals.includes(g.id)}
                icon={g.icon}
                title={tr(g.en, g.ar)}
                sub={tr(g.subEn, g.subAr)}
                onClick={() => toggleGoal(g.id)}
              />
              {placement.recommended_goals.includes(g.id) && g.id !== "comprehensive" ? (
                <span
                  className="absolute end-3 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: "#fff3d6", color: "#7a5a00" }}
                >
                  {tr("Suggested", "مقترح")}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </>
    );
  } else if (step === 2) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("When would you like to learn?", "متى تحب أن تتعلم؟")}</h2>
        <label className="mt-4 block font-bold">{tr("Learning days", "أيام التعلم")}</label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {DAY_IDS.map((id, i) => {
            const on = draft.days.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => set({ days: on ? draft.days.filter((d) => d !== id) : [...draft.days, id] })}
                className="rounded-xl px-3.5 py-2.5"
                style={
                  on
                    ? { background: AR_SOFT, border: `2px solid ${AR_BRAND}`, color: AR_DEEP }
                    : { background: "#fff", border: "1px solid #dcd7ee", color: "#46406b" }
                }
              >
                {dayNames[i]}
              </button>
            );
          })}
        </div>
        <label className="mt-5 block font-bold">{tr("Session length", "مدة الحصة")}</label>
        <div className="mt-1.5 grid gap-3 sm:grid-cols-4">
          {[10, 15, 20, 30, 45].map((m) => (
            <Choice
              key={m}
              on={draft.minutes === m}
              icon="⏱"
              title={tr(`${m} min`, `${m} دقيقة`)}
              onClick={() => set({ minutes: m })}
            />
          ))}
        </div>
        <div className="mt-5 grid gap-x-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block font-bold">{tr("Start date", "تاريخ البدء")}</span>
            <input
              type="date"
              min={todayIso()}
              value={draft.starts_on}
              onChange={(e) => set({ starts_on: e.target.value || todayIso() })}
              className="w-full rounded-xl border border-[#d9d4ec] bg-white p-3"
            />
          </label>
          <label className="mt-4 block sm:mt-0">
            <span className="mb-1.5 block font-bold">{tr("Reminder time (optional)", "وقت التذكير (اختياري)")}</span>
            <input
              type="time"
              value={draft.reminder}
              onChange={(e) => set({ reminder: e.target.value })}
              className="w-full rounded-xl border border-[#d9d4ec] bg-white p-3"
            />
          </label>
        </div>
        <p className="mt-4 rounded-xl border border-[#e7dfb8] bg-[#fff8e5] p-3 text-sm">
          {tr(
            "You don't pick lessons yourself. We build the path from your level, goals and time, using only approved lessons.",
            "لا تختار الدروس بنفسك. نبني المسار من مستواك وأهدافك ووقتك، ومن الدروس المعتمدة فقط.",
          )}
        </p>
      </>
    );
  } else if (step === 3) {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Your learning path", "مسار التعلم")}</h2>
        <p className="text-[#6d6890]">
          {tr("Built for you from your level and goals.", "مبني لك حسب مستواك وأهدافك.")}
        </p>
        {previewErr ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{previewErr}</p> : null}
        {!preview && !previewErr ? <p className="mt-3 text-[#6d6890]">{tr("Building your path…", "جارٍ بناء مسارك…")}</p> : null}
        {preview ? (
          preview.item_count === 0 ? (
            <div className="mt-4 rounded-2xl border border-[#e7dfb8] bg-[#fff8e5] p-5">
              <b>{tr("Your path is waiting for approved lessons", "مسارك ينتظر دروسًا معتمدة")}</b>
              <p className="mt-1 text-sm">{preview.limitation ? (isAr ? preview.limitation.ar : preview.limitation.en) : ""}</p>
              <p className="mt-2 text-sm text-[#6d6890]">
                {tr(
                  "You can still save your plan. Lessons will be scheduled as soon as they are available.",
                  "يمكنك حفظ خطتك الآن، وستُجدول الدروس فور توفرها.",
                )}
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {preview.path.map((p, i) => (
                <div key={p.skill} className="flex items-center gap-3 rounded-2xl border border-[#e4e0f1] bg-white p-4">
                  <span
                    className="grid h-9 w-9 flex-none place-items-center rounded-full font-bold text-white"
                    style={{ background: AR_BRAND }}
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <b>{skillLabel(p.skill, isAr)}</b>
                    <small className="block text-[#6d6890]">
                      {tr(`${p.lessons} lessons · about ${p.minutes} min`, `${p.lessons} دروس · حوالي ${p.minutes} دقيقة`)}
                    </small>
                  </div>
                  {preview.skills_attention.includes(p.skill) ? (
                    <span className="rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: "#fff3d6", color: "#7a5a00" }}>
                      {tr("Extra practice", "تدريب إضافي")}
                    </span>
                  ) : null}
                </div>
              ))}
              <small className="block text-[#6d6890]">
                {tr(
                  `${preview.item_count} approved lessons in total. They unlock in order, foundations first.`,
                  `${preview.item_count} درسًا معتمدًا في المجموع. تُفتح بالترتيب بدءًا بالأساسيات.`,
                )}
              </small>
            </div>
          )
        ) : null}
      </>
    );
  } else {
    content = (
      <>
        <h2 className="text-xl font-extrabold">{tr("Your plan is ready to review", "خطتك جاهزة للمعاينة")}</h2>
        <p className="text-[#6d6890]">
          {tr("Check everything before you start. You can go back and change anything.", "راجع كل شيء قبل أن تبدأ. يمكنك الرجوع وتغيير أي شيء.")}
        </p>
        {previewErr ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{previewErr}</p> : null}
        {!preview && !previewErr ? <p className="mt-3 text-[#6d6890]">{tr("Calculating…", "جارٍ الحساب…")}</p> : null}
        {preview ? (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Tile label={tr("Your level", "مستواك")} value={levelText(preview.starting_level, isAr) || "—"} />
              <Tile
                label={tr("Your goals", "أهدافك")}
                value={preview.goals.map(goalName).join("، ")}
              />
              <Tile
                label={tr("Each week", "كل أسبوع")}
                value={tr(`${preview.study_days.length} days · ${preview.weekly_minutes} min`, `${preview.study_days.length} أيام · ${preview.weekly_minutes} دقيقة`)}
                sub={tr(`Starting ${preview.start_on}`, `البدء في ${preview.start_on}`)}
              />
              <Tile
                label={tr("Skills needing attention", "مهارات تحتاج اهتمامًا")}
                value={preview.skills_attention.length ? preview.skills_attention.map((s) => skillLabel(s, isAr)).join("، ") : "—"}
              />
            </div>
            {preview.objectives_ar.filter(Boolean).length ? (
              <div>
                <b className="mb-2 block">{tr("What you will learn first", "ما ستتعلمه أولاً")}</b>
                <ul className="list-disc space-y-1 ps-6 text-sm" dir="rtl">
                  {preview.objectives_ar.filter(Boolean).slice(0, 5).map((o, i) => (
                    <li key={i}>{o}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <b className="mb-2 block">{tr("Your week", "أسبوعك")}</b>
              <div className="flex flex-wrap gap-2">
                {DAY_IDS.map((id, i) => {
                  const on = preview.study_days.includes(id);
                  return (
                    <span
                      key={id}
                      className="min-w-[64px] flex-1 rounded-xl px-1 py-2 text-center text-xs"
                      style={on ? { background: AR_SOFT, color: AR_DEEP } : { background: "#f3f2f8" }}
                    >
                      {dayNames[i]}
                      <br />
                      {on ? tr(`${preview.session_minutes} min`, `${preview.session_minutes} د`) : tr("Rest", "راحة")}
                    </span>
                  );
                })}
              </div>
            </div>
            {preview.first_four_weeks.length ? (
              <div>
                <b className="mb-2 block">{tr("Your first four weeks", "أسابيعك الأربعة الأولى")}</b>
                <ul className="max-h-72 divide-y divide-[#eeeaf7] overflow-y-auto rounded-xl border border-[#e4e0f1] bg-white">
                  {preview.first_four_weeks.map((w, i) => (
                    <li key={`${w.date}-${i}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <span className="font-semibold">
                        {weekdayName(w.date)} <small className="font-normal text-[#6d6890]">{w.date}</small>
                      </span>
                      <span
                        className={w.session_kind === "lesson" ? "" : "rounded-full px-2.5 py-0.5 text-xs font-bold"}
                        style={w.session_kind === "lesson" ? {} : { background: "#fff3d6", color: "#7a5a00" }}
                      >
                        {sessionTitle(w)}
                      </span>
                    </li>
                  ))}
                </ul>
                <small className="mt-1 block text-[#6d6890]">
                  {tr(
                    "A review comes after a few lessons, and a full assessment about once a month.",
                    "تأتي مراجعة بعد عدة دروس، وتقييم شامل مرة كل شهر تقريبًا.",
                  )}
                </small>
              </div>
            ) : preview.item_count === 0 ? (
              <p className="rounded-xl border border-[#e7dfb8] bg-[#fff8e5] p-3 text-sm">
                {preview.limitation ? (isAr ? preview.limitation.ar : preview.limitation.en) : ""}
              </p>
            ) : null}
          </div>
        ) : null}
        {saveErr ? <p className="mt-3 text-sm font-semibold text-[#b33b3b]">{saveErr}</p> : null}
      </>
    );
  }

  return shell(
    <div className="rounded-3xl border border-[#e4e0f1] bg-white p-5 shadow-[0_9px_35px_#3b2f7a12] sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full px-3 py-0.5 text-xs" style={{ background: AR_SOFT, color: AR_DEEP }}>
          <img src={arabicIcon} alt="" width={18} height={18} className="h-[18px] w-[18px] rounded" />
          {editing ? tr("Edit plan", "تعديل الخطة") : tr("Set up my plan", "إعداد خطتي")} · {step + 1} {tr("of", "من")} 5
        </span>
        {editing || onCancel ? (
          <button
            type="button"
            onClick={() => (onCancel ? onCancel() : setStarted(false))}
            className="rounded-xl border border-[#d9d4ec] bg-white px-4 py-2 font-bold text-[#46406b]"
          >
            {tr("Cancel", "إلغاء")}
          </button>
        ) : null}
      </div>
      <div className="my-5 flex gap-1.5" aria-hidden>
        {stepNames.map((n, i) => (
          <span key={n} className="h-[7px] flex-1 rounded-full" style={{ background: i <= step ? AR_BRAND : "#e8e5f2" }} />
        ))}
      </div>
      <div className="mb-2 text-xs text-[#6d6890]">{stepNames[step]}</div>
      {content}
      <div className="mt-6 flex justify-between gap-3 border-t border-[#eeeaf7] pt-5">
        <button
          type="button"
          onClick={() => (step > 0 ? setStep(step - 1) : editing ? onCancel?.() : setStarted(false))}
          className="rounded-xl border border-[#d9d4ec] bg-white px-5 py-2.5 font-bold text-[#46406b]"
        >
          {step === 0 ? tr("Back", "رجوع") : tr("Previous", "السابق")}
        </button>
        <button
          type="button"
          disabled={!valid || saving || (step >= 3 && !preview)}
          onClick={() => (step < lastStep ? setStep(step + 1) : void confirm())}
          className="rounded-xl px-6 py-2.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
          style={{ background: AR_BRAND, boxShadow: `0 4px 0 ${AR_DEEP}` }}
        >
          {step === lastStep
            ? saving
              ? tr("Saving…", "جارٍ الحفظ…")
              : tr("Confirm my plan", "اعتماد الخطة")
            : tr("Next →", "التالي ←")}
        </button>
      </div>
    </div>,
  );
}
