import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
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

type ChildRow = {
  learner: { id: number; display_name: string };
  entitlements: { has_active_subscription: boolean; arabic_access: boolean; quran_access: boolean };
};

type GuidePayload = {
  learner_id: number;
  display_name: string;
  parent_ability_profile: string;
  guidance_cards: Array<{ id: string; title: string; body: string }>;
  this_week: {
    attendance: {
      lesson_sessions_in_period: number;
      completed: number;
      missed: number;
      upcoming_remaining: number;
    };
    mastered_objectives: Array<{ objective_id: string }>;
    developing_objectives: Array<{ objective_id: string }>;
    upcoming_review: { scheduled_on: string; session_kind: string } | null;
    actions: string[];
    limitations: string[];
    fabricated: boolean;
  };
  today: {
    is_study_day: boolean;
    primary: { session_kind: string; estimated_minutes: number; why: string | null } | null;
    next_session: { scheduled_on: string } | null;
  } | null;
};

export function ParentSelfStudy() {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ["ss-parent-children"],
    queryFn: () => ssGet<{ children: ChildRow[] }>("/parent/children"),
    retry: false,
  });

  const children = q.data?.children || [];
  const activeId = selectedId ?? children[0]?.learner.id ?? null;

  const guideQ = useQuery({
    queryKey: ["ss-parent-guide", activeId],
    queryFn: () => ssGet<GuidePayload>(`/parent/children/${activeId}/guide?lang=ar`),
    enabled: Boolean(activeId),
    retry: false,
  });

  return (
    <div className="space-y-4 p-6" dir="rtl">
      <h1 className="text-xl font-bold">دليل ولي الأمر — الدراسة الذاتية</h1>
      <p className="text-sm text-muted-foreground">
        تقارير المدرسة تبقى في صفحات المدرسة. هذا العرض للدراسة الذاتية المستقلة فقط.
      </p>
      {q.isLoading ? <p className="text-sm">جاري التحميل…</p> : null}
      {q.isError ? (
        <p className="text-sm text-muted-foreground">الدراسة الذاتية غير متاحة أو غير مفعّلة.</p>
      ) : null}
      {children.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm">
          لا يوجد متعلمون مرتبطون بعد.
          <div className="mt-3">
            <Button asChild>
              <Link to="/self-study/assessment">اختبار تحديد المستوى المجاني</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <ul className="space-y-2">
            {children.map((c) => {
              const on = c.learner.id === activeId;
              return (
                <li key={c.learner.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.learner.id)}
                    className={`w-full rounded-lg border p-3 text-right text-sm ${
                      on ? "border-primary bg-primary/5" : "border-border"
                    }`}
                  >
                    <div className="font-semibold">{c.learner.display_name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {c.entitlements.has_active_subscription ? "اشتراك نشط" : "بدون اشتراك"} · عربي:{" "}
                      {c.entitlements.arabic_access ? "نعم" : "لا"}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="space-y-4">
            {guideQ.isLoading ? <p className="text-sm text-muted-foreground">تحميل الدليل…</p> : null}
            {guideQ.data ? (
              <>
                <section className="rounded-lg border border-border p-4">
                  <h2 className="font-semibold">خطة هذا الطفل</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    ملف دعم ولي الأمر: {guideQ.data.parent_ability_profile}
                  </p>
                  {guideQ.data.today?.primary ? (
                    <p className="mt-2 text-sm">
                      اليوم: {guideQ.data.today.primary.session_kind} ·{" "}
                      {guideQ.data.today.primary.estimated_minutes} دقيقة
                      {guideQ.data.today.primary.why
                        ? ` · ${guideQ.data.today.primary.why}`
                        : ""}
                    </p>
                  ) : guideQ.data.today?.next_session ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      ليس يوم دراسة. القادم: {guideQ.data.today.next_session.scheduled_on}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">لا جلسة مجدولة بعد.</p>
                  )}
                </section>

                <section className="space-y-2">
                  <h2 className="font-semibold">إرشادات مخصّصة</h2>
                  {guideQ.data.guidance_cards.map((card) => (
                    <div key={card.id} className="rounded-lg border border-border p-3">
                      <div className="text-sm font-medium">{card.title}</div>
                      <p className="mt-1 text-sm text-muted-foreground">{card.body}</p>
                    </div>
                  ))}
                </section>

                <section className="rounded-lg border border-border p-4 space-y-2">
                  <h2 className="font-semibold">تقرير العربية الأسبوعي</h2>
                  <p className="text-sm">
                    مكتمل: {guideQ.data.this_week.attendance.completed} · فائت:{" "}
                    {guideQ.data.this_week.attendance.missed} · متبقٍ:{" "}
                    {guideQ.data.this_week.attendance.upcoming_remaining}
                  </p>
                  <p className="text-sm">
                    أهداف متقنة: {guideQ.data.this_week.mastered_objectives.length} · قيد التطوير:{" "}
                    {guideQ.data.this_week.developing_objectives.length}
                  </p>
                  {guideQ.data.this_week.upcoming_review ? (
                    <p className="text-sm text-muted-foreground">
                      مراجعة قادمة: {guideQ.data.this_week.upcoming_review.scheduled_on} (
                      {guideQ.data.this_week.upcoming_review.session_kind})
                    </p>
                  ) : null}
                  <div>
                    <div className="text-sm font-medium">إجراءات</div>
                    <ul className="mt-1 list-disc space-y-1 pr-5 text-sm text-muted-foreground">
                      {guideQ.data.this_week.actions.map((a) => (
                        <li key={a}>{a}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {guideQ.data.this_week.limitations.join(" · ")}
                  </p>
                </section>

                {(guideQ.data as { quran_weekly?: { totals?: Record<string, number> }; quran_guidance?: Array<{ id: string; title: string; body: string }> }).quran_weekly ? (
                  <section className="rounded-lg border border-border p-4 space-y-2">
                    <h2 className="font-semibold">تقرير القرآن الأسبوعي</h2>
                    <p className="text-sm">
                      آيات متتبعة: {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.verses_tracked} ·
                      موثّق: {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.verified} ·
                      أساسي/غير موثّق: {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.unverified_or_baseline}
                    </p>
                    {((guideQ.data as { quran_guidance?: Array<{ id: string; title: string; body: string }> }).quran_guidance || []).map((c) => (
                      <div key={c.id} className="text-sm">
                        <div className="font-medium">{c.title}</div>
                        <p className="text-muted-foreground">{c.body}</p>
                      </div>
                    ))}
                  </section>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
