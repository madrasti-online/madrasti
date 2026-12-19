import type { ReactNode } from "react";
import { Award, CalendarCheck, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, gradeBand } from "@/components/dash/school/kit";
import { API_BASE, mediaUrl } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx, useLang } from "@/lib/i18n";

export type Report = {
  school: { id: number; name: string; name_ar?: string | null; logo_url?: string | null; address?: string | null; phone?: string | null; email?: string | null };
  student: { id: number; name: string; year_label?: string | null; photo_url?: string | null };
  class: { id: number; name: string; teacher_name?: string | null } | null;
  semester: { id: number; name: string; year_label: string; start_date?: string | null; end_date?: string | null } | null;
  semesters: { id: number; name: string; year_label: string }[];
  subjects: {
    subject: string;
    average_pct: number | null;
    items: { id: number; title: string; kind: string; assessed_on?: string | null; score: number | null; max_score: number; pct: number | null; comment?: string | null }[];
  }[];
  overall_pct: number | null;
  attendance: { present: number; absent: number; late: number; total: number; rate: number | null };
  comment: { text: string; author?: string | null } | null;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export function printReport(r: Report, lang: string) {
  const ar = lang === "ar";
  const school = ar && r.school.name_ar ? r.school.name_ar : r.school.name;
  const rows = r.subjects
    .map(
      (s) =>
        `<tr><td>${esc(s.subject)}</td><td>${s.items.length}</td><td><b>${s.average_pct ?? "—"}${s.average_pct != null ? "%" : ""}</b></td><td>${esc(gradeBand(s.average_pct).label)}</td></tr>`,
    )
    .join("");
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w) return;
  w.document.write(`<!doctype html><html dir="${ar ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(r.student.name)}</title>
<style>body{font-family:system-ui,Segoe UI,Tahoma,sans-serif;margin:32px;color:#0f172a}h1{margin:0;font-size:22px}.muted{color:#64748b;font-size:12px}
table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #e2e8f0;padding:8px;text-align:start;font-size:13px}th{background:#f1f5f9}
.box{border:1px solid #e2e8f0;border-radius:12px;padding:12px;margin-top:16px}.grid{display:flex;gap:12px}.grid>div{flex:1}.big{font-size:26px;font-weight:700}</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #059669;padding-bottom:12px">
<div><h1>${esc(school)}</h1><div class="muted">${esc(r.school.address || "")} ${esc(r.school.phone || "")}</div></div>
<div style="text-align:end"><div style="font-weight:700">${ar ? "الشهادة الدراسية" : "Report card"}</div><div class="muted">${esc(r.semester?.name || "")} · ${esc(r.semester?.year_label || "")}</div></div></div>
<div class="grid" style="margin-top:16px"><div class="box"><div class="muted">${ar ? "الطالب" : "Student"}</div><div style="font-weight:700">${esc(r.student.name)}</div><div class="muted">${esc(r.class?.name || "")} ${esc(r.student.year_label || "")}</div></div>
<div class="box"><div class="muted">${ar ? "المعدل العام" : "Overall"}</div><div class="big">${r.overall_pct ?? "—"}${r.overall_pct != null ? "%" : ""}</div><div class="muted">${esc(gradeBand(r.overall_pct).label)}</div></div>
<div class="box"><div class="muted">${ar ? "الحضور" : "Attendance"}</div><div class="big">${r.attendance.rate ?? "—"}${r.attendance.rate != null ? "%" : ""}</div><div class="muted">${r.attendance.present} / ${r.attendance.total}</div></div></div>
<table><thead><tr><th>${ar ? "المادة" : "Subject"}</th><th>${ar ? "التقييمات" : "Assessments"}</th><th>${ar ? "المعدل" : "Average"}</th><th>${ar ? "التقدير" : "Grade"}</th></tr></thead><tbody>${rows || `<tr><td colspan="4">—</td></tr>`}</tbody></table>
${r.comment ? `<div class="box"><div class="muted">${ar ? "ملاحظات المعلم" : "Teacher's comment"}${r.comment.author ? " — " + esc(r.comment.author) : ""}</div><div style="white-space:pre-wrap;margin-top:6px">${esc(r.comment.text)}</div></div>` : ""}
<div class="muted" style="margin-top:32px">${ar ? "صادرة عن مدرستي" : "Issued via Madrasti"} · ${new Date().toLocaleDateString(ar ? "ar" : "en-GB")}</div>
<script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
}

export function ReportCardView({ report, footer }: { report: Report; footer?: ReactNode }) {
  const { lang } = useLang();
  const overall = gradeBand(report.overall_pct);
  const school = lang === "ar" && report.school.name_ar ? report.school.name_ar : report.school.name;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-gradient-to-br from-emerald-500/10 to-transparent p-4">
        <div className="flex items-center gap-3">
          {report.school.logo_url ? <img src={mediaUrl(report.school.logo_url) ?? undefined} alt="" className="h-12 w-12 rounded-xl object-cover" /> : null}
          <div>
            <div className="text-lg font-bold">{report.student.name}</div>
            <div className="text-xs text-muted-foreground">
              {school} · {report.class?.name || "—"} {report.student.year_label ? `· ${report.student.year_label}` : ""}
            </div>
            <div className="text-xs text-muted-foreground">
              {report.semester ? `${report.semester.name} · ${report.semester.year_label}` : tx("No semester", "بدون فصل")}
            </div>
          </div>
        </div>
        <Button size="sm" variant="outline" onClick={() => printReport(report, lang)}>
          <Printer className="h-4 w-4" /> {tx("Print / PDF", "طباعة / PDF")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const t = getAccessToken();
            void fetch(
              `${API_BASE}/modules/school_tools/report-card/pdf?student_id=${report.student.id}${report.semester ? `&semester_id=${report.semester.id}` : ""}`,
              { headers: t ? { Authorization: `Bearer ${t}` } : {} },
            ).then(async (res) => {
              if (!res.ok) return;
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `report-${report.student.id}.pdf`;
              a.click();
              URL.revokeObjectURL(url);
            });
          }}
        >
          {tx("Download PDF", "تنزيل PDF")}
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Award className="h-3.5 w-3.5" /> {tx("Overall", "المعدل العام")}
          </div>
          <div className="mt-1 text-3xl font-bold tabular-nums">{report.overall_pct != null ? `${report.overall_pct}%` : "—"}</div>
          <Chip tone={overall.tone}>{overall.label}</Chip>
        </div>
        <div className="rounded-2xl border p-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <CalendarCheck className="h-3.5 w-3.5" /> {tx("Attendance", "الحضور")}
          </div>
          <div className="mt-1 text-3xl font-bold tabular-nums">{report.attendance.rate != null ? `${report.attendance.rate}%` : "—"}</div>
          <div className="text-xs text-muted-foreground">
            {tx(
              `${report.attendance.present} present · ${report.attendance.late} late · ${report.attendance.absent} absent`,
              `${report.attendance.present} حاضر · ${report.attendance.late} متأخر · ${report.attendance.absent} غائب`,
            )}
          </div>
        </div>
        <div className="rounded-2xl border p-4">
          <div className="text-xs text-muted-foreground">{tx("Subjects", "المواد")}</div>
          <div className="mt-1 text-3xl font-bold tabular-nums">{report.subjects.length}</div>
          <div className="text-xs text-muted-foreground">{tx(`${report.subjects.reduce((n, s) => n + s.items.length, 0)} assessments`, `${report.subjects.reduce((n, s) => n + s.items.length, 0)} تقييم`)}</div>
        </div>
      </div>
      <div className="space-y-2">
        {report.subjects.map((s) => {
          const g = gradeBand(s.average_pct);
          return (
            <div key={s.subject} className="rounded-2xl border p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="font-semibold">{s.subject}</div>
                <div className="flex items-center gap-2">
                  <span className="font-bold tabular-nums">{s.average_pct != null ? `${s.average_pct}%` : "—"}</span>
                  <Chip tone={g.tone}>{g.label}</Chip>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-600" style={{ width: `${Math.min(100, s.average_pct ?? 0)}%` }} />
              </div>
              <div className="mt-2 grid gap-1 sm:grid-cols-2">
                {s.items.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-2 py-1 text-xs">
                    <span className="truncate">{i.title}</span>
                    <span className="shrink-0 font-mono">{i.score != null ? `${i.score}/${i.max_score}` : "—"}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {!report.subjects.length ? <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{tx("No grades recorded for this semester yet.", "لا توجد درجات مسجلة لهذا الفصل بعد.")}</div> : null}
      </div>
      {report.comment ? (
        <div className="rounded-2xl border bg-amber-50/50 p-4 dark:bg-amber-500/5">
          <div className="text-xs text-muted-foreground">
            {tx("Teacher's comment", "ملاحظات المعلم")}
            {report.comment.author ? ` — ${report.comment.author}` : ""}
          </div>
          <div className="mt-1 whitespace-pre-wrap text-sm">{report.comment.text}</div>
        </div>
      ) : null}
      {footer}
    </div>
  );
}
