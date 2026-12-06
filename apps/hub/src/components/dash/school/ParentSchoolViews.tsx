import { useEffect, useState } from "react";
import { CalendarDays, Trophy } from "lucide-react";
import { Empty, Loading, PageHero, Panel, selectCls, useLoad } from "@/components/dash/school/kit";
import { ReportCardView, type Report } from "@/components/dash/school/ReportCard";
import { WeekGrid, type Slot } from "@/components/dash/school/SchoolTimetable";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { st } from "@/lib/tutor-tools-api";

type ChildTimetable = {
  student: { id: number; name: string; photo_url?: string | null };
  school: { id: number; name: string; name_ar?: string | null } | null;
  classes: { id: number; name: string; teacher_name?: string | null; room?: string | null }[];
  slots: Slot[];
};

export function ParentTimetable() {
  const { lang } = useLang();
  const data = useLoad(() => st<ChildTimetable[]>("/parent/timetable"), []);
  const [childId, setChildId] = useState<number | null>(null);
  const list = data.data ?? [];
  const child = list.find((c) => c.student.id === childId) ?? list[0];
  return (
    <div className="space-y-5">
      <PageHero icon={CalendarDays} tone="violet" title={tx("Timetable", "الجدول الدراسي")} subtitle={tx("Your children's weekly lessons", "حصص أبنائك الأسبوعية")}>
        {list.length > 1 ? (
          <div className="flex flex-wrap gap-2">
            {list.map((c) => (
              <button
                key={c.student.id}
                type="button"
                onClick={() => setChildId(c.student.id)}
                className={cn("rounded-full border px-3 py-1.5 text-sm font-medium transition", c.student.id === child?.student.id ? "border-violet-500 bg-violet-500 text-white" : "bg-card")}
              >
                {c.student.name}
              </button>
            ))}
          </div>
        ) : null}
      </PageHero>
      {data.loading && !data.data ? (
        <Loading />
      ) : !child ? (
        <Empty icon={CalendarDays} title={tx("No children linked yet", "لا يوجد أبناء مرتبطون بعد")} hint={tx("Ask the school to add your email to your child's profile.", "اطلب من المدرسة إضافة بريدك إلى ملف طفلك.")} />
      ) : (
        <Panel
          title={child.student.name}
          icon={CalendarDays}
          hint={[child.school ? (lang === "ar" && child.school.name_ar ? child.school.name_ar : child.school.name) : null, child.classes.map((c) => c.name).join(", ")].filter(Boolean).join(" · ")}
        >
          {child.slots.length ? <WeekGrid slots={child.slots} /> : <Empty icon={CalendarDays} title={tx("The school hasn't published a timetable yet", "لم تنشر المدرسة الجدول بعد")} />}
        </Panel>
      )}
    </div>
  );
}

type ParentReports = { children: { id: number; name: string }[]; report: Report | null };

export function ParentReportCards() {
  useLang();
  const [childId, setChildId] = useState<number | null>(null);
  const [semId, setSemId] = useState<number | null>(null);
  const data = useLoad(
    () => st<ParentReports>(`/parent/report-cards${childId ? `?student_id=${childId}${semId ? `&semester_id=${semId}` : ""}` : ""}`),
    [childId, semId],
  );
  const d = data.data;
  useEffect(() => {
    if (d?.report && childId == null) setChildId(d.report.student.id);
  }, [d, childId]);
  return (
    <div className="space-y-5">
      <PageHero icon={Trophy} tone="teal" title={tx("Grades & report cards", "الدرجات والشهادات")} subtitle={tx("Marks published by the school, per semester", "الدرجات التي نشرتها المدرسة لكل فصل")}>
        {d ? (
          <div className="flex flex-wrap gap-2">
            {d.children.length > 1 ? (
              <select className={selectCls} value={childId ?? ""} onChange={(e) => (setChildId(Number(e.target.value)), setSemId(null))}>
                {d.children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : null}
            {d.report?.semesters.length ? (
              <select className={selectCls} value={semId ?? d.report.semester?.id ?? ""} onChange={(e) => setSemId(Number(e.target.value))}>
                {d.report.semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.year_label}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
        ) : null}
      </PageHero>
      {data.loading && !d ? (
        <Loading />
      ) : !d?.report ? (
        <Empty icon={Trophy} title={tx("No children linked yet", "لا يوجد أبناء مرتبطون بعد")} />
      ) : (
        <ReportCardView report={d.report} />
      )}
    </div>
  );
}
