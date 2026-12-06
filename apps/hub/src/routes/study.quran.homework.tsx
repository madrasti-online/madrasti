import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/homework")({
  component: QuranHomeworkListPage,
});

function QuranHomeworkListPage() {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    void quranApi.student
      .mine()
      .then((r) => {
        setRows(r.assignments || []);
        setReadOnly(Boolean(r.read_only));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir="rtl">
      <div>
        <h1 className="text-2xl font-extrabold">واجبات القرآن</h1>
        <p className="text-sm text-muted-foreground">
          {readOnly ? "عرض ولي الأمر (للقراءة فقط)" : "جلسات الحفظ والتسميع"}
        </p>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!rows.length && !error ? (
        <p className="text-sm text-muted-foreground">لا توجد واجبات قرآن منشورة حالياً.</p>
      ) : null}
      <div className="space-y-3">
        {rows.map((a) => {
          const session = a.session as Record<string, unknown> | null;
          const assessment = a.assessment as Record<string, unknown> | null;
          return (
            <div key={String(a.id)} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-semibold">{String(a.title)}</div>
                  <div className="mt-1 text-xs text-muted-foreground" dir="ltr">
                    Surah {String(a.chapter_number)} · ayah {String(a.ayah_from)}–{String(a.ayah_to)} ·{" "}
                    {String(a.class_name || "")}
                  </div>
                  <div className="mt-1 text-xs">
                    {session ? `Session: ${String(session.status)} / ${String(session.current_step)}` : "Not started"}
                    {assessment ? ` · Assessment: ${String(assessment.status)}` : ""}
                  </div>
                </div>
                <Button asChild size="sm">
                  <Link to="/study/quran/homework/$id" params={{ id: String(a.id) }}>
                    فتح
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
