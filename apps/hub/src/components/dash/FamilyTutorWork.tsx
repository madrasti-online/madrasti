import { useEffect, useState } from "react";
import { ClipboardList, ExternalLink } from "lucide-react";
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

/** Parent and student view of work sent by private (freelance) tutors for paid classes. */
export function FamilyTutorWork() {
  useLang();
  const [items, setItems] = useState<WorkItem[] | null>(null);

  useEffect(() => {
    tt<WorkItem[]>("/tutor-assignments/inbox")
      .then(setItems)
      .catch((e) => {
        toast.error(e instanceof Error ? e.message : tx("Could not load", "تعذّر التحميل"));
        setItems([]);
      });
  }, []);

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
        {(items || []).map((w) => (
          <article key={w.id} className="space-y-2 rounded-2xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND_TONE[w.kind] || "bg-muted"}`}>{w.kind_label}</span>
              {w.due_on ? <span className="text-xs text-muted-foreground">{tx("Due", "موعد التسليم")} {w.due_on}</span> : null}
            </div>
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
          </article>
        ))}
      </div>
    </div>
  );
}
