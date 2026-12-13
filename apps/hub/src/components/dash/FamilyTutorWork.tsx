import { useEffect, useState } from "react";
import { ClipboardList, ExternalLink, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { tt } from "@/lib/tutor-tools-api";

type WorkItem = {
  id: number;
  kind: string;
  kind_label: string;
  title: string;
  instructions: string | null;
  link_url: string | null;
  due_on: string | null;
  status?: string;
  submission_text?: string | null;
  grade?: string | null;
  feedback?: string | null;
  created_at: string | null;
  student_name: string;
  class_title: string;
  tutor_name: string;
};

const KIND_TONE: Record<string, string> = {
  homework: "bg-sky-100 text-sky-800",
  quran: "bg-emerald-100 text-emerald-800",
  test: "bg-amber-100 text-amber-800",
};

function statusLabel(status?: string) {
  switch (status) {
    case "submitted":
      return tx("Submitted", "مُرسل");
    case "returned":
      return tx("Returned", "مُرجع");
    case "acknowledged":
      return tx("Acknowledged", "تم الاستلام");
    default:
      return tx("To do", "للإنجاز");
  }
}

/** Parent and student view of work sent by private (freelance) tutors for paid classes. */
export function FamilyTutorWork() {
  useLang();
  const [items, setItems] = useState<WorkItem[] | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = () =>
    tt<WorkItem[]>("/tutor-assignments/inbox")
      .then(setItems)
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : tx("Could not load", "تعذّر التحميل"));
        setItems([]);
      });

  useEffect(() => {
    void load();
  }, []);

  const submit = async (id: number) => {
    const text = (drafts[id] || "").trim();
    if (text.length < 1) {
      toast.error(tx("Write a short response", "اكتب رداً قصيراً"));
      return;
    }
    setBusyId(id);
    try {
      const updated = await tt<WorkItem>(`/tutor-assignments/${id}/submit`, {
        method: "POST",
        body: JSON.stringify({ submission_text: text }),
      });
      setItems((prev) => (prev || []).map((w) => (w.id === id ? { ...w, ...updated } : w)));
      setDrafts((d) => {
        const next = { ...d };
        delete next[id];
        return next;
      });
      toast.success(tx("Submitted to your tutor", "تم الإرسال للمعلم"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tx("Could not submit", "تعذّر الإرسال"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <ClipboardList className="h-7 w-7" /> {tx("Tutor work", "أعمال المعلم الخاص")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {tx("Homework, Quran work and test lessons from your private tutors.", "الواجبات وأعمال القرآن والدروس التجريبية من معلميك الخاصين.")}
        </p>
      </div>

      {items === null ? <p className="text-sm text-muted-foreground">{tx("Loading…", "جارٍ التحميل…")}</p> : null}

      {items && !items.length ? (
        <div className="rounded-2xl border bg-card p-8 text-center text-muted-foreground">
          {tx("No work yet. It appears here when your tutor sends it.", "لا يوجد عمل بعد. يظهر هنا عندما يرسله المعلم.")}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {(items || []).map((w) => {
          const status = w.status || "assigned";
          const canSubmit = status === "assigned" || status === "submitted";
          return (
            <article key={w.id} className="space-y-2 rounded-2xl border bg-card p-4">
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND_TONE[w.kind] || "bg-muted"}`}>{w.kind_label}</span>
                <span className="text-xs text-muted-foreground">{statusLabel(status)}</span>
              </div>
              {w.due_on ? <p className="text-xs text-muted-foreground">{tx("Due", "موعد التسليم")} {w.due_on}</p> : null}
              <h3 className="font-semibold">{w.title}</h3>
              <p className="text-xs text-muted-foreground">
                {w.student_name} · {w.class_title} · {w.tutor_name}
              </p>
              {w.instructions ? <p className="whitespace-pre-wrap text-sm">{w.instructions}</p> : null}
              {w.link_url ? (
                <Button asChild size="sm" variant="outline">
                  <a href={w.link_url} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" /> {tx("Open link", "فتح الرابط")}
                  </a>
                </Button>
              ) : null}
              {w.submission_text ? (
                <div className="rounded-xl bg-muted/40 px-3 py-2 text-sm">
                  <div className="text-xs font-semibold text-muted-foreground">{tx("Your submission", "إرسالك")}</div>
                  <p className="mt-1 whitespace-pre-wrap">{w.submission_text}</p>
                </div>
              ) : null}
              {(w.grade || w.feedback) && (status === "returned" || status === "acknowledged") ? (
                <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                  {w.grade ? <div className="font-semibold">{tx("Mark", "الدرجة")}: {w.grade}</div> : null}
                  {w.feedback ? <p className="mt-1 whitespace-pre-wrap">{w.feedback}</p> : null}
                </div>
              ) : null}
              {canSubmit && status !== "returned" && status !== "acknowledged" ? (
                <div className="space-y-2 border-t pt-3">
                  <textarea
                    className="min-h-20 w-full rounded-md border bg-background px-3 py-2 text-sm"
                    placeholder={tx("Write your answer or note…", "اكتب إجابتك أو ملاحظتك…")}
                    value={drafts[w.id] ?? (status === "submitted" ? w.submission_text || "" : "")}
                    onChange={(e) => setDrafts((d) => ({ ...d, [w.id]: e.target.value }))}
                  />
                  <Button size="sm" disabled={busyId === w.id} onClick={() => void submit(w.id)}>
                    <Send className="h-3.5 w-3.5" />{" "}
                    {busyId === w.id
                      ? tx("Sending…", "جارٍ…")
                      : status === "submitted"
                        ? tx("Update submission", "تحديث الإرسال")
                        : tx("Submit to tutor", "إرسال للمعلم")}
                  </Button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
