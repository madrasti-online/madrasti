import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import "@/styles/study-player.css";

export const Route = createFileRoute("/study/homework/$id")({
  component: StudentHomeworkPage,
});

function StudentHomeworkPage() {
  const { id } = Route.useParams();
  const [hw, setHw] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void studyApi.school
      .homeworkGet(Number(id))
      .then(setHw)
      .catch(async () => {
        // Fall back to mine list
        try {
          const mine = await studyApi.school.mine();
          const found = mine.find((h) => Number(h.id) === Number(id)) || null;
          if (!found) throw new Error("الواجب غير متاح");
          setHw(found);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      });
  }, [id]);

  if (error) {
    return (
      <div className="kid-player">
        <div className="kid-player-shell">
          <p className="text-destructive">{error}</p>
          <Button asChild variant="outline" className="mt-4">
            <Link to="/study/creation">العودة</Link>
          </Button>
        </div>
      </div>
    );
  }

  const items = ((hw?.items as Record<string, unknown>[]) || []) as Record<string, unknown>[];
  const required = items.filter((i) => i.required !== false);
  const completedRequired = required.filter((i) => done[String(i.key)]).length;

  return (
    <div className="kid-player" dir="rtl">
      <div className="kid-player-shell space-y-4">
        <div className="kid-topbar">
          <div>
            <h1>{String(hw?.title || "…")}</h1>
            <p>{String(hw?.description || hw?.instructions || "")}</p>
          </div>
        </div>
        <div className="kid-page">
          التقدّم المطلوب: {completedRequired}/{required.length}
        </div>
        <ol className="space-y-3">
          {items.map((it) => {
            const key = String(it.key);
            const lessonId = it.lesson_id ? Number(it.lesson_id) : null;
            return (
              <li key={key} className="kid-game">
                <div className="kid-game-head">
                  <div>
                    <div className="kid-eyebrow">{it.required === false ? "اختياري" : "مطلوب"}</div>
                    <h2 style={{ margin: 0 }}>{String(it.title)}</h2>
                  </div>
                  {done[key] ? <span className="kid-feedback correct">مكتمل</span> : null}
                </div>
                <div className="kid-actions">
                  {lessonId ? (
                    <Button asChild>
                      <Link to="/study/lesson/$id" params={{ id: String(lessonId) }}>
                        فتح
                      </Link>
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    onClick={() =>
                      void studyApi.school
                        .itemProgress(Number(id), {
                          item_key: key,
                          status: "completed",
                          score: 1,
                          max_score: 1,
                          result: { source: "student-homework-ui" },
                        })
                        .then(() => {
                          setDone((d) => ({ ...d, [key]: true }));
                          toast.success("تم حفظ تقدّم العنصر");
                        })
                        .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
                    }
                  >
                    تسجيل الإكمال
                  </Button>
                </div>
                {it.depends_on_lesson ? (
                  <p className="text-xs text-muted-foreground mt-2">يعتمد على سياق القصة/الدرس المرتبط.</p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
