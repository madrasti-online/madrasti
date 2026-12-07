import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  ChevronLeft,
  ChevronRight,
  Languages,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  X,
  Star,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActivityStep } from "@/components/study/games/ActivityGames";
import { H5pCourseLesson } from "@/components/study/H5pCourseLesson";
import { isVisualTeachingPage, VisualTeachingPage } from "@/components/study/VisualTeachingPage";
import { WordHighlightNarration, type WordTiming } from "@/components/study/WordHighlightNarration";
import { mediaUrl } from "@/lib/api";
import { lessonCoverUrl } from "@/lib/category-covers";
import { studyApi } from "@/lib/study-api";
import { selfStudyApi } from "@/lib/self-study-api";
import { setUiLangOverride, ui, useLang } from "@/lib/i18n";
import "@/styles/study-player.css";
import "@/styles/study-player-fit.css";
import { FitStage } from "@/components/study/FitStage";

export const Route = createFileRoute("/study/lesson/$id")({
  component: LessonPlayerPage,
});

type FlowStep = {
  key: string;
  kind: string;
  title?: string;
  required?: boolean;
  index: number;
  number: number;
  page_id?: string;
  activity_id?: number;
  cover_url?: string;
  image_url?: string;
  page?: Record<string, unknown> & { id?: string; text?: string; title?: string };
  activity?: Record<string, unknown>;
};

/** Exit target for players opened from school / homework / studio — never dump teachers into studio allowlist. */
function resolveLessonExitHref(): string {
  if (typeof window === "undefined") return "/dashboard/ilLibrary";
  const qs = new URLSearchParams(window.location.search);
  const from = (qs.get("from") || "").toLowerCase();
  const hw = qs.get("hw");
  // Same-origin relative return target (e.g. back from a linked practice lesson to the pilot lesson).
  const back = qs.get("return") || "";
  if (back.startsWith("/") && !back.startsWith("//")) return back;
  if (from === "selfstudy") return "/study";
  if (from === "homework") {
    return hw ? `/study/homework/${hw}` : "/study/homework";
  }
  if (from === "self_study") {
    return "/dashboard/arabic";
  }
  if (from === "school" || from === "teacher" || from === "library") {
    return "/dashboard/ilLibrary";
  }
  if (from === "publishing") {
    return (qs.get("queue") || "").toLowerCase() === "review"
      ? "/study/creation/review"
      : "/study/creation/publishing";
  }
  if (from === "studio" || qs.get("preview") === "1") {
    return "/study/creation/lessons";
  }
  const ref = document.referrer || "";
  try {
    if (ref) {
      const u = new URL(ref);
      if (u.origin === window.location.origin) {
        if (u.pathname.startsWith("/dashboard/")) return u.pathname + u.search;
        if (u.pathname.startsWith("/study/homework")) return u.pathname + u.search;
        if (u.pathname === "/study" || u.pathname === "/study/") return "/study";
        if (u.pathname.startsWith("/study/creation")) return "/study/creation/lessons";
      }
    }
  } catch {
    /* ignore */
  }
  // Safe default for school staff / students (studio is allowlist-only)
  return "/dashboard/ilLibrary";
}

const PUBLISH_QUEUE_KEY = "madrasti.publishQueue";

type PublishQueueState = {
  queue: "review" | "approved" | "published";
  ids: number[];
};

function readPublishQueue(): PublishQueueState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(PUBLISH_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublishQueueState;
    if (!parsed?.queue || !Array.isArray(parsed.ids)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function LessonPlayerPage() {
  useLang();
  // Lesson screen is always Arabic (ui()/tx() read this override).
  const rtl = true;
  const [, setArabicForced] = useState(false);
  useEffect(() => {
    setUiLangOverride("ar");
    setArabicForced(true);
    return () => setUiLangOverride(null);
  }, []);
  const { id } = Route.useParams();
  const lessonId = Number(id);
  const exitHref = useMemo(() => resolveLessonExitHref(), []);
  const publishCtx = useMemo(() => {
    if (typeof window === "undefined") return { active: false as const, queue: "" as const };
    const qs = new URLSearchParams(window.location.search);
    const from = (qs.get("from") || "").toLowerCase();
    const queue = (qs.get("queue") || "").toLowerCase();
    const active = from === "publishing" && (queue === "review" || queue === "approved");
    return { active, queue: active ? (queue as "review" | "approved") : ("" as const) };
  }, [lessonId]);
  const [publishBusy, setPublishBusy] = useState(false);
  const ssSessionId = useMemo(() => {
    if (typeof window === "undefined") return null;
    const qs = new URLSearchParams(window.location.search);
    if ((qs.get("from") || "").toLowerCase() !== "self_study") return null;
    const n = Number(qs.get("ss_session"));
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [lessonId]);
  const [ssResult, setSsResult] = useState<{ session_complete: boolean; next_lesson_id: number | null } | null>(null);
  const markSelfStudyDone = useCallback(async () => {
    if (!ssSessionId) return;
    try {
      const r = await selfStudyApi.lessonDone(ssSessionId, lessonId);
      setSsResult({ session_complete: r.session_complete, next_lesson_id: r.next_lesson_id });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }, [ssSessionId, lessonId]);
  const [previewBusy, setPreviewBusy] = useState(false);
  /** Studio preview (?preview=1 or ?from=studio): show lesson status + unpublish. */
  const isStudioPreview = useMemo(() => {
    if (typeof window === "undefined") return false;
    const qs = new URLSearchParams(window.location.search);
    return qs.get("preview") === "1" || (qs.get("from") || "").toLowerCase() === "studio";
  }, [lessonId]);
  const [queueIds, setQueueIds] = useState<number[]>([]);
  const [lesson, setLesson] = useState<Record<string, unknown> | null>(null);
  const [steps, setSteps] = useState<FlowStep[]>([]);
  const [error, setError] = useState("");
  /** Index into playSteps only (activities + results), NOT story pages */
  const [playIndex, setPlayIndex] = useState(0);
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const [scores, setScores] = useState<
    Record<string, { score: number; maxScore: number; passed?: boolean; title?: string }>
  >({});
  const [fullscreen, setFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  /** English caption (translate button): hidden until the learner taps it */
  const [showEnglish, setShowEnglish] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Bumps when user taps «اقرأ القصة من جديد» so narration remounts + autoplays */
  const [readAgainNonce, setReadAgainNonce] = useState(0);
  const shellRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const h5pRef = useRef<HTMLDivElement>(null);
  const h5pLoaded = useRef<string | null>(null);

  const version = Number(lesson?.current_version || 1);
  const content = ((lesson?.version as Record<string, unknown>)?.content || {}) as {
    pages?: { id: string; text: string; title?: string }[];
    images?: { url?: string; prompt?: string }[];
    player_mode?: string;
    library_meta?: Record<string, unknown>;
  };
  const pages = content.pages || [];
  const images = content.images || [];
  const libraryMeta =
    (content.library_meta as Record<string, unknown> | undefined) ||
    (lesson?.library_meta as Record<string, unknown> | undefined) ||
    undefined;
  const cover =
    mediaUrl(String(lesson?.cover_url || images[0]?.url || "")) ||
    lessonCoverUrl({ cover_url: "", category: lesson?.category }) ||
    "";
  const sequential = content.player_mode === "sequential";

  const storySteps = useMemo(
    () => steps.filter((s) => s.kind === "cover" || s.kind === "page"),
    [steps],
  );
  const playSteps = useMemo(
    () =>
      sequential
        ? steps.filter((s) => s.kind === "page" || s.kind === "activity" || s.kind === "results")
        : steps.filter((s) => s.kind === "activity" || s.kind === "results"),
    [steps, sequential],
  );
  const current = playSteps[playIndex] || null;

  const markStoryRead = useCallback((base?: Record<string, boolean>) => {
    const next = { ...(base || {}) };
    for (const s of storySteps) next[s.key] = true;
    return next;
  }, [storySteps]);

  const persist = useCallback(
    async (opts: {
      percent?: number;
      completedFlag?: boolean;
      idx?: number;
      doneMap?: Record<string, boolean>;
    }) => {
      const idx = opts.idx ?? playIndex;
      const doneMap = opts.doneMap ?? completed;
      const activitySteps = playSteps.filter((s) => s.kind === "activity");
      const doneActs = activitySteps.filter((s) => doneMap[s.key]).length;
      const percent =
        opts.percent ??
        (activitySteps.length
          ? Math.round((doneActs / activitySteps.length) * 100)
          : Math.round(((idx + 1) / Math.max(playSteps.length, 1)) * 100));
      setSaving(true);
      try {
        await studyApi.progress.save({
          lesson_id: lessonId,
          lesson_version: version,
          percent: Math.min(100, percent),
          completed: Boolean(opts.completedFlag),
          resume: {
            mode: "story_plus_play",
            play_index: idx,
            step_key: playSteps[idx]?.key,
            completed_keys: doneMap,
            scores,
          },
        });
      } catch {
        /* non-blocking */
      } finally {
        setSaving(false);
      }
    },
    [completed, lessonId, playIndex, playSteps, scores, version],
  );

  useEffect(() => {
    if (!publishCtx.active) {
      setQueueIds([]);
      return;
    }
    const stored = readPublishQueue();
    if (stored && stored.queue === publishCtx.queue && stored.ids.length) {
      setQueueIds(stored.ids);
      return;
    }
    void studyApi.lessons
      .list()
      .then((list) => {
        const ids = list
          .filter((l) => String(l.status || "") === publishCtx.queue)
          .map((l) => Number(l.id))
          .filter(Boolean);
        setQueueIds(ids);
        sessionStorage.setItem(
          PUBLISH_QUEUE_KEY,
          JSON.stringify({ queue: publishCtx.queue, ids } satisfies PublishQueueState),
        );
      })
      .catch(() => setQueueIds([]));
  }, [publishCtx.active, publishCtx.queue, lessonId]);

  const goNextInPublishQueue = useCallback(
    (currentId: number, opts: { removeCurrent: boolean }) => {
      let ids = [...queueIds];
      const curIdx = ids.indexOf(currentId);
      if (opts.removeCurrent) {
        ids = ids.filter((qid) => qid !== currentId);
        sessionStorage.setItem(
          PUBLISH_QUEUE_KEY,
          JSON.stringify({ queue: publishCtx.queue, ids } satisfies PublishQueueState),
        );
        setQueueIds(ids);
      }
      const nextId =
        (curIdx >= 0
          ? ids.find((qid) => {
              const at = queueIds.indexOf(qid);
              return at > curIdx;
            })
          : null) ||
        ids.find((qid) => qid !== currentId) ||
        null;
      if (nextId) {
        window.location.href = `/study/lesson/${nextId}?preview=1&from=publishing&queue=${publishCtx.queue}`;
        return;
      }
      toast.success(
        publishCtx.queue === "review" ? "انتهت قائمة المراجعة" : "انتهت قائمة جاهز للنشر",
      );
      sessionStorage.removeItem(PUBLISH_QUEUE_KEY);
      window.location.href =
        publishCtx.queue === "review" ? "/study/creation/review" : "/study/creation/publishing";
    },
    [queueIds, publishCtx.queue],
  );

  const setLessonApproval = useCallback(
    async (key: "linguistic_approved" | "educational_approved", next: boolean) => {
      const prev = Boolean(lesson?.[key]);
      setLesson((l) => (l ? { ...l, [key]: next } : l));
      try {
        await studyApi.library.setApprovals(lessonId, { [key]: next });
        toast.success(next ? "تم تفعيل الموافقة" : "أُلغيت الموافقة");
      } catch (e) {
        setLesson((l) => (l ? { ...l, [key]: prev } : l));
        toast.error(e instanceof Error ? e.message : String(e));
      }
    },
    [lesson, lessonId],
  );

  const lessonMediaApproved =
    String(
      ((lesson?.library_meta as { review_gates?: { media?: string } } | undefined)?.review_gates?.media) || "",
    ) === "approved";

  const setLessonMediaApproval = useCallback(
    async (next: boolean) => {
      const prev = lessonMediaApproved;
      const withGate = (l: Record<string, unknown> | null, value: boolean) => {
        if (!l) return l;
        const meta = { ...((l.library_meta || {}) as Record<string, unknown>) };
        meta.review_gates = {
          ...((meta.review_gates || {}) as Record<string, unknown>),
          media: value ? "approved" : "pending",
        };
        return { ...l, library_meta: meta };
      };
      setLesson((l) => withGate(l, next));
      try {
        await studyApi.library.setMediaApproval(lessonId, next);
        toast.success(next ? "تم اعتماد الصور" : "أُلغي اعتماد الصور");
      } catch (e) {
        setLesson((l) => withGate(l, prev));
        toast.error(e instanceof Error ? e.message : String(e));
      }
    },
    [lessonId, lessonMediaApproved],
  );

  const approveFromPreview = useCallback(async () => {
    if (!publishCtx.active || publishBusy) return;
    const nextStatus = publishCtx.queue === "review" ? "approved" : "published";
    const okMsg =
      nextStatus === "approved" ? "تم الاعتماد — الانتقال للتالي" : "نُشر الدرس — الانتقال للتالي";
    setPublishBusy(true);
    try {
      await studyApi.lessons.setStatus(lessonId, nextStatus);
      toast.success(okMsg);
      goNextInPublishQueue(lessonId, { removeCurrent: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("صور الصفحات")) {
        toast.error(msg, {
          duration: 10000,
          action: {
            label: "فتح اكتمال الوسائط",
            onClick: () => {
              window.location.href = "/study/creation/media-completion";
            },
          },
        });
      } else {
        toast.error(msg);
      }
      setPublishBusy(false);
    }
  }, [publishCtx.active, publishCtx.queue, publishBusy, lessonId, goNextInPublishQueue]);

  const unpublishFromPreview = useCallback(async () => {
    if (previewBusy) return;
    if (!window.confirm("إلغاء نشر هذا الدرس؟ سيعود إلى «مسودة» في مكتبة الدروس.")) return;
    setPreviewBusy(true);
    try {
      await studyApi.lessons.setStatus(lessonId, "draft");
      setLesson((l) => (l ? { ...l, status: "draft" } : l));
      toast.success("أُلغي النشر — الدرس الآن مسودة");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPreviewBusy(false);
    }
  }, [lessonId, previewBusy]);

  useEffect(() => {
    void studyApi.lessons
      .get(lessonId)
      .then(async (data) => {
        setLesson(data);
        const resolved = ((data.steps as FlowStep[]) || []).filter(Boolean);
        setSteps(resolved);
        const contentJson = ((data.version as Record<string, unknown>)?.content || {}) as {
          player_mode?: string;
        };
        const isSequential = contentJson.player_mode === "sequential";
        const plays = resolved.filter((s) =>
          isSequential
            ? s.kind === "page" || s.kind === "activity" || s.kind === "results"
            : s.kind === "activity" || s.kind === "results",
        );
        const stories = resolved.filter((s) => s.kind === "cover" || s.kind === "page");

        let startIdx = 0;
        let doneMap: Record<string, boolean> = {};
        if (!isSequential) {
          for (const s of stories) doneMap[s.key] = true;
        }

        const qs = new URLSearchParams(window.location.search);
        const freshPreview =
          qs.get("preview") === "1" ||
          qs.get("from") === "studio" ||
          qs.get("from") === "publishing";

        try {
          if (!freshPreview) {
            const prog = await studyApi.progress.mine(lessonId);
            const row = prog.find((p) => Number(p.lesson_id) === lessonId);
            const resume = (row?.resume || {}) as {
              play_index?: number;
              step_index?: number;
              step_key?: string;
              completed_keys?: Record<string, boolean>;
              scores?: Record<string, { score: number; maxScore: number; passed?: boolean; title?: string }>;
              mode?: string;
            };
            if (resume.completed_keys) doneMap = { ...doneMap, ...resume.completed_keys };
            if (resume.scores) setScores(resume.scores);

            if (typeof resume.play_index === "number") {
              startIdx = resume.play_index;
            } else if (typeof resume.step_index === "number") {
              const legacy = resolved[resume.step_index];
              if (legacy) {
                const pi = plays.findIndex((s) => s.key === legacy.key);
                startIdx = pi >= 0 ? pi : 0;
              }
            } else if (resume.step_key) {
              const pi = plays.findIndex((s) => s.key === resume.step_key);
              if (pi >= 0) startIdx = pi;
            }

            const landing = plays[startIdx];
            if (!landing || landing.kind === "results" || row?.completed) {
              const firstOpen = plays.findIndex(
                (s) => (s.kind === "activity" || (isSequential && s.kind === "page")) && !doneMap[s.key],
              );
              startIdx = firstOpen >= 0 ? firstOpen : 0;
            }
          } else {
            // Studio preview: always start on the first page/cover so illustrations are visible
            const firstPage = plays.findIndex((s) => s.kind === "page" || s.kind === "cover");
            startIdx = firstPage >= 0 ? firstPage : 0;
            doneMap = {};
          }
        } catch {
          /* first visit */
        }

        setCompleted(doneMap);
        setPlayIndex(Math.max(0, Math.min(startIdx, Math.max(plays.length - 1, 0))));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [lessonId]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent).detail as {
        lessonId: number;
        activityId: number | null;
        score: number;
        maxScore: number;
        passed?: boolean;
      };
      if (detail.lessonId !== lessonId) return;
      const step = current;
      if (!step || step.kind !== "activity") return;
      if (detail.activityId != null && Number(step.activity_id) !== Number(detail.activityId)) return;
      setCompleted((prev) => {
        const next = markStoryRead({ ...prev, [step.key]: true });
        void persist({ doneMap: next, idx: playIndex });
        return next;
      });
      setScores((prev) => ({
        ...prev,
        [step.key]: {
          score: detail.score,
          maxScore: detail.maxScore,
          passed: detail.passed,
          title: step.title,
        },
      }));
    };
    window.addEventListener("madrasti-activity-complete", handler);
    return () => window.removeEventListener("madrasti-activity-complete", handler);
  }, [current, lessonId, markStoryRead, persist, playIndex]);

  useEffect(() => {
    if (!current || current.kind !== "activity") return;
    const act = current.activity;
    if (!act || act.engine !== "h5p" || !act.h5p_package_path || !h5pRef.current) return;
    const payload = (act.payload || {}) as Record<string, unknown>;
    const hasStoryPayload = Boolean(
      (Array.isArray(payload.questions) && payload.questions.length) ||
        (Array.isArray(payload.pairs) && payload.pairs.length) ||
        (Array.isArray(payload.items) && payload.items.length),
    );
    if (hasStoryPayload) return;
    const path = String(act.h5p_package_path);
    if (h5pLoaded.current === path) return;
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
          h5pJsonPath: path,
          frameJs: "/h5p-standalone/frame.bundle.js",
          frameCss: "/h5p-standalone/styles/h5p.css",
        });
        h5pLoaded.current = path;
        const w = window as unknown as {
          H5P?: { externalDispatcher?: { on: (e: string, cb: (ev: { data: unknown }) => void) => void } };
        };
        w.H5P?.externalDispatcher?.on("xAPI", (event) => {
          void studyApi.attempts
            .save({
              lesson_id: lessonId,
              activity_id: Number(act.id),
              lesson_version: version,
              xapi: event.data as Record<string, unknown>,
              result: { source: "h5p-xapi" },
            })
            .then(() => {
              setCompleted((prev) => ({ ...prev, [current.key]: true }));
              toast.success(ui("تم حفظ نتيجة النشاط التفاعلي", "Activity result saved"));
            })
            .catch(() => undefined);
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : ui("تعذّر تحميل اللعبة التعليمية", "Could not load the activity"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [current, lessonId, version]);

  useEffect(() => {
    if (!current || current.kind !== "activity" || current.activity?.engine !== "h5p") {
      h5pLoaded.current = null;
    }
  }, [current]);

  const canAdvance = () => {
    if (!current) return false;
    if (current.kind === "results") return true;
    if (current.kind === "page" || current.kind === "cover") return true;
    if (current.required === false) return true;
    if (current.kind === "activity") return Boolean(completed[current.key]);
    return true;
  };

  const go = async (dir: -1 | 1) => {
    if (dir === 1 && !canAdvance()) {
      toast.message(
        ui(
          "أجب على السؤال أولاً (صح أو خطأ) ثم يمكنك المتابعة — النتيجة تُحفظ في التقرير",
          "Answer the question first (right or wrong), then you can continue — the result is saved in your report",
        ),
      );
      return;
    }
    const next = playIndex + dir;
    if (next < 0 || next >= playSteps.length) return;
    let nextCompleted = sequential ? { ...completed } : markStoryRead(completed);
    if (dir === 1 && current && (current.kind === "page" || current.kind === "cover")) {
      nextCompleted = { ...nextCompleted, [current.key]: true };
    }
    setCompleted(nextCompleted);
    setPlayIndex(next);
    const arriving = playSteps[next];
    if (arriving?.kind === "results") {
      await persist({ completedFlag: true, percent: 100, idx: next, doneMap: nextCompleted });
      void markSelfStudyDone();
    } else {
      await persist({ idx: next, doneMap: nextCompleted });
    }
  };

  const jumpToStory = () => {
    storyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToStage = () => {
    requestAnimationFrame(() => {
      stageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  /** Re-open the reading/teaching page and replay narration audio. */
  const restartReading = () => {
    const pageIdx = playSteps.findIndex((s) => s.kind === "page");
    if (sequential && pageIdx >= 0) {
      setPlayIndex(pageIdx);
      setReadAgainNonce((n) => n + 1);
      void persist({ idx: pageIdx });
      scrollToStage();
      return;
    }
    // Story-pinned player: scroll to the pinned story strip and remount narration if shown in stage
    setReadAgainNonce((n) => n + 1);
    jumpToStory();
    scrollToStage();
  };

  /** Reset activity progress and start from the first game (or first step). */
  const restartPlay = () => {
    const actIdx = playSteps.findIndex((s) => s.kind === "activity");
    const idx = actIdx >= 0 ? actIdx : 0;
    setPlayIndex(idx);
    void persist({ idx, completedFlag: false, percent: 0, doneMap: markStoryRead({}) });
    setCompleted(markStoryRead({}));
    setScores({});
    scrollToStage();
  };

  const toggleFullscreen = async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setFullscreen(true);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      setFullscreen((v) => !v);
    }
  };

  if (error) {
    return (
      <div className="kid-player">
        <div className="kid-player-shell text-center">
          <p className="text-destructive">{error}</p>
          <Button asChild className="mt-4" variant="outline">
            <a href={exitHref}>{ui("العودة", "Back")}</a>
          </Button>
        </div>
      </div>
    );
  }

  if (!lesson || !steps.length) {
    return (
      <div className="kid-player">
        <div className="kid-player-shell text-center">
          <p>{ui("جاري تحميل الدرس…", "Loading the lesson…")}</p>
        </div>
      </div>
    );
  }

  // Lessons whose body is one H5P Course Presentation package (private pilot): dedicated shell.
  if (content.player_mode === "h5p_course") {
    const h5pAct = ((lesson.activities as Record<string, unknown>[] | undefined) || []).find(
      (a) => a.engine === "h5p" && a.h5p_package_path,
    );
    if (h5pAct) {
      return (
        <H5pCourseLesson
          lessonId={lessonId}
          version={version}
          title={String(lesson.title || "")}
          activity={h5pAct}
          exitHref={exitHref}
        />
      );
    }
  }

  const activityCount = playSteps.filter((s) => s.kind === "activity").length;
  const activityOrdinal =
    current?.kind === "activity"
      ? playSteps.filter((s) => s.kind === "activity").findIndex((s) => s.key === current.key) + 1
      : activityCount;
  const progressPct = playSteps.length
    ? Math.round(((playIndex + 1) / playSteps.length) * 100)
    : 0;
  const scoreEntries = Object.entries(scores);
  const totalScore = scoreEntries.reduce((s, [, v]) => s + (v.score || 0), 0);
  const totalMax = scoreEntries.reduce((s, [, v]) => s + (v.maxScore || 0), 0);

  const storyPageSteps = storySteps.filter((s) => s.kind === "page");
  const stepMetaLabel =
    current?.kind === "results"
      ? ui("النتائج", "Results")
      : current?.kind === "page"
        ? `${ui("شرح", "Explanation")} ${(playSteps.filter((s) => s.kind === "page").findIndex((s) => s.key === current.key) + 1) || 1}`
        : `${ui("لعبة", "Activity")} ${activityOrdinal} ${ui("من", "of")} ${Math.max(activityCount, 1)}`;
  const studentLessonTitle = String(lesson?.title || "…")
    .replace(/\s+[—–-]\s+(اختيار|تمييز|ترتيب|مطابقة|إكمال).*$/u, "")
    .trim();
  const currentStepTitle = (() => {
    if (!current) return "";
    if (current.kind === "page") {
      const pageTitle = String((current.page as { title?: string } | undefined)?.title || "").trim();
      if (pageTitle) return pageTitle;
      const raw = String(current.title || "");
      if (/قصة/u.test(raw)) return ui("الشرح", "Explanation");
      return raw || ui("الشرح", "Explanation");
    }
    return String(current.title || ui("النشاط", "Activity"));
  })();

  /* English caption for the translate button.
     Page:     text_en (or translation.en), explanation_en, definitions[].text_en.
               page.show_translation: "on_request" (button, default) | "always" | "never".
     Question: prompt_en, options_en[], explanation_en (after the question is answered). */
  const englishCaption = (() => {
    if (!current) return null;
    const asText = (v: unknown) => (typeof v === "string" ? v.trim() : "");
    if (current.kind === "page") {
      const page = (current.page || pages.find((p) => p.id === current.page_id) || {}) as Record<string, unknown>;
      const mode = page.show_translation;
      if (mode === "never" || mode === false) return null;
      const main = asText(page.text_en) || asText((page.translation as { en?: unknown } | undefined)?.en);
      const extra = asText(page.explanation_en);
      const defs = Array.isArray(page.definitions)
        ? (page.definitions as Record<string, unknown>[]).map((d) => asText(d?.text_en)).filter(Boolean)
        : [];
      const lines = [main, extra && extra !== main ? extra : "", ...defs].filter(Boolean);
      return lines.length ? { lines, always: mode === "always" } : null;
    }
    if (current.kind === "activity" && current.activity) {
      const payload = (current.activity.payload || {}) as Record<string, unknown>;
      const qs = Array.isArray(payload.questions) ? (payload.questions as Record<string, unknown>[]) : [];
      const answered = Boolean(completed[current.key]);
      const lines: string[] = [];
      for (const q of qs) {
        const prompt = asText(q?.prompt_en);
        if (prompt) lines.push(prompt);
        const opts = Array.isArray(q?.options_en) ? (q.options_en as unknown[]).map(asText).filter(Boolean) : [];
        if (opts.length) lines.push(opts.join(" · "));
        const why = asText(q?.explanation_en);
        if (answered && why) lines.push(why);
      }
      return lines.length ? { lines, always: false } : null;
    }
    return null;
  })();
  const englishOpen = Boolean(englishCaption && (showEnglish || englishCaption.always));

  const publishPos = queueIds.indexOf(lessonId);
  const publishRemaining = Math.max(queueIds.length - (publishPos >= 0 ? publishPos : 0), 0);

  return (
    <div className={`kid-player ${fullscreen ? "kid-fs" : ""} ${sequential ? "kid-fit" : ""}`} dir={rtl ? "rtl" : "ltr"} ref={shellRef}>
      <div className={`kid-player-shell kid-sequential ${sequential ? "kid-sequential-only" : "kid-story-pinned"}`}>
        {publishCtx.active ? (
          <div className="publish-review-bar">
            <div className="publish-review-meta">
              <strong>
                {String(lesson?.status || "") === "published"
                  ? "✅ منشور بالفعل"
                  : publishCtx.queue === "review"
                    ? "قيد المراجعة"
                    : "جاهز للنشر"}
              </strong>
              <span>
                {publishPos >= 0 ? `${publishPos + 1} / ${queueIds.length}` : "—"} · متبقي{" "}
                {publishRemaining}
              </span>
            </div>
            <div className="publish-review-actions">
              <label className="flex items-center gap-1 text-xs font-semibold">
                لغوية
                <Switch
                  checked={Boolean(lesson?.linguistic_approved)}
                  onCheckedChange={(v) => void setLessonApproval("linguistic_approved", v)}
                />
              </label>
              <label className="flex items-center gap-1 text-xs font-semibold">
                تربوية
                <Switch
                  checked={Boolean(lesson?.educational_approved)}
                  onCheckedChange={(v) => void setLessonApproval("educational_approved", v)}
                />
              </label>
              <label className="flex items-center gap-1 text-xs font-semibold">
                الصور
                <Switch
                  checked={lessonMediaApproved}
                  onCheckedChange={(v) => void setLessonMediaApproval(v)}
                />
              </label>
              {String(lesson?.status || "") === "published" ? (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={previewBusy || publishBusy}
                  onClick={() => void unpublishFromPreview()}
                >
                  {previewBusy ? "جاري…" : "عدم النشر"}
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={
                    publishBusy ||
                    (publishCtx.queue === "approved" &&
                      !(Boolean(lesson?.linguistic_approved) && Boolean(lesson?.educational_approved)))
                  }
                  onClick={() => void approveFromPreview()}
                >
                  {publishBusy
                    ? "جاري…"
                    : publishCtx.queue === "review"
                      ? "اعتماد والانتقال للتالي"
                      : "نشر والانتقال للتالي"}
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={publishBusy || queueIds.filter((qid) => qid !== lessonId).length === 0}
                onClick={() => goNextInPublishQueue(lessonId, { removeCurrent: false })}
              >
                تخطّي للتالي
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={publishBusy}
                onClick={() => {
                  sessionStorage.removeItem(PUBLISH_QUEUE_KEY);
                  window.location.href =
                    publishCtx.queue === "review"
                      ? "/study/creation/review"
                      : "/study/creation/publishing";
                }}
              >
                إنهاء والخروج
              </Button>
            </div>
          </div>
        ) : null}
        {isStudioPreview && !publishCtx.active ? (
          <div className="publish-review-bar publish-review-bar--sticky">
            <div className="publish-review-meta">
              <strong>
                {{
                  draft: "مسودة",
                  review: "قيد المراجعة",
                  approved: "معتمد — جاهز للنشر",
                  published: "منشور",
                  archived: "مؤرشف",
                }[String(lesson.status || "")] || String(lesson.status || "—")}
              </strong>
              <span>{String(lesson.external_id || "")}</span>
            </div>
            <div className="publish-review-actions">
              {String(lesson.status || "") === "published" ? (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={previewBusy}
                  onClick={() => void unpublishFromPreview()}
                >
                  {previewBusy ? "جاري…" : "إلغاء النشر"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className="kid-topbar">
          <div>
            <h1>{studentLessonTitle || "…"}</h1>
            <p>
              {String(lesson.category || "")} · {String(lesson.age_band || "")}
              {saving ? ` · ${ui("جاري الحفظ…", "Saving…")}` : ""}
            </p>
          </div>
          <div className="kid-toolbar">
            {!sequential ? (
              <button type="button" className="kid-icon-btn" onClick={jumpToStory} title={ui("العودة للقصة", "Back to the story")}>
                <BookOpen size={18} />
              </button>
            ) : null}
            {englishCaption ? (
              <button
                type="button"
                className={`kid-icon-btn${englishOpen ? " kid-icon-btn--on" : ""}`}
                onClick={() => setShowEnglish((v) => !v)}
                title={ui("الترجمة الإنجليزية", "English translation")}
                aria-pressed={englishOpen}
              >
                <Languages size={18} />
              </button>
            ) : null}
            <button type="button" className="kid-icon-btn" onClick={() => setMuted((m) => !m)} title={ui("الصوت", "Sound")}>
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button type="button" className="kid-icon-btn" onClick={() => void toggleFullscreen()} title={ui("ملء الشاشة", "Full screen")}>
              {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void persist({}).then(() => {
                  toast.success(ui("تم حفظ التقدّم", "Progress saved"));
                  window.location.href = exitHref;
                })
              }
            >
              <X size={16} className="ms-1" />
              {ui("خروج", "Exit")}
            </Button>
          </div>
        </div>

        {/* Sequential: illustration lives inside each page stage — do not hang a duplicate cover outside the lesson box. */}

        {!sequential ? (
          <section className="kid-story-flow" ref={storyRef}>
            {(() => {
              const blocks: { key: string; img?: string; text: string }[] = [];
              for (let i = 0; i < storyPageSteps.length; i++) {
                const s = storyPageSteps[i];
                const page = (s.page || pages.find((p) => p.id === s.page_id) || {}) as Record<
                  string,
                  unknown
                >;
                const raw = String(
                  s.image_url ||
                    page.image_url ||
                    page.image ||
                    images[i]?.url ||
                    images[0]?.url ||
                    cover ||
                    "",
                ).trim();
                const img = mediaUrl(raw) || undefined;
                blocks.push({ key: s.key, img, text: String(page.text || "") });
              }
              return blocks.map((b) => (
                <div key={b.key} className="kid-story-flow-block">
                  {b.img ? (
                    <img
                      className="kid-page-illust"
                      src={b.img}
                      alt=""
                      onError={(e) => {
                        if (cover && e.currentTarget.src !== cover) e.currentTarget.src = cover;
                      }}
                    />
                  ) : null}
                  {b.text ? <p className="kid-page-text">{b.text}</p> : null}
                </div>
              ));
            })()}
          </section>
        ) : null}

        <div className="kid-play-box">
          <div className="kid-step-meter">
            <div className="kid-step-meter-bar" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="kid-step-meta">
            <span>{stepMetaLabel}</span>
            <span>{currentStepTitle}</span>
            <span>
              {playIndex + 1}/{playSteps.length} · {progressPct}%
            </span>
          </div>

          <FitStage
            className="kid-stage"
            enabled={sequential}
            key={`${current?.key || playIndex}-${readAgainNonce}`}
            stageRef={stageRef}
          >
            {current?.kind === "page" ? (
              <section className="kid-stage-page">
                {(() => {
                  const page = (current.page ||
                    pages.find((p) => p.id === current.page_id) ||
                    {}) as Record<string, unknown>;
                  if (isVisualTeachingPage(page)) {
                    // Prefer real page art only. Do NOT fall back to category-cover placeholders —
                    // those often 404 and leave an empty broken box that makes grammar lessons look messy.
                    const vtPageIdx = storyPageSteps.findIndex((s) => s.key === current.key);
                    const rawImg = String(
                      page.image_url ||
                        page.image ||
                        current.image_url ||
                        images[Math.max(vtPageIdx, 0)]?.url ||
                        (vtPageIdx <= 0 ? images[0]?.url || lesson?.cover_url || "" : "") ||
                        "",
                    ).trim();
                    const looksLikePlaceholder =
                      /category-covers\//i.test(rawImg) || rawImg.endsWith("/rhetoric.jpg");
                    const visualImg = rawImg && !looksLikePlaceholder ? rawImg : "";
                    const visual = {
                      ...page,
                      image: visualImg || undefined,
                      image_url: visualImg || undefined,
                      // Student title: drop studio suffixes if still present on the lesson record
                      title: String(page.title || current.title || "")
                        .replace(/\s+[—–-]\s+(اختيار|تمييز|ترتيب|مطابقة|إكمال).*$/u, "")
                        .trim(),
                    };
                    const playQs =
                      typeof window !== "undefined"
                        ? new URLSearchParams(window.location.search)
                        : new URLSearchParams();
                    const revealListeningScript =
                      playQs.get("preview") === "1" ||
                      (playQs.get("from") || "").toLowerCase() === "studio";
                    return (
                      <VisualTeachingPage
                        page={visual}
                        revealListeningScript={revealListeningScript}
                        autoPlayAudio={readAgainNonce > 0}
                      />
                    );
                  }
                  const pageIdx = storyPageSteps.findIndex((s) => s.key === current.key);
                  const img =
                    mediaUrl(
                      String(
                        current.image_url ||
                          page.image_url ||
                          page.image ||
                          images[pageIdx]?.url ||
                          images[0]?.url ||
                          cover ||
                          "",
                      ),
                    ) || undefined;
                  return (
                    <>
                      {img ? (
                        <img
                          className="kid-page-illust"
                          src={img}
                          alt={String(page.image_alt || "")}
                          onError={(e) => {
                            // Last resort: swap to lesson cover instead of a blank "no image" box
                            const el = e.currentTarget;
                            if (cover && el.src !== cover) {
                              el.src = cover;
                              return;
                            }
                            el.style.display = "none";
                          }}
                        />
                      ) : null}
                      <h2 className="kid-page-heading">{current.title || String(page.title || ui("صفحة", "Page"))}</h2>
                      <WordHighlightNarration
                        text={String(page.text || "")}
                        audioUrl={String(page.audio || page.audio_url || "") || undefined}
                        wordTimings={(page.word_timings as WordTiming[] | undefined) || undefined}
                        alignmentStatus={String(page.alignment_status || "") || undefined}
                        className={`whn-display-${String(page.text_display || "paragraph")}`}
                      />
                    </>
                  );
                })()}
              </section>
            ) : null}

            {current?.kind === "activity" && current.activity ? (
              <section className="kid-stage-activity">
                {(() => {
                  const act = current.activity;
                  const payload = (act.payload || {}) as Record<string, unknown>;
                  const hasStoryPayload = Boolean(
                    (Array.isArray(payload.questions) && payload.questions.length) ||
                      (Array.isArray(payload.pairs) && payload.pairs.length) ||
                      (Array.isArray(payload.items) && payload.items.length) ||
                      (Array.isArray(payload.blanks) && payload.blanks.length),
                  );
                  const useH5p =
                    act.engine === "h5p" && Boolean(act.h5p_package_path) && !hasStoryPayload;
                  if (useH5p) {
                    return (
                      <div className="kid-game">
                        <header className="kid-game-head">
                          <h2 style={{ margin: 0 }}>{String(act.title || ui("نشاط تفاعلي", "Interactive activity"))}</h2>
                        </header>
                        <div className="kid-h5p-wrap" dir="rtl">
                          <div ref={h5pRef} className="min-h-[280px]" />
                        </div>
                      </div>
                    );
                  }
                  return (
                    <ActivityStep
                      activity={act}
                      pages={pages}
                      images={images}
                      cover={cover || undefined}
                      lessonId={lessonId}
                      lessonVersion={version}
                      libraryMeta={libraryMeta}
                    />
                  );
                })()}
                {current.required !== false && !completed[current.key] ? (
                  <p className="kid-gate-hint">
                    {ui(
                      "أجب على السؤال لتفعيل التالي — حتى لو كانت الإجابة خطأ تُسجَّل في التقرير ويمكنك المتابعة",
                      "Answer the question to unlock Next — even a wrong answer is recorded in your report and you can continue",
                    )}
                  </p>
                ) : null}
                {!sequential ? (
                  <button type="button" className="kid-back-to-story" onClick={jumpToStory}>
                    <BookOpen size={16} />
                    {ui("راجع القصة", "Review the story")}
                  </button>
                ) : null}
              </section>
            ) : null}

          {englishOpen && englishCaption ? (
            <div className="kid-en-caption" dir="ltr" lang="en">
              {englishCaption.lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ) : null}

          {current?.kind === "results" ? (
            <section className="kid-results" dir={rtl ? "rtl" : "ltr"}>
              <div className="kid-results-hero">
                <Star className="kid-results-star" />
                <h2>{ui("أحسنت! أنهيت الألعاب", "Well done! You finished the activities")}</h2>
                <p>{ui("يمكنك إعادة قراءة القصة أعلاه في أي وقت", "You can re-read the story above at any time")}</p>
              </div>
              {totalMax > 0 ? (
                <div className="kid-result-score">
                  {totalScore}/{totalMax}
                </div>
              ) : null}
              <ul className="kid-results-list">
                {playSteps
                  .filter((s) => s.kind === "activity")
                  .map((s) => {
                    const sc = scores[s.key];
                    const status =
                      !completed[s.key] && !sc
                        ? "—"
                        : sc && sc.maxScore > 0 && sc.score >= sc.maxScore
                          ? ui("صحيح", "Correct")
                          : sc
                            ? ui("خطأ · في التقرير", "Wrong · in your report")
                            : ui("مكتمل", "Done");
                    return (
                    <li key={s.key} className={completed[s.key] ? "done" : ""}>
                      <span>{s.title || s.kind}</span>
                      <span>
                        {status}
                        {sc ? ` · ${sc.score}/${sc.maxScore}` : ""}
                      </span>
                    </li>
                    );
                  })}
              </ul>
              <p className="kid-encourage">{ui("واصل التعلّم — أنت نجم اليوم! ⭐", "Keep learning — you are a star today! ⭐")}</p>
              {ssSessionId ? (
                <div className="kid-results-actions">
                  {ssResult?.next_lesson_id ? (
                    <a
                      className="kid-nav-btn primary"
                      href={`/study/lesson/${ssResult.next_lesson_id}?from=self_study&ss_session=${ssSessionId}`}
                    >
                      {ui("الدرس التالي ←", "Next lesson →")}
                    </a>
                  ) : ssResult?.session_complete ? (
                    <a className="kid-nav-btn primary" href="/dashboard/arabic">
                      {ui("أنهيت جلسة اليوم ✓ العودة إلى خطتي", "Today's session done ✓ Back to my plan")}
                    </a>
                  ) : null}
                </div>
              ) : null}
              <div className="kid-results-actions">
                <button type="button" className="kid-nav-btn primary" onClick={restartReading}>
                  {ui("اقرأ القصة من جديد", "Read the story again")}
                </button>
                <button type="button" className="kid-nav-btn" onClick={restartPlay}>
                  {ui("أعد الألعاب", "Replay the activities")}
                </button>
              </div>
            </section>
          ) : null}

          {!current && !playSteps.length ? (
            <section className="kid-page" dir={rtl ? "rtl" : "ltr"}>
              <p>{ui("لا توجد ألعاب مرتبطة بعد — استمتع بقراءة القصة أعلاه.", "No activities yet — enjoy reading the story above.")}</p>
              {ssSessionId && !ssResult ? (
                <button type="button" className="kid-nav-btn primary" onClick={() => void markSelfStudyDone()}>
                  {ui("أنهيت الدرس ✓", "I finished the lesson ✓")}
                </button>
              ) : null}
              {ssSessionId ? (
                <div className="kid-results-actions">
                  {ssResult?.next_lesson_id ? (
                    <a
                      className="kid-nav-btn primary"
                      href={`/study/lesson/${ssResult.next_lesson_id}?from=self_study&ss_session=${ssSessionId}`}
                    >
                      {ui("الدرس التالي ←", "Next lesson →")}
                    </a>
                  ) : ssResult?.session_complete ? (
                    <a className="kid-nav-btn primary" href="/dashboard/arabic">
                      {ui("أنهيت جلسة اليوم ✓ العودة إلى خطتي", "Today's session done ✓ Back to my plan")}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}
          </FitStage>

          {playSteps.length ? (
            <div className="kid-nav">
              <button type="button" className="kid-nav-btn" disabled={playIndex <= 0} onClick={() => void go(-1)}>
                {rtl ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}
                {ui("السابق", "Previous")}
              </button>
              <button
                type="button"
                className="kid-nav-btn primary"
                disabled={playIndex >= playSteps.length - 1 || !canAdvance()}
                onClick={() => void go(1)}
              >
                {ui("التالي", "Next")}
                {rtl ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
