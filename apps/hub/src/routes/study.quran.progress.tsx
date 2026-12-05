import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/progress")({
  component: QuranProgressPage,
});

function QuranProgressPage() {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void quranApi.me
      .progress()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const byStatus = (data?.by_status || {}) as Record<string, number>;
  const byChapter = (data?.by_chapter || []) as Array<Record<string, unknown>>;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir="ltr">
      <Button asChild size="sm" variant="outline">
        <Link to="/study/quran">Back</Link>
      </Button>
      <h1 className="text-2xl font-extrabold">Progress</h1>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <p className="text-sm text-muted-foreground">Total cards: {String(data?.total_cards ?? 0)}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(byStatus).map(([k, v]) => (
          <div key={k} className="rounded-lg border px-3 py-2 text-sm">
            <span className="font-medium">{k}</span>: {v}
          </div>
        ))}
      </div>
      <div className="overflow-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <th className="p-3">Surah</th>
              <th className="p-3">Total</th>
              <th className="p-3">Mastered</th>
              <th className="p-3">Learning</th>
            </tr>
          </thead>
          <tbody>
            {byChapter.map((r) => (
              <tr key={String(r.chapter_number)} className="border-b">
                <td className="p-3">{String(r.chapter_number)}</td>
                <td className="p-3">{String(r.total)}</td>
                <td className="p-3">{String(r.mastered)}</td>
                <td className="p-3">{String(r.learning)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
