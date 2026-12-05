import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { selfStudyApi } from "@/lib/self-study-api";
import { skillTheme, SS_GOLD, SS_INK, SS_MIST, SS_TEAL } from "@/components/self-study/skillThemes";
import assessmentHero from "@/assets/self-study/assessment-hero.jpg";
import { Check, ChevronLeft, Sparkles } from "lucide-react";

export const Route = createFileRoute("/self-study/assessment")({
  component: SelfStudyAssessmentPage,
});

const CLAIM_STORAGE_KEY = "madrasti_self_study_claim_token";
const SESSION_STORAGE_KEY = "madrasti_self_study_session_token";
const TARGET_QUESTIONS = 16;

type Field = {
  id: string;
  type: string;
  required?: boolean;
  label_en: string;
  label_ar: string;
  options?: { id: string; label_en: string; label_ar: string }[];
  min?: number;
  max?: number;
};

type Screen = {
  id: string;
  title_en: string;
  title_ar: string;
  note_en?: string;
  note_ar?: string;
  fields: Field[];
};

type Question = {
  id: string;
  skill?: string;
  prompt_ar: string;
  options: { id: string; text_ar: string }[];
};

type SkillRow = {
  skill?: string;
  label_en?: string;
  label_ar?: string;
  correct?: number;
  total?: number;
  accuracy?: number | null;
  reason_en?: string;
  reason_ar?: string;
  status?: string;
};

type PublicReport = {
  headline_en?: string;
  headline_ar?: string;
  summary_en?: string;
  summary_ar?: string;
  assessment_summary_en?: string;
  assessment_summary_ar?: string;
  strengths?: SkillRow[];
  areas_to_improve?: SkillRow[];
  limited_evidence?: SkillRow[];
  not_assessed?: SkillRow[];
  recommended_learning_focus?: SkillRow[];
  suggested_next_topics?: { en: string; ar: string }[];
  suggested_weekly_schedule?: {
    days?: string[];
    session_minutes?: number;
    note_en?: string;
    note_ar?: string;
  };
  disclaimer_en?: string;
  disclaimer_ar?: string;
  items_administered?: number;
};

function rememberClaim(claim: string | undefined, session: string | null) {
  if (claim && typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(CLAIM_STORAGE_KEY, claim);
      if (session) window.sessionStorage.setItem(SESSION_STORAGE_KEY, session);
    } catch {
      /* ignore */
    }
  }
}

function skillName(row: SkillRow, isAr: boolean) {
  return (isAr ? row.label_ar : row.label_en) || row.skill || "";
}

function WizardShell({
  children,
  progress,
  stepLabel,
  isAr,
}: {
  children: ReactNode;
  progress: number;
  stepLabel: string;
  isAr: boolean;
}) {
  const pct = Math.max(2, Math.min(100, Math.round(progress * 100)));
  return (
    <div
      className="mx-auto w-full max-w-xl overflow-hidden rounded-3xl border border-[#11818F]/15 bg-white shadow-[0_20px_60px_-28px_rgba(17,129,143,0.45)]"
      dir={isAr ? "rtl" : "ltr"}
    >
      <div className="border-b border-[#11818F]/10 px-5 py-4 sm:px-7" style={{ background: SS_MIST }}>
        <div className="flex items-center justify-between gap-3 text-xs font-semibold" style={{ color: SS_TEAL }}>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" style={{ color: SS_GOLD }} />
            {stepLabel}
          </span>
          <span style={{ color: SS_INK }}>{pct}%</span>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/80 ring-1 ring-[#11818F]/10">
          <div
            className="h-full rounded-full transition-all duration-700 ease-out"
            style={{
              width: `${pct}%`,
              background: `linear-gradient(90deg, ${SS_TEAL}, ${SS_GOLD})`,
            }}
          />
        </div>
      </div>
      <div className="px-5 py-6 sm:px-7 sm:py-8">{children}</div>
    </div>
  );
}

function ChoiceChip({
  selected,
  onClick,
  children,
  compact,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full rounded-2xl border text-start transition-all duration-200 ${
        compact ? "px-3.5 py-2.5 text-sm" : "px-4 py-3.5 text-sm sm:text-base"
      } ${
        selected
          ? "border-transparent text-white shadow-md scale-[1.01]"
          : "border-[#11818F]/18 bg-white text-[#1A353F] hover:border-[#11818F]/40 hover:bg-[#F4FBFC]"
      }`}
      style={selected ? { background: SS_TEAL } : undefined}
    >
      <span className="inline-flex items-center gap-2">
        <span
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px] ${
            selected ? "border-white/40 bg-white/20 text-white" : "border-[#11818F]/25 text-transparent"
          }`}
        >
          {selected ? <Check className="h-3 w-3" /> : "•"}
        </span>
        <span className="leading-snug">{children}</span>
      </span>
    </button>
  );
}

function AnimatedSkillBar({
  label,
  correct,
  total,
  accuracy,
  delayMs,
  tone,
}: {
  label: string;
  correct?: number;
  total?: number;
  accuracy?: number | null;
  delayMs: number;
  tone: "strong" | "improve" | "limited";
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 80 + delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs]);
  const pct =
    typeof accuracy === "number"
      ? Math.round(accuracy * 100)
      : total && total > 0
        ? Math.round(((correct || 0) / total) * 100)
        : 0;
  const barColor = tone === "strong" ? SS_TEAL : tone === "improve" ? SS_GOLD : "#94a3b8";
  return (
    <div className="rounded-2xl border border-[#11818F]/12 bg-white px-4 py-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold" style={{ color: SS_INK }}>
          {label}
        </span>
        <span className="tabular-nums text-xs font-medium text-slate-500">
          {total ? `${correct ?? 0}/${total}` : "—"} · {pct}%
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-[#F4FBFC] ring-1 ring-[#11818F]/08">
        <div
          className="h-full rounded-full transition-all duration-1000 ease-out"
          style={{
            width: ready ? `${Math.max(pct, 3)}%` : "0%",
            background: `linear-gradient(90deg, ${barColor}, ${tone === "improve" ? "#f0c96a" : "#3aa0ab"})`,
          }}
        />
      </div>
    </div>
  );
}

function ResultReport({
  result,
  isAr,
  sessionToken,
}: {
  result: Record<string, unknown>;
  isAr: boolean;
  sessionToken: string | null;
}) {
  const embeddedPreview = result.plan_preview as
    | {
        skills_included?: string[];
        skills_additional_attention?: string[];
        learning_objectives_ar?: (string | null)[];
        study_days?: { id: string; label: string }[];
        session_minutes?: number;
        first_four_weeks?: Record<string, unknown>[];
        items_public?: {
          lesson_id?: number;
          external_id?: string;
          title?: string;
          skill_id?: string;
          selection_reason?: string;
          weight?: string;
        }[];
        limitation?: { en?: string; ar?: string } | null;
        sufficient_approved_content?: boolean;
      }
    | undefined;

  const planQ = useQuery({
    queryKey: ["ss-plan-preview", sessionToken, isAr ? "ar" : "en"],
    queryFn: () => selfStudyApi.planPreview(sessionToken!, isAr ? "ar" : "en"),
    enabled: Boolean(sessionToken) && !embeddedPreview?.skills_included,
    retry: false,
  });
  const plan = embeddedPreview || planQ.data;

  const report = (result.public_report as PublicReport | undefined) || undefined;
  const fallbackLevel = result.recommended_starting_level as
    | { label_en?: string; label_ar?: string; summary_en?: string; summary_ar?: string }
    | undefined;

  const headline =
    (isAr ? report?.headline_ar : report?.headline_en) ||
    (isAr ? fallbackLevel?.label_ar : fallbackLevel?.label_en) ||
    (isAr ? "نتيجة اختبار تحديد المستوى" : "Placement assessment result");
  const summary =
    (isAr ? report?.summary_ar : report?.summary_en) ||
    (isAr ? fallbackLevel?.summary_ar : fallbackLevel?.summary_en) ||
    "";
  const assessmentSummary = isAr ? report?.assessment_summary_ar : report?.assessment_summary_en;
  const strengths = report?.strengths || [];
  const improve = report?.areas_to_improve || [];
  const limited = report?.limited_evidence || [];
  const notAssessed = report?.not_assessed || [];
  const focus = report?.recommended_learning_focus || [];
  const topics = report?.suggested_next_topics || [];
  const schedule = report?.suggested_weekly_schedule;
  const disclaimer = isAr ? report?.disclaimer_ar : report?.disclaimer_en;

  const barRows = [
    ...strengths.map((r) => ({ row: r, tone: "strong" as const })),
    ...improve.map((r) => ({ row: r, tone: "improve" as const })),
    ...limited.map((r) => ({ row: r, tone: "limited" as const })),
  ];

  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-3xl border border-[#11818F]/15 bg-white shadow-[0_20px_60px_-28px_rgba(17,129,143,0.35)]">
        <div
          className="relative px-6 py-8 text-white sm:px-8"
          style={{ background: `linear-gradient(135deg, ${SS_TEAL} 0%, #0e6b76 55%, ${SS_GOLD} 160%)` }}
        >
          <p className="text-sm font-medium text-white/85">
            {isAr ? "نتيجة مؤقتة للتخطيط" : "Provisional planning result"}
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold leading-snug sm:text-3xl">{headline}</h2>
          {summary ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90">{summary}</p> : null}
        </div>

        <div className="space-y-5 px-5 py-6 sm:px-7">
          {assessmentSummary ? <p className="text-sm leading-relaxed text-slate-600">{assessmentSummary}</p> : null}

          {barRows.length > 0 ? (
            <section className="space-y-3">
              <h3 className="text-sm font-bold" style={{ color: SS_TEAL }}>
                {isAr ? "أداء المهارات" : "Skill performance"}
              </h3>
              <div className="space-y-2.5">
                {barRows.map(({ row, tone }, i) => (
                  <AnimatedSkillBar
                    key={`${row.skill}-${tone}`}
                    label={skillName(row, isAr)}
                    correct={row.correct}
                    total={row.total}
                    accuracy={row.accuracy}
                    delayMs={i * 120}
                    tone={tone}
                  />
                ))}
              </div>
            </section>
          ) : null}

          {notAssessed.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-bold" style={{ color: SS_INK }}>
                {isAr ? "مهارات لم تُقيَّم في هذا الاختبار" : "Skills not assessed in this test"}
              </h3>
              <ul className="space-y-1.5 text-sm text-slate-500">
                {notAssessed.map((row) => (
                  <li key={`${row.skill}-${row.reason_en}`} className="rounded-xl border border-dashed border-slate-200 px-3 py-2">
                    {isAr ? row.reason_ar : row.reason_en}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {focus.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-bold" style={{ color: SS_INK }}>
                {isAr ? "تركيز التعلم المقترح" : "Recommended learning focus"}
              </h3>
              <div className="flex flex-wrap gap-2">
                {focus.map((row) => (
                  <span
                    key={row.skill}
                    className="rounded-full px-3 py-1 text-xs font-semibold text-white"
                    style={{ background: SS_TEAL }}
                  >
                    {skillName(row, isAr)}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          {topics.length > 0 ? (
            <section className="space-y-2">
              <h3 className="text-sm font-bold" style={{ color: SS_INK }}>
                {isAr ? "موضوعات مناسبة للخطوة التالية" : "Suggested next learning topics"}
              </h3>
              <ul className="list-disc space-y-1 ps-5 text-sm text-slate-600">
                {topics.map((t) => (
                  <li key={t.en}>{isAr ? t.ar : t.en}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {schedule ? (
            <section className="rounded-2xl px-4 py-3 text-sm" style={{ background: SS_MIST }}>
              <p className="font-semibold" style={{ color: SS_TEAL }}>
                {isAr ? "جدول أسبوعي مقترح" : "Suggested weekly schedule"}
              </p>
              <p className="mt-1 text-slate-600">
                {(schedule.session_minutes || 20) + (isAr ? " دقيقة لكل جلسة" : " minutes per session")}
                {schedule.days?.length
                  ? isAr
                    ? ` · الأيام: ${schedule.days.join("، ")}`
                    : ` · Days: ${schedule.days.join(", ")}`
                  : ""}
              </p>
            </section>
          ) : null}

          <section className="space-y-3 rounded-2xl border border-[#11818F]/12 p-4">
            <h3 className="text-sm font-bold" style={{ color: SS_TEAL }}>
              {isAr ? "معاينة خطة التعلم الشخصية" : "Personalised learning plan preview"}
            </h3>
            {plan?.limitation && !plan.sufficient_approved_content ? (
              <p className="text-sm text-slate-500">{isAr ? plan.limitation.ar : plan.limitation.en}</p>
            ) : null}
            {plan?.skills_additional_attention?.length ? (
              <p className="text-sm text-slate-600">
                <span className="font-semibold" style={{ color: SS_GOLD }}>
                  {isAr ? "تعزيز إضافي: " : "Extra focus: "}
                </span>
                {plan.skills_additional_attention.join(isAr ? "، " : ", ")}
              </p>
            ) : null}
            {plan?.items_public?.length ? (
              <ul className="space-y-2 text-sm">
                {plan.items_public.slice(0, 8).map((it) => (
                  <li key={`${it.lesson_id}-${it.skill_id}`} className="rounded-xl border border-slate-100 px-3 py-2">
                    <span className="font-medium" style={{ color: SS_INK }}>
                      {it.title || it.external_id || it.lesson_id}
                    </span>
                    <span className="text-slate-500"> · {it.skill_id}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {disclaimer ? <p className="text-xs leading-relaxed text-slate-400">{disclaimer}</p> : null}

          <div className="rounded-2xl border border-[#E5B445]/35 bg-[#FFF9EB] p-4 space-y-3">
            <p className="text-sm font-semibold" style={{ color: SS_INK }}>
              {isAr
                ? "احفظ النتيجة وابدأ خطة التعلم الشخصية"
                : "Save your result and start a personalised learning plan"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild className="rounded-full" style={{ background: SS_TEAL }}>
                <Link to="/auth" search={{ mode: "register" } as never}>
                  {isAr ? "تسجيل لحفظ النتيجة" : "Register to save results"}
                </Link>
              </Button>
              <Button asChild variant="outline" className="rounded-full border-[#11818F]/30">
                <Link to="/auth" search={{ mode: "signin" } as never}>
                  {isAr ? "تسجيل الدخول" : "Sign in"}
                </Link>
              </Button>
              <Button asChild variant="ghost" className="rounded-full">
                <Link to="/">{isAr ? "الرئيسية" : "Home"}</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function SelfStudyAssessmentPage() {
  const { lang, t } = useLang();
  const isAr = lang === "ar";
  const statusQ = useQuery({
    queryKey: ["self-study-public-status"],
    queryFn: () => selfStudyApi.publicStatus(),
    retry: false,
  });

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [phase, setPhase] = useState<"intro" | "questionnaire" | "assessing" | "completed">("intro");
  const [screen, setScreen] = useState<Screen | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [progressCount, setProgressCount] = useState(0);
  const [qnStep, setQnStep] = useState(0);

  const enabled = Boolean(statusQ.data?.module_enabled && statusQ.data?.public_assessment_enabled);

  const startMut = useMutation({
    mutationFn: () => selfStudyApi.start("arabic"),
    onSuccess: (data) => {
      setError(null);
      setSessionToken(data.session_token);
      setPhase("questionnaire");
      setScreen((data.screen as Screen) || null);
      setForm({});
      setProgressCount(0);
      setQnStep(1);
    },
    onError: (e: Error) => setError(e.message),
  });

  const qMut = useMutation({
    mutationFn: () => {
      if (!sessionToken || !screen) throw new Error("Missing session");
      return selfStudyApi.answerQuestionnaire(sessionToken, screen.id, form);
    },
    onSuccess: (data) => {
      setError(null);
      if (data.claim_token) {
        setClaimToken(data.claim_token);
        rememberClaim(data.claim_token, sessionToken);
      }
      if (data.phase === "completed" && data.result) {
        setPhase("completed");
        setResult(data.result);
        setQuestion(null);
        setScreen(null);
        return;
      }
      if (data.phase === "assessing") {
        setPhase("assessing");
        setScreen(null);
        setQuestion((data.question as Question) || null);
        setForm({});
        setProgressCount(0);
        return;
      }
      setScreen((data.screen as Screen) || null);
      setForm({});
      setQnStep((n) => n + 1);
    },
    onError: (e: Error) => setError(e.message),
  });

  const aMut = useMutation({
    mutationFn: (optionId: string | null) => {
      if (!sessionToken || !question) throw new Error("Missing question");
      return selfStudyApi.answerAssessment(sessionToken, question.id, optionId);
    },
    onSuccess: (data) => {
      setError(null);
      if (data.claim_token) {
        setClaimToken(data.claim_token);
        rememberClaim(data.claim_token, sessionToken);
      }
      setProgressCount((n) => n + 1);
      if (data.phase === "completed") {
        setPhase("completed");
        setResult(data.result || null);
        setQuestion(null);
        return;
      }
      setQuestion((data.question as Question) || null);
    },
    onError: (e: Error) => setError(e.message),
  });

  const title = useMemo(
    () => (isAr ? "اكتشف مستوى طفلك في اللغة العربية" : "Discover Your Child’s Arabic Level"),
    [isAr],
  );

  const intro = useMemo(() => {
    if (isAr) {
      return {
        bullets: [
          "أسئلة قصيرة بالعربية فقط — مناسبة للمتعلمين خارج الوطن العربي.",
          "لا نطلب اسم الطفل أو بريده أو تاريخ ميلاده الكامل.",
          "النتيجة تُستخدم لبناء مسار تعلّم شخصي داعم للمدرسة، وليست بديلاً عنها.",
          "يمكنك التخطي إذا لم تعرف الإجابة — الأفضل عدم التخمين العشوائي.",
        ],
        privacy: "لا يلزم التسجيل لعرض النتيجة الأساسية.",
      };
    }
    return {
      bullets: [
        "Short Arabic-only questions designed for learners outside the Arab world.",
        "We do not ask for the child’s name, email, or full date of birth.",
        "Results help build a personalised support path — not a school replacement.",
        "You may skip if unsure — random guessing is not required.",
      ],
      privacy: "Registration is not required to see the basic result.",
    };
  }, [isAr]);

  const progress = useMemo(() => {
    if (phase === "intro") return 0.05;
    if (phase === "questionnaire") return Math.min(0.35, 0.08 + qnStep * 0.06);
    if (phase === "assessing") return 0.4 + Math.min(0.55, (progressCount / TARGET_QUESTIONS) * 0.55);
    return 1;
  }, [phase, qnStep, progressCount]);

  const stepLabel = useMemo(() => {
    if (phase === "intro") return isAr ? "التعليمات" : "Instructions";
    if (phase === "questionnaire") return isAr ? `ملف المتعلم · خطوة ${qnStep}` : `Learner profile · step ${qnStep}`;
    if (phase === "assessing")
      return isAr ? `أسئلة العربية · ${progressCount + 1}` : `Arabic questions · ${progressCount + 1}`;
    return isAr ? "النتيجة" : "Results";
  }, [phase, isAr, qnStep, progressCount]);

  const theme = skillTheme(question?.skill);

  return (
    <div className="min-h-screen" style={{ background: SS_MIST }} dir={isAr ? "rtl" : "ltr"}>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" className="rounded-full px-3 text-[#11818F]">
            <Link to="/">
              <ChevronLeft className={`h-4 w-4 ${isAr ? "rotate-180" : ""}`} />
              {isAr ? "الرئيسية" : "Home"}
            </Link>
          </Button>
        </div>

        {statusQ.isLoading ? <p className="text-sm text-slate-500">{t("Loading…")}</p> : null}

        {!statusQ.isLoading && (statusQ.isError || !enabled) ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            {isAr
              ? "التقييم العام غير مفعّل حاليًا. جرّب لاحقًا أو سجّل الدخول إذا كان لديك وصول تجريبي."
              : "The public assessment is not enabled yet. Try again later, or sign in if you have test access."}
          </div>
        ) : null}

        {enabled && phase === "intro" ? (
          <div className="grid items-stretch gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <WizardShell progress={progress} stepLabel={stepLabel} isAr={isAr}>
              <p className="text-xs font-bold uppercase tracking-[0.14em]" style={{ color: SS_GOLD }}>
                {isAr ? "تقييم العربية" : "Arabic assessment"}
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight" style={{ color: SS_INK }}>
                {title}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{intro.privacy}</p>
              <ul className="mt-5 space-y-2.5">
                {intro.bullets.map((b) => (
                  <li
                    key={b}
                    className="flex gap-3 rounded-2xl border border-[#11818F]/12 bg-[#F4FBFC] px-3.5 py-3 text-sm leading-relaxed text-slate-700"
                  >
                    <span
                      className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
                      style={{ background: SS_TEAL }}
                    >
                      ✓
                    </span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button
                  type="button"
                  className="rounded-full px-7 text-white"
                  style={{ background: SS_TEAL }}
                  onClick={() => startMut.mutate()}
                  disabled={startMut.isPending}
                >
                  {startMut.isPending ? (isAr ? "جارٍ التحضير…" : "Preparing…") : isAr ? "ابدأ التقييم" : "Start assessment"}
                </Button>
              </div>
            </WizardShell>
            <div className="relative hidden overflow-hidden rounded-3xl lg:block">
              <img src={assessmentHero} alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#11818F]/55 via-transparent to-transparent" />
              <p className="absolute bottom-5 start-5 end-5 text-sm font-medium text-white drop-shadow">
                {isAr ? "رحلة قصيرة لفهم مستوى طفلك في العربية" : "A short journey to understand your child’s Arabic level"}
              </p>
            </div>
          </div>
        ) : null}

        {enabled && phase === "questionnaire" && screen ? (
          <WizardShell progress={progress} stepLabel={stepLabel} isAr={isAr}>
            <h2 className="font-display text-2xl font-bold" style={{ color: SS_INK }}>
              {isAr ? screen.title_ar : screen.title_en}
            </h2>
            {screen.note_en ? (
              <p className="mt-2 text-sm text-slate-500">{isAr ? screen.note_ar : screen.note_en}</p>
            ) : null}
            <div className="mt-6 space-y-5">
              {screen.fields.map((field) => (
                <div key={field.id} className="space-y-2">
                  <label className="block text-sm font-semibold" style={{ color: SS_TEAL }}>
                    {isAr ? field.label_ar : field.label_en}
                  </label>
                  {field.type === "number" || field.type === "text" ? (
                    <input
                      type={field.type === "number" ? "number" : "text"}
                      className="w-full rounded-2xl border border-[#11818F]/20 bg-white px-3.5 py-2.5 text-sm outline-none ring-[#E5B445] focus:ring-2"
                      min={field.min}
                      max={field.max}
                      value={(form[field.id] as number | string | undefined) ?? ""}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          [field.id]:
                            field.type === "number"
                              ? e.target.value
                                ? Number(e.target.value)
                                : ""
                              : e.target.value,
                        }))
                      }
                    />
                  ) : null}
                  {field.type === "single_choice" ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(field.options || []).map((opt) => (
                        <ChoiceChip
                          key={opt.id}
                          compact
                          selected={form[field.id] === opt.id}
                          onClick={() => setForm((prev) => ({ ...prev, [field.id]: opt.id }))}
                        >
                          {isAr ? opt.label_ar : opt.label_en}
                        </ChoiceChip>
                      ))}
                    </div>
                  ) : null}
                  {field.type === "multi_choice" ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(field.options || []).map((opt) => {
                        const selected = Array.isArray(form[field.id])
                          ? (form[field.id] as string[]).includes(opt.id)
                          : false;
                        return (
                          <ChoiceChip
                            key={opt.id}
                            compact
                            selected={selected}
                            onClick={() =>
                              setForm((prev) => {
                                const cur = Array.isArray(prev[field.id]) ? [...(prev[field.id] as string[])] : [];
                                const next = selected ? cur.filter((x) => x !== opt.id) : [...cur, opt.id];
                                return { ...prev, [field.id]: next };
                              })
                            }
                          >
                            {isAr ? opt.label_ar : opt.label_en}
                          </ChoiceChip>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
            <div className="mt-7">
              <Button
                type="button"
                className="rounded-full px-7 text-white"
                style={{ background: SS_TEAL }}
                onClick={() => qMut.mutate()}
                disabled={qMut.isPending}
              >
                {qMut.isPending ? (isAr ? "…" : "…") : isAr ? "التالي" : "Next"}
              </Button>
            </div>
          </WizardShell>
        ) : null}

        {enabled && phase === "assessing" && question ? (
          <WizardShell progress={progress} stepLabel={stepLabel} isAr={isAr}>
            <div className="mb-5 overflow-hidden rounded-2xl border border-[#11818F]/12 bg-[#F4FBFC]">
              <div className="grid gap-0 sm:grid-cols-[140px_1fr]">
                <img src={theme.img} alt="" className="h-32 w-full object-cover sm:h-full" />
                <div className="flex flex-col justify-center px-4 py-3" dir={isAr ? "rtl" : "ltr"}>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: SS_GOLD }}>
                    {isAr ? theme.label_ar : theme.label_en}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isAr
                      ? `السؤال ${progressCount + 1} من حوالي ${TARGET_QUESTIONS}`
                      : `Question ${progressCount + 1} of about ${TARGET_QUESTIONS}`}
                  </p>
                </div>
              </div>
            </div>
            <div dir="rtl" className="space-y-4">
              <p className="text-lg font-bold leading-relaxed sm:text-xl" style={{ color: SS_INK }}>
                {question.prompt_ar}
              </p>
              <div className="space-y-2.5">
                {question.options.map((opt) => (
                  <ChoiceChip
                    key={opt.id}
                    selected={false}
                    onClick={() => {
                      if (!aMut.isPending) aMut.mutate(opt.id);
                    }}
                  >
                    {opt.text_ar}
                  </ChoiceChip>
                ))}
              </div>
              <button
                type="button"
                className="text-sm font-medium text-slate-400 underline-offset-2 hover:underline disabled:opacity-50"
                disabled={aMut.isPending}
                onClick={() => aMut.mutate(null)}
              >
                {isAr ? "تخطّي هذا السؤال" : "Skip this question"}
              </button>
            </div>
          </WizardShell>
        ) : null}

        {enabled && phase === "completed" && result ? (
          <ResultReport result={result} isAr={isAr} sessionToken={sessionToken} />
        ) : null}

        {claimToken ? null : null}
        {error ? <p className="mx-auto mt-4 max-w-xl text-sm text-red-600">{error}</p> : null}
      </main>
    </div>
  );
}
