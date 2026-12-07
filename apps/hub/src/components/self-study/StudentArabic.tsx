import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import arabicIcon from "@/assets/self-study/arabic-icon.jpg";
import { AssessmentFlow } from "@/components/self-study/AssessmentFlow";
import { ArabicPlanWizard, AR_BRAND, AR_DEEP, AR_SOFT, levelText } from "@/components/self-study/ArabicPlanWizard";
import { skillLabel } from "@/components/self-study/skillThemes";
import { selfStudyApi, type ArabicPlanOverview, type ArabicSessionRow } from "@/lib/self-study-api";
import { useLang } from "@/lib/i18n";
import { H5pCourseLesson } from "@/components/study/H5pCourseLesson";
import { studyApi } from "@/lib/study-api";

const DAYS_EN: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
const DAYS_AR: Record<string, string> = {
  mon: "الاثنين",
  tue: "الثلاثاء",
  wed: "الأربعاء",
  thu: "الخميس",
  fri: "الجمعة",
  sat: "السبت",
  sun: "الأحد",
};
const GOAL_EN: Record<string, string> = {
  reading: "Reading",
  writing: "Writing",
  vocabulary: "Vocabulary",
  grammar: "Grammar",
  morphology: "Morphology",
  listening: "Listening",
  comprehension: "Comprehension",
  comprehensive: "A bit of everything",
};
const GOAL_AR: Record<string, string> = {
  reading: "القراءة",
  writing: "الكتابة",
  vocabulary: "المفردات",
  grammar: "القواعد",
  morphology: "الصرف",
  listening: "الاستماع",
  comprehension: "الفهم",
  comprehensive: "تعلّم شامل",
};

function Card({ title, children, className = "" }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[#e4e0f1] bg-white p-5 ${className}`}>
      {title ? <h3 className="mb-3 text-lg font-extrabold">{title}</h3> : null}
      {children}
    </section>
  );
}

export function StudentArabic() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [viewingResult, setViewingResult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const meQ = useQuery({ queryKey: ["ar-me"], queryFn: () => selfStudyApi.me(), retry: false });
  const learnerId = meQ.data?.learner?.id;
  const planQ = useQuery({
    queryKey: ["ar-plan", learnerId],
    queryFn: () => selfStudyApi.arabicPlan(learnerId as number),
    enabled: Boolean(learnerId),
    retry: false,
  });
  const ov = planQ.data;
  const todayQ = useQuery({
    queryKey: ["ar-today", learnerId, ov?.state],
    queryFn: () => selfStudyApi.today(learnerId as number),
    enabled: Boolean(learnerId && ov && ov.entitled && ov.state === "active"),
    retry: false,
  });

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["ar-plan"] });
    await qc.invalidateQueries({ queryKey: ["ar-today"] });
  };
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const wrap = (children: ReactNode) => (
    <div dir={isAr ? "rtl" : "ltr"} className="w-full space-y-4 text-[15px] leading-relaxed text-[#2b2547]">
      {children}
    </div>
  );

  if (meQ.isLoading || (learnerId && planQ.isLoading)) {
    return wrap(<p className="p-6 text-[#6d6890]">{tr("Loading…", "جارٍ التحميل…")}</p>);
  }

  if (meQ.isError) {
    return wrap(
      <Card>
        <h2 className="text-xl font-extrabold">{tr("Arabic is not available", "العربية غير متاحة")}</h2>
        <p className="mt-1 text-[#6d6890]">
          {tr("Self-study is not enabled for your account yet.", "الدراسة الذاتية غير مفعّلة لحسابك بعد.")}
        </p>
      </Card>,
    );
  }

  const finishAssessment = async () => {
    setErr("");
    if (!learnerId || !ov?.placement.has_result) {
      setBusy(true);
      try {
        await selfStudyApi.linkAssessment();
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
        setBusy(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      setBusy(false);
    }
    setViewingResult(false);
    await qc.invalidateQueries({ queryKey: ["ar-me"] });
    await qc.invalidateQueries({ queryKey: ["ar-plan"] });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const inDashboardAssessment = (
    <div className="space-y-4">
      {viewingResult ? (
        <button
          type="button"
          onClick={() => setViewingResult(false)}
          className="rounded-xl border border-[#d9d4ec] bg-white px-4 py-2 font-bold text-[#46406b]"
        >
          {tr("← Back to my plan", "→ العودة إلى خطتي")}
        </button>
      ) : null}
      {busy ? <p className="font-semibold text-[#51418e]">{tr("Preparing your plan…", "جارٍ تجهيز خطتك…")}</p> : null}
      {err ? <p className="font-semibold text-[#b33b3b]">{err}</p> : null}
      <AssessmentFlow embedded onOpenLearning={() => void finishAssessment()} planExists={Boolean(ov?.plan)} />
    </div>
  );

  // No result yet (or the learner wants to see it): the assessment opens inside the dashboard.
  if (!learnerId || !ov || !ov.placement.has_result || viewingResult) return wrap(inDashboardAssessment);

  if (!ov.entitled) {
    return wrap(
      <Card>
        <div className="flex flex-wrap items-center gap-5">
          <img src={arabicIcon} alt="" width={96} height={96} className="h-24 w-24 rounded-3xl opacity-80" />
          <div className="min-w-[220px] flex-1">
            <h2 className="text-xl font-extrabold">🔒 {tr("Arabic needs a subscription", "العربية تتطلب اشتراكًا")}</h2>
            <p className="mt-1 text-[#6d6890]">
              {tr(
                "Your assessment result is saved. An Arabic or Complete subscription unlocks your personal plan.",
                "نتيجة تقييمك محفوظة. اشتراك العربية أو الاشتراك الكامل يفتح لك خطتك الشخصية.",
              )}
            </p>
            <button
              type="button"
              onClick={() => setViewingResult(true)}
              className="mt-3 inline-block font-bold underline"
              style={{ color: AR_DEEP }}
            >
              {tr("View my assessment result", "عرض نتيجة التقييم")}
            </button>
          </div>
        </div>
      </Card>,
    );
  }

  if (ov.state === "none" || editing) {
    return wrap(
      <ArabicPlanWizard
        learnerId={learnerId}
        overview={ov}
        onDone={() => {
          setEditing(false);
          void refresh();
        }}
        {...(editing ? { onCancel: () => setEditing(false) } : {})}
      />,
    );
  }

  return wrap(
    <Overview
      ov={ov}
      busy={busy}
      err={err}
      today={todayQ.data ?? null}
      todayLoading={todayQ.isLoading}
      onEdit={() => setEditing(true)}
      onPause={() => void run(() => selfStudyApi.arabicPause(learnerId))}
      onResume={() => void run(() => selfStudyApi.arabicResume(learnerId))}
      onReschedule={() => void run(() => selfStudyApi.rescheduleMissed(learnerId))}
      onViewAssessment={() => setViewingResult(true)}
    />,
  );
}

type Today = Awaited<ReturnType<typeof selfStudyApi.today>>;

function Overview({
  ov,
  busy,
  err,
  today,
  todayLoading,
  onEdit,
  onPause,
  onResume,
  onReschedule,
  onViewAssessment,
}: {
  onViewAssessment: () => void;
  ov: ArabicPlanOverview;
  busy: boolean;
  err: string;
  today: Today | null;
  todayLoading: boolean;
  onEdit: () => void;
  onPause: () => void;
  onResume: () => void;
  onReschedule: () => void;
}) {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const tr = (en: string, ar: string) => (isAr ? ar : en);
  const plan = ov.plan;
  const dayNames = isAr ? DAYS_AR : DAYS_EN;
  const dateFmt = (iso: string) =>
    new Intl.DateTimeFormat(isAr ? "ar" : "en", { weekday: "long", day: "numeric", month: "short" }).format(
      new Date(`${iso}T12:00:00`),
    );
  const kindLabel = (k: string) =>
    k === "review" ? tr("Cumulative review", "مراجعة تراكمية") : k === "monthly_assessment" ? tr("Monthly assessment", "تقييم شهري") : tr("Lesson", "درس");
  const sessionLine = (s: ArabicSessionRow) =>
    s.session_kind === "lesson" ? s.titles.join(" + ") || kindLabel(s.session_kind) : kindLabel(s.session_kind);

  const primary = today?.primary ?? null;
  const startable = primary ?? today?.next_session ?? null;
  const doneIds = startable?.continue_position?.done_lesson_ids ?? [];
  const nextLessonId =
    startable?.activities?.map((a) => a.lesson_id).find((id): id is number => Boolean(id) && !doneIds.includes(id as number)) ??
    (startable?.lesson_id && !doneIds.includes(startable.lesson_id) ? startable.lesson_id : null);
  const paused = ov.state === "paused";
  const waiting = ov.state === "waiting_content";
  const totalPlanned = ov.skills_progress.reduce((n, p) => n + p.planned, 0);
  const totalDone = ov.skills_progress.reduce((n, p) => n + p.completed, 0);

  // H5P Course lessons open inside the portal content area; everything else uses the full-page player.
  const [inline, setInline] = useState<{
    id: number;
    lesson: Record<string, unknown>;
    activity: Record<string, unknown>;
  } | null>(null);
  const [opening, setOpening] = useState(false);
  const openLesson = async (id: number, href: string) => {
    if (opening) return;
    setOpening(true);
    try {
      const data = (await studyApi.lessons.get(id)) as Record<string, unknown>;
      const content = ((data.version as Record<string, unknown> | undefined)?.content || {}) as {
        player_mode?: string;
      };
      const act = ((data.activities as Record<string, unknown>[] | undefined) || []).find(
        (a) => a.engine === "h5p" && a.h5p_package_path,
      );
      if (content.player_mode === "h5p_course" && act) {
        setInline({ id, lesson: data, activity: act });
        return;
      }
    } catch {
      /* fall through to the normal player */
    } finally {
      setOpening(false);
    }
    window.location.href = href;
  };
  if (inline) {
    return (
      <H5pCourseLesson
        embedded
        lessonId={inline.id}
        version={Number(inline.lesson.current_version || 1)}
        title={String(inline.lesson.title || "")}
        activity={inline.activity as Parameters<typeof H5pCourseLesson>[0]["activity"]}
        exitHref="/dashboard/arabic"
        onExit={() => setInline(null)}
        practiceReturnHref="/dashboard/arabic"
      />
    );
  }

  return (
    <>
      <div
        className="flex flex-wrap items-center gap-5 rounded-3xl border border-[#e4e0f1] p-6"
        style={{ background: `linear-gradient(110deg, ${AR_SOFT}, #eaf4fd)` }}
      >
        <img src={arabicIcon} alt="" width={84} height={84} className="h-20 w-20 rounded-3xl shadow" />
        <div className="min-w-[200px] flex-1">
          <div className="text-xs text-[#6d6890]">{tr("Your Arabic plan", "خطتك في العربية")}</div>
          <h2 className="text-2xl font-extrabold">{tr("Learn the Arabic language", "تعلّم اللغة العربية")}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-white/80 px-3 py-0.5 font-bold" style={{ color: AR_DEEP }}>
              {tr("Level", "المستوى")} {levelText(ov.placement.starting_level, isAr) || "—"}
            </span>
            <span
              className="rounded-full px-3 py-0.5 font-bold"
              style={
                paused || waiting
                  ? { background: "#fff3d6", color: "#7a5a00" }
                  : { background: "#e3f6ea", color: "#1d6b3a" }
              }
            >
              {paused ? tr("Paused", "متوقفة مؤقتًا") : waiting ? tr("Waiting for lessons", "بانتظار الدروس") : tr("Active", "نشطة")}
            </span>
          </div>
        </div>
      </div>

      {err ? <p className="text-sm font-semibold text-[#b33b3b]">{err}</p> : null}

      {paused ? (
        <Card>
          <b>{tr("Your plan is paused", "خطتك متوقفة مؤقتًا")}</b>
          <p className="text-[#6d6890]">
            {tr("Your progress is safe. Resume when you are ready and we will schedule your lessons again.", "تقدمك محفوظ. استأنف حين تكون جاهزًا وسنجدول دروسك من جديد.")}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={onResume}
            className="mt-3 rounded-xl px-6 py-2.5 font-bold text-white disabled:opacity-50"
            style={{ background: AR_BRAND, boxShadow: `0 4px 0 ${AR_DEEP}` }}
          >
            {tr("Resume my plan", "استئناف الخطة")}
          </button>
        </Card>
      ) : null}

      {waiting ? (
        <Card>
          <b>{tr("Your plan is saved — lessons are on the way", "خطتك محفوظة — الدروس في الطريق")}</b>
          <p className="text-[#6d6890]">
            {tr(
              "We only schedule lessons approved by our educators. As soon as lessons for your level and goals are approved, they appear here.",
              "لا نجدول إلا الدروس المعتمدة من معلمينا. بمجرد اعتماد دروس تناسب مستواك وأهدافك ستظهر هنا.",
            )}
          </p>
        </Card>
      ) : null}

      {ov.missed_count > 0 && !paused ? (
        <Card className="border-[#e7dfb8] bg-[#fff8e5]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              <b>{tr(`You missed ${ov.missed_count} session(s)`, `فاتتك ${ov.missed_count} جلسة`)}</b>
              <small className="block text-[#6d6890]">{tr("No problem. We can move them to your next study days.", "لا بأس. يمكننا نقلها إلى أيام دراستك القادمة.")}</small>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={onReschedule}
              className="rounded-xl border-2 bg-white px-4 py-2 font-bold disabled:opacity-50"
              style={{ borderColor: AR_BRAND, color: AR_DEEP }}
            >
              {tr("Reschedule", "إعادة الجدولة")}
            </button>
          </div>
        </Card>
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
      {!paused && !waiting ? (
        <Card title={primary ? tr("Today's lesson", "درس اليوم") : tr("Your next lesson", "درسك القادم")}>
          {todayLoading ? (
            <p className="text-[#6d6890]">{tr("Loading…", "جارٍ التحميل…")}</p>
          ) : startable ? (
            <div className="space-y-3">
              <p>
                <b>{kindLabel(startable.session_kind)}</b> · {tr(`${startable.estimated_minutes} min`, `${startable.estimated_minutes} دقيقة`)}
                {!primary ? (
                  <span className="ms-2 rounded-full px-2.5 py-0.5 text-xs font-bold" style={{ background: AR_SOFT, color: AR_DEEP }}>
                    {tr("Scheduled for ", "موعده ")}
                    {dateFmt(startable.scheduled_on)}
                  </span>
                ) : null}
              </p>
              {startable.activities?.length ? (
                <ol className="list-decimal space-y-1 ps-6 text-sm">
                  {startable.activities.map((a, i) => (
                    <li key={`${a.lesson_id}-${i}`}>
                      {a.title || tr("Lesson", "درس")}
                      {a.lesson_id && doneIds.includes(a.lesson_id) ? (
                        <span className="ms-1 font-bold text-[#1d6b3a]">✓</span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : null}
              {nextLessonId ? (
                <a
                  href={`/study/lesson/${nextLessonId}?from=self_study&ss_session=${startable.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    void openLesson(
                      nextLessonId,
                      `/study/lesson/${nextLessonId}?from=self_study&ss_session=${startable.id}`,
                    );
                  }}
                  className="inline-block rounded-xl px-6 py-3 font-bold text-white"
                  style={{ background: AR_BRAND, boxShadow: `0 4px 0 ${AR_DEEP}` }}
                >
                  {doneIds.length
                    ? tr("Continue ▶", "تابع ▶")
                    : primary
                      ? tr("Start today's lesson ▶", "ابدأ درس اليوم ▶")
                      : tr("Start now ▶", "ابدأ الآن ▶")}
                </a>
              ) : (
                <p className="text-sm text-[#6d6890]">{tr("This session has no lesson to open yet.", "لا يوجد درس لفتحه في هذه الجلسة بعد.")}</p>
              )}
              {!primary ? (
                <p className="text-xs text-[#6d6890]">
                  {tr(
                    "No lesson is scheduled today. You can start your next lesson early — it counts toward your plan.",
                    "لا يوجد درس مجدول اليوم. يمكنك بدء درسك القادم مبكرًا وسيُحتسب في خطتك.",
                  )}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-[#6d6890]">{tr("No sessions are scheduled right now.", "لا توجد جلسات مجدولة الآن.")}</p>
          )}
        </Card>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title={tr("This week", "هذا الأسبوع")}>
          {ov.week.length ? (
            <ul className="divide-y divide-[#eeeaf7] text-sm">
              {ov.week.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-semibold">{dateFmt(s.scheduled_on)}</span>
                  <span>{sessionLine(s)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#6d6890]">{tr("Nothing scheduled this week.", "لا شيء مجدول هذا الأسبوع.")}</p>
          )}
        </Card>

        <Card title={tr("Your progress", "تقدمك")}>
          {totalPlanned ? (
            <>
              <p className="mb-3 text-sm text-[#6d6890]">
                {tr(`${totalDone} of ${totalPlanned} lessons completed`, `${totalDone} من ${totalPlanned} درسًا مكتملًا`)} ·{" "}
                {tr(`${ov.completed_sessions} sessions done`, `${ov.completed_sessions} جلسة مكتملة`)}
              </p>
              <div className="space-y-2.5">
                {ov.skills_progress.map((p) => (
                  <div key={p.skill}>
                    <div className="flex justify-between text-sm">
                      <span>{skillLabel(p.skill, isAr)}</span>
                      <small className="text-[#6d6890]">
                        {p.completed}/{p.planned}
                      </small>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#ece9f6]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.round((p.completed / Math.max(1, p.planned)) * 100)}%`, background: AR_BRAND }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-[#6d6890]">{tr("Progress will appear once your lessons are scheduled.", "سيظهر تقدمك حين تُجدول دروسك.")}</p>
          )}
        </Card>
      </div>
      </div>

      <div className="space-y-4">
      <Card title={tr("Coming up", "القادم")}>
        {ov.upcoming.length ? (
          <ul className="divide-y divide-[#eeeaf7] text-sm">
            {ov.upcoming.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-semibold">{dateFmt(s.scheduled_on)}</span>
                <span>
                  {sessionLine(s)}
                  {s.minutes ? <small className="text-[#6d6890]"> · {tr(`${s.minutes} min`, `${s.minutes} د`)}</small> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[#6d6890]">{tr("No upcoming sessions.", "لا توجد جلسات قادمة.")}</p>
        )}
      </Card>

      {plan ? (
        <Card title={tr("Plan settings", "إعدادات الخطة")}>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[#6d6890]">{tr("Goals", "الأهداف")}</dt>
              <dd className="font-semibold">{plan.goals.map((g) => (isAr ? GOAL_AR[g] : GOAL_EN[g]) || g).join("، ")}</dd>
            </div>
            <div>
              <dt className="text-[#6d6890]">{tr("Study days", "أيام الدراسة")}</dt>
              <dd className="font-semibold">{plan.study_days.map((d) => dayNames[d] || d).join("، ")}</dd>
            </div>
            <div>
              <dt className="text-[#6d6890]">{tr("Session length", "مدة الحصة")}</dt>
              <dd className="font-semibold">{tr(`${plan.session_minutes} min`, `${plan.session_minutes} دقيقة`)}</dd>
            </div>
            <div>
              <dt className="text-[#6d6890]">{tr("Reminder", "التذكير")}</dt>
              <dd className="font-semibold">{plan.reminder_time || tr("None", "بدون")}</dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={onEdit}
              className="rounded-xl px-5 py-2.5 font-bold text-white disabled:opacity-50"
              style={{ background: AR_BRAND, boxShadow: `0 4px 0 ${AR_DEEP}` }}
            >
              {tr("Edit plan", "تعديل الخطة")}
            </button>
            {!paused ? (
              <button
                type="button"
                disabled={busy}
                onClick={onPause}
                className="rounded-xl border-2 bg-white px-5 py-2.5 font-bold disabled:opacity-50"
                style={{ borderColor: "#d9d4ec", color: "#46406b" }}
              >
                {tr("Pause plan", "إيقاف مؤقت")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onViewAssessment}
              className="rounded-xl border-2 bg-white px-5 py-2.5 font-bold"
              style={{ borderColor: "#d9d4ec", color: "#46406b" }}
            >
              {tr("View my assessment", "عرض نتيجة التقييم")}
            </button>
          </div>
          <small className="mt-2 block text-[#6d6890]">
            {tr(
              "Editing keeps everything you have completed. Only future sessions change.",
              "التعديل يُبقي كل ما أنجزته. تتغير الجلسات القادمة فقط.",
            )}
          </small>
        </Card>
      ) : null}
      </div>
      </div>
    </>
  );
}
