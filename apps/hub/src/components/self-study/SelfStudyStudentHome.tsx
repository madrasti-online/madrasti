import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  CreditCard,
  Lock,
  Sparkles,
  Trophy,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
  const ent = meQ.data?.entitlements as
    | { has_active_subscription?: boolean; arabic_access?: boolean; quran_access?: boolean }
    | null
    | undefined;
  const contexts = contextsQ.data?.contexts || [];
  const schoolContexts = contexts.filter((c) => c.kind === "school");
  const ssContexts = contexts.filter((c) => c.kind === "self_study");

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6" dir="rtl">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">لوحة التعلم الذاتي</h1>
        <p className="text-sm text-muted-foreground">
          محتوى المدرسة والاشتراك الشخصي منفصلان. يمكنك التبديل بين السياقات عند توفرهما.
        </p>
      </header>

      {(schoolContexts.length > 0 || ssContexts.length > 0) && (
        <section className="rounded-lg border border-border p-4">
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
        <section className="rounded-lg border border-dashed border-border p-6 text-center">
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
        <section className="space-y-3 rounded-lg border border-border p-6">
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
        <section className="grid gap-3 sm:grid-cols-2">
          <DashCard to="/study/library" icon={BookOpen} title="متابعة التعلم" sub="الدروس العربية المعتمدة" />
          <DashCard to="/study/quran" icon={Sparkles} title="حفظ القرآن" sub={ent.quran_access ? "متاح" : "يتطلب اشتراك قرآن / تفعيل"} />
          <DashCard to="/study/progress" icon={Trophy} title="التقدم والإنجازات" sub="سجل التعلم الشخصي" />
          <DashCard to="/study/homework" icon={Calendar} title="الجدول والمراجعات" sub="الحصص الشخصية" />
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        استوديو الإنشاء يبقى محميًا لصلاحيات الإدارة ولا يُمنح لمشتركي الدراسة الذاتية.
      </p>
    </div>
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
    <Link to={to} className="rounded-lg border border-border p-4 transition hover:border-primary">
      <div className="flex items-center gap-2 font-semibold">
        <Icon className="h-5 w-5 text-primary" />
        {title}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
    </Link>
  );
}
