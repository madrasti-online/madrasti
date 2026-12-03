import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import "@/styles/study-player.css";

export const Route = createFileRoute("/study/homework")({
  component: StudentHomeworkListPage,
});

type HwRow = Record<string, unknown>;

function bucketOf(hw: HwRow, now: number): "new" | "current" | "done" | "late" {
  const items = (hw.items as Record<string, unknown>[]) || [];
  const required = items.filter((i) => i.required !== false);
  const progress = (hw._progress as Record<string, string>) || {};
  const doneRequired =
    required.length > 0 && required.every((i) => progress[String(i.key)] === "completed");
  const due = hw.due_at ? Date.parse(String(hw.due_at)) : null;
  if (doneRequired) return "done";
  if (due != null && due < now) return "late";
  const started = Object.keys(progress).length > 0;
  return started ? "current" : "new";
}

function StudentHomeworkListPage() {
  const [rows, setRows] = useState<HwRow[]>([]);
  const [tab, setTab] = useState<"new" | "current" | "done" | "late" | "results">("new");
  const [error, setError] = useState("");
  const now = Date.now();

  useEffect(() => {
    void studyApi.school
      .mine()
      .then(setRows)
      .catch((e) => {
        setError(e instanceof Error ? e.message : String(e));
        toast.error(e instanceof Error ? e.message : String(e));
      });
  }, []);

  const grouped = useMemo(() => {
    const g: Record<string, HwRow[]> = { new: [], current: [], done: [], late: [], results: [] };
    for (const hw of rows) {
      const b = bucketOf(hw, now);
      g[b].push(hw);
      if (b === "done" || b === "late") g.results.push(hw);
    }
    return g;
  }, [rows, now]);

  const list = grouped[tab] || [];

  return (
    <div className="kid-player" dir="rtl">
      <div className="kid-player-shell space-y-4">
        <div className="kid-topbar">
          <div>
            <h1>واجباتي التفاعلية</h1>
            <p>الواجبات الجديدة والحالية والمكتملة والمتأخرة</p>
          </div>
        </div>
        {error ? <p className="text-destructive">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["new", "الواجبات الجديدة"],
              ["current", "الواجبات الحالية"],
              ["done", "الواجبات المكتملة"],
              ["late", "الواجبات المتأخرة"],
              ["results", "النتائج والملاحظات"],
            ] as const
          ).map(([k, label]) => (
            <Button key={k} variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>
              {label} ({grouped[k]?.length || 0})
            </Button>
          ))}
        </div>
        {!list.length ? (
          <div className="kid-page">لا توجد واجبات في هذا القسم.</div>
        ) : (
          <ul className="space-y-3">
            {list.map((hw) => (
              <li key={String(hw.id)} className="kid-game">
                <div className="kid-game-head">
                  <div>
                    <div className="kid-eyebrow">{hw.read_only ? "عرض فقط" : "واجب"}</div>
                    <h2 style={{ margin: 0 }}>{String(hw.title)}</h2>
                    <p className="text-sm text-muted-foreground mt-1">
                      {hw.due_at ? `التسليم: ${String(hw.due_at).slice(0, 16)}` : "بدون موعد تسليم"}
                      {" · "}
                      {((hw.items as unknown[]) || []).length} عناصر
                    </p>
                  </div>
                  <Button asChild>
                    <Link to="/study/homework/$id" params={{ id: String(hw.id) }}>
                      فتح
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
