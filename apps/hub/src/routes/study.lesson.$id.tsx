import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { toast } from "sonner";
import { isStudioLesson, StudioLessonPreview } from "@/components/study/StudioLessonPreview";
import { studioQueueExit } from "@/lib/studio-review";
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
import { PreviewPageImageEditor } from "@/components/study/PreviewPageImageEditor";
import { WordHighlightNarration, type WordTiming } from "@/components/study/WordHighlightNarration";
import { mediaUrl } from "@/lib/api";
import { lessonCoverUrl } from "@/lib/category-covers";
import { studyApi } from "@/lib/study-api";
import { selfStudyApi } from "@/lib/self-study-api";
import { setUiLangOverride, ui, useLang } from "@/lib/i18n";
import { matchPageTheme } from "@/lib/lessonThemeMatch";
import { resolveWordLookup } from "@/lib/wordLookup";
import "@/styles/study-player.css";
import "@/styles/study-player-fit.css";
import { FitStage } from "@/components/study/FitStage";

export const Route = createFileRoute("/study/lesson/$id")({
  component: LessonPage,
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

/** Best-effort max score for an activity when no attempt was recorded yet. */
function estimateActivityMaxScore(step: FlowStep): number {
  const act = (step.activity || {}) as Record<string, unknown>;
  const type = String(act.activity_type || "");
  // Practice-only types never contribute to quiz totals.
  if (type === "flashcard" || type === "tracing" || type === "hotspot" || type === "pending_media") return 0;
  const payload = (act.payload || {}) as Record<string, unknown>;
  const questions = Array.isArray(payload.questions) ? payload.questions.length : 0;
  const pairs = Array.isArray(payload.pairs) ? payload.pairs.length : 0;
  const items = Array.isArray(payload.items) ? payload.items.length : 0;
  const cards = Array.isArray(payload.cards) ? payload.cards.length : 0;
  const zones = Array.isArray(payload.zones) ? payload.zones.length : 0;
  if (questions > 0) return questions;
  if (pairs > 0) return pairs;
  if (items > 0) return items;
  if (type === "memory" && cards > 0) return Math.floor(cards / 2);
  if (type === "flashcard") return 0;
  if (zones > 0) return zones;
  if (type === "letter_order" || type === "read_record") return 1;
  // Avoid the DB default max_score=100 when we have no real question count.
  const fromField = Number(act.max_score);
  if (Number.isFinite(fromField) && fromField > 0 && fromField < 100) return fromField;
  return 0;
}

/** Exit target for players opened from school / homework / studio — never dump teachers into studio allowlist. */
function resolveLessonExitHref(): string {
  if (typeof window === "undefined") return "/dashboard/ilLibrary";
  const qs = new URLSearchParams(window.location.search);
  const queueExit = studioQueueExit(qs);
  if (queueExit) return queueExit;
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

function LessonPage() {
  const { id } = Route.useParams();
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const qs = new URLSearchParams(search);
  const player = <LessonPlayerPage key={id} />;
  return isStudioLesson(qs)
    ? <StudioLessonPreview key={`${id}:${search}`} id={Number(id)} search={qs}>{player}</StudioLessonPreview>
    : player;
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

  const applyLessonPayload = useCallback((data: Record<string, unknown>) => {
    setLesson(data);
    const resolved = ((data.steps as FlowStep[]) || []).filter(Boolean);
    setSteps(resolved);
  }, []);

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
      const acts = playSteps.filter((s) => s.kind === "activity");
      const scoredMax = acts.reduce((n, s) => {
        const sc = scores[s.key];
        const max = sc != null ? Number(sc.maxScore) || 0 : estimateActivityMaxScore(s);
        return n + Math.max(0, max);
      }, 0);
      const scoredGot = acts.reduce((n, s) => {
        const sc = scores[s.key];
        if (sc == null) return n;
        const max = Number(sc.maxScore) || 0;
        return n + (max > 0 ? Number(sc.score) || 0 : 0);
      }, 0);
      const honestPercent =
        scoredMax > 0 ? Math.round((scoredGot / scoredMax) * 100) : acts.every((s) => nextCompleted[s.key]) ? 100 : 0;
      await persist({ completedFlag: true, percent: honestPercent, idx: next, doneMap: nextCompleted });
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

  // Must stay above early returns — mute sync is a hook and cannot run only after load.
  useEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    root.querySelectorAll("audio").forEach((el) => {
      el.muted = muted;
    });
  }, [muted, playIndex, readAgainNonce]);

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
  // Score every activity step: unanswered / never attempted count as 0 against their max.
  // Do not sum only recorded scores (that inflated ratios like 4/4 when others were skipped).
  const activityStepsForScore = playSteps.filter((s) => s.kind === "activity");
  const scoredActivities = activityStepsForScore.map((s) => {
    const sc = scores[s.key];
    // If an attempt exists, trust its maxScore (including 0 for practice). Otherwise estimate.
    const expectedMax = Math.max(
      0,
      sc != null ? Number(sc.maxScore) || 0 : estimateActivityMaxScore(s),
    );
    const answered = sc != null;
    const score = sc != null ? Number(sc.score) || 0 : 0;
    return {
      key: s.key,
      title: s.title || s.kind,
      score,
      maxScore: expectedMax,
      answered,
      completed: Boolean(completed[s.key]),
      practisedOnly: sc != null && expectedMax === 0,
    };
  });
  const totalScore = scoredActivities.reduce((n, a) => n + (a.maxScore > 0 ? a.score : 0), 0);
  const totalMax = scoredActivities.reduce((n, a) => n + a.maxScore, 0);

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

  const contentTools = (
    <div className="lt-content-tools" role="toolbar" aria-label={ui("أدوات الدرس", "Lesson tools")}>
      {englishCaption && englishCaption.always !== true ? (
        <button
          type="button"
          className={`lt-tool-btn lt-translation-toggle${englishOpen ? " is-on" : ""}`}
          onClick={() => setShowEnglish((v) => !v)}
          aria-pressed={englishOpen}
        >
          <Languages size={16} />
          <span>{ui("الترجمة", "Translation")}</span>
        </button>
      ) : null}
      <button
        type="button"
        className="lt-tool-btn"
        onClick={() => setMuted((m) => !m)}
        title={ui("الصوت", "Sound")}
        aria-pressed={!muted}
      >
        {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        <span>{muted ? ui("صامت", "Muted") : ui("الصوت", "Sound")}</span>
      </button>
    </div>
  );

  /** Compact icon tools for the bottom مشغّل سفلي dock. */
  const dockExtras = (
    <>
      {englishCaption && englishCaption.always !== true ? (
        <button
          type="button"
          className={`lt-dock-ico lt-translation-toggle${englishOpen ? " on" : ""}`}
          onClick={() => setShowEnglish((v) => !v)}
          aria-pressed={englishOpen}
          aria-label={ui("الترجمة", "Translation")}
          title={ui("الترجمة", "Translation")}
        >
          <Languages size={15} />
        </button>
      ) : null}
      <button
        type="button"
        className="lt-dock-ico"
        onClick={() => setMuted((m) => !m)}
        aria-pressed={!muted}
        aria-label={muted ? ui("صامت", "Muted") : ui("الصوت", "Sound")}
        title={ui("الصوت", "Sound")}
      >
        {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
      </button>
    </>
  );

  return (
    <div
      className={`kid-player lt-headerless ${fullscreen ? "kid-fs" : ""}`}
      dir={rtl ? "rtl" : "ltr"}
      ref={shellRef}
    >
      <div className={`kid-player-shell kid-sequential ${sequential ? "kid-sequential-only" : "kid-story-pinned"}`}>
        <h1 className="sr-only">{studentLessonTitle || ui("درس", "Lesson")}</h1>

        {/* Sequential: illustration lives inside each page stage — do not hang a duplicate cover outside the lesson box. */}

        {!sequential ? (
          <section className="kid-story-flow lt-storybook-pinned" ref={storyRef}>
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
                <div key={b.key} className="kid-story-flow-block lt-storybook">
                  {b.img ? (
                    <div className="lt-story-art">
                      <img
                        className="kid-page-illust lt-story-illust"
                        src={b.img}
                        alt=""
                        onError={(e) => {
                          if (cover && e.currentTarget.src !== cover) e.currentTarget.src = cover;
                        }}
                      />
                    </div>
                  ) : null}
                  {b.text ? <p className="kid-page-text lt-story-text">{b.text}</p> : null}
                </div>
              ));
            })()}
          </section>
        ) : null}

        <div className="kid-play-box lt-play-box">
          {/* Theme layouts must not use FitStage shrink-to-fit — it made art/fonts look tiny. */}
          <FitStage
            className="kid-stage"
            enabled={false}
            key={`${current?.key || playIndex}-${readAgainNonce}`}
            stageRef={stageRef}
          >
            {current?.kind === "page" || current?.kind === "cover" ? (
              <section className="kid-stage-page">
                {(() => {
                  const page = (current.page ||
                    pages.find((p) => p.id === current.page_id) ||
                    {}) as Record<string, unknown>;
                  const pageTheme = matchPageTheme(page);
                  const playQs =
                    typeof window !== "undefined"
                      ? new URLSearchParams(window.location.search)
                      : new URLSearchParams();
                  const revealListeningScript =
                    playQs.get("preview") === "1" ||
                    (playQs.get("from") || "").toLowerCase() === "studio";
                  const editingCover = current.kind === "cover";

                  // Reading theme before broad visual-teaching (reading pages may carry template_id).
                  if (pageTheme === "reading" || (editingCover && !pageTheme)) {
                    const pageIdx = storyPageSteps.findIndex((s) => s.key === current.key);
                    const rawImg = String(
                      current.image_url ||
                        page.image_url ||
                        page.image ||
                        (editingCover ? cover || lesson?.cover_url || "" : "") ||
                        images[pageIdx]?.url ||
                        images[0]?.url ||
                        "",
                    ).trim();
                    const looksLikePlaceholder =
                      /category-covers\//i.test(rawImg) || rawImg.endsWith("/rhetoric.jpg");
                    const img = rawImg && !looksLikePlaceholder ? mediaUrl(rawImg) || undefined : undefined;
                    const pageText = String(page.text || page.sentence || "");
                    const timings = (page.word_timings as WordTiming[] | undefined) || undefined;
                    const audioUrl = String(page.audio || page.audio_url || "") || undefined;
                    const hideTranscript =
                      String(page.student_transcript_visibility || "") === "after_submission_only";
                    const wordLookup = resolveWordLookup(page, {
                      text: pageText,
                      wordTimings: timings,
                      audioUrl,
                      allowLookup: !hideTranscript || revealListeningScript,
                    });
                    return (
                      <div className="lt-storybook lt-reading-page">
                        {img ? (
                          <div className="lt-story-art relative">
                            <img
                              className="kid-page-illust lt-story-illust"
                              src={img}
                              alt={String(page.image_alt || "")}
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                            {revealListeningScript ? (
                              <div className="absolute bottom-3 end-3 z-10">
                                <PreviewPageImageEditor
                                  lessonId={lessonId}
                                  pageId={String(page.id || current.page_id || "") || null}
                                  isCover={editingCover}
                                  onReplaced={applyLessonPayload}
                                />
                              </div>
                            ) : null}
                          </div>
                        ) : revealListeningScript ? (
                          <div className="mb-3 flex justify-end">
                            <PreviewPageImageEditor
                              lessonId={lessonId}
                              pageId={String(page.id || current.page_id || "") || null}
                              isCover={editingCover}
                              onReplaced={applyLessonPayload}
                            />
                          </div>
                        ) : null}
                        <div className="lt-story-copy">
                          <h2 className="kid-page-heading lt-story-heading">
                            {current.title || String(page.title || ui("صفحة", "Page"))}
                          </h2>
                          <WordHighlightNarration
                            text={pageText}
                            audioUrl={audioUrl}
                            wordTimings={timings}
                            alignmentStatus={String(page.alignment_status || "") || undefined}
                            wordLookup={wordLookup}
                            muted={muted}
                            themePassage
                            dockExtras={dockExtras}
                            className={`whn-display-${String(page.text_display || "paragraphs")}`}
                            belowText={
                              englishOpen && englishCaption ? (
                                <div className="kid-en-caption lt-inline-translation" dir="ltr" lang="en">
                                  {englishCaption.lines.map((line, i) => (
                                    <p key={i}>{line}</p>
                                  ))}
                                </div>
                              ) : null
                            }
                          />
                        </div>
                      </div>
                    );
                  }

                  if (pageTheme === "visual" || isVisualTeachingPage(page)) {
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
                    return (
                      <div className="lt-visual-wrap relative">
                        <VisualTeachingPage
                          page={visual}
                          revealListeningScript={revealListeningScript}
                          autoPlayAudio={readAgainNonce > 0}
                          themeLayout="visual"
                          muted={muted}
                          dockExtras={dockExtras}
                        />
                        {revealListeningScript ? (
                          <div className="absolute bottom-3 end-3 z-20">
                            <PreviewPageImageEditor
                              lessonId={lessonId}
                              pageId={String(page.id || current.page_id || "") || null}
                              isCover={editingCover}
                              onReplaced={applyLessonPayload}
                            />
                          </div>
                        ) : null}
                        {englishOpen && englishCaption ? (
                          <div className="kid-en-caption lt-inline-translation" dir="ltr" lang="en">
                            {englishCaption.lines.map((line, i) => (
                              <p key={i}>{line}</p>
                            ))}
                          </div>
                        ) : null}
                      </div>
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
                  const pageText = String(page.text || "");
                  const timings = (page.word_timings as WordTiming[] | undefined) || undefined;
                  const audioUrl = String(page.audio || page.audio_url || "") || undefined;
                  const wordLookup = resolveWordLookup(page, {
                    text: pageText,
                    wordTimings: timings,
                    audioUrl,
                  });
                  return (
                    <>
                      {img ? (
                        <div className="relative">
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
                          {revealListeningScript ? (
                            <div className="absolute bottom-3 end-3 z-10">
                              <PreviewPageImageEditor
                                lessonId={lessonId}
                                pageId={String(page.id || current.page_id || "") || null}
                                isCover={editingCover}
                                onReplaced={applyLessonPayload}
                              />
                            </div>
                          ) : null}
                        </div>
                      ) : revealListeningScript ? (
                        <div className="mb-3 flex justify-end">
                          <PreviewPageImageEditor
                            lessonId={lessonId}
                            pageId={String(page.id || current.page_id || "") || null}
                            isCover={editingCover}
                            onReplaced={applyLessonPayload}
                          />
                        </div>
                      ) : null}
                      <h2 className="kid-page-heading">{current.title || String(page.title || ui("صفحة", "Page"))}</h2>
                      <WordHighlightNarration
                        text={pageText}
                        audioUrl={audioUrl}
                        wordTimings={timings}
                        alignmentStatus={String(page.alignment_status || "") || undefined}
                        wordLookup={wordLookup}
                        muted={muted}
                        themePassage
                        dockExtras={dockExtras}
                        className={`whn-display-${String(page.text_display || "paragraphs")}`}
                        belowText={
                          englishOpen && englishCaption ? (
                            <div className="kid-en-caption lt-inline-translation" dir="ltr" lang="en">
                              {englishCaption.lines.map((line, i) => (
                                <p key={i}>{line}</p>
                              ))}
                            </div>
                          ) : null
                        }
                      />
                    </>
                  );
                })()}
              </section>
            ) : null}

            {current?.kind === "activity" && current.activity ? (
              <section className="kid-stage-activity">
                {contentTools}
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
                      lessonCategory={String(lesson?.category || "")}
                    />
                  );
                })()}
                {englishOpen && englishCaption ? (
                  <div className="kid-en-caption lt-inline-translation" dir="ltr" lang="en">
                    {englishCaption.lines.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                ) : null}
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

          {current?.kind === "results" ? (
            <section className="kid-results" dir={rtl ? "rtl" : "ltr"}>
              <div className="kid-results-hero">
                <Star className="kid-results-star" />
                <h2>
                  {totalMax > 0 && totalScore >= totalMax
                    ? ui("أحسنت! أنهيت الألعاب", "Well done! You finished the activities")
                    : ui("انتهيت من الدرس", "You finished the lesson")}
                </h2>
                <p>{ui("يمكنك إعادة قراءة القصة أعلاه في أي وقت", "You can re-read the story above at any time")}</p>
              </div>
              {totalMax > 0 ? (
                <div className="kid-result-score">
                  {totalScore}/{totalMax}
                </div>
              ) : null}
              <ul className="kid-results-list">
                {scoredActivities.map((a) => {
                    const status = a.practisedOnly
                      ? ui("تمرين · بلا درجة", "Practice · no score")
                      : !a.answered && !a.completed
                        ? ui("لم يُجَب", "Not answered")
                        : a.maxScore > 0 && a.score >= a.maxScore
                          ? ui("صحيح", "Correct")
                          : a.maxScore > 0
                            ? ui("خطأ · في التقرير", "Wrong · in your report")
                            : ui("مكتمل", "Done");
                    return (
                    <li key={a.key} className={a.completed ? "done" : ""}>
                      <span>{a.title}</span>
                      <span>
                        {status}
                        {a.maxScore > 0 ? ` · ${a.score}/${a.maxScore}` : ""}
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

          <div className="lt-footer">
            <div className="lt-footer-meta" aria-live="polite">
              <span>{stepMetaLabel}</span>
              <span>{currentStepTitle}</span>
              {playSteps.length ? (
                <span>
                  {playIndex + 1}/{playSteps.length} · {progressPct}%
                </span>
              ) : null}
              {saving ? <span>{ui("جاري الحفظ…", "Saving…")}</span> : null}
            </div>
            <div className="lt-footer-progress" aria-hidden>
              <div className="kid-step-meter">
                <div className="kid-step-meter-bar" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
            <div className="lt-footer-actions">
              {!sequential ? (
                <button type="button" className="lt-tool-btn" onClick={jumpToStory} title={ui("العودة للقصة", "Back to the story")}>
                  <BookOpen size={16} />
                  <span>{ui("القصة", "Story")}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="lt-tool-btn"
                onClick={() => void toggleFullscreen()}
                title={ui("ملء الشاشة", "Full screen")}
              >
                {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                <span>{fullscreen ? ui("تصغير", "Exit full") : ui("ملء الشاشة", "Full screen")}</span>
              </button>
              <Button
                variant="outline"
                size="sm"
                className="lt-exit-btn"
                onClick={() =>
                  void persist({}).then(() => {
                    toast.success(ui("تم حفظ التقدّم", "Progress saved"));
                    window.location.href = exitHref;
                  })
                }
              >
                <X size={16} className="ms-1" />
                {ui("حفظ وخروج", "Save & exit")}
              </Button>
            </div>
            {playSteps.length ? (
              <div className="kid-nav lt-footer-nav">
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
    </div>
  );
}
