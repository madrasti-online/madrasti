import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";

export const Route = createFileRoute("/study/h5p-demo")({
  component: H5pDemoPage,
});

const SAMPLES = [
  { id: "true-false", path: "/h5p-content/sample-true-false", label: "صح / خطأ" },
  { id: "blanks", path: "/h5p-content/sample-blanks", label: "تعبئة فراغات" },
  { id: "drag-text", path: "/h5p-content/sample-drag-text", label: "سحب وإفلات كلمات" },
  { id: "matching", path: "/h5p-content/sample-matching", label: "مطابقة" },
] as const;

function H5pDemoPage() {
  const [allowed, setAllowed] = useState(false);
  const [error, setError] = useState("");
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [active, setActive] = useState<(typeof SAMPLES)[number]>(SAMPLES[0]);
  const [events, setEvents] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void studyApi
      .status()
      .then(() => studyApi.h5p.demoLesson())
      .then((demo) => {
        setLessonId(demo.id);
        setAllowed(true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    if (!allowed || !hostRef.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const mod = await import("h5p-standalone");
        const H5PStandalone = mod.H5P as new (
          el: HTMLElement,
          options: Record<string, unknown>,
        ) => Promise<unknown>;
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = "";
        await new H5PStandalone(hostRef.current, {
          h5pJsonPath: active.path,
          frameJs: "/h5p-standalone/frame.bundle.js",
          frameCss: "/h5p-standalone/styles/h5p.css",
        });
        const w = window as unknown as {
          H5P?: { externalDispatcher?: { on: (e: string, cb: (ev: { data: unknown }) => void) => void } };
        };
        w.H5P?.externalDispatcher?.on("xAPI", (event) => {
          const line = JSON.stringify(event.data).slice(0, 280);
          setEvents((prev) => [`${new Date().toLocaleTimeString()} ${line}`, ...prev].slice(0, 12));
          if (!lessonId) return;
          void studyApi.attempts
            .save({
              lesson_id: lessonId,
              lesson_version: 1,
              xapi: event.data as Record<string, unknown>,
              result: { source: "h5p-demo", sample: active.id },
            })
            .then((res) => {
              setSavedIds((prev) => [res.id, ...prev].slice(0, 12));
              toast.success(`Saved attempt #${res.id}`);
            })
            .catch((err) => toast.error(String(err)));
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذّر تحميل اللعبة");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, active, lessonId]);

  if (error) {
    return (
      <div className="mx-auto max-w-lg p-8 text-center" dir="rtl">
        <p className="text-destructive">{error}</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/dashboard">العودة</Link>
        </Button>
      </div>
    );
  }

  if (!allowed) return <div className="p-8 text-center">…</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">مختبر الألعاب</h1>
        <Button asChild variant="outline">
          <Link to="/study/creation">الاستوديو</Link>
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {SAMPLES.map((s) => (
          <Button key={s.id} variant={active.id === s.id ? "default" : "outline"} onClick={() => setActive(s)}>
            {s.label}
          </Button>
        ))}
      </div>
      <div ref={hostRef} className="min-h-[320px] rounded-2xl border bg-card p-3" />
      <p className="text-sm text-muted-foreground">demo lesson_id={lessonId ?? "…"}</p>
      <section className="rounded-2xl border p-3 text-xs" dir="ltr">
        <div className="mb-2 font-semibold">xAPI events / saved attempt ids: {savedIds.join(", ") || "—"}</div>
        {events.length === 0 ? <p className="text-muted-foreground">Play an activity to capture results.</p> : null}
        <ul className="space-y-1">
          {events.map((e) => (
            <li key={e} className="break-all">
              {e}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
