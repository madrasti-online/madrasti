import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  CreditCard,
  Lock,
  Play,
  Sparkles,
  Trophy,
} from "lucide-react";
import { KidsStudyShell, resolveLearnerBand } from "@/components/kids/KidsStudyShell";
import { Button } from "@/components/ui/button";
import { kidsThemeFor } from "@/lib/kids-themes";
import { getAccessToken } from "@/lib/api-auth";

const API_BASE =
  (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://127.0.0.1:8000/api/v1";

async function ssGet<T>(path: string): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/self_study${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(await res.text());
  return res.json() as Promise<T>;
}

type TodayPayload = {
  date: string;
  is_study_day: boolean;
  session_minutes: number | null;
  study_days: string[];
  empty_reason: string | null;
  primary: {
    id: number;
    session_kind: string;
    status: string;
    lesson_id: number | null;
    estimated_minutes: number;
    why: string | null;
    why_ar: string | null;
    activities: Array<{ lesson_id?: number; title?: string | null; objective_id?: string }>;
    continue_position: Record<string, unknown> | null;
    start_path: string | null;
    action: "start" | "continue";
  } | null;
  next_session: {
    id: number;
    scheduled_on: string;
    session_kind: string;
    estimated_minutes: number;
    why: string | null;
    start_path: string | null;
  } | null;
  today_sessions: Array<Record<string, unknown>>;
};

export function SelfStudyStudentHome() {
  const statusQ = useQuery({
    queryKey: ["ss-status"],
    queryFn: () => ssGet<{ flags: { module_enabled: boolean }; authenticated: boolean }>("/status"),
    retry: false,
  });
  const contextsQ = useQuery({
    queryKey: ["ss-contexts"],
    queryFn: () => ssGet<{ contexts: Array<Record<string, unknown>> }>("/contexts"),
    enabled: Boolean(statusQ.data?.flags?.module_enabled),
    retry: false,
  });
  const meQ = useQuery({
    queryKey: ["ss-learners-me"],
    queryFn: () =>
      ssGet<{ learner: Record<string, unknown> | null; entitlements: Record<string, unknown> | null }>(
        "/learners/me",
      ),
    enabled: Boolean(statusQ.data?.flags?.module_enabled),
    retry: false,
  });
  const learnerId = meQ.data?.learner?.id as number | undefined;
  const ent = meQ.data?.entitlements as
    | { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean }
    | null
    | undefined;
  const todayQ = useQuery({
    queryKey: ["ss-today", learnerId],
    queryFn: () => ssGet<TodayPayload>(`/learners/${learnerId}/today`),
    enabled: Boolean(learnerId && ent?.has_active_subscription && ent?.arabic_access),
    retry: false,
  });
  const dailyQ = useQuery({
    queryKey: ["ss-daily-summary", learnerId],
    queryFn: () =>
      ssGet<{
        combined_study_minutes: number;
        quran: { bound?: boolean; today?: { sabaq?: string[]; sabqi?: string[]; manzil?: string[] }; estimated_minutes?: number } | null;
      }>(`/learners/${learnerId}/daily-summary`),
    enabled: Boolean(learnerId && ent?.has_active_subscription),
    retry: false,
  });

  if (statusQ.isLoading) {
    return <p className="p-8 text-sm text-muted-foreground">Loading…</p>;
  }

  if (!statusQ.data?.flags?.module_enabled) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center gap-3 p-8 text-center">
        <Lock className="h-8 w-8 text-muted-foreground" />
        <h1 className="text-xl font-bold">Self Study</h1>
        <p className="text-sm text-muted-foreground">Self Study is not enabled for this environment yet.</p>
        <Button asChild variant="outline">
          <Link to="/study/creation">Learning Studio (admin)</Link>
        </Button>
      </div>
    );
  }

  const learner = meQ.data?.learner;
  const contexts = contextsQ.data?.contexts || [];
  const schoolContexts = contexts.filter((c) => c.kind === "school");
  const ssContexts = contexts.filter((c) => c.kind === "self_study");
  const today = todayQ.data;
  const primary = today?.primary;
  const band = resolveLearnerBand(learner as Record<string, unknown> | null | undefined);
  const kids = kidsThemeFor(band);
  const cardStyle =
    band === "adult"
      ? undefined
      : {
          borderColor: kids.cardBorder,
          background: "rgba(255,255,255,0.92)",
          borderRadius: band === "4-6" ? 22 : band === "13-16" ? 16 : 20,
        };

  return (
    <KidsStudyShell
      band={band}
      title="لوحة التعلم الذاتي"
      subtitle="محتوى المدرسة والاشتراك الشخصي منفصلان. يمكنك التبديل بين السياقات عند توفرهما."
    >
      <div className="space-y-8" dir="rtl">

      {(schoolContexts.length > 0 || ssContexts.length > 0) && (
        <section className="rounded-lg border border-border p-4" style={cardStyle}>
          <h2 className="mb-2 font-semibold">سياقات التعلم</h2>
          <ul className="space-y-1 text-sm">
            {schoolContexts.map((c) => (
              <li key={String(c.context_id)}>مدرسة: {String(c.organisation_name)} ({String(c.role)})</li>
            ))}
            {ssContexts.map((c) => (
              <li key={String(c.context_id)}>
                دراسة ذاتية: {String(c.display_name || c.role)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!learner ? (
        <section className="rounded-lg border border-dashed border-border p-6 text-center" style={cardStyle}>
          <p className="text-sm text-muted-foreground">لا يوجد ملف متعلم ذاتي بعد.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link to="/self-study/assessment">اختبار تحديد المستوى</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/auth">تسجيل / دخول</Link>
            </Button>
          </div>
        </section>
      ) : !ent?.has_active_subscription ? (
        <section className="space-y-3 rounded-lg border border-border p-6" style={cardStyle}>
          <div className="flex items-center gap-2 font-semibold">
            <CreditCard className="h-5 w-5" /> خطط الاشتراك
          </div>
          <p className="text-sm text-muted-foreground">
            لا يوجد اشتراك نشط. الخطط السنوية تُدار من لوحة الإدارة؛ الدفع الحي غير مفعّل للعامة بعد.
          </p>
          <Button asChild variant="outline">
            <Link to="/self-study/assessment">راجع نتيجة الاختبار</Link>
          </Button>
        </section>
      ) : (
        <>
          <section className="space-y-4 rounded-xl border border-border bg-card p-5" style={cardStyle}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">جلسة اليوم</h2>
              {today?.session_minutes ? (
                <span className="text-xs text-muted-foreground">≈ {today.session_minutes} دقيقة</span>
              ) : null}
            </div>

            {todayQ.isLoading ? (
              <p className="text-sm text-muted-foreground">جاري تحميل خطة اليوم…</p>
            ) : primary ? (
              <div className="space-y-3">
                <p className="text-sm">
                  <span className="font-medium">
                    {primary.session_kind === "review"
                      ? "مراجعة تراكمية"
                      : primary.session_kind === "monthly_assessment"
                        ? "تقييم شهري"
                        : "درس مجدول"}
                  </span>
                  {" · "}
                  {primary.estimated_minutes} دقيقة
                </p>
                {(primary.why_ar || primary.why) && (
                  <p className="text-sm text-muted-foreground">
                    لماذا اليوم: {primary.why_ar || primary.why}
                  </p>
                )}
                {primary.activities?.length ? (
                  <ol className="list-decimal space-y-1 pr-5 text-sm">
                    {primary.activities.map((a, i) => (
                      <li key={`${a.lesson_id}-${i}`}>
                        {a.title || `نشاط ${a.lesson_id}`}
                        {a.objective_id ? (
                          <span className="text-xs text-muted-foreground"> · {a.objective_id}</span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {primary.lesson_id ? (
                  <Button
                    asChild
                    className="gap-2"
                    style={
                      band === "adult"
                        ? undefined
                        : {
                            background: kids.cta,
                            color: kids.ctaInk,
                            boxShadow: `0 5px 0 ${kids.ctaShadow}`,
                          }
                    }
                  >
                    <a href={`/study/lesson/${primary.lesson_id}?from=self_study&ss_session=${primary.id}`}>
                      <span className="inline-flex items-center gap-2">
                        <Play className="h-4 w-4" />
                        {primary.action === "continue" ? "متابعة الجلسة" : "ابدأ الجلسة المرتبة"}
                      </span>
                    </a>
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">لا يوجد درس قابل للتشغيل لهذه الجلسة بعد.</p>
                )}
                <p className="text-xs text-muted-foreground">
                  الجلسة تتبع خطوات مرتبة (استرجاع → شرح → تدريب → تعزيز → تحقق) عبر مشغّل الدراسة.
                </p>
              </div>
            ) : today?.next_session ? (
              <div className="space-y-2 text-sm">
                <p className="text-muted-foreground">اليوم ليس يوم دراسة مجدولًا.</p>
                <p>
                  الجلسة القادمة: {today.next_session.scheduled_on} · {today.next_session.estimated_minutes} دقيقة
                  {today.next_session.why ? ` · ${today.next_session.why}` : ""}
                </p>
                {today.next_session.start_path && today.next_session.session_kind !== "lesson" ? null : null}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                لا توجد جلسات مجدولة بعد. فعّل المنهج والجدول من لوحة الإدارة أو بعد اكتمال التقييم.
              </p>
            )}
          </section>

          {ent.quran_access ? (
            <section className="space-y-2 rounded-xl border border-border p-5" style={cardStyle}>
              <h2 className="text-lg font-semibold">قرآن — جلسة اليوم</h2>
              {dailyQ.data?.quran?.bound ? (
                <div className="space-y-1 text-sm text-muted-foreground">
                  <p>سباق: {(dailyQ.data.quran.today?.sabaq || []).length} · سبقي: {(dailyQ.data.quran.today?.sabqi || []).length} · منزل: {(dailyQ.data.quran.today?.manzil || []).length}</p>
                  <p>الوقت التقديري: {dailyQ.data.quran.estimated_minutes || 15} دقيقة</p>
                  <Button asChild variant="outline" className="mt-2">
                    <Link to="/study/quran">فتح مشغّل القرآن</Link>
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">اربط برنامج حفظ للدراسة الذاتية من لوحة الإدارة أو مسار التفعيل.</p>
              )}
              {typeof dailyQ.data?.combined_study_minutes === "number" ? (
                <p className="text-xs text-muted-foreground">
                  إجمالي وقت الدراسة اليوم (عربي + قرآن): {dailyQ.data.combined_study_minutes} دقيقة
                </p>
              ) : null}
            </section>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-2">
            <DashCard to="/study/progress" icon={Trophy} title="التقدم" sub="أدلة الإتقان والجلسات المكتملة" />
            <DashCard
              to="/study/quran"
              icon={Sparkles}
              title="حفظ القرآن"
              sub={ent.quran_access ? "متاح باشتراكك" : "يتطلب اشتراك قرآن / كامل"}
            />
            <DashCard to="/study/homework" icon={Calendar} title="الجدول" sub="المراجعات والتقييمات الشهرية" />
            <DashCard to="/study/library" icon={BookOpen} title="مكتبة الدروس" sub="مرجع فقط — التعلّم من جلسة اليوم" />
          </section>
        </>
      )}

      <p className="text-xs text-muted-foreground">
        استوديو الإنشاء يبقى محميًا لصلاحيات الإدارة ولا يُمنح لمشتركي الدراسة الذاتية.
      </p>
      </div>
    </KidsStudyShell>
  );
}

function DashCard({
  to,
  icon: Icon,
  title,
  sub,
}: {
  to: string;
  icon: typeof BookOpen;
  title: string;
  sub: string;
}) {
  return (
    <Link
      to={to}
      className="rounded-2xl border border-[var(--kids-card-border,#E4E0D6)] bg-white/90 p-4 transition hover:border-primary md:p-5"
    >
      <div className="flex items-center gap-2 font-semibold" style={{ color: "var(--kids-ink, inherit)" }}>
        <Icon className="h-5 w-5" style={{ color: "var(--kids-hero1, var(--primary))" }} />
        {title}
      </div>
      <p className="mt-1 text-sm" style={{ color: "var(--kids-muted, var(--muted-foreground))" }}>
        {sub}
      </p>
    </Link>
  );
}
