import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";

export const Route = createFileRoute("/study/lesson/$id")({
  component: LessonPlayerPage,
});

function LessonPlayerPage() {
  const { id } = Route.useParams();
  const [lesson, setLesson] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const h5pRef = useRef<HTMLDivElement>(null);
  const [h5pPath, setH5pPath] = useState<string | null>(null);

  useEffect(() => {
    void studyApi.lessons
      .get(Number(id))
      .then((data) => {
        setLesson(data);
        const acts = (data.activities as Record<string, unknown>[]) || [];
        const h5p = acts.find((a) => a.engine === "h5p" && a.h5p_package_path);
        if (h5p?.h5p_package_path) setH5pPath(String(h5p.h5p_package_path));
        else if (acts.length === 0) {
          // Demo fallback package for verification when no activity linked yet
          setH5pPath("/h5p-content/sample-true-false");
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  useEffect(() => {
    if (!h5pPath || !h5pRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const mod = await import("h5p-standalone");
        const H5PStandalone = mod.H5P as new (
          el: HTMLElement,
          options: Record<string, unknown>,
        ) => Promise<unknown>;
        if (cancelled || !h5pRef.current) return;
        h5pRef.current.innerHTML = "";
        await new H5PStandalone(h5pRef.current, {
          h5pJsonPath: h5pPath,
          frameJs: "/h5p-standalone/frame.bundle.js",
          frameCss: "/h5p-standalone/styles/h5p.css",
        });
        // Capture xAPI when available
        const w = window as unknown as { H5P?: { externalDispatcher?: { on: (e: string, cb: (ev: { data: unknown }) => void) => void } } };
        w.H5P?.externalDispatcher?.on("xAPI", (event) => {
          void studyApi.attempts
            .save({
              lesson_id: Number(id),
              lesson_version: Number(lesson?.current_version || 1),
              xapi: event.data as Record<string, unknown>,
              result: { source: "h5p-xapi" },
            })
            .then(() => toast.success("تم حفظ نتيجة النشاط"))
            .catch(() => undefined);
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "H5P failed to load");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [h5pPath, id, lesson?.current_version]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center">
        <p className="text-destructive">{error}</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/study/creation">العودة</Link>
        </Button>
      </div>
    );
  }

  const version = (lesson?.version || {}) as Record<string, unknown>;
  const content = (version.content || {}) as { pages?: { id: string; text: string }[] };
  const pages = content.pages || [];

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6" dir="rtl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{String(lesson?.title || "…")}</h1>
          <p className="text-sm text-muted-foreground">
            {String(lesson?.category || "")} · {String(lesson?.age_band || "")}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/study/creation/lessons">المكتبة</Link>
        </Button>
      </div>
      {pages.map((p) => (
        <section key={p.id} className="rounded-2xl border bg-card p-5 leading-8">
          {p.text}
        </section>
      ))}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="mb-3 font-bold">نشاط تفاعلي (H5P)</h2>
        <div ref={h5pRef} id="h5p-container" className="min-h-[240px]" />
        {!h5pPath ? <p className="text-sm text-muted-foreground">لا حزمة H5P مرتبطة بعد.</p> : null}
      </section>
      <Button
        onClick={() =>
          void studyApi.progress
            .save({ lesson_id: Number(id), percent: 100, completed: true, lesson_version: Number(lesson?.current_version || 1) })
            .then(() => toast.success("تم حفظ التقدّم"))
            .catch((e) => toast.error(String(e)))
        }
      >
        إكمال الدرس
      </Button>
    </div>
  );
}
