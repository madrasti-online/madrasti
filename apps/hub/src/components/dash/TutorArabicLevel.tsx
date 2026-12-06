import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ClipboardList, Copy, ExternalLink, FileText, Link2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { tx, useLang } from "@/lib/i18n";
import { tt } from "@/lib/tutor-tools-api";

type Latest = {
  status: string;
  completed?: boolean;
  level_en?: string | null;
  level_ar?: string | null;
  score?: { correct: number; answered: number; total: number } | null;
  started_at?: string | null;
  reference_code?: string | null;
};
type LinkRow = {
  id: number;
  code: string;
  url: string;
  student_name?: string | null;
  student_email?: string | null;
  note?: string | null;
  status: string;
  created_at?: string | null;
  attempts: number;
  latest: Latest | null;
};
type Answer = {
  question_id: string;
  skill?: string | null;
  prompt_ar?: string | null;
  selected?: string | null;
  correct_answer?: string | null;
  no_answer: boolean;
  correct: boolean;
};
type Attempt = Latest & {
  session_id: number;
  student?: { name?: string | null; email?: string | null } | null;
  answers: Answer[];
  report?: {
    headline_en?: string | null;
    headline_ar?: string | null;
    summary_en?: string | null;
    summary_ar?: string | null;
    strengths: { label_en?: string; label_ar?: string }[];
    areas_to_improve: { label_en?: string; label_ar?: string }[];
    limited_evidence: { label_en?: string; label_ar?: string }[];
  } | null;
};
type Report = { link: Pick<LinkRow, "id" | "code" | "student_name">; attempts: Attempt[] };

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(tx("Link copied", "تم نسخ الرابط"));
  } catch {
    toast.error(tx("Could not copy — select and copy it manually", "تعذّر النسخ — انسخه يدويًا"));
  }
};

export function TutorArabicLevel() {
  const { lang } = useLang();
  const isAr = lang === "ar";
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ student_name: "", student_email: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ code: string; url: string; emailed?: boolean } | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [reportBusy, setReportBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setLinks(await tt<LinkRow[]>("/assessment-links"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Load failed", "تعذّر التحميل"));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const create = async () => {
    setBusy(true);
    try {
      const out = await tt<{ code: string; url: string; emailed?: boolean }>("/assessment-links", {
        method: "POST",
        body: JSON.stringify({
          student_name: form.student_name || null,
          student_email: form.student_email || null,
          note: form.note || null,
        }),
      });
      setCreated(out);
      setForm({ student_name: "", student_email: "", note: "" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Create failed", "تعذّر الإنشاء"));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: number) => {
    if (!window.confirm(tx("Stop this link? The student will no longer be able to use it.", "إيقاف هذا الرابط؟ لن يستطيع الطالب استخدامه بعد الآن."))) return;
    try {
      await tt(`/assessment-links/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const openReport = async (id: number) => {
    setReportBusy(true);
    try {
      setReport(await tt<Report>(`/assessment-links/${id}/report`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setReportBusy(false);
    }
  };

  const statusText = (r: LinkRow) => {
    if (r.status === "revoked") return tx("Stopped", "موقوف");
    if (!r.latest) return tx("Not started", "لم يبدأ");
    if (r.latest.completed) return tx("Completed", "مكتمل");
    return tx("In progress", "قيد التنفيذ");
  };
  const statusTone = (r: LinkRow) =>
    r.status === "revoked"
      ? "bg-muted text-muted-foreground"
      : r.latest?.completed
        ? "bg-emerald-100 text-emerald-800"
        : r.latest
          ? "bg-amber-100 text-amber-800"
          : "bg-slate-100 text-slate-700";

  return (
    <div className="mx-auto max-w-5xl space-y-6" dir={isAr ? "rtl" : "ltr"}>
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">{tx("Tutors", "المعلمون")}</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
          {tx("Arabic level — assessment links", "مستوى العربية — روابط التقييم")}
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {tx(
            "Create a link for each student. Every link has its own reference. When the student finishes the free Arabic level assessment, you get a notification and the full answers report appears here.",
            "أنشئ رابطًا لكل طالب، ولكل رابط رقم مرجعي خاص به. عندما ينهي الطالب تقييم مستوى العربية المجاني يصلك إشعار ويظهر هنا تقرير الإجابات كاملًا.",
          )}
        </p>
      </div>

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <Link2 className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <h2 className="font-semibold">{tx("New assessment link", "رابط تقييم جديد")}</h2>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                className="rounded-md border px-3 py-2 text-sm"
                placeholder={tx("Student name (optional)", "اسم الطالب (اختياري)")}
                value={form.student_name}
                onChange={(e) => setForm({ ...form, student_name: e.target.value })}
              />
              <input
                className="rounded-md border px-3 py-2 text-sm"
                type="email"
                dir="ltr"
                placeholder={tx("Student / parent email (optional — we email the link)", "بريد الطالب أو ولي الأمر (اختياري — نرسل له الرابط)")}
                value={form.student_email}
                onChange={(e) => setForm({ ...form, student_email: e.target.value })}
              />
              <input
                className="rounded-md border px-3 py-2 text-sm sm:col-span-2"
                placeholder={tx("Private note for you (optional)", "ملاحظة خاصة بك (اختياري)")}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>
            <Button disabled={busy} onClick={() => void create()}>
              <Plus className="h-4 w-4" /> {busy ? tx("Creating…", "جارٍ الإنشاء…") : tx("Create link", "إنشاء الرابط")}
            </Button>

            {created ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">
                <div className="font-semibold">
                  {tx("Link ready — reference", "الرابط جاهز — الرقم المرجعي")}{" "}
                  <span className="font-mono" dir="ltr">{created.code}</span>
                </div>
                <div className="mt-1 break-all font-mono text-xs" dir="ltr">{created.url}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void copy(created.url)}>
                    <Copy className="h-3.5 w-3.5" /> {tx("Copy link", "نسخ الرابط")}
                  </Button>
                  {created.emailed ? (
                    <span className="self-center text-xs">{tx("Emailed to the student.", "أُرسل بالبريد إلى الطالب.")}</span>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">{tx("Your links and results", "روابطك ونتائجها")}</h2>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" /> {tx("Refresh", "تحديث")}
          </Button>
        </div>
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[760px] text-start text-sm">
            <thead className="border-b bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start">{tx("Reference", "المرجع")}</th>
                <th className="px-3 py-2 text-start">{tx("Student", "الطالب")}</th>
                <th className="px-3 py-2 text-start">{tx("Status", "الحالة")}</th>
                <th className="px-3 py-2 text-start">{tx("Level", "المستوى")}</th>
                <th className="px-3 py-2 text-start">{tx("Score", "النتيجة")}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {links.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="px-3 py-2 font-mono text-xs" dir="ltr">{r.code}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium">{r.student_name || "—"}</div>
                    {r.student_email ? <div className="text-xs text-muted-foreground" dir="ltr">{r.student_email}</div> : null}
                    {r.note ? <div className="text-xs text-muted-foreground">{r.note}</div> : null}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusTone(r)}`}>{statusText(r)}</span>
                    {r.attempts > 1 ? (
                      <span className="ms-2 text-xs text-muted-foreground">×{r.attempts}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">{r.latest?.completed ? (isAr ? r.latest.level_ar : r.latest.level_en) || "—" : "—"}</td>
                  <td className="px-3 py-2">
                    {r.latest?.score ? `${r.latest.score.correct}/${r.latest.score.answered}` : "—"}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Button size="sm" variant="outline" onClick={() => void copy(r.url)}>
                        <Copy className="h-3.5 w-3.5" /> {tx("Copy", "نسخ")}
                      </Button>
                      <Button size="sm" disabled={reportBusy || !r.attempts} onClick={() => void openReport(r.id)}>
                        <FileText className="h-3.5 w-3.5" /> {tx("Report", "التقرير")}
                      </Button>
                      {r.status === "active" ? (
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => void revoke(r.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!links.length ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    {loading ? tx("Loading…", "جارٍ التحميل…") : tx("No links yet — create the first one above.", "لا توجد روابط بعد — أنشئ أول رابط من الأعلى.")}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <ClipboardList className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-sm leading-relaxed text-muted-foreground">
              {tx(
                "Want to try the assessment yourself, or share a general link? The general link has no reference, so no report comes back to you.",
                "تريد تجربة التقييم بنفسك أو مشاركة رابط عام؟ الرابط العام بلا رقم مرجعي، لذلك لن يصلك تقرير عنه.",
              )}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/self-study/assessment">
                  {tx("Open the assessment", "افتح التقييم")}
                  <ExternalLink className="ms-1 h-4 w-4" />
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => void copy(`${window.location.origin}/self-study/assessment`)}
              >
                {tx("Copy general link", "نسخ الرابط العام")}
              </Button>
            </div>
          </div>
        </div>
      </div>

      <Sheet open={!!report} onOpenChange={(o) => !o && setReport(null)}>
        <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto p-5 sm:max-w-2xl" side={isAr ? "left" : "right"}>
          {report ? (
            <>
              <SheetHeader className="text-start">
                <SheetTitle>
                  {tx("Answers report", "تقرير الإجابات")} — {report.link.student_name || report.link.code}
                </SheetTitle>
                <p className="font-mono text-xs text-muted-foreground" dir="ltr">{report.link.code}</p>
              </SheetHeader>
              {report.attempts.map((a, idx) => (
                <section key={a.session_id} className="space-y-3 rounded-2xl border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold">
                      {tx("Attempt", "المحاولة")} {report.attempts.length - idx}
                      {a.student?.name ? ` · ${a.student.name}` : ""}
                    </div>
                    <span className="text-xs text-muted-foreground" dir="ltr">
                      {a.reference_code || ""} {a.started_at ? `· ${new Date(a.started_at).toLocaleString()}` : ""}
                    </span>
                  </div>
                  {!a.completed ? (
                    <p className="text-sm text-muted-foreground">
                      {tx("Not finished yet — the report appears when the student completes the assessment.", "لم ينتهِ بعد — يظهر التقرير عندما يكمل الطالب التقييم.")}
                    </p>
                  ) : (
                    <>
                      <div className="rounded-xl bg-primary/5 p-3">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tx("Suggested level", "المستوى المقترح")}</div>
                        <div className="text-lg font-bold">{(isAr ? a.report?.headline_ar : a.report?.headline_en) || (isAr ? a.level_ar : a.level_en) || "—"}</div>
                        {(isAr ? a.report?.summary_ar : a.report?.summary_en) ? (
                          <p className="mt-1 text-sm text-muted-foreground">{isAr ? a.report?.summary_ar : a.report?.summary_en}</p>
                        ) : null}
                        {a.score ? (
                          <p className="mt-1 text-sm">
                            {tx("Correct answers", "الإجابات الصحيحة")}: <b>{a.score.correct}</b> / {a.score.answered}
                          </p>
                        ) : null}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {(
                          [
                            [tx("Strengths", "نقاط القوة"), a.report?.strengths],
                            [tx("Needs practice", "تحتاج تدريبًا"), a.report?.areas_to_improve],
                            [tx("Limited evidence", "أدلة محدودة"), a.report?.limited_evidence],
                          ] as const
                        ).map(([title, list]) => (
                          <div key={title} className="rounded-xl border p-3 text-sm">
                            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
                            {(list || []).length ? (
                              <ul className="list-disc space-y-0.5 ps-4">
                                {(list || []).map((s, i) => (
                                  <li key={i}>{(isAr ? s.label_ar : s.label_en) || s.label_en || s.label_ar}</li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </div>
                        ))}
                      </div>
                      <div>
                        <h3 className="mb-2 text-sm font-semibold">{tx("Every answer", "كل إجابة")}</h3>
                        <div className="overflow-x-auto rounded-xl border">
                          <table className="w-full min-w-[520px] text-start text-sm">
                            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
                              <tr>
                                <th className="px-2 py-1.5 text-start">#</th>
                                <th className="px-2 py-1.5 text-start">{tx("Question", "السؤال")}</th>
                                <th className="px-2 py-1.5 text-start">{tx("Student answered", "إجابة الطالب")}</th>
                                <th className="px-2 py-1.5 text-start">{tx("Correct answer", "الإجابة الصحيحة")}</th>
                                <th className="px-2 py-1.5" />
                              </tr>
                            </thead>
                            <tbody>
                              {a.answers.map((x, i) => (
                                <tr key={x.question_id} className="border-t align-top">
                                  <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                                  <td className="px-2 py-1.5" dir="rtl" lang="ar">{x.prompt_ar || x.question_id}</td>
                                  <td className="px-2 py-1.5" dir="rtl" lang="ar">
                                    {x.no_answer ? <span className="text-muted-foreground" dir="auto">{tx("No answer", "بلا إجابة")}</span> : x.selected || "—"}
                                  </td>
                                  <td className="px-2 py-1.5" dir="rtl" lang="ar">{x.correct_answer || "—"}</td>
                                  <td className="px-2 py-1.5 text-center">
                                    {x.correct ? <Check className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-red-600" />}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </section>
              ))}
              {!report.attempts.length ? (
                <p className="text-sm text-muted-foreground">{tx("The student has not opened the link yet.", "لم يفتح الطالب الرابط بعد.")}</p>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
