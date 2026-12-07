import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Maximize2, Minimize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { studyApi } from "@/lib/study-api";
import "@/styles/h5p-course.css";

/**
 * Plays a lesson whose body is ONE real H5P Course Presentation package.
 * No custom teaching engine: H5P renders every slide; this wrapper only
 *  - loads the package (h5p-standalone) with the package's own stylesheet,
 *  - turns H5P xAPI statements into the existing progress / attempt records,
 *  - wires the closing «ابْدَأِ التَّدْرِيبَ» button to the existing library lesson (no duplication).
 */

type H5pActivity = {
  id?: number | string;
  title?: string;
  h5p_package_path?: string | null;
  payload?: Record<string, unknown>;
};

type Props = {
  lessonId: number;
  version: number;
  title: string;
  activity: H5pActivity;
  exitHref: string;
  /** Rendered inside the student portal content area (not a full page). */
  embedded?: boolean;
  /** Embedded: close the lesson in place instead of navigating to `exitHref`. */
  onExit?: () => void;
  /** Where the linked practice lesson returns to (defaults to this lesson's own page). */
  practiceReturnHref?: string;
};

type Xapi = {
  statement?: {
    verb?: { id?: string };
    object?: { definition?: { extensions?: Record<string, unknown>; name?: Record<string, string> } };
    context?: { extensions?: Record<string, unknown> };
    result?: { score?: { raw?: number; max?: number }; success?: boolean; completion?: boolean };
  };
};

type CourseResume = {
  mode: "h5p_course";
  slide: number;
  visited: number[];
  answered?: { correct: boolean; score: number; max: number; at: string } | null | undefined;
  practice_opened?: boolean | undefined;
};

const ENDING_POINT = "http://id.tincanapi.com/extension/ending-point";

type H5pInstance = { jumpToSlide?: (i: number) => void };
type H5pFrameWindow = Window & { H5P?: { instances?: H5pInstance[] } };

function dirOf(path: string): string {
  return path.replace(/\/+$/, "");
}

export function H5pCourseLesson({
  lessonId,
  version,
  title,
  activity,
  exitHref,
  embedded = false,
  onExit,
  practiceReturnHref,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [saved, setSaved] = useState<"" | "saving" | "saved">("");

  const payload = (activity.payload || {}) as {
    slide_count?: number;
    custom_css?: string;
    practice?: { lesson_id?: number; lesson_ids?: number[]; external_id?: string };
  };
  const slideCount = Math.max(1, Number(payload.slide_count || 6));
  const practice = payload.practice || {};
  const packagePath = dirOf(String(activity.h5p_package_path || ""));
  const customCss = String(payload.custom_css || "").trim();

  const state = useRef<{
    visited: Set<number>;
    slide: number;
    answered: CourseResume["answered"];
    practiceOpened: boolean;
    completed: boolean;
  }>({ visited: new Set([1]), slide: 1, answered: null, practiceOpened: false, completed: false });

  const persist = useCallback(
    async (opts?: { forceComplete?: boolean }) => {
      const s = state.current;
      const visitedCount = s.visited.size;
      const answeredOk = Boolean(s.answered?.correct);
      const done = Boolean(opts?.forceComplete) || (visitedCount >= slideCount && answeredOk);
      // Reading all slides = up to 90 %; the sample question answered correctly = 100 %.
      const percent = done
        ? 100
        : Math.min(95, Math.round((visitedCount / slideCount) * 90 + (answeredOk ? 10 : 0)));
      s.completed = done;
      setSaved("saving");
      try {
        await studyApi.progress.save({
          lesson_id: lessonId,
          lesson_version: version,
          percent,
          completed: done,
          resume: {
            mode: "h5p_course",
            slide: s.slide,
            visited: Array.from(s.visited).sort((a, b) => a - b),
            answered: s.answered,
            practice_opened: s.practiceOpened,
          } satisfies CourseResume,
        });
        setSaved("saved");
      } catch {
        setSaved("");
      }
    },
    [lessonId, slideCount, version],
  );

  const openPractice = useCallback(async () => {
    const target = Number(practice.lesson_id || practice.lesson_ids?.[0] || 0);
    if (!target) {
      toast.error("لم يتم ربط التدريب بعد");
      return;
    }
    state.current.practiceOpened = true;
    await persist();
    const back = encodeURIComponent(practiceReturnHref || `/study/lesson/${lessonId}?from=selfstudy`);
    window.location.href = `/study/lesson/${target}?from=selfstudy&return=${back}`;
  }, [lessonId, persist, practice.lesson_id, practice.lesson_ids, practiceReturnHref]);

  useEffect(() => {
    if (!hostRef.current || !packagePath) return;
    let cancelled = false;
    let off: (() => void) | undefined;
    const host = hostRef.current;

    void (async () => {
      try {
        // resume
        let resume: Partial<CourseResume> | null = null;
        try {
          const rows = (await studyApi.progress.mine(lessonId)) as Array<Record<string, unknown>>;
          const row = rows.find((p) => Number(p["lesson_id"]) === lessonId);
          const r = (row?.["resume"] || null) as Partial<CourseResume> | null;
          if (r && r.mode === "h5p_course") resume = r;
        } catch {
          /* first visit */
        }
        if (resume) {
          state.current.visited = new Set([1, ...(resume.visited || [])]);
          state.current.answered = resume.answered || null;
          state.current.practiceOpened = Boolean(resume.practice_opened);
          state.current.slide = Math.max(1, Number(resume.slide || 1));
        }

        const mod = await import("h5p-standalone");
        const H5PStandalone = mod.H5P as new (
          el: HTMLElement,
          options: Record<string, unknown>,
        ) => Promise<unknown>;
        if (cancelled) return;
        host.innerHTML = "";
        await new H5PStandalone(host, {
          h5pJsonPath: packagePath,
          frameJs: "/h5p-standalone/frame.bundle.js",
          frameCss: "/h5p-standalone/styles/h5p.css",
          ...(customCss ? { customCss: [customCss] } : {}),
        });
        if (cancelled) return;

        const w = window as unknown as {
          H5P?: {
            externalDispatcher?: {
              on: (e: string, cb: (ev: { data: unknown }) => void) => void;
              off?: (e: string, cb: (ev: { data: unknown }) => void) => void;
            };
          };
        };
        const onXapi = (ev: { data: unknown }) => {
          const st = (ev.data as Xapi | undefined)?.statement;
          if (!st) return;
          const verb = String(st.verb?.id || "").split("/").pop();
          const ext = st.object?.definition?.extensions || {};
          if (verb === "progressed") {
            const n = Number(ext[ENDING_POINT]);
            if (Number.isFinite(n) && n >= 1) {
              state.current.slide = n;
              state.current.visited.add(n);
              void persist();
            }
            return;
          }
          if (verb === "answered") {
            const score = Number(st.result?.score?.raw ?? 0);
            const max = Number(st.result?.score?.max ?? 1);
            const ok = Boolean(st.result?.success) || (max > 0 && score >= max);
            state.current.answered = { correct: ok, score, max, at: new Date().toISOString() };
            const slideN = Number(st.context?.extensions?.[ENDING_POINT] || state.current.slide);
            state.current.slide = slideN;
            state.current.visited.add(slideN);
            void studyApi.attempts
              .save({
                lesson_id: lessonId,
                activity_id: activity.id != null ? Number(activity.id) : null,
                lesson_version: version,
                score,
                max_score: max,
                passed: ok,
                xapi: ev.data as Record<string, unknown>,
                result: { source: "h5p-xapi", kind: "course_presentation_question", slide: slideN },
              })
              .catch(() => undefined);
            void persist();
          }
        };
        w.H5P?.externalDispatcher?.on("xAPI", onXapi);
        off = () => w.H5P?.externalDispatcher?.off?.("xAPI", onXapi);

        // the closing button lives inside the H5P iframe: delegate its click to the host
        const frame = host.querySelector("iframe");
        const doc = frame?.contentDocument;
        const onClick = (e: Event) => {
          const el = (e.target as Element | null)?.closest?.("[data-pilot-action]");
          if (el?.getAttribute("data-pilot-action") === "start-practice") {
            e.preventDefault();
            void openPractice();
          }
        };
        doc?.addEventListener("click", onClick);
        // RTL keyboard: ← goes forward, → goes back (H5P's default is LTR)
        const onKey = (e: KeyboardEvent) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          const t = e.target as HTMLElement | null;
          if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          const sel = e.key === "ArrowLeft" ? ".h5p-footer-next-slide" : ".h5p-footer-previous-slide";
          (doc?.querySelector(sel) as HTMLElement | null)?.click();
        };
        doc?.addEventListener("keydown", onKey, true);
        const prevOff = off;
        off = () => {
          prevOff?.();
          doc?.removeEventListener("click", onClick);
          doc?.removeEventListener("keydown", onKey, true);
        };

        // resume at the last slide
        if (state.current.slide > 1) {
          // H5P registers its instance a moment after the iframe is created: poll briefly.
          for (let i = 0; i < 40 && !cancelled; i += 1) {
            const inst = (frame?.contentWindow as H5pFrameWindow | null)?.H5P?.instances?.[0];
            if (inst?.jumpToSlide) {
              inst.jumpToSlide(state.current.slide - 1);
              break;
            }
            await new Promise((r) => setTimeout(r, 100));
          }
        }
        setReady(true);
        void persist();
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : "تعذّر تحميل الدرس التفاعلي");
      }
    })();

    return () => {
      cancelled = true;
      off?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packagePath, customCss, lessonId]);

  const toggleFullscreen = useCallback(async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setFullscreen(true);
        // phones: the 16:9 slides read best in landscape (ignored where the browser refuses)
        const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        void so?.lock?.("landscape")?.catch(() => undefined);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      setFullscreen((v) => !v);
    }
  }, []);

  const savedLabel = useMemo(
    () => (saved === "saving" ? "جاري الحفظ…" : saved === "saved" ? "تم حفظ تقدّمك" : ""),
    [saved],
  );

  return (
    <div className={`h5pc ${embedded ? "h5pc-embedded" : ""} ${fullscreen ? "h5pc-fs" : ""}`} dir="rtl" ref={shellRef} data-testid="h5p-course-lesson">
      <div className="h5pc-top">
        <h1 className="h5pc-title">{title}</h1>
        <div className="h5pc-tools">
          <span className="h5pc-saved" aria-live="polite">
            {savedLabel}
          </span>
          <button type="button" className="h5pc-icon" onClick={() => void toggleFullscreen()} title="ملء الشاشة">
            {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void persist().then(() => {
                if (onExit) onExit();
                else window.location.href = exitHref;
              });
            }}
          >
            <X size={16} className="ms-1" />
            خروج
          </Button>
        </div>
      </div>
      <p className="h5pc-rotate" role="note">
        لِتَجْرِبَةٍ أَفْضَلَ، أَدِرِ الْجِهَازَ أُفُقِيًّا.
      </p>
      <div className="h5pc-stage">
        {loadError ? <p className="h5pc-error">{loadError}</p> : null}
        {!ready && !loadError ? <p className="h5pc-loading">جاري تحميل الدرس…</p> : null}
        <div ref={hostRef} className="h5pc-host" />
      </div>
    </div>
  );
}
