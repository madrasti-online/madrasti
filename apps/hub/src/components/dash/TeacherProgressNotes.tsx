import { useEffect, useState } from "react";
import { ClipboardCheck, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx } from "@/lib/i18n";

type ClassRow = { id: number; name: string };
type StudentRow = { id: number; full_name: string };
type ProgressRow = {
  id: number;
  title: string;
  student_name?: string | null;
  class_name?: string | null;
  published?: boolean;
  created_at?: string | null;
};

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

/** Teacher portal: write and publish short progress notes to learners / parents. */
export function TeacherProgressNotes() {
  const [guideOpen, setGuideOpen] = useState(false);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [recent, setRecent] = useState<ProgressRow[]>([]);
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [publish, setPublish] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadMeta = async () => {
    const [cRes, pRes] = await Promise.all([
      fetch(`${API_BASE}/modules/academic/classes`, { headers: headers() }),
      fetch(`${API_BASE}/modules/learning/progress?limit=20`, { headers: headers() }),
    ]);
    if (cRes.ok) {
      const list = (await cRes.json()) as ClassRow[];
      setClasses(list);
      if (!classId && list[0]) setClassId(String(list[0].id));
    }
    if (pRes.ok) setRecent((await pRes.json()) as ProgressRow[]);
  };

  useEffect(() => {
    void loadMeta().catch((e) => toast.error(e instanceof Error ? e.message : "Load failed"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!classId) {
      setStudents([]);
      return;
    }
    void fetch(`${API_BASE}/modules/academic/classes/${classId}/roster`, { headers: headers() })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Roster failed (${res.status})`);
        const data = (await res.json()) as { students?: StudentRow[] } | StudentRow[];
        const list = Array.isArray(data) ? data : data.students || [];
        setStudents(list);
        setStudentId(list[0] ? String(list[0].id) : "");
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Roster failed"));
  }, [classId]);

  const save = async () => {
    if (!studentId || !title.trim()) {
      toast.error(tx("Pick a student and enter a title", "اختر طالباً واكتب عنواناً"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/modules/learning/progress`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          student_id: Number(studentId),
          class_group_id: classId ? Number(classId) : null,
          title: title.trim(),
          summary: summary.trim() || null,
          published: publish,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Save failed (${res.status})`);
      toast.success(publish ? tx("Published to parent/student", "نُشر لولي الأمر/الطالب") : tx("Saved as draft", "حُفظ كمسودة"));
      setTitle("");
      setSummary("");
      await loadMeta();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tx("Progress notes", "ملاحظات التقدم")}</h1>
          <p className="text-sm text-muted-foreground">
            {tx("Short updates for a pupil — publish to notify parents", "تحديثات قصيرة للطالب — انشرها لإشعار الأهل")}
          </p>
        </div>
        <GuideButton onClick={() => setGuideOpen(true)} />
      </div>

      <div className="grid gap-3 rounded-2xl border bg-card p-5 md:grid-cols-2">
        <label className="text-sm">
          {tx("Class", "الصف")}
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={classId} onChange={(e) => setClassId(e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tx("Student", "الطالب")}
          <select className="mt-1 w-full rounded-md border px-3 py-2" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm md:col-span-2">
          {tx("Title", "العنوان")}
          <input className="mt-1 w-full rounded-md border px-3 py-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tx("e.g. Strong reading this week", "مثال: قراءة قوية هذا الأسبوع")} />
        </label>
        <label className="text-sm md:col-span-2">
          {tx("Note", "الملاحظة")}
          <textarea className="mt-1 min-h-[100px] w-full rounded-md border px-3 py-2" value={summary} onChange={(e) => setSummary(e.target.value)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm md:col-span-2">
          <span>{tx("Publish and notify", "انشر وأشعر")}</span>
          <Switch checked={publish} onCheckedChange={setPublish} />
        </label>
        <div className="md:col-span-2">
          <Button disabled={busy} onClick={() => void save()}>
            <Send className="h-4 w-4" /> {busy ? "…" : tx("Save note", "حفظ الملاحظة")}
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-5">
        <div className="mb-3 flex items-center gap-2 font-semibold">
          <ClipboardCheck className="h-4 w-4" /> {tx("Recent notes", "أحدث الملاحظات")}
        </div>
        <div className="space-y-2">
          {recent.map((r) => (
            <div key={r.id} className="rounded-xl border bg-background px-3 py-2 text-sm">
              <div className="font-medium">{r.title}</div>
              <div className="text-xs text-muted-foreground">
                {[r.student_name, r.class_name, r.published ? tx("Published", "منشور") : tx("Draft", "مسودة")]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
          ))}
          {!recent.length ? <p className="text-sm text-muted-foreground">{tx("No notes yet", "لا ملاحظات بعد")}</p> : null}
        </div>
      </div>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title={tx("Progress notes guide", "دليل ملاحظات التقدم")}>
        <p>{tx("Write a short note for one pupil. Turn on Publish to send an in-app notification to the student and linked parent.", "اكتب ملاحظة قصيرة لطالب واحد. فعّل النشر لإرسال إشعار داخل التطبيق للطالب وولي الأمر المرتبط.")}</p>
      </GuideDrawer>
    </div>
  );
}
