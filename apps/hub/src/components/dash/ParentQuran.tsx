import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";
import { tx, useLang } from "@/lib/i18n";

type Tab = "overview" | "homework" | "progress" | "feedback";

const TABS: { id: Tab; label: string; page: string }[] = [
  { id: "overview", label: "Overview", page: "quranParent" },
  { id: "homework", label: "Homework", page: "quranParentHomework" },
  { id: "progress", label: "Progress", page: "quranParentProgress" },
  { id: "feedback", label: "Feedback", page: "quranParentFeedback" },
];

const TAB_AR: Record<Tab, string> = { overview: "نظرة عامة", homework: "الواجبات", progress: "التقدم", feedback: "الملاحظات" };

function pageToTab(page?: string): Tab {
  return TABS.find((t) => t.page === page)?.id || "overview";
}

export function ParentQuran({ page }: { page?: string }) {
  const { lang } = useLang();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>(pageToTab(page));
  const [error, setError] = useState<string | null>(null);
  const [children, setChildren] = useState<Array<Record<string, unknown>>>([]);
  const [childId, setChildId] = useState<number | null>(null);
  const [homework, setHomework] = useState<Array<Record<string, unknown>>>([]);
  const [progress, setProgress] = useState<Record<string, unknown> | null>(null);
  const [assessments, setAssessments] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    setTab(pageToTab(page));
  }, [page]);

  useEffect(() => {
    void (async () => {
      setError(null);
      try {
        const res = await quranApi.parent.children();
        setChildren(res.children || []);
        setChildId((cur) => cur || (res.children[0] ? Number(res.children[0].student_id) : null));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => {
    if (!childId) return;
    void (async () => {
      setError(null);
      try {
        if (tab === "homework" || tab === "overview") {
          const hw = await quranApi.parent.homework(childId);
          setHomework(hw.assignments || []);
        }
        if (tab === "progress" || tab === "overview") {
          setProgress(await quranApi.parent.progress(childId));
        }
        if (tab === "feedback" || tab === "overview") {
          const a = await quranApi.parent.assessments(childId);
          setAssessments(a.assessments || []);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [childId, tab]);

  const goTab = (t: (typeof TABS)[number]) => {
    setTab(t.id);
    void navigate({ to: "/dashboard/$page", params: { page: t.page } });
  };

  const selected = children.find((c) => Number(c.student_id) === childId);

  return (
    <div className="space-y-5" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div>
        <p className="text-xs text-muted-foreground">{tx("Learning / Quran", "التعلم / القرآن")}</p>
        <h1 className="text-2xl font-extrabold tracking-tight">{tx("Quran (parent)", "القرآن (ولي الأمر)")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{tx("Read-only view of your children’s Quran homework and progress.", "عرض للقراءة فقط لواجبات أطفالك في القرآن وتقدمهم.")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => goTab(t)}>
            {tx(t.label, TAB_AR[t.id])}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">{error}</div>
      ) : null}

      <label className="grid max-w-sm gap-1 text-sm">
        <span className="font-medium">{tx("Child", "الطفل")}</span>
        <select
          className="rounded-md border bg-background px-3 py-2"
          value={childId ?? ""}
          onChange={(e) => setChildId(e.target.value ? Number(e.target.value) : null)}
        >
          {!children.length ? <option value="">{tx("No linked children", "لا يوجد أطفال مرتبطون")}</option> : null}
          {children.map((c) => (
            <option key={String(c.student_id)} value={Number(c.student_id)}>
              {String(c.full_name)}
            </option>
          ))}
        </select>
      </label>

      {tab === "overview" && selected ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">{tx("Open homework", "واجبات مفتوحة")}</div>
            <div className="mt-1 text-xl font-bold">{String(selected.open_homework ?? 0)}</div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">{tx("Overdue", "متأخرة")}</div>
            <div className="mt-1 text-xl font-bold">{String(selected.overdue_homework ?? 0)}</div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">{tx("Revision due", "مراجعة مستحقة")}</div>
            <div className="mt-1 text-xl font-bold">{String(selected.revision_due ?? 0)}</div>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <div className="text-xs text-muted-foreground">{tx("Last assessment", "آخر تقييم")}</div>
            <div className="mt-1 text-sm font-semibold">
              {String((selected.last_assessment as { status?: string } | null)?.status || "—")}
            </div>
          </div>
        </div>
      ) : null}

      {tab === "homework" ? (
        <div className="overflow-auto rounded-xl border">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-start text-xs text-muted-foreground">
                <th className="p-3">{tx("Title", "العنوان")}</th>
                <th className="p-3">{tx("Range", "النطاق")}</th>
                <th className="p-3">{tx("Session", "الجلسة")}</th>
                <th className="p-3">{tx("Assessment", "التقييم")}</th>
                <th className="p-3">{tx("Due", "الموعد")}</th>
              </tr>
            </thead>
            <tbody>
              {!homework.length ? (
                <tr>
                  <td className="p-4 text-muted-foreground" colSpan={5}>
                    {tx("No published Quran homework for this child.", "لا توجد واجبات قرآن منشورة لهذا الطفل.")}
                  </td>
                </tr>
              ) : (
                homework.map((a) => (
                  <tr key={String(a.id)} className="border-b">
                    <td className="p-3 font-medium">{String(a.title)}</td>
                    <td className="p-3 font-mono text-xs">
                      {String(a.chapter_number)}:{String(a.ayah_from)}–{String(a.ayah_to)}
                    </td>
                    <td className="p-3">{String(a.session_status)}</td>
                    <td className="p-3">{String(a.assessment_status || "—")}</td>
                    <td className="p-3">{String(a.due_on || "—")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "progress" && progress ? (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            {tx("School sessions:", "جلسات المدرسة:")} {String(progress.school_sessions)} · {tx("submitted:", "المسلَّمة:")} {String(progress.school_submitted)}
          </p>
          <div className="flex flex-wrap gap-2">
            {Object.entries((progress.by_status as Record<string, number>) || {}).map(([k, v]) => (
              <div key={k} className="rounded-lg border px-3 py-2 text-sm">
                {k}: {v}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "feedback" ? (
        <div className="space-y-3">
          {!assessments.length ? (
            <p className="text-sm text-muted-foreground">{tx("No teacher assessments yet.", "لا توجد تقييمات من المعلم بعد.")}</p>
          ) : (
            assessments.map((a) => (
              <div key={String(a.id)} className="rounded-xl border p-4 text-sm">
                <div className="font-semibold">{String(a.title)}</div>
                <div className="mt-1 text-xs text-muted-foreground" dir="ltr">
                  {String(a.chapter_number)}:{String(a.ayah_from)}–{String(a.ayah_to)} · {String(a.status)}
                </div>
                {a.feedback ? <p className="mt-2">{String(a.feedback)}</p> : null}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
