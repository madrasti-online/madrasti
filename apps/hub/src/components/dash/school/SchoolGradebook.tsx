import { useEffect, useMemo, useState } from "react";
import { BellRing, Eye, EyeOff, FileText, Plus, Save, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Chip, Empty, Field, Hint, Loading, PageHero, Panel, gradeBand, selectCls, useLoad } from "@/components/dash/school/kit";
import { ReportCardView, type Report } from "@/components/dash/school/ReportCard";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { st } from "@/lib/tutor-tools-api";

type Assessment = { id: number; class_id: number; semester_id: number | null; title: string; subject: string; kind: string; max_score: number; assessed_on?: string | null; published: boolean };
type Book = {
  classes: { id: number; name: string; teacher_name?: string | null }[];
  semesters: { id: number; name: string; year_label: string; current: boolean }[];
  kinds: string[];
  class: { id: number; name: string } | null;
  semester_id?: number | null;
  students: { id: number; name: string }[];
  assessments: Assessment[];
  marks: Record<string, Record<string, { score: number | null; comment?: string | null }>>;
  averages?: Record<string, number | null>;
};

const KIND: Record<string, [string, string]> = {
  test: ["Test", "اختبار"],
  homework: ["Homework", "واجب"],
  project: ["Project", "مشروع"],
  exam: ["Exam", "امتحان"],
  oral: ["Oral", "شفهي"],
  quran: ["Quran recitation", "تسميع قرآن"],
};

export function SchoolGradebook() {
  const { lang } = useLang();
  const [classId, setClassId] = useState<number | null>(null);
  const [semId, setSemId] = useState<number | null>(null);
  const book = useLoad(() => st<Book>(`/gradebook${classId ? `?class_id=${classId}${semId ? `&semester_id=${semId}` : ""}` : ""}`), [classId, semId]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [editA, setEditA] = useState<Partial<Assessment> | null>(null);
  const [reportFor, setReportFor] = useState<number | null>(null);
  const b = book.data;

  useEffect(() => {
    const first = b?.classes[0];
    if (first && classId == null) setClassId(first.id);
    if (b && semId == null && b.semester_id) setSemId(b.semester_id);
  }, [b, classId, semId]);
  useEffect(() => setDraft({}), [classId, semId]);

  const key = (a: number, s: number) => `${a}:${s}`;
  const value = (a: Assessment, s: number) => {
    const k = key(a.id, s);
    if (k in draft) return draft[k] ?? "";
    const v = b?.marks[String(a.id)]?.[String(s)]?.score;
    return v == null ? "" : String(v);
  };
  const dirty = Object.keys(draft).length;

  const rowAvg = (sid: number) => {
    const vals: number[] = [];
    for (const a of b?.assessments ?? []) {
      const raw = value(a, sid);
      if (raw !== "" && !Number.isNaN(Number(raw))) vals.push((Number(raw) / a.max_score) * 100);
    }
    return vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null;
  };
  const colAvg = (a: Assessment) => {
    const vals = (b?.students ?? []).map((s) => value(a, s.id)).filter((v) => v !== "").map(Number);
    return vals.length ? Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10 : null;
  };

  const saveAll = async () => {
    if (!b) return;
    setBusy(true);
    try {
      const byA: Record<string, { student_id: number; score: number | null }[]> = {};
      for (const [k, v] of Object.entries(draft)) {
        const [a = "", s = ""] = k.split(":");
        (byA[a] ??= []).push({ student_id: Number(s), score: v === "" ? null : Number(v) });
      }
      for (const [a, marks] of Object.entries(byA)) await st(`/assessments/${a}/marks`, { method: "PUT", body: JSON.stringify({ marks }) });
      toast.success(tx("Marks saved", "تم حفظ الدرجات"));
      setDraft({});
      await book.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const saveAssessment = async () => {
    if (!editA || !classId) return;
    setBusy(true);
    try {
      const body = { ...editA, class_id: classId, semester_id: editA.semester_id ?? semId, max_score: Number(editA.max_score || 100) };
      if (editA.id) await st(`/assessments/${editA.id}`, { method: "PATCH", body: JSON.stringify(body) });
      else await st("/assessments", { method: "POST", body: JSON.stringify(body) });
      setEditA(null);
      await book.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const deleteAssessment = async () => {
    if (!editA?.id || !window.confirm(tx("Delete this assessment and its marks?", "حذف هذا التقييم ودرجاته؟"))) return;
    await st(`/assessments/${editA.id}`, { method: "DELETE" }).catch((e) => toast.error(String(e)));
    setEditA(null);
    await book.reload();
  };

  const notify = async () => {
    if (!classId || !semId) return;
    try {
      const r = await st<{ notified: number }>(`/report-card/notify?class_id=${classId}&semester_id=${semId}`, { method: "POST" });
      toast.success(tx(`${r.notified} parents notified`, `تم إشعار ${r.notified} من الأهل`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const subjects = useMemo(() => [...new Set((b?.assessments ?? []).map((a) => a.subject))], [b]);

  return (
    <div className="space-y-5">
      <PageHero
        icon={Trophy}
        tone="teal"
        title={tx("Grades & report cards", "الدرجات والشهادات")}
        subtitle={tx("Add tests and homework, type the marks, and every student gets a printable report card. Parents see published marks.", "أضف الاختبارات والواجبات واكتب الدرجات، فتُنشأ شهادة قابلة للطباعة لكل طالب. يرى الأهل الدرجات المنشورة.")}
        actions={
          <>
            <Button variant="outline" size="sm" disabled={!semId} onClick={() => void notify()}>
              <BellRing className="h-4 w-4" /> {tx("Tell parents reports are ready", "أبلغ الأهل بجاهزية الشهادات")}
            </Button>
            <Button size="sm" disabled={!classId} onClick={() => setEditA({ kind: "test", max_score: 100, published: true, assessed_on: new Date().toISOString().slice(0, 10), subject: subjects[0] || "" })}>
              <Plus className="h-4 w-4" /> {tx("Add assessment", "إضافة تقييم")}
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap gap-2">
          <select className={selectCls} value={classId ?? ""} onChange={(e) => setClassId(Number(e.target.value) || null)}>
            {(b?.classes ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select className={selectCls} value={semId ?? ""} onChange={(e) => setSemId(Number(e.target.value) || null)}>
            <option value="">{tx("All semesters", "كل الفصول")}</option>
            {(b?.semesters ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.year_label}
              </option>
            ))}
          </select>
        </div>
      </PageHero>

      {book.loading && !b ? (
        <Loading />
      ) : !b?.classes.length ? (
        <Empty icon={Trophy} title={tx("No classes assigned", "لا توجد صفوف")} hint={tx("Grades are recorded per class.", "تُسجَّل الدرجات لكل صف.")} />
      ) : (
        <Panel
          title={b.class?.name}
          icon={Trophy}
          hint={tx(`${b.students.length} students · ${b.assessments.length} assessments`, `${b.students.length} طالب · ${b.assessments.length} تقييم`)}
          action={
            dirty ? (
              <Button size="sm" disabled={busy} onClick={() => void saveAll()}>
                <Save className="h-4 w-4" /> {tx(`Save ${dirty} changes`, `احفظ ${dirty} تغيير`)}
              </Button>
            ) : null
          }
        >
          {!b.students.length ? (
            <Empty icon={Trophy} title={tx("No students in this class", "لا يوجد طلاب في هذا الصف")} />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="sticky start-0 z-10 min-w-[180px] bg-muted px-3 py-2 text-start">{tx("Student", "الطالب")}</th>
                    {b.assessments.map((a) => (
                      <th key={a.id} className="min-w-[110px] px-2 py-2 text-center">
                        <button type="button" onClick={() => setEditA(a)} className="w-full rounded-md px-1 py-0.5 hover:bg-background">
                          <div className="flex items-center justify-center gap-1 font-semibold text-foreground">
                            {a.title}
                            {!a.published ? <EyeOff className="h-3 w-3" /> : null}
                          </div>
                          <div>
                            {a.subject} · /{a.max_score}
                          </div>
                          <div className="text-[10px]">{tx(KIND[a.kind]?.[0] ?? a.kind, KIND[a.kind]?.[1] ?? a.kind)}</div>
                        </button>
                      </th>
                    ))}
                    <th className="min-w-[120px] px-3 py-2 text-center">{tx("Average", "المعدل")}</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {b.students.map((s) => {
                    const avg = rowAvg(s.id);
                    const g = gradeBand(avg);
                    return (
                      <tr key={s.id} className="hover:bg-muted/20">
                        <td className="sticky start-0 z-10 bg-card px-3 py-1.5 font-medium">{s.name}</td>
                        {b.assessments.map((a) => {
                          const k = key(a.id, s.id);
                          const v = value(a, s.id);
                          const bad = v !== "" && (Number(v) < 0 || Number(v) > a.max_score || Number.isNaN(Number(v)));
                          return (
                            <td key={a.id} className="px-2 py-1.5 text-center">
                              <Input
                                inputMode="decimal"
                                value={v}
                                onChange={(e) => setDraft({ ...draft, [k]: e.target.value.replace(",", ".") })}
                                className={cn("h-8 w-20 text-center tabular-nums mx-auto", k in draft && "border-amber-400 bg-amber-50 dark:bg-amber-500/10", bad && "border-rose-500 bg-rose-50")}
                              />
                            </td>
                          );
                        })}
                        <td className="px-3 py-1.5 text-center">
                          <div className="font-semibold tabular-nums">{avg != null ? `${avg}%` : "—"}</div>
                          {avg != null ? <Chip tone={g.tone}>{g.label}</Chip> : null}
                        </td>
                        <td className="px-2 py-1.5">
                          <Button size="sm" variant="ghost" className="h-8" onClick={() => setReportFor(s.id)} title={tx("Report card", "الشهادة")}>
                            <FileText className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {b.assessments.length ? (
                  <tfoot className="bg-muted/30 text-xs text-muted-foreground">
                    <tr>
                      <td className="sticky start-0 bg-muted px-3 py-2 font-semibold">{tx("Class average", "معدل الصف")}</td>
                      {b.assessments.map((a) => {
                        const c = colAvg(a);
                        return (
                          <td key={a.id} className="px-2 py-2 text-center tabular-nums">
                            {c != null ? `${c}/${a.max_score}` : "—"}
                          </td>
                        );
                      })}
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                ) : null}
              </table>
            </div>
          )}
          {!b.assessments.length && b.students.length ? (
            <div className="mt-3">
              <Empty
                icon={Plus}
                title={tx("No assessments yet", "لا توجد تقييمات بعد")}
                hint={tx("Add a test, homework or Quran recitation to start recording marks.", "أضف اختبارًا أو واجبًا أو تسميعًا للبدء بتسجيل الدرجات.")}
                action={
                  <Button size="sm" onClick={() => setEditA({ kind: "test", max_score: 100, published: true, assessed_on: new Date().toISOString().slice(0, 10) })}>
                    <Plus className="h-4 w-4" /> {tx("Add assessment", "إضافة تقييم")}
                  </Button>
                }
              />
            </div>
          ) : null}
        </Panel>
      )}

      <Hint>{tx("Hidden assessments (eye icon) are not shown to parents. Click a column heading to edit it.", "التقييمات المخفية (أيقونة العين) لا تظهر للأهل. اضغط على عنوان العمود لتعديله.")}</Hint>

      <Dialog open={!!editA} onOpenChange={(o) => (!o ? setEditA(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editA?.id ? tx("Edit assessment", "تعديل التقييم") : tx("Add assessment", "إضافة تقييم")}</DialogTitle>
            <DialogDescription>{b?.class?.name}</DialogDescription>
          </DialogHeader>
          {editA ? (
            <div className="grid gap-3">
              <Field label={tx("Title", "العنوان")}>
                <Input value={editA.title || ""} onChange={(e) => setEditA({ ...editA, title: e.target.value })} placeholder={tx("e.g. Spelling test 3", "مثال: اختبار إملاء ٣")} autoFocus />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={tx("Subject", "المادة")}>
                  <Input list="gb-subjects" value={editA.subject || ""} onChange={(e) => setEditA({ ...editA, subject: e.target.value })} />
                  <datalist id="gb-subjects">
                    {[...new Set([...subjects, "Quran", "Arabic", "Islamic studies", "القرآن", "اللغة العربية"])].map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </Field>
                <Field label={tx("Type", "النوع")}>
                  <select className={cn(selectCls, "w-full")} value={editA.kind || "test"} onChange={(e) => setEditA({ ...editA, kind: e.target.value })}>
                    {(b?.kinds ?? Object.keys(KIND)).map((k) => (
                      <option key={k} value={k}>
                        {tx(KIND[k]?.[0] ?? k, KIND[k]?.[1] ?? k)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={tx("Out of", "من")}>
                  <Input type="number" min="1" value={editA.max_score ?? 100} onChange={(e) => setEditA({ ...editA, max_score: Number(e.target.value) })} />
                </Field>
                <Field label={tx("Date", "التاريخ")}>
                  <Input type="date" value={editA.assessed_on || ""} onChange={(e) => setEditA({ ...editA, assessed_on: e.target.value })} />
                </Field>
              </div>
              <Field label={tx("Semester", "الفصل")}>
                <select className={cn(selectCls, "w-full")} value={editA.semester_id ?? semId ?? ""} onChange={(e) => setEditA({ ...editA, semester_id: Number(e.target.value) || null })}>
                  <option value="">—</option>
                  {(b?.semesters ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.year_label}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={editA.published ?? true} onCheckedChange={(v) => setEditA({ ...editA, published: v })} />
                {editA.published ?? true ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                {tx("Visible to parents", "ظاهر للأهل")}
              </label>
            </div>
          ) : null}
          <DialogFooter className="gap-2">
            {editA?.id ? (
              <Button variant="ghost" className="text-rose-600 sm:me-auto" onClick={() => void deleteAssessment()}>
                <Trash2 className="h-4 w-4" /> {tx("Delete", "حذف")}
              </Button>
            ) : null}
            <Button disabled={busy || !editA?.title || !editA?.subject} onClick={() => void saveAssessment()}>
              {tx("Save", "حفظ")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReportDialog studentId={reportFor} semesterId={semId} onClose={() => setReportFor(null)} lang={lang} />
    </div>
  );
}

function ReportDialog({ studentId, semesterId, onClose }: { studentId: number | null; semesterId: number | null; onClose: () => void; lang: string }) {
  useLang();
  const [report, setReport] = useState<Report | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReport(null);
    if (!studentId) return;
    st<Report>(`/report-card?student_id=${studentId}${semesterId ? `&semester_id=${semesterId}` : ""}`)
      .then((r) => {
        setReport(r);
        setComment(r.comment?.text || "");
      })
      .catch((e) => toast.error(String(e)));
  }, [studentId, semesterId]);
  const saveComment = async () => {
    if (!report?.semester) return;
    setBusy(true);
    try {
      await st("/report-card/comment", { method: "PUT", body: JSON.stringify({ student_id: report.student.id, semester_id: report.semester.id, comment }) });
      toast.success(tx("Comment saved", "تم حفظ الملاحظة"));
      setReport({ ...report, comment: { text: comment, author: report.comment?.author ?? null } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!studentId} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{tx("Report card", "الشهادة الدراسية")}</DialogTitle>
        </DialogHeader>
        {!report ? (
          <Loading />
        ) : (
          <ReportCardView
            report={report}
            footer={
              report.semester ? (
                <div className="space-y-2 rounded-2xl border p-3">
                  <Field label={tx("Teacher's comment for this semester", "ملاحظة المعلم لهذا الفصل")}>
                    <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
                  </Field>
                  <Button size="sm" disabled={busy} onClick={() => void saveComment()}>
                    <Save className="h-4 w-4" /> {tx("Save comment", "حفظ الملاحظة")}
                  </Button>
                </div>
              ) : null
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
