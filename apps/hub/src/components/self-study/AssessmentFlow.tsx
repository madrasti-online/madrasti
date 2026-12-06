import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { getAccessToken } from "@/lib/api-auth";
import { attachTutorLink, captureTutorLink, clearTutorLink, fetchTutorLinkInfo } from "@/lib/tutor-assessment-link";
import { selfStudyApi, type SelfStudyApiError } from "@/lib/self-study-api";
import { skillLabel, skillTheme, SS_GOLD, SS_INK, SS_MIST, SS_TEAL } from "@/components/self-study/skillThemes";
import assessmentHero from "@/assets/self-study/assessment-hero.jpg";
import { Check, ChevronLeft, Sparkles } from "lucide-react";

function isEmptyAnswer(value: unknown) {
  return value == null || value === "" || (Array.isArray(value) && value.length === 0);
}

function focusField(fieldId: string) {
  if (typeof document === "undefined") return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById(`qn-field-${fieldId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const focusable = el.querySelector<HTMLElement>("input,button,[tabindex]");
    focusable?.focus?.({ preventScroll: true });
  });
}

const CLAIM_STORAGE_KEY = "madrasti_self_study_claim_token";
const SESSION_STORAGE_KEY = "madrasti_self_study_session_token";
const REF_STORAGE_KEY = "madrasti_self_study_reference_code";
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

function rememberClaim(claim: string | undefined, session: string | null, reference?: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (claim) {
      window.sessionStorage.setItem(CLAIM_STORAGE_KEY, claim);
      window.localStorage.setItem(CLAIM_STORAGE_KEY, claim);
    }
    if (session) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, session);
      window.localStorage.setItem(SESSION_STORAGE_KEY, session);
    }
    if (reference) {
      window.sessionStorage.setItem(REF_STORAGE_KEY, reference);
      window.localStorage.setItem(REF_STORAGE_KEY, reference);
    }
  } catch {
    /* ignore */
  }
}

function readStoredClaim(): { claim?: string; reference?: string } {
  if (typeof window === "undefined") return {};
  try {
    return {
      claim:
        window.sessionStorage.getItem(CLAIM_STORAGE_KEY) ||
        window.localStorage.getItem(CLAIM_STORAGE_KEY) ||
        undefined,
      reference:
        window.sessionStorage.getItem(REF_STORAGE_KEY) ||
        window.localStorage.getItem(REF_STORAGE_KEY) ||
        undefined,
    };
  } catch {
    return {};
  }
}

function skillName(row: SkillRow, isAr: boolean) {
  const named = (isAr ? row.label_ar : row.label_en) || "";
  if (named && named !== row.skill) return named;
  return skillLabel(row.skill, isAr);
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
  const toneMeta =
    tone === "strong"
      ? { chip: "Strength", chipBg: "#e6f5f6", chipFg: SS_TEAL, bar: SS_TEAL }
      : tone === "improve"
        ? { chip: "Needs practice", chipBg: "#fff6e0", chipFg: "#9a7418", bar: SS_GOLD }
        : { chip: "Limited evidence", chipBg: "#f1f5f9", chipFg: "#64748b", bar: "#94a3b8" };
  return (
    <div className="overflow-hidden rounded-2xl border border-[#11818F]/12 bg-gradient-to-br from-white to-[#F4FBFC] px-4 py-3.5 shadow-[0_8px_24px_-18px_rgba(17,129,143,0.45)]">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold" style={{ color: SS_INK }}>
            {label}
          </p>
          <span
            className="mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
            style={{ background: toneMeta.chipBg, color: toneMeta.chipFg }}
          >
            {toneMeta.chip}
          </span>
        </div>
        <div className="text-end">
          <p className="text-lg font-extrabold tabular-nums" style={{ color: toneMeta.bar }}>
            {pct}%
          </p>
          <p className="text-[11px] font-medium text-slate-500">
            {total ? `${correct ?? 0} of ${total} correct` : "No score yet"}
          </p>
        </div>
      </div>
      <div className="h-3.5 overflow-hidden rounded-full bg-white ring-1 ring-[#11818F]/10">
        <div
          className="h-full rounded-full transition-all duration-1000 ease-out"
          style={{
            width: ready ? `${Math.max(pct, 4)}%` : "0%",
            background: `linear-gradient(90deg, ${toneMeta.bar}, ${tone === "improve" ? "#f0c96a" : "#3aa0ab"})`,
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
  claimToken,
  referenceCode,
  embedded = false,
  onOpenLearning,
  planExists = false,
}: {
  planExists?: boolean;
  embedded?: boolean;
  onOpenLearning?: (() => void) | undefined;
  result: Record<string, unknown>;
  isAr: boolean;
  sessionToken: string | null;
  claimToken: string | null;
  referenceCode: string | null;
}) {
  const [email, setEmail] = useState("");
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const emailMut = useMutation({
    mutationFn: () => {
      if (!sessionToken) throw new Error("Missing session");
      return selfStudyApi.emailReport(sessionToken, email.trim(), isAr ? "ar" : "en");
    },
    onSuccess: () => {
      setEmailErr(null);
      setEmailMsg(
        isAr
          ? "تم إرسال التقرير وحفظ بريدكم في قائمة المتابعة."
          : "Report sent — we also saved your email for follow-up.",
      );
    },
    onError: (e: Error) => {
      setEmailMsg(null);
      setEmailErr(e.message);
    },
  });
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
    enabled: !embedded && Boolean(sessionToken) && !embeddedPreview?.skills_included,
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
    (isAr ? "نتيجة التقييم" : "Assessment result");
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
          {embedded ? (
            <button
              type="button"
              onClick={() => onOpenLearning?.()}
              className="mt-5 rounded-full bg-white px-6 py-2.5 text-sm font-bold shadow"
              style={{ color: SS_TEAL }}
            >
              {planExists ? (isAr ? "العودة إلى خطتي ←" : "Back to my plan →") : isAr ? "أنشئ خطتي ←" : "Create my plan →"}
            </button>
          ) : null}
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

          {!embedded ? (
          <section className="space-y-3 rounded-2xl border border-[#11818F]/12 p-4">
            <h3 className="text-sm font-bold" style={{ color: SS_TEAL }}>
              {isAr ? "معاينة خطة التعلم الشخصية" : "Personalised learning plan preview"}
            </h3>
            {plan?.limitation && !plan.sufficient_approved_content ? (
              <p className="text-sm text-slate-500">{isAr ? plan.limitation.ar : plan.limitation.en}</p>
            ) : null}
            {plan?.skills_additional_attention?.length ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold" style={{ color: SS_GOLD }}>
                  {isAr ? "تعزيز إضافي" : "Extra focus"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {plan.skills_additional_attention.map((code) => (
                    <span
                      key={code}
                      className="rounded-full border border-[#E5B445]/40 bg-[#FFF9EB] px-3 py-1 text-xs font-semibold"
                      style={{ color: SS_INK }}
                    >
                      {skillLabel(code, isAr)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {plan?.items_public?.length ? (
              <ul className="space-y-2 text-sm">
                {plan.items_public.slice(0, 8).map((it) => (
                  <li key={`${it.lesson_id}-${it.skill_id}`} className="rounded-xl border border-slate-100 px-3 py-2">
                    <span className="font-medium" style={{ color: SS_INK }}>
                      {it.title || it.external_id || it.lesson_id}
                    </span>
                    <span className="text-slate-500"> · {skillLabel(it.skill_id, isAr)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
          ) : null}

          {disclaimer ? <p className="text-xs leading-relaxed text-slate-400">{disclaimer}</p> : null}

          {referenceCode && !embedded ? (
            <div className="rounded-2xl border border-[#11818F]/20 bg-[#F4FBFC] px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: SS_TEAL }}>
                {isAr ? "رقم المرجع" : "Reference number"}
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold tracking-wide" style={{ color: SS_INK }}>
                {referenceCode}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isAr
                  ? "احتفظوا بهذا الرقم — يمكن إدخاله عند التسجيل لربط النتيجة بحسابكم."
                  : "Keep this code — use it when you register so we can link the result to your account."}
              </p>
            </div>
          ) : null}

          {!embedded ? (
          <div className="rounded-2xl border border-[#11818F]/15 p-4 space-y-3">
            <p className="text-sm font-semibold" style={{ color: SS_INK }}>
              {isAr ? "أرسل التقرير إلى بريدك" : "Send report to your email"}
            </p>
            <p className="text-xs text-slate-500">
              {isAr
                ? "نرسل ملخص النتيجة ونحفظ البريد في قائمة المتابعة للتواصل لاحقاً."
                : "We’ll email a short report and save your address on our follow-up list for later."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isAr ? "name@email.com" : "name@email.com"}
                className="h-11 flex-1 rounded-full border border-[#11818F]/20 bg-white px-4 text-sm outline-none focus:border-[#11818F]"
                dir="ltr"
              />
              <Button
                type="button"
                className="rounded-full px-6 text-white"
                style={{ background: SS_TEAL }}
                disabled={emailMut.isPending || !email.trim()}
                onClick={() => emailMut.mutate()}
              >
                {emailMut.isPending
                  ? isAr
                    ? "جارٍ الإرسال…"
                    : "Sending…"
                  : isAr
                    ? "أرسل التقرير"
                    : "Send report"}
              </Button>
            </div>
            {emailMsg ? <p className="text-sm font-medium text-emerald-700">{emailMsg}</p> : null}
            {emailErr ? <p className="text-sm font-medium text-rose-600">{emailErr}</p> : null}
          </div>
          ) : null}

          <div className="rounded-2xl border border-[#11818F]/20 bg-[#F4FBFC] p-4 space-y-3">
            <p className="text-sm font-semibold" style={{ color: SS_INK }}>
              {embedded
                ? planExists
                  ? isAr
                    ? "نتيجتك محفوظة في حسابك."
                    : "Your result is saved to your account."
                  : isAr
                    ? "نتيجتك محفوظة. الخطوة التالية: أنشئ خطة تعلمك، اختر أهدافك ووقتك ثم ابدأ."
                    : "Your result is saved. Next: create your learning plan — choose your goals and time, then start."
                : isAr
                  ? "النتيجة محفوظة في حسابك"
                  : "This result is saved to your account"}
            </p>
            <div className="flex flex-wrap gap-2">
              {embedded ? (
                <Button
                  type="button"
                  className="rounded-full"
                  style={{ background: SS_TEAL }}
                  onClick={() => onOpenLearning?.()}
                >
                  {planExists ? (isAr ? "العودة إلى خطتي ←" : "Back to my plan →") : isAr ? "أنشئ خطتي ←" : "Create my plan →"}
                </Button>
              ) : (
                <>
                  <Button asChild className="rounded-full" style={{ background: SS_TEAL }}>
                    <Link to="/dashboard/$page" params={{ page: "arabic" }} search={{}}>
                      {isAr ? "افتح تعلّمي" : "Open my learning"}
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" className="rounded-full">
                    <Link to="/">{isAr ? "الرئيسية" : "Home"}</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AssessmentFlow({
  embedded = false,
  onOpenLearning,
  planExists = false,
}: {
  embedded?: boolean;
  onOpenLearning?: () => void;
  planExists?: boolean;
}) {
  const { lang, t } = useLang();
  const isAr = lang === "ar";
  const statusQ = useQuery({
    queryKey: ["self-study-public-status"],
    queryFn: () => selfStudyApi.publicStatus(),
    retry: false,
  });

  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [referenceCode, setReferenceCode] = useState<string | null>(null);
  const [phase, setPhase] = useState<"intro" | "questionnaire" | "assessing" | "completed">("intro");
  const [screen, setScreen] = useState<Screen | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [progressCount, setProgressCount] = useState(0);
  const [qnStep, setQnStep] = useState(0);

  const enabled = Boolean(statusQ.data?.module_enabled && statusQ.data?.public_assessment_enabled);

  // Login is required: the assessment belongs to the account that starts it.
  const [authChecked, setAuthChecked] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    setSignedIn(Boolean(getAccessToken()));
    setAuthChecked(true);
  }, []);
  // Link created by a tutor (?tl=TL-XXXXXX): the result is reported back to that tutor.
  const [tlCode, setTlCode] = useState<string | null>(null);
  useEffect(() => {
    setTlCode(captureTutorLink());
  }, []);
  const tlQ = useQuery({
    queryKey: ["ss-tutor-link", tlCode],
    queryFn: () => fetchTutorLinkInfo(tlCode!),
    enabled: Boolean(tlCode),
    retry: false,
  });
  const tlValid = Boolean(tlCode && tlQ.data?.valid);
  useEffect(() => {
    if (tlCode && tlQ.data && !tlQ.data.valid) clearTutorLink();
  }, [tlCode, tlQ.data]);
  const mineQ = useQuery({
    queryKey: ["ss-assessment-mine"],
    queryFn: () => selfStudyApi.mine(),
    enabled: signedIn && enabled,
    retry: false,
  });
  useEffect(() => {
    const s = mineQ.data?.session;
    if (!s?.has_result || phase !== "intro" || sessionToken) return;
    // A tutor link always starts a fresh assessment instead of re-showing an old result.
    if (tlCode && tlQ.data?.valid !== false) return;
    void selfStudyApi
      .result(s.session_token)
      .then((data) => {
        setSessionToken(s.session_token);
        setReferenceCode(data.reference_code ?? null);
        setResult((data.result as Record<string, unknown>) || null);
        setPhase("completed");
      })
      .catch(() => undefined);
  }, [mineQ.data, phase, sessionToken, tlCode, tlQ.data]);

  const clearFieldError = (fieldId: string) => {
    setFieldErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  const applyFieldIssue = (fieldId: string | undefined, message: string) => {
    if (fieldId) {
      setFieldErrors({ [fieldId]: message });
      focusField(fieldId);
    }
    setError(message);
  };

  const validateQuestionnaireScreen = () => {
    if (!screen) return false;
    const nextErrors: Record<string, string> = {};
    for (const field of screen.fields) {
      if (!field.required) continue;
      if (!isEmptyAnswer(form[field.id])) continue;
      const label = isAr ? field.label_ar : field.label_en;
      nextErrors[field.id] = isAr ? `يرجى الإجابة عن: ${label}` : `Please answer: ${label}`;
    }
    setFieldErrors(nextErrors);
    const firstId = Object.keys(nextErrors)[0];
    if (firstId) {
      applyFieldIssue(firstId, nextErrors[firstId]);
      return false;
    }
    setError(null);
    return true;
  };

  const startMut = useMutation({
    mutationFn: () => selfStudyApi.start("arabic"),
    onSuccess: (data) => {
      setError(null);
      setFieldErrors({});
      setSessionToken(data.session_token);
      if (tlCode && tlValid) {
        void attachTutorLink(tlCode, data.session_token)
          .then(() => clearTutorLink())
          .catch(() => undefined);
      }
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
      setFieldErrors({});
      if (data.claim_token || data.reference_code) {
        if (data.claim_token) setClaimToken(data.claim_token);
        if (data.reference_code) setReferenceCode(data.reference_code);
        rememberClaim(data.claim_token, sessionToken, data.reference_code);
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
    onError: (e: Error) => {
      const err = e as SelfStudyApiError;
      const msg = isAr ? err.messageAr || err.message : err.messageEn || err.message;
      applyFieldIssue(err.field, msg);
    },
  });

  const aMut = useMutation({
    mutationFn: (optionId: string | null) => {
      if (!sessionToken || !question) throw new Error("Missing question");
      return selfStudyApi.answerAssessment(sessionToken, question.id, optionId);
    },
    onSuccess: (data) => {
      setError(null);
      if (data.claim_token || data.reference_code) {
        if (data.claim_token) setClaimToken(data.claim_token);
        if (data.reference_code) setReferenceCode(data.reference_code);
        rememberClaim(data.claim_token, sessionToken, data.reference_code);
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
        privacy: "سجّل الدخول للبدء. تُحفظ النتيجة في حسابك تلقائيًا.",
      };
    }
    return {
      bullets: [
        "Short Arabic-only questions designed for learners outside the Arab world.",
        "We do not ask for the child’s name, email, or full date of birth.",
        "Results help build a personalised support path — not a school replacement.",
        "You may skip if unsure — random guessing is not required.",
      ],
      privacy: "Sign in to start. Your result is saved to your account automatically.",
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
    <div
      className={embedded ? "" : "min-h-screen"}
      style={embedded ? undefined : { background: SS_MIST }}
      dir={isAr ? "rtl" : "ltr"}
    >
      {embedded ? null : <SiteHeader />}
      <main className={embedded ? "mx-auto max-w-6xl" : "mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12"}>
        <div className={embedded ? "hidden" : "mb-6 flex flex-wrap items-center gap-2"}>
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

        {authChecked && !signedIn && enabled ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
            <h1 className="text-xl font-bold" style={{ color: SS_INK }}>
              {isAr ? "سجّل الدخول لبدء التقييم" : "Sign in to start the assessment"}
            </h1>
            <p className="mt-2 leading-relaxed text-slate-600">
              {isAr
                ? "التقييم مرتبط بحسابك، وتُحفظ النتيجة فيه تلقائيًا."
                : "The assessment is tied to your account, and the result is saved there automatically."}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild className="rounded-full" style={{ background: SS_TEAL }}>
                <Link to="/auth" search={{ mode: "signin" } as never}>{isAr ? "تسجيل الدخول" : "Sign in"}</Link>
              </Button>
              <Button asChild variant="outline" className="rounded-full border-[#11818F]/30">
                <Link to="/auth" search={{ mode: "register" } as never}>{isAr ? "إنشاء حساب" : "Create account"}</Link>
              </Button>
            </div>
          </div>
        ) : null}

        {enabled && signedIn && phase === "intro" ? (
          <div className="grid items-stretch gap-6 lg:grid-cols-[1.05fr_0.95fr]">
            <WizardShell progress={progress} stepLabel={stepLabel} isAr={isAr}>
              <p className="text-xs font-bold uppercase tracking-[0.14em]" style={{ color: SS_GOLD }}>
                {isAr ? "تقييم العربية" : "Arabic assessment"}
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight" style={{ color: SS_INK }}>
                {title}
              </h1>
              {tlValid ? (
                <div className="mt-3 rounded-2xl border border-[#C9A24D]/40 bg-[#FFF9EB] px-3.5 py-3 text-sm text-slate-700">
                  {isAr
                    ? `هذا التقييم من معلمك${tlQ.data?.tutor_name_ar || tlQ.data?.tutor_name ? ` ${tlQ.data?.tutor_name_ar || tlQ.data?.tutor_name}` : ""}. ستصله نتيجتك بعد الانتهاء.`
                    : `This assessment is from your tutor${tlQ.data?.tutor_name ? ` ${tlQ.data.tutor_name}` : ""}. They will receive your result when you finish.`}
                  <span className="ms-1 font-mono text-xs text-slate-500" dir="ltr">{tlCode}</span>
                </div>
              ) : null}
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
              {screen.fields.map((field) => {
                const hasError = Boolean(fieldErrors[field.id]);
                return (
                  <div
                    key={field.id}
                    id={`qn-field-${field.id}`}
                    className={`space-y-2 rounded-2xl p-3 transition ${
                      hasError ? "bg-rose-50 ring-2 ring-rose-400 ring-offset-2" : ""
                    }`}
                  >
                    <label className="block text-sm font-semibold" style={{ color: hasError ? "#be123c" : SS_TEAL }}>
                      {isAr ? field.label_ar : field.label_en}
                      {field.required ? <span className="ms-1 text-rose-500">*</span> : null}
                    </label>
                    {field.type === "number" || field.type === "text" ? (
                      <input
                        type={field.type === "number" ? "number" : "text"}
                        aria-invalid={hasError}
                        className={`w-full rounded-2xl border bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 ${
                          hasError
                            ? "border-rose-400 ring-2 ring-rose-300"
                            : "border-[#11818F]/20 ring-[#E5B445]"
                        }`}
                        min={field.min}
                        max={field.max}
                        value={(form[field.id] as number | string | undefined) ?? ""}
                        onChange={(e) => {
                          clearFieldError(field.id);
                          setForm((prev) => ({
                            ...prev,
                            [field.id]:
                              field.type === "number"
                                ? e.target.value
                                  ? Number(e.target.value)
                                  : ""
                                : e.target.value,
                          }));
                        }}
                      />
                    ) : null}
                    {field.type === "single_choice" ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(field.options || []).map((opt) => (
                          <ChoiceChip
                            key={opt.id}
                            compact
                            selected={form[field.id] === opt.id}
                            onClick={() => {
                              clearFieldError(field.id);
                              setForm((prev) => ({ ...prev, [field.id]: opt.id }));
                            }}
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
                              onClick={() => {
                                clearFieldError(field.id);
                                setForm((prev) => {
                                  const cur = Array.isArray(prev[field.id])
                                    ? [...(prev[field.id] as string[])]
                                    : [];
                                  const next = selected ? cur.filter((x) => x !== opt.id) : [...cur, opt.id];
                                  return { ...prev, [field.id]: next };
                                });
                              }}
                            >
                              {isAr ? opt.label_ar : opt.label_en}
                            </ChoiceChip>
                          );
                        })}
                      </div>
                    ) : null}
                    {hasError ? <p className="text-xs font-semibold text-rose-600">{fieldErrors[field.id]}</p> : null}
                  </div>
                );
              })}
            </div>
            <div className="mt-7">
              <Button
                type="button"
                className="rounded-full px-7 text-white"
                style={{ background: SS_TEAL }}
                onClick={() => {
                  if (!validateQuestionnaireScreen()) return;
                  qMut.mutate();
                }}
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
          <ResultReport
            result={result}
            isAr={isAr}
            sessionToken={sessionToken}
            claimToken={claimToken}
            referenceCode={referenceCode}
            embedded={embedded}
            onOpenLearning={onOpenLearning}
            planExists={planExists}
          />
        ) : null}
        {error ? (
          <div
            className="mx-auto mt-4 max-w-xl rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            role="alert"
          >
            <p className="font-semibold">{isAr ? "تحقق من الحقول المطلوبة" : "Please complete the required fields"}</p>
            <p className="mt-1">{error}</p>
          </div>
        ) : null}
      </main>
    </div>
  );
}
