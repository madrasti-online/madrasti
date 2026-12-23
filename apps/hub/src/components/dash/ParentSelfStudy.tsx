import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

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
  learner: { id: number; display_name: string; level_override?: string | null };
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
  const { lang } = useLang();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ["ss-parent-children"],
    queryFn: () => ssGet<{ children: ChildRow[] }>("/parent/children"),
    retry: false,
  });

  const children = q.data?.children || [];
  const activeId = selectedId ?? children[0]?.learner.id ?? null;

  const guideQ = useQuery({
    queryKey: ["ss-parent-guide", activeId, lang],
    queryFn: () => ssGet<GuidePayload>(`/parent/children/${activeId}/guide?lang=${lang}`),
    enabled: Boolean(activeId),
    retry: false,
  });

  return (
    <div className="space-y-4 p-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1 className="text-xl font-bold">{tx("Parent guide — self-study", "دليل ولي الأمر — الدراسة الذاتية")}</h1>
      <p className="text-sm text-muted-foreground">
        {tx("School reports stay on the school pages. This view is for independent self-study only.", "تقارير المدرسة تبقى في صفحات المدرسة. هذا العرض للدراسة الذاتية المستقلة فقط.")}
      </p>
      {q.isLoading ? <p className="text-sm">{tx("Loading…", "جاري التحميل…")}</p> : null}
      {q.isError ? (
        <p className="text-sm text-muted-foreground">{tx("Self-study is unavailable or not enabled.", "الدراسة الذاتية غير متاحة أو غير مفعّلة.")}</p>
      ) : null}
      {children.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm">
          {tx("No learners linked yet.", "لا يوجد متعلمون مرتبطون بعد.")}
          <div className="mt-3">
            <Button asChild>
              <Link to="/self-study/assessment">{tx("Free placement test", "اختبار تحديد المستوى المجاني")}</Link>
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
                    className={`w-full rounded-lg border p-3 text-start text-sm ${
                      on ? "border-primary bg-primary/5" : "border-border"
                    }`}
                  >
                    <div className="font-semibold">{c.learner.display_name}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {c.entitlements.has_active_subscription ? tx("Active plan", "اشتراك نشط") : tx("No plan", "بدون اشتراك")} · {tx("Arabic:", "عربي:")}{" "}
                      {c.entitlements.arabic_access ? tx("yes", "نعم") : tx("no", "لا")}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="space-y-4">
            {guideQ.isLoading ? <p className="text-sm text-muted-foreground">{tx("Loading guide…", "تحميل الدليل…")}</p> : null}
            {guideQ.data ? (
              <>
                <section className="rounded-lg border border-border p-4">
                  <h2 className="font-semibold">{tx("Arabic hours", "ساعات العربية")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{tx("£7 per prepaid hour. Quran self-study is free.", "٧ جنيهات لكل ساعة مدفوعة مسبقاً. دراسة القرآن الذاتية مجانية.")}</p>
                  <Button
                    className="mt-3"
                    size="sm"
                    onClick={() => {
                      if (!activeId) return;
                      const token = getAccessToken();
                      void fetch(`${API_BASE}/modules/ops/billing/hours`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                        body: JSON.stringify({ learner_id: activeId, hours: 1, kind: "arabic" }),
                      })
                        .then(async (res) => {
                          const data = await res.json();
                          if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not start transfer");
                          window.alert(`${data.payment_reference} · £${Number(data.amount_gbp || 0).toFixed(2)}`);
                        })
                        .catch((e) => window.alert(e instanceof Error ? e.message : "Could not start transfer"));
                    }}
                  >
                    {tx("Buy 1 Arabic hour", "اشترِ ساعة عربية")}
                  </Button>
                </section>
                <section className="rounded-lg border border-border p-4">
                  <h2 className="font-semibold">{tx("This child’s plan", "خطة هذا الطفل")}</h2>
                  <form
                    className="mt-3 flex flex-wrap items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const level = String(new FormData(e.currentTarget).get("level") || "").trim();
                      if (!level || !activeId) return;
                      const token = getAccessToken();
                      void fetch(`${API_BASE}/modules/self_study/parent/children/${activeId}/level`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                        body: JSON.stringify({ level }),
                      }).then(async (res) => {
                        if (!res.ok) throw new Error("Could not save level");
                      }).catch(() => undefined);
                    }}
                  >
                    <label className="text-xs text-muted-foreground">
                      {tx("Parent level override", "تعديل المستوى من ولي الأمر")}
                      <input name="level" defaultValue={children.find((c) => c.learner.id === activeId)?.learner.level_override || ""} className="mt-1 block rounded-md border bg-background px-3 py-2 text-sm" />
                    </label>
                    <Button type="submit" size="sm">{tx("Save level", "حفظ المستوى")}</Button>
                  </form>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {tx("Parent support profile:", "ملف دعم ولي الأمر:")} {guideQ.data.parent_ability_profile}
                  </p>
                  {guideQ.data.today?.primary ? (
                    <p className="mt-2 text-sm">
                      {tx("Today:", "اليوم:")} {guideQ.data.today.primary.session_kind} ·{" "}
                      {guideQ.data.today.primary.estimated_minutes} {tx("min", "دقيقة")}
                      {guideQ.data.today.primary.why
                        ? ` · ${guideQ.data.today.primary.why}`
                        : ""}
                    </p>
                  ) : guideQ.data.today?.next_session ? (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {tx("Not a study day. Next:", "ليس يوم دراسة. القادم:")} {guideQ.data.today.next_session.scheduled_on}
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">{tx("No session scheduled yet.", "لا جلسة مجدولة بعد.")}</p>
                  )}
                </section>

                <section className="space-y-2">
                  <h2 className="font-semibold">{tx("Personalised guidance", "إرشادات مخصّصة")}</h2>
                  {guideQ.data.guidance_cards.map((card) => (
                    <div key={card.id} className="rounded-lg border border-border p-3">
                      <div className="text-sm font-medium">{card.title}</div>
                      <p className="mt-1 text-sm text-muted-foreground">{card.body}</p>
                    </div>
                  ))}
                </section>

                <section className="rounded-lg border border-border p-4 space-y-2">
                  <h2 className="font-semibold">{tx("Weekly Arabic report", "تقرير العربية الأسبوعي")}</h2>
                  <p className="text-sm">
                    {tx("Completed:", "مكتمل:")} {guideQ.data.this_week.attendance.completed} · {tx("Missed:", "فائت:")}{" "}
                    {guideQ.data.this_week.attendance.missed} · {tx("Remaining:", "متبقٍ:")}{" "}
                    {guideQ.data.this_week.attendance.upcoming_remaining}
                  </p>
                  <p className="text-sm">
                    {tx("Mastered goals:", "أهداف متقنة:")} {guideQ.data.this_week.mastered_objectives.length} · {tx("In progress:", "قيد التطوير:")}{" "}
                    {guideQ.data.this_week.developing_objectives.length}
                  </p>
                  {guideQ.data.this_week.upcoming_review ? (
                    <p className="text-sm text-muted-foreground">
                      {tx("Upcoming review:", "مراجعة قادمة:")} {guideQ.data.this_week.upcoming_review.scheduled_on} (
                      {guideQ.data.this_week.upcoming_review.session_kind})
                    </p>
                  ) : null}
                  <div>
                    <div className="text-sm font-medium">{tx("Actions", "إجراءات")}</div>
                    <ul className="mt-1 list-disc space-y-1 ps-5 text-sm text-muted-foreground">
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
                    <h2 className="font-semibold">{tx("Weekly Quran report", "تقرير القرآن الأسبوعي")}</h2>
                    <p className="text-sm">
                      {tx("Ayahs tracked:", "آيات متتبعة:")} {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.verses_tracked} ·
                      {tx("Verified:", "موثّق:")} {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.verified} ·
                      {tx("Baseline / unverified:", "أساسي/غير موثّق:")} {(guideQ.data as { quran_weekly: { totals: Record<string, number> } }).quran_weekly.totals.unverified_or_baseline}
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
