import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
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
import { isVisualTeachingPage, VisualTeachingPage } from "@/components/study/VisualTeachingPage";
import { mediaUrl } from "@/lib/api";
import { studyApi } from "@/lib/study-api";
import "@/styles/study-player.css";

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

function LessonPlayerPage() {
  const { id } = Route.useParams();
  const lessonId = Number(id);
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
  const [saving, setSaving] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const storyRef = useRef<HTMLElement>(null);
  const h5pRef = useRef<HTMLDivElement>(null);
  const h5pLoaded = useRef<string | null>(null);

  const version = Number(lesson?.current_version || 1);
  const content = ((lesson?.version as Record<string, unknown>)?.content || {}) as {
    pages?: { id: string; text: string; title?: string }[];
    images?: { url?: string; prompt?: string }[];
    player_mode?: string;
  };
  const pages = content.pages || [];
  const images = content.images || [];
  const cover = mediaUrl(String(lesson?.cover_url || images[0]?.url || "")) || "";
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
        const freshPreview = qs.get("preview") === "1" || qs.get("from") === "studio";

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
              toast.success("تم حفظ نتيجة النشاط التفاعلي");
            })
            .catch(() => undefined);
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "تعذّر تحميل اللعبة التعليمية");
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
      toast.message("أكمل النشاط الحالي قبل المتابعة");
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
    } else {
      await persist({ idx: next, doneMap: nextCompleted });
    }
  };

  const jumpToStory = () => {
    storyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const restartPlay = () => {
    setPlayIndex(0);
    void persist({ idx: 0, completedFlag: false, percent: 0, doneMap: markStoryRead({}) });
    setCompleted(markStoryRead({}));
    setScores({});
    jumpToStory();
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
            <Link to="/study/creation/lessons">العودة</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!lesson || !steps.length) {
    return (
      <div className="kid-player">
        <div className="kid-player-shell text-center">
          <p>جاري تحميل الدرس…</p>
        </div>
      </div>
    );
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
      ? "النتائج"
      : current?.kind === "page"
        ? `صفحة ${(playSteps.filter((s) => s.kind === "page").findIndex((s) => s.key === current.key) + 1) || 1}`
        : `لعبة ${activityOrdinal} من ${Math.max(activityCount, 1)}`;

  return (
    <div className={`kid-player ${fullscreen ? "kid-fs" : ""}`} dir="rtl" ref={shellRef}>
      <div className={`kid-player-shell kid-sequential ${sequential ? "kid-sequential-only" : "kid-story-pinned"}`}>
        <div className="kid-topbar">
          <div>
            <h1>{String(lesson.title || "…")}</h1>
            <p>
              {String(lesson.category || "")} · {String(lesson.age_band || "")}
              {saving ? " · جاري الحفظ…" : ""}
            </p>
          </div>
          <div className="kid-toolbar">
            {!sequential ? (
              <button type="button" className="kid-icon-btn" onClick={jumpToStory} title="العودة للقصة">
                <BookOpen size={18} />
              </button>
            ) : null}
            <button type="button" className="kid-icon-btn" onClick={() => setMuted((m) => !m)} title="الصوت">
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <button type="button" className="kid-icon-btn" onClick={() => void toggleFullscreen()} title="ملء الشاشة">
              {fullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void persist({}).then(() => {
                  toast.success("تم حفظ التقدّم");
                  window.location.href = "/study/creation/lessons";
                })
              }
            >
              <X size={16} className="ms-1" />
              خروج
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
            <span>{current?.title || "النشاط"}</span>
            <span>
              {playIndex + 1}/{playSteps.length} · {progressPct}%
            </span>
          </div>

          <div className="kid-stage" key={current?.key || playIndex}>
            {current?.kind === "page" ? (
              <section className="kid-stage-page">
                {(() => {
                  const page = (current.page ||
                    pages.find((p) => p.id === current.page_id) ||
                    {}) as Record<string, unknown>;
                  if (isVisualTeachingPage(page)) {
                    // Prefer page art; fall back to lesson cover so the stage never looks empty.
                    const visualImg = String(
                      page.image_url || page.image || current.image_url || cover || "",
                    );
                    const visual = {
                      ...page,
                      image: visualImg,
                      image_url: visualImg,
                    };
                    return <VisualTeachingPage page={visual} />;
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
                      <h2 className="kid-page-heading">{current.title || String(page.title || "صفحة")}</h2>
                      <p className="kid-page-text">{String(page.text || "")}</p>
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
                          <h2 style={{ margin: 0 }}>{String(act.title || "نشاط تفاعلي")}</h2>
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
                    />
                  );
                })()}
                {current.required !== false && !completed[current.key] ? (
                  <p className="kid-gate-hint">
                    {sequential
                      ? "أكمل النشاط لتفعيل زر التالي"
                      : "أكمل اللعبة لتفعيل زر التالي — يمكنك الرجوع للقصة أعلاه في أي وقت"}
                  </p>
                ) : null}
                {!sequential ? (
                  <button type="button" className="kid-back-to-story" onClick={jumpToStory}>
                    <BookOpen size={16} />
                    راجع القصة
                  </button>
                ) : null}
              </section>
            ) : null}

          {current?.kind === "results" ? (
            <section className="kid-results">
              <div className="kid-results-hero">
                <Star className="kid-results-star" />
                <h2>أحسنت! أنهيت الألعاب</h2>
                <p>يمكنك إعادة قراءة القصة أعلاه في أي وقت</p>
              </div>
              {totalMax > 0 ? (
                <div className="kid-result-score">
                  {totalScore}/{totalMax}
                </div>
              ) : null}
              <ul className="kid-results-list">
                {playSteps
                  .filter((s) => s.kind === "activity")
                  .map((s) => (
                    <li key={s.key} className={completed[s.key] ? "done" : ""}>
                      <span>{s.title || s.kind}</span>
                      <span>
                        {completed[s.key] ? "مكتمل" : "—"}
                        {scores[s.key] ? ` · ${scores[s.key].score}/${scores[s.key].maxScore}` : ""}
                      </span>
                    </li>
                  ))}
              </ul>
              <p className="kid-encourage">واصل التعلّم — أنت نجم اليوم! ⭐</p>
              <div className="kid-results-actions">
                <button type="button" className="kid-nav-btn" onClick={jumpToStory}>
                  اقرأ القصة من جديد
                </button>
                <button type="button" className="kid-nav-btn primary" onClick={restartPlay}>
                  أعد الألعاب
                </button>
              </div>
            </section>
          ) : null}

          {!current && !playSteps.length ? (
            <section className="kid-page">
              <p>لا توجد ألعاب مرتبطة بعد — استمتع بقراءة القصة أعلاه.</p>
            </section>
          ) : null}
          </div>

          {playSteps.length ? (
            <div className="kid-nav">
              <button type="button" className="kid-nav-btn" disabled={playIndex <= 0} onClick={() => void go(-1)}>
                <ChevronRight size={20} />
                السابق
              </button>
              <button
                type="button"
                className="kid-nav-btn primary"
                disabled={playIndex >= playSteps.length - 1 || !canAdvance()}
                onClick={() => void go(1)}
              >
                التالي
                <ChevronLeft size={20} />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
