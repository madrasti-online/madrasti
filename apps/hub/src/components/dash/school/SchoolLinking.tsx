import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Inbox,
  Link2,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Send,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Chip, Empty, Field, Hint, Loading, PageHero, Panel, Stat, downloadCsv, fmtDate, parseCsv, selectCls, useLoad, type Tone } from "@/components/dash/school/kit";
import { cn } from "@/lib/utils";
import { tx, useLang } from "@/lib/i18n";
import { st } from "@/lib/tutor-tools-api";

type Klass = { id: number; name: string; year_label?: string | null; teacher_name?: string | null; capacity?: number | null; student_count: number };
type Student = {
  id: number;
  full_name: string;
  year_label?: string | null;
  photo_url?: string | null;
  class_id: number | null;
  class_name: string | null;
  guardian_name?: string | null;
  guardian_email?: string | null;
  guardian_phone?: string | null;
  parent_status: "member" | "account" | "invited" | "none" | "no_email";
  parent_user_name?: string | null;
  invite_code?: string | null;
  siblings: string[];
};
type Roster = {
  can_manage: boolean;
  classes: Klass[];
  students: Student[];
  summary: { students: number; no_class: number; no_email: number; on_app: number; invited: number; not_invited: number };
};
type Enquiry = { id: number; name: string; email: string; mobile: string; preferred_contact: string; status: string; note?: string | null; created_at?: string | null };

const PARENT_STATUS: Record<Student["parent_status"], { en: string; ar: string; tone: Tone }> = {
  member: { en: "On the app", ar: "على التطبيق", tone: "emerald" },
  account: { en: "On the app", ar: "على التطبيق", tone: "emerald" },
  invited: { en: "Invited", ar: "تمت الدعوة", tone: "blue" },
  none: { en: "Not invited", ar: "لم تتم الدعوة", tone: "amber" },
  no_email: { en: "No parent email", ar: "بدون بريد وليّ أمر", tone: "rose" },
};

type Filter = "all" | "no_class" | "no_email" | "not_invited" | "invited" | "on_app";

export function SchoolLinking() {
  const { lang } = useLang();
  const roster = useLoad(() => st<Roster>("/roster"), []);
  const enquiries = useLoad(() => st<Enquiry[]>("/enquiries").catch(() => [] as Enquiry[]), []);
  const [tab, setTab] = useState("roster");
  const [q, setQ] = useState("");
  const [classFilter, setClassFilter] = useState<string>("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkClass, setBulkClass] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Student | null>(null);
  const [adding, setAdding] = useState(false);
  const [enq, setEnq] = useState<Enquiry | null>(null);

  const data = roster.data;
  const classes = data?.classes ?? [];

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data?.students ?? []).filter((s) => {
      if (classFilter === "none" ? s.class_id : classFilter && String(s.class_id) !== classFilter) return false;
      if (filter === "no_class" && s.class_id) return false;
      if (filter === "no_email" && s.parent_status !== "no_email") return false;
      if (filter === "not_invited" && s.parent_status !== "none") return false;
      if (filter === "invited" && s.parent_status !== "invited") return false;
      if (filter === "on_app" && !(s.parent_status === "member" || s.parent_status === "account")) return false;
      if (!term) return true;
      return [s.full_name, s.guardian_name, s.guardian_email, s.class_name, s.year_label].some((v) => (v || "").toLowerCase().includes(term));
    });
  }, [data, q, classFilter, filter]);

  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: number) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const setClass = (s: Student, classId: string) =>
    run(async () => {
      await st(`/students/${s.id}/link`, { method: "PATCH", body: JSON.stringify({ class_id: classId ? Number(classId) : null }) });
      toast.success(tx(`${s.full_name} moved`, `تم نقل ${s.full_name}`));
      await roster.reload();
    });

  const bulkAssign = () =>
    run(async () => {
      const r = await st<{ updated: number }>("/students/bulk-assign", {
        method: "POST",
        body: JSON.stringify({ student_ids: [...selected], class_id: bulkClass && bulkClass !== "none" ? Number(bulkClass) : null }),
      });
      toast.success(tx(`${r.updated} students updated`, `تم تحديث ${r.updated} طلاب`));
      setSelected(new Set());
      await roster.reload();
    });

  const invite = (ids: number[]) =>
    run(async () => {
      const r = await st<{ linked: number; invited: number; skipped: { name: string }[] }>("/students/bulk-invite", {
        method: "POST",
        body: JSON.stringify({ student_ids: ids }),
      });
      toast.success(
        tx(
          `${r.invited} invites emailed · ${r.linked} existing parents linked`,
          `أُرسلت ${r.invited} دعوات · رُبط ${r.linked} من الأهل الموجودين`,
        ),
      );
      if (r.skipped.length) toast.warning(tx(`${r.skipped.length} skipped — no parent email`, `تم تخطي ${r.skipped.length} — بدون بريد`));
      setSelected(new Set());
      await roster.reload();
    });

  const s = data?.summary;
  const stats: { key: Filter; en: string; ar: string; value: number; tone: Tone; icon: typeof Users }[] = s
    ? [
        { key: "all", en: "Students", ar: "الطلاب", value: s.students, tone: "emerald", icon: Users },
        { key: "no_class", en: "Without a class", ar: "بدون صف", value: s.no_class, tone: "amber", icon: Link2 },
        { key: "no_email", en: "No parent email", ar: "بدون بريد وليّ أمر", value: s.no_email, tone: "rose", icon: Mail },
        { key: "not_invited", en: "Parents not invited", ar: "أهل لم تتم دعوتهم", value: s.not_invited, tone: "slate", icon: Send },
        { key: "invited", en: "Invited", ar: "مدعوون", value: s.invited, tone: "blue", icon: Mail },
        { key: "on_app", en: "Parents on the app", ar: "أهل على التطبيق", value: s.on_app, tone: "teal", icon: CheckCircle2 },
      ]
    : [];

  const newEnquiries = (enquiries.data ?? []).filter((e) => e.status === "new");

  return (
    <div className="space-y-6">
      <PageHero
        icon={Link2}
        title={tx("Students & families", "الطلاب والعائلات")}
        subtitle={tx(
          "Link every student to a class and a parent. Parents with an account are linked instantly; new parents get an email invite.",
          "اربط كل طالب بصف وبوليّ أمر. الأهل الذين لديهم حساب يُربطون فورًا، والجدد يصلهم بريد دعوة.",
        )}
        actions={
          data?.can_manage ? (
            <>
              <Button variant="outline" size="sm" onClick={() => setTab("import")}>
                <Upload className="h-4 w-4" /> {tx("Import CSV", "استيراد CSV")}
              </Button>
              <Button size="sm" onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> {tx("Add student", "إضافة طالب")}
              </Button>
            </>
          ) : null
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map((x) => (
            <Stat
              key={x.key}
              label={tx(x.en, x.ar)}
              value={x.value}
              tone={x.tone}
              icon={x.icon}
              active={filter === x.key}
              onClick={() => {
                setFilter(x.key);
                setTab("roster");
              }}
            />
          ))}
        </div>
      </PageHero>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="roster">
            <Users className="me-1.5 h-4 w-4" /> {tx("Roster", "القائمة")}
          </TabsTrigger>
          {data?.can_manage ? (
            <>
              <TabsTrigger value="import">
                <FileSpreadsheet className="me-1.5 h-4 w-4" /> {tx("Import", "استيراد")}
              </TabsTrigger>
              <TabsTrigger value="enquiries">
                <Inbox className="me-1.5 h-4 w-4" /> {tx("Enquiries", "طلبات التسجيل")}
                {newEnquiries.length ? <Chip tone="rose" className="ms-1.5">{newEnquiries.length}</Chip> : null}
              </TabsTrigger>
            </>
          ) : null}
        </TabsList>

        <TabsContent value="roster" className="mt-4 space-y-3">
          <Panel>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Search student, parent, email…", "ابحث عن طالب أو وليّ أمر أو بريد…")} className="ps-8" />
              </div>
              <select className={selectCls} value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
                <option value="">{tx("All classes", "كل الصفوف")}</option>
                <option value="none">{tx("— No class —", "— بدون صف —")}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.student_count})
                  </option>
                ))}
              </select>
              {filter !== "all" ? (
                <Button variant="ghost" size="sm" onClick={() => setFilter("all")}>
                  <X className="h-4 w-4" /> {tx("Clear filter", "إلغاء التصفية")}
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv("students-families.csv", [
                    ["student", "year", "class", "parent_name", "parent_email", "parent_phone", "parent_status"],
                    ...rows.map((r) => [r.full_name, r.year_label, r.class_name, r.guardian_name, r.guardian_email, r.guardian_phone, r.parent_status]),
                  ])
                }
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            </div>

            {selected.size > 0 && data?.can_manage ? (
              <div className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-2.5 shadow-sm backdrop-blur">
                <Chip tone="emerald">{tx(`${selected.size} selected`, `${selected.size} محدد`)}</Chip>
                <select className={selectCls} value={bulkClass} onChange={(e) => setBulkClass(e.target.value)}>
                  <option value="">{tx("Move to class…", "انقل إلى صف…")}</option>
                  <option value="none">{tx("— Remove from class —", "— إزالة من الصف —")}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button size="sm" disabled={!bulkClass || busy} onClick={() => void bulkAssign()}>
                  <Link2 className="h-4 w-4" /> {tx("Assign", "تعيين")}
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void invite([...selected])}>
                  <Send className="h-4 w-4" /> {tx("Invite / link parents", "ادعُ / اربط الأهل")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                  {tx("Clear", "إلغاء")}
                </Button>
              </div>
            ) : null}

            {roster.loading && !data ? (
              <Loading />
            ) : rows.length === 0 ? (
              <Empty
                icon={Users}
                title={tx("No students here", "لا يوجد طلاب هنا")}
                hint={tx("Add a student or import a CSV to get started.", "أضف طالبًا أو استورد ملف CSV للبدء.")}
                action={
                  data?.can_manage ? (
                    <Button size="sm" onClick={() => setAdding(true)}>
                      <Plus className="h-4 w-4" /> {tx("Add student", "إضافة طالب")}
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      {data?.can_manage ? (
                        <th className="w-10 px-3 py-2.5">
                          <Checkbox checked={allChecked} onCheckedChange={toggleAll} aria-label="select all" />
                        </th>
                      ) : null}
                      <th className="px-3 py-2.5 text-start">{tx("Student", "الطالب")}</th>
                      <th className="px-3 py-2.5 text-start">{tx("Class", "الصف")}</th>
                      <th className="px-3 py-2.5 text-start">{tx("Parent", "وليّ الأمر")}</th>
                      <th className="px-3 py-2.5 text-start">{tx("App", "التطبيق")}</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map((r) => {
                      const ps = PARENT_STATUS[r.parent_status];
                      return (
                        <tr key={r.id} className={cn("transition hover:bg-muted/30", selected.has(r.id) && "bg-primary/5")}>
                          {data?.can_manage ? (
                            <td className="px-3 py-2.5">
                              <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} aria-label={r.full_name} />
                            </td>
                          ) : null}
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-xs font-bold text-white">
                                {r.full_name.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium">{r.full_name}</div>
                                <div className="text-xs text-muted-foreground">
                                  {r.year_label || "—"}
                                  {r.siblings.length ? ` · ${tx("siblings", "إخوة")}: ${r.siblings.join(", ")}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            {data?.can_manage ? (
                              <select
                                className={cn(selectCls, "h-8 max-w-[180px]", !r.class_id && "border-amber-300 bg-amber-50 dark:bg-amber-500/10")}
                                value={r.class_id ?? ""}
                                disabled={busy}
                                onChange={(e) => void setClass(r, e.target.value)}
                              >
                                <option value="">{tx("— No class —", "— بدون صف —")}</option>
                                {classes.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              r.class_name || "—"
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {r.guardian_email ? (
                              <div className="min-w-0">
                                <div className="font-medium">{r.parent_user_name || r.guardian_name || "—"}</div>
                                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="h-3 w-3" /> {r.guardian_email}
                                  </span>
                                  {r.guardian_phone ? (
                                    <span className="inline-flex items-center gap-1">
                                      <Phone className="h-3 w-3" /> {r.guardian_phone}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            ) : data?.can_manage ? (
                              <Button size="sm" variant="outline" className="h-7 border-dashed" onClick={() => setEdit(r)}>
                                <UserPlus className="h-3.5 w-3.5" /> {tx("Add parent", "إضافة وليّ أمر")}
                              </Button>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <Chip tone={ps.tone}>{tx(ps.en, ps.ar)}</Chip>
                            {r.invite_code ? <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">{r.invite_code}</div> : null}
                          </td>
                          <td className="px-3 py-2.5 text-end">
                            {data?.can_manage ? (
                              <div className="flex justify-end gap-1">
                                {r.parent_status === "none" || r.parent_status === "invited" ? (
                                  <Button size="sm" variant="ghost" className="h-8" disabled={busy} onClick={() => void invite([r.id])} title={tx("Send invite", "أرسل دعوة")}>
                                    <Send className="h-4 w-4" />
                                  </Button>
                                ) : null}
                                <Button size="sm" variant="ghost" className="h-8" onClick={() => setEdit(r)} title={tx("Edit", "تعديل")}>
                                  <Pencil className="h-4 w-4" />
                                </Button>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Hint>
            {tx(
              "How linking works: the parent email on a student is the link. A parent who signs up or is invited with that email sees all their children, invoices, grades and messages. Brothers and sisters with the same parent email appear together.",
              "كيف يعمل الربط: بريد وليّ الأمر في ملف الطالب هو الرابط. عندما يسجّل وليّ الأمر أو يُدعى بنفس البريد يرى كل أبنائه وفواتيرهم ودرجاتهم ورسائلهم. الإخوة الذين لهم نفس البريد يظهرون معًا.",
            )}
          </Hint>
        </TabsContent>

        <TabsContent value="import" className="mt-4">
          <ImportPanel classes={classes} onDone={() => void roster.reload()} />
        </TabsContent>

        <TabsContent value="enquiries" className="mt-4">
          <Panel title={tx("Enrolment enquiries", "طلبات التسجيل")} icon={Inbox} hint={tx("Turn an enquiry into a student in one step — the parent gets an invite.", "حوّل الطلب إلى طالب بخطوة واحدة — ويصل وليّ الأمر بريد دعوة.")}>
            {enquiries.loading && !enquiries.data ? (
              <Loading />
            ) : !(enquiries.data ?? []).length ? (
              <Empty icon={Inbox} title={tx("No enquiries yet", "لا توجد طلبات بعد")} hint={tx("Enquiries from your public school page appear here.", "تظهر هنا الطلبات القادمة من صفحة مدرستك العامة.")} />
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                {(enquiries.data ?? []).map((e) => (
                  <div key={e.id} className={cn("rounded-xl border p-3", e.status === "new" ? "bg-card" : "bg-muted/30 opacity-80")}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold">{e.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {e.email} · {e.mobile} · {fmtDate(e.created_at, lang)}
                        </div>
                      </div>
                      <Chip tone={e.status === "new" ? "rose" : "emerald"}>{e.status === "new" ? tx("New", "جديد") : tx("Done", "تم")}</Chip>
                    </div>
                    {e.note ? <div className="mt-2 line-clamp-2 text-xs text-muted-foreground">{e.note}</div> : null}
                    {e.status === "new" ? (
                      <Button size="sm" className="mt-3" onClick={() => setEnq(e)}>
                        <UserPlus className="h-4 w-4" /> {tx("Create student", "إنشاء طالب")}
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </TabsContent>
      </Tabs>

      <EditDialog student={edit} classes={classes} onClose={() => setEdit(null)} onSaved={() => void roster.reload()} />
      <AddDialog open={adding} classes={classes} onClose={() => setAdding(false)} onSaved={() => void roster.reload()} />
      <EnquiryDialog
        enquiry={enq}
        classes={classes}
        onClose={() => setEnq(null)}
        onSaved={() => {
          void roster.reload();
          void enquiries.reload();
        }}
      />
    </div>
  );
}

function EditDialog({ student, classes, onClose, onSaved }: { student: Student | null; classes: Klass[]; onClose: () => void; onSaved: () => void }) {
  useLang();
  const [form, setForm] = useState({ guardian_name: "", guardian_email: "", guardian_phone: "", year_label: "", class_id: "" });
  const [busy, setBusy] = useState(false);
  const [lastId, setLastId] = useState<number | null>(null);
  if (student && student.id !== lastId) {
    setLastId(student.id);
    setForm({
      guardian_name: student.guardian_name || "",
      guardian_email: student.guardian_email || "",
      guardian_phone: student.guardian_phone || "",
      year_label: student.year_label || "",
      class_id: student.class_id ? String(student.class_id) : "",
    });
  }
  const save = async (andInvite: boolean) => {
    if (!student) return;
    setBusy(true);
    try {
      await st(`/students/${student.id}/link`, {
        method: "PATCH",
        body: JSON.stringify({ ...form, class_id: form.class_id ? Number(form.class_id) : null }),
      });
      if (andInvite && form.guardian_email) {
        await st("/students/bulk-invite", { method: "POST", body: JSON.stringify({ student_ids: [student.id] }) });
        toast.success(tx("Saved and invite sent", "تم الحفظ وإرسال الدعوة"));
      } else toast.success(tx("Saved", "تم الحفظ"));
      onSaved();
      setLastId(null);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!student} onOpenChange={(o) => (!o ? (setLastId(null), onClose()) : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{student?.full_name}</DialogTitle>
          <DialogDescription>{tx("Class and parent details", "بيانات الصف ووليّ الأمر")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("Class", "الصف")}>
            <select className={cn(selectCls, "w-full")} value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })}>
              <option value="">{tx("— No class —", "— بدون صف —")}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx("Year / grade", "المرحلة")}>
            <Input value={form.year_label} onChange={(e) => setForm({ ...form, year_label: e.target.value })} />
          </Field>
          <Field label={tx("Parent name", "اسم وليّ الأمر")}>
            <Input value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} />
          </Field>
          <Field label={tx("Parent phone", "هاتف وليّ الأمر")}>
            <Input value={form.guardian_phone} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={tx("Parent email (this is the link to the family)", "بريد وليّ الأمر (هو رابط العائلة)")}>
              <Input type="email" value={form.guardian_email} onChange={(e) => setForm({ ...form, guardian_email: e.target.value })} placeholder="parent@example.com" />
            </Field>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void save(false)}>
            {tx("Save", "حفظ")}
          </Button>
          <Button disabled={busy || !form.guardian_email} onClick={() => void save(true)}>
            <Send className="h-4 w-4" /> {tx("Save & invite parent", "حفظ ودعوة وليّ الأمر")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const emptyStudent = { first_name: "", last_name: "", year_label: "", class_name: "", guardian_name: "", guardian_email: "", guardian_phone: "" };

function AddDialog({ open, classes, onClose, onSaved }: { open: boolean; classes: Klass[]; onClose: () => void; onSaved: () => void }) {
  useLang();
  const [form, setForm] = useState(emptyStudent);
  const [invite, setInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const save = async (again: boolean) => {
    if (!form.first_name.trim()) {
      toast.error(tx("Enter the student's first name", "أدخل الاسم الأول للطالب"));
      return;
    }
    setBusy(true);
    try {
      const r = await st<{ created: number; skipped: { reason?: string }[]; errors: { reason: string }[] }>("/students/import", {
        method: "POST",
        body: JSON.stringify({ rows: [form], create_missing_classes: false, send_invites: invite }),
      });
      if (r.created) toast.success(tx("Student added", "تمت إضافة الطالب"));
      else if (r.skipped.some((s) => s.reason === "student_limit"))
        toast.error(tx("Student limit reached for this school's plan. Upgrade the plan to add more students.", "وصلتم للحد الأقصى للطلاب في باقتكم. رقّوا الباقة لإضافة المزيد."));
      else if (r.skipped.length) toast.warning(tx("This student already exists", "هذا الطالب موجود بالفعل"));
      else toast.error(r.errors[0]?.reason || "Error");
      onSaved();
      setForm(again ? { ...emptyStudent, class_name: form.class_name, guardian_name: form.guardian_name, guardian_email: form.guardian_email, guardian_phone: form.guardian_phone, last_name: form.last_name } : emptyStudent);
      if (!again) onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Add student", "إضافة طالب")}</DialogTitle>
          <DialogDescription>{tx("Student, class and parent in one form.", "الطالب والصف ووليّ الأمر في نموذج واحد.")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("First name", "الاسم الأول")}>
            <Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} autoFocus />
          </Field>
          <Field label={tx("Last name", "اسم العائلة")}>
            <Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
          </Field>
          <Field label={tx("Class", "الصف")}>
            <select className={cn(selectCls, "w-full")} value={form.class_name} onChange={(e) => setForm({ ...form, class_name: e.target.value })}>
              <option value="">{tx("— No class —", "— بدون صف —")}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx("Year / grade", "المرحلة")}>
            <Input value={form.year_label} onChange={(e) => setForm({ ...form, year_label: e.target.value })} />
          </Field>
          <Field label={tx("Parent name", "اسم وليّ الأمر")}>
            <Input value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} />
          </Field>
          <Field label={tx("Parent phone", "هاتف وليّ الأمر")}>
            <Input value={form.guardian_phone} onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={tx("Parent email", "بريد وليّ الأمر")}>
              <Input type="email" value={form.guardian_email} onChange={(e) => setForm({ ...form, guardian_email: e.target.value })} placeholder="parent@example.com" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={invite} onCheckedChange={setInvite} /> {tx("Invite the parent to the app by email", "ادعُ وليّ الأمر إلى التطبيق بالبريد")}
          </label>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void save(true)}>
            {tx("Save & add sibling", "حفظ وإضافة أخ")}
          </Button>
          <Button disabled={busy} onClick={() => void save(false)}>
            {tx("Save", "حفظ")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnquiryDialog({ enquiry, classes, onClose, onSaved }: { enquiry: Enquiry | null; classes: Klass[]; onClose: () => void; onSaved: () => void }) {
  useLang();
  const [form, setForm] = useState({ first_name: "", last_name: "", year_label: "", class_id: "" });
  const [invite, setInvite] = useState(true);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!enquiry || !form.first_name.trim()) return;
    setBusy(true);
    try {
      await st(`/enquiries/${enquiry.id}/to-student`, {
        method: "POST",
        body: JSON.stringify({ ...form, class_id: form.class_id ? Number(form.class_id) : null, send_invite: invite }),
      });
      toast.success(tx("Student created from enquiry", "تم إنشاء الطالب من الطلب"));
      setForm({ first_name: "", last_name: "", year_label: "", class_id: "" });
      onSaved();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!enquiry} onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx("Create student from enquiry", "إنشاء طالب من الطلب")}</DialogTitle>
          <DialogDescription>
            {enquiry?.name} · {enquiry?.email} · {enquiry?.mobile}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx("Child first name", "الاسم الأول للطفل")}>
            <Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} autoFocus />
          </Field>
          <Field label={tx("Last name", "اسم العائلة")}>
            <Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
          </Field>
          <Field label={tx("Class", "الصف")}>
            <select className={cn(selectCls, "w-full")} value={form.class_id} onChange={(e) => setForm({ ...form, class_id: e.target.value })}>
              <option value="">{tx("— No class —", "— بدون صف —")}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={tx("Year / grade", "المرحلة")}>
            <Input value={form.year_label} onChange={(e) => setForm({ ...form, year_label: e.target.value })} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={invite} onCheckedChange={setInvite} /> {tx("Email the parent an app invite", "أرسل لوليّ الأمر دعوة للتطبيق")}
          </label>
        </div>
        <DialogFooter>
          <Button disabled={busy || !form.first_name.trim()} onClick={() => void save()}>
            <UserPlus className="h-4 w-4" /> {tx("Create student", "إنشاء طالب")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const COLS: { key: string; en: string; ar: string; alias: string[] }[] = [
  { key: "full_name", en: "Student name", ar: "اسم الطالب", alias: ["full name", "name", "student", "student name", "الاسم", "اسم الطالب", "الطالب"] },
  { key: "first_name", en: "First name", ar: "الاسم الأول", alias: ["first", "first name", "firstname", "given name", "الاسم الأول"] },
  { key: "last_name", en: "Last name", ar: "اسم العائلة", alias: ["last", "last name", "surname", "family name", "lastname", "اسم العائلة", "العائلة"] },
  { key: "year_label", en: "Year", ar: "المرحلة", alias: ["year", "grade", "year group", "level", "المرحلة", "السنة", "الصف الدراسي"] },
  { key: "class_name", en: "Class", ar: "الصف", alias: ["class", "class name", "group", "الصف", "الفصل", "الشعبة"] },
  { key: "guardian_name", en: "Parent name", ar: "اسم وليّ الأمر", alias: ["parent", "parent name", "guardian", "guardian name", "mother", "father", "ولي الأمر", "اسم ولي الأمر", "وليّ الأمر"] },
  { key: "guardian_email", en: "Parent email", ar: "بريد وليّ الأمر", alias: ["email", "parent email", "guardian email", "e-mail", "البريد", "البريد الإلكتروني", "ايميل"] },
  { key: "guardian_phone", en: "Parent phone", ar: "هاتف وليّ الأمر", alias: ["phone", "mobile", "parent phone", "telephone", "tel", "whatsapp", "الهاتف", "الجوال", "رقم الهاتف"] },
  { key: "date_of_birth", en: "Date of birth", ar: "تاريخ الميلاد", alias: ["dob", "date of birth", "birthday", "birth date", "تاريخ الميلاد"] },
];

function ImportPanel({ classes, onDone }: { classes: Klass[]; onDone: () => void }) {
  useLang();
  const [text, setText] = useState("");
  const [createClasses, setCreateClasses] = useState(true);
  const [invite, setInvite] = useState(false);
  const [allowPartial, setAllowPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ created: number; skipped: { row: number; name: string; reason?: string }[]; errors: { row: number; reason: string }[]; classes_created: string[]; invites_sent: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    const grid = parseCsv(text);
    const header: string[] = grid[0] ?? [];
    if (grid.length < 2) return { mapping: [] as (string | null)[], rows: [] as Record<string, string>[], header };
    const mapping = header.map((h) => {
      const k = h.trim().toLowerCase();
      return COLS.find((c) => c.alias.includes(k) || c.key === k)?.key ?? null;
    });
    const rows = grid.slice(1).map((r) => {
      const o: Record<string, string> = {};
      mapping.forEach((m, i) => {
        if (m && r[i]) o[m] = r[i];
      });
      return o;
    });
    return { mapping, rows: rows.filter((r) => r.full_name || r.first_name || r.last_name), header };
  }, [text]);

  const knownClasses = new Set(classes.map((c) => c.name.trim().toLowerCase()));
  const newClasses = [...new Set(parsed.rows.map((r) => (r.class_name || "").trim()).filter((c) => c && !knownClasses.has(c.toLowerCase())))];

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (/\.(csv|tsv|txt|xlsx|xlsm)$/i.test(f.name)) {
      const body = new FormData();
      body.append("file", f);
      void st<{ rows: Record<string, string>[]; count: number; capacity: { used: number; limit: number | null }; would_exceed: boolean }>(
        "/students/import-preview",
        { method: "POST", body, headers: {} },
      )
        .then((preview) => {
          const keys = ["first_name", "last_name", "full_name", "year_label", "class_name", "guardian_name", "guardian_email", "guardian_phone", "date_of_birth"];
          const lines = [keys.join(",")].concat(preview.rows.map((row) => keys.map((k) => row[k] || "").join(",")));
          setText(lines.join("\n"));
          if (preview.would_exceed) {
            toast.error(tx("This file is larger than the remaining student places.", "هذا الملف أكبر من الأماكن المتبقية للطلاب."));
          } else {
            toast.success(tx(`${preview.count} students ready to review`, `${preview.count} طالب جاهزون للمراجعة`));
          }
        })
        .catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result || ""));
    reader.readAsText(f);
  };

  const submit = async () => {
    setBusy(true);
    try {
      const r = await st<NonNullable<typeof result>>("/students/import", {
        method: "POST",
        body: JSON.stringify({ rows: parsed.rows, create_missing_classes: createClasses, send_invites: invite, allow_partial: allowPartial }),
      });
      setResult(r);
      toast.success(tx(`${r.created} students imported`, `تم استيراد ${r.created} طالب`));
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Panel
        className="lg:col-span-2"
        title={tx("1 · Your spreadsheet", "١ · ملفك")}
        icon={FileSpreadsheet}
        hint={tx("CSV file, or copy cells from Excel / Google Sheets and paste.", "ملف CSV، أو انسخ الخلايا من Excel / Google Sheets والصقها.")}
        action={
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              downloadCsv("madrasti-students-template.csv", [
                COLS.filter((c) => c.key !== "full_name").map((c) => c.en),
                ["Amina", "Khan", "Year 4", "Class 4A", "Sara Khan", "sara@example.com", "07700 900123", "2017-03-14"],
                ["Yusuf", "Khan", "Year 2", "Class 2B", "Sara Khan", "sara@example.com", "07700 900123", "2019-09-02"],
              ])
            }
          >
            <Download className="h-4 w-4" /> {tx("Template", "النموذج")}
          </Button>
        }
      >
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onFile(e.dataTransfer.files?.[0]);
          }}
          className="mb-3 flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-sm text-muted-foreground transition hover:border-primary hover:bg-primary/5"
        >
          <Upload className="h-6 w-6" />
          {tx("Drop a CSV or Excel file here or click to choose", "اسحب ملف CSV أو Excel هنا أو اضغط للاختيار")}
        </button>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={tx("…or paste rows here (first row = column names)", "…أو الصق الصفوف هنا (الصف الأول = أسماء الأعمدة)")} className="font-mono text-xs" />
        <div className="mt-3 space-y-2 text-sm">
          <label className="flex items-center gap-2">
            <Switch checked={createClasses} onCheckedChange={setCreateClasses} /> {tx("Create classes that don't exist yet", "أنشئ الصفوف غير الموجودة")}
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={invite} onCheckedChange={setInvite} /> {tx("Email parents an app invite", "أرسل للأهل دعوة للتطبيق")}
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={allowPartial} onCheckedChange={setAllowPartial} /> {tx("Import up to the student limit", "استورد حتى حد الطلاب")}
          </label>
        </div>
      </Panel>

      <Panel
        className="lg:col-span-3"
        title={tx("2 · Check and import", "٢ · راجِع واستورد")}
        icon={CheckCircle2}
        hint={
          parsed.rows.length
            ? tx(`${parsed.rows.length} students found`, `تم العثور على ${parsed.rows.length} طالب`)
            : tx("Columns are matched automatically (English or Arabic headings).", "تتم مطابقة الأعمدة تلقائيًا (عناوين عربية أو إنجليزية).")
        }
        action={
          <Button disabled={!parsed.rows.length || busy} onClick={() => void submit()}>
            <Upload className="h-4 w-4" /> {tx(`Import ${parsed.rows.length || ""}`, `استيراد ${parsed.rows.length || ""}`)}
          </Button>
        }
      >
        {parsed.header.length ? (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {parsed.header.map((h, i) => {
              const m = parsed.mapping[i];
              const col = COLS.find((c) => c.key === m);
              return (
                <Chip key={i} tone={m ? "emerald" : "slate"}>
                  {h || "?"} → {col ? tx(col.en, col.ar) : tx("ignored", "متجاهل")}
                </Chip>
              );
            })}
          </div>
        ) : null}
        {newClasses.length ? (
          <div className="mb-3 text-xs text-muted-foreground">
            {createClasses ? tx("New classes to create:", "صفوف جديدة سيتم إنشاؤها:") : tx("Unknown classes (ignored):", "صفوف غير معروفة (ستُتجاهل):")} {newClasses.join(", ")}
          </div>
        ) : null}
        {parsed.rows.length ? (
          <div className="max-h-[380px] overflow-auto rounded-xl border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-muted text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 text-start">#</th>
                  <th className="px-2 py-2 text-start">{tx("Student", "الطالب")}</th>
                  <th className="px-2 py-2 text-start">{tx("Class", "الصف")}</th>
                  <th className="px-2 py-2 text-start">{tx("Parent", "وليّ الأمر")}</th>
                  <th className="px-2 py-2 text-start">{tx("Email", "البريد")}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {parsed.rows.slice(0, 200).map((r, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                    <td className="px-2 py-1.5 font-medium">{r.full_name || `${r.first_name || ""} ${r.last_name || ""}`}</td>
                    <td className="px-2 py-1.5">{r.class_name || "—"}</td>
                    <td className="px-2 py-1.5">{r.guardian_name || "—"}</td>
                    <td className={cn("px-2 py-1.5", !r.guardian_email && "text-amber-600")}>{r.guardian_email || tx("missing", "ناقص")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={FileSpreadsheet} title={tx("Nothing to preview yet", "لا يوجد ما يُعرض بعد")} hint={tx("Download the template, fill it in, then drop it on the left.", "حمّل النموذج واملأه ثم اسحبه إلى اليسار.")} />
        )}
        {result ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <div className="font-semibold">
              {tx(`${result.created} students imported`, `تم استيراد ${result.created} طالب`)}
              {result.invites_sent ? tx(` · ${result.invites_sent} parent invites`, ` · ${result.invites_sent} دعوات`) : ""}
              {result.classes_created.length ? tx(` · new classes: ${result.classes_created.join(", ")}`, ` · صفوف جديدة: ${result.classes_created.join(", ")}`) : ""}
            </div>
            {result.skipped.some((s) => s.reason === "student_limit") ? (
              <div className="text-xs font-medium text-red-700">
                {tx("Student limit reached for this plan. These rows were not added:", "وصلتم للحد الأقصى للطلاب في الباقة. لم تتم إضافة هذه الصفوف:")}{" "}
                {result.skipped.filter((s) => s.reason === "student_limit").map((s) => s.name).join(", ")}
              </div>
            ) : null}
            {result.skipped.some((s) => s.reason !== "student_limit") ? <div className="text-xs">{tx("Skipped (already exist):", "تم تخطيهم (موجودون):")} {result.skipped.filter((s) => s.reason !== "student_limit").map((s) => s.name).join(", ")}</div> : null}
            {result.errors.length ? <div className="text-xs text-rose-700">{tx("Rows with errors:", "صفوف فيها أخطاء:")} {result.errors.map((e) => `#${e.row} (${e.reason})`).join(", ")}</div> : null}
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
