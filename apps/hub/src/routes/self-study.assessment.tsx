import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { Button } from "@/components/ui/button";
import { useLang } from "@/lib/i18n";
import { selfStudyApi } from "@/lib/self-study-api";

export const Route = createFileRoute("/self-study/assessment")({
  component: SelfStudyAssessmentPage,
});

const CLAIM_STORAGE_KEY = "madrasti_self_study_claim_token";
const SESSION_STORAGE_KEY = "madrasti_self_study_session_token";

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
        recommended_starting_point?: { label_en?: string; label_ar?: string; code?: string };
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

  const authSearch = (() => {
    try {
      const claim = typeof window !== "undefined" ? window.sessionStorage.getItem(CLAIM_STORAGE_KEY) : null;
      if (claim) return `?mode=register&self_study_claim=1`;
    } catch {
      /* ignore */
    }
    return "?mode=register";
  })();

  return (
    <div className="mt-8 space-y-6">
      <div>
        <p className="text-sm font-medium text-primary">
          {isAr ? "نتيجة مؤقتة للتخطيط" : "Provisional planning result"}
        </p>
        <h2 className="mt-1 text-2xl font-bold text-foreground">{headline}</h2>
        {summary ? <p className="mt-3 text-muted-foreground leading-relaxed">{summary}</p> : null}
        {assessmentSummary ? <p className="mt-2 text-sm text-muted-foreground">{assessmentSummary}</p> : null}
      </div>

      {strengths.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">{isAr ? "نقاط القوة في هذا الاختبار" : "Strengths in this test"}</h3>
          <ul className="space-y-2">
            {strengths.map((row) => (
              <li key={row.skill} className="rounded-md border border-border px-3 py-2 text-sm">
                <span className="font-medium">{skillName(row, isAr)}</span>
                {row.total ? (
                  <span className="text-muted-foreground">
                    {" "}
                    — {row.correct}/{row.total}
                    {typeof row.accuracy === "number" ? ` (${Math.round(row.accuracy * 100)}%)` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {improve.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">{isAr ? "مجالات تحتاج تعزيزًا" : "Areas to improve"}</h3>
          <ul className="space-y-2">
            {improve.map((row) => (
              <li key={row.skill} className="rounded-md border border-border px-3 py-2 text-sm">
                <span className="font-medium">{skillName(row, isAr)}</span>
                {row.total ? (
                  <span className="text-muted-foreground">
                    {" "}
                    — {row.correct}/{row.total}
                    {typeof row.accuracy === "number" ? ` (${Math.round(row.accuracy * 100)}%)` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {limited.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">
            {isAr ? "أدلة محدودة — يُفضَّل المزيد من الأسئلة لاحقًا" : "Limited evidence — more questions later help"}
          </h3>
          <ul className="space-y-2">
            {limited.map((row) => (
              <li key={row.skill} className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">
                {isAr ? row.reason_ar : row.reason_en}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {notAssessed.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">{isAr ? "مهارات لم تُقيَّم في هذا الاختبار" : "Skills not assessed in this test"}</h3>
          <ul className="space-y-2">
            {notAssessed.map((row) => (
              <li key={`${row.skill}-${row.reason_en}`} className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                {isAr ? row.reason_ar : row.reason_en}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {focus.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">
            {isAr ? "تركيز التعلم المقترح" : "Recommended learning focus"}
          </h3>
          <ul className="list-disc ps-5 text-sm space-y-1">
            {focus.map((row) => (
              <li key={row.skill}>{skillName(row, isAr)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {topics.length > 0 ? (
        <section className="space-y-2">
          <h3 className="font-semibold">
            {isAr ? "موضوعات مناسبة للخطوة التالية" : "Suggested next learning topics"}
          </h3>
          <ul className="list-disc ps-5 text-sm space-y-1">
            {topics.map((t) => (
              <li key={t.en}>{isAr ? t.ar : t.en}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {schedule ? (
        <section className="space-y-2">
          <h3 className="font-semibold">{isAr ? "جدول أسبوعي مقترح" : "Suggested weekly schedule"}</h3>
          <p className="text-sm text-muted-foreground">
            {(schedule.session_minutes || 20) + (isAr ? " دقيقة لكل جلسة" : " minutes per session")}
            {schedule.days && schedule.days.length
              ? (isAr ? ` · الأيام: ${schedule.days.join("، ")}` : ` · Days: ${schedule.days.join(", ")}`)
              : ""}
          </p>
          <p className="text-xs text-muted-foreground">{isAr ? schedule.note_ar : schedule.note_en}</p>
        </section>
      ) : null}

      <section className="space-y-3 rounded-lg border border-border p-4">
        <h3 className="font-semibold">
          {isAr ? "معاينة خطة التعلم الشخصية" : "Personalised learning plan preview"}
        </h3>
        {plan?.limitation && !plan.sufficient_approved_content ? (
          <p className="text-sm text-muted-foreground">
            {isAr ? plan.limitation.ar : plan.limitation.en}
          </p>
        ) : null}
        {plan?.skills_included?.length ? (
          <div className="space-y-1">
            <p className="text-sm font-medium">{isAr ? "المهارات المشمولة" : "Skills included"}</p>
            <p className="text-sm text-muted-foreground">{plan.skills_included.join(isAr ? "، " : ", ")}</p>
          </div>
        ) : null}
        {plan?.skills_additional_attention?.length ? (
          <div className="space-y-1">
            <p className="text-sm font-medium">
              {isAr ? "مهارات تتلقى تعزيزًا إضافيًا" : "Skills receiving additional attention"}
            </p>
            <p className="text-sm text-muted-foreground">
              {plan.skills_additional_attention.join(isAr ? "، " : ", ")}
            </p>
          </div>
        ) : null}
        {plan?.study_days?.length ? (
          <p className="text-sm text-muted-foreground">
            {(plan.session_minutes || 20) + (isAr ? " دقيقة · " : " minutes · ")}
            {plan.study_days.map((d) => d.label).join(isAr ? "، " : ", ")}
          </p>
        ) : null}
        {plan?.items_public?.length ? (
          <ul className="space-y-2 text-sm">
            {plan.items_public.slice(0, 12).map((it) => (
              <li key={`${it.lesson_id}-${it.skill_id}`} className="rounded-md border border-border px-3 py-2">
                <span className="font-medium">{it.title || it.external_id || it.lesson_id}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {it.skill_id}
                  {it.weight === "reinforcement" ? (isAr ? " · تعزيز" : " · reinforcement") : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {plan?.first_four_weeks?.length ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{isAr ? "الأسابيع الأربعة الأولى" : "First four weeks"}</p>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {plan.first_four_weeks.slice(0, 12).map((row, idx) => (
                <li key={`${String(row.date)}-${idx}`}>
                  {String(row.date)} · {String(row.session_kind)}
                  {Array.isArray(row.titles) ? ` — ${(row.titles as string[]).filter(Boolean).join(", ")}` : ""}
                  {row.title_en || row.title_ar
                    ? ` — ${String(isAr ? row.title_ar || row.title_en : row.title_en || row.title_ar)}`
                    : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {disclaimer ? <p className="text-xs text-muted-foreground leading-relaxed">{disclaimer}</p> : null}

      <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
        <p className="text-sm font-medium">
          {isAr
            ? "احفظ النتيجة وابدأ خطة التعلم الشخصية"
            : "Save your result and start a personalised learning plan"}
        </p>
        <p className="text-sm text-muted-foreground">
          {isAr
            ? "التسجيل أو تسجيل الدخول يربط هذه النتيجة بملف المتعلم دون إعادة الاختبار."
            : "Register or sign in to link this result to the learner profile without repeating the assessment."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/auth" search={{ mode: "register" } as never}>
              {isAr ? "تسجيل لحفظ النتيجة" : "Register to save results"}
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/auth" search={{ mode: "signin" } as never}>
              {isAr ? "تسجيل الدخول" : "Sign in"}
            </Link>
          </Button>
          <Button asChild variant="ghost">
            <Link to="/">{isAr ? "الرئيسية" : "Home"}</Link>
          </Button>
        </div>
        {/* claim token kept in sessionStorage only — never shown */}
        <span className="sr-only" data-session={sessionToken || ""} data-auth={authSearch}>
          claim stored
        </span>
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
  const [phase, setPhase] = useState<"start" | "questionnaire" | "assessing" | "completed">("start");
  const [screen, setScreen] = useState<Screen | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState<"arabic" | "quran" | "both">("arabic");
  const [progressCount, setProgressCount] = useState(0);

  const enabled = Boolean(statusQ.data?.module_enabled && statusQ.data?.public_assessment_enabled);

  const startMut = useMutation({
    mutationFn: () => selfStudyApi.start(subject),
    onSuccess: (data) => {
      setError(null);
      setSessionToken(data.session_token);
      setPhase("questionnaire");
      setScreen((data.screen as Screen) || null);
      setForm({});
      setProgressCount(0);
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
        p1: "صُمّم هذا التقييم خصيصاً للأطفال والناشئة المقيمين خارج الوطن العربي، ممن يتعلمون العربية كلغة ثانية أو لغة تراثية.",
        p2: "يساعدنا التقييم على فهم قدرات طفلك واحتياجاته التعليمية، لبناء مسار تعلّم شخصي يتناسب مع مستواه وبيئته اللغوية.",
        p3: "برنامج مدرستي للتعلّم الذاتي هو برنامج تعليمي داعم ومكمّل للتعليم المدرسي، وليس بديلاً عن المدارس العربية أو المناهج الدراسية الرسمية.",
        privacy:
          "لا يلزم التسجيل لعرض النتيجة الأساسية. لا نطلب اسم الطفل أو بريده أو تاريخ ميلاده الكامل هنا.",
      };
    }
    return {
      p1: "This assessment is specially designed for children and young learners living outside the Arab world who are learning Arabic as a second or heritage language.",
      p2: "It helps us understand your child's abilities and educational needs to create a personalised learning journey suited to their proficiency and language environment.",
      p3: "Madrasti Self Study is a supplementary learning programme designed to support, not replace, Arabic schools or formal educational curricula.",
      privacy:
        "Registration is not required to see the basic result. We do not ask for the child's name, email, or full date of birth here.",
    };
  }, [isAr]);

  return (
    <div className="min-h-screen bg-background" dir={isAr ? "rtl" : "ltr"}>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-6 py-10">
        {phase === "start" || !enabled ? (
          <div className="space-y-4">
            <h1 className="font-display text-3xl font-bold text-foreground leading-snug">{title}</h1>
            <div className="space-y-3 text-muted-foreground leading-relaxed">
              <p>{intro.p1}</p>
              <p>{intro.p2}</p>
              <p>{intro.p3}</p>
            </div>
            <p className="text-sm text-muted-foreground">{intro.privacy}</p>
          </div>
        ) : (
          <>
            <h1 className="font-display text-3xl font-bold text-foreground">
              {isAr ? "اختبار تحديد المستوى المجاني" : "Free Placement Assessment"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{intro.privacy}</p>
          </>
        )}

        {statusQ.isLoading ? <p className="mt-6 text-sm text-muted-foreground">{t("Loading…")}</p> : null}
        {!statusQ.isLoading && (statusQ.isError || !enabled) ? (
          <div className="mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground">
            {isAr
              ? "التقييم العام غير مفعّل حاليًا. جرّب لاحقًا أو سجّل الدخول إذا كان لديك وصول تجريبي."
              : "The public assessment is not enabled yet. Try again later, or sign in if you have test access."}
            <div className="mt-3">
              <Button asChild variant="outline">
                <Link to="/">{isAr ? "العودة للرئيسية" : "Back home"}</Link>
              </Button>
            </div>
          </div>
        ) : null}

        {enabled && phase === "start" ? (
          <div className="mt-8 space-y-4">
            <p className="font-semibold">{isAr ? "اختر المجال" : "Choose a subject"}</p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["arabic", isAr ? "العربية" : "Arabic"],
                  ["quran", isAr ? "القرآن" : "Quran"],
                  ["both", isAr ? "كلاهما" : "Both"],
                ] as const
              ).map(([id, label]) => (
                <Button
                  key={id}
                  type="button"
                  variant={subject === id ? "default" : "outline"}
                  onClick={() => setSubject(id)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <Button type="button" onClick={() => startMut.mutate()} disabled={startMut.isPending}>
              {isAr ? "ابدأ" : "Start"}
            </Button>
          </div>
        ) : null}

        {enabled && phase === "questionnaire" && screen ? (
          <div className="mt-8 space-y-5">
            <h2 className="text-xl font-bold">{isAr ? screen.title_ar : screen.title_en}</h2>
            {screen.note_en ? (
              <p className="text-sm text-muted-foreground">{isAr ? screen.note_ar : screen.note_en}</p>
            ) : null}
            {screen.fields.map((field) => (
              <div key={field.id} className="space-y-2">
                <label className="block text-sm font-medium">{isAr ? field.label_ar : field.label_en}</label>
                {field.type === "number" ? (
                  <input
                    type="number"
                    className="w-full rounded-md border border-border bg-background px-3 py-2"
                    min={field.min}
                    max={field.max}
                    value={(form[field.id] as number | string | undefined) ?? ""}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, [field.id]: e.target.value ? Number(e.target.value) : "" }))
                    }
                  />
                ) : null}
                {field.type === "text" ? (
                  <input
                    type="text"
                    className="w-full rounded-md border border-border bg-background px-3 py-2"
                    value={(form[field.id] as string | undefined) ?? ""}
                    onChange={(e) => setForm((prev) => ({ ...prev, [field.id]: e.target.value }))}
                  />
                ) : null}
                {field.type === "single_choice" ? (
                  <div className="flex flex-col gap-2">
                    {(field.options || []).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={`rounded-md border px-3 py-2 text-start text-sm ${
                          form[field.id] === opt.id ? "border-primary bg-primary/5" : "border-border"
                        }`}
                        onClick={() => setForm((prev) => ({ ...prev, [field.id]: opt.id }))}
                      >
                        {isAr ? opt.label_ar : opt.label_en}
                      </button>
                    ))}
                  </div>
                ) : null}
                {field.type === "multi_choice" ? (
                  <div className="flex flex-col gap-2">
                    {(field.options || []).map((opt) => {
                      const selected = Array.isArray(form[field.id])
                        ? (form[field.id] as string[]).includes(opt.id)
                        : false;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`rounded-md border px-3 py-2 text-start text-sm ${
                            selected ? "border-primary bg-primary/5" : "border-border"
                          }`}
                          onClick={() =>
                            setForm((prev) => {
                              const cur = Array.isArray(prev[field.id]) ? [...(prev[field.id] as string[])] : [];
                              const next = selected ? cur.filter((x) => x !== opt.id) : [...cur, opt.id];
                              return { ...prev, [field.id]: next };
                            })
                          }
                        >
                          {isAr ? opt.label_ar : opt.label_en}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ))}
            <Button type="button" onClick={() => qMut.mutate()} disabled={qMut.isPending}>
              {isAr ? "التالي" : "Next"}
            </Button>
          </div>
        ) : null}

        {enabled && phase === "assessing" && question ? (
          <div className="mt-8 space-y-4" dir="rtl">
            <p className="text-sm text-muted-foreground" dir={isAr ? "rtl" : "ltr"}>
              {isAr ? `سؤال ${progressCount + 1}` : `Question ${progressCount + 1}`}
            </p>
            <p className="text-lg font-semibold leading-relaxed">{question.prompt_ar}</p>
            <div className="flex flex-col gap-2">
              {question.options.map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  variant="outline"
                  className="justify-start"
                  disabled={aMut.isPending}
                  onClick={() => aMut.mutate(opt.id)}
                >
                  {opt.text_ar}
                </Button>
              ))}
            </div>
            <Button type="button" variant="ghost" disabled={aMut.isPending} onClick={() => aMut.mutate(null)}>
              {isAr ? "تخطّي" : "Skip"}
            </Button>
          </div>
        ) : null}

        {enabled && phase === "completed" && result ? (
          <ResultReport result={result} isAr={isAr} sessionToken={sessionToken} />
        ) : null}

        {/* claimToken kept for save flow; never rendered to customers */}
        {claimToken ? null : null}

        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
      </main>
    </div>
  );
}
