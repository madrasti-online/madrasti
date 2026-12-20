/**
 * Live Arabic lesson — same player as the design preview (`SelfLessonPage`),
 * filled only from the study lesson API. Answers stay on the server.
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { userMessageFromError } from "../../../api/client";
import { selfStudyApi } from "../../../api/selfStudy";
import {
  lessonPages,
  pageAudio,
  pageBody,
  pageImage,
  studyLessonsApi,
  type StudyLessonActivity,
  type StudyLessonPage,
  type StudyLessonPayload,
} from "../../../api/studyLessons";
import { useI18n } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SMuted } from "./parts";
import { usePlayerFocus } from "./focusMode";
import { SelfLessonPage } from "./SelfLessonPage";
import type { SelfLessonContent } from "./types";

type Props = {
  lessonId: number;
  selfStudySessionId?: number | null;
  onComplete?: () => void | Promise<void>;
  onBack?: () => void;
};

type Stage = "pages" | "tasks" | "done";

type Task = { q: string; choices: string[]; explain: string; activityId: number };

function choiceText(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object") {
    const row = raw as Record<string, unknown>;
    return String(row.text || row.label || row.ar || row.en || "").trim();
  }
  return "";
}

function promptFrom(source: Record<string, unknown>, fallback: string): { q: string; choices: string[] } {
  const rawChoices = source.options || source.choices;
  const choices = Array.isArray(rawChoices) ? rawChoices.map(choiceText).filter(Boolean) : [];
  const q = String(source.prompt || source.question || source.text || fallback || "").trim();
  return { q, choices };
}

/** Questions and choices only when the server payload includes them. */
function tasksFrom(activities: StudyLessonActivity[]): Task[] {
  const out: Task[] = [];
  for (const activity of activities) {
    const payload = activity.payload && typeof activity.payload === "object" ? activity.payload : null;
    const questions = payload && Array.isArray(payload.questions) ? payload.questions : [];
    const rows = questions.filter((q) => q && typeof q === "object") as Record<string, unknown>[];
    if (rows.length) {
      for (const row of rows) {
        const prompt = promptFrom(row, activity.title || "");
        if (!prompt.q && !prompt.choices.length) continue;
        out.push({
          q: prompt.q || activity.title || "",
          choices: prompt.choices,
          explain: String(activity.description || "").trim(),
          activityId: activity.id,
        });
      }
      continue;
    }
    const prompt = payload ? promptFrom(payload, activity.title || "") : { q: String(activity.title || "").trim(), choices: [] as string[] };
    const q = prompt.q || String(activity.title || "").trim();
    const pairs = payload && Array.isArray(payload.pairs) ? payload.pairs : [];
    const pairLines = pairs
      .filter((row) => row && typeof row === "object")
      .map((row) => {
        const pair = row as Record<string, unknown>;
        return [pair.left, pair.right].map((v) => String(v || "").trim()).filter(Boolean).join(" — ");
      })
      .filter(Boolean);
    if (!q && !prompt.choices.length && !activity.description && !pairLines.length) continue;
    out.push({
      q: q || String(activity.description || "").trim(),
      choices: prompt.choices,
      explain: pairLines.join("\n") || String(activity.description || "").trim(),
      activityId: activity.id,
    });
  }
  return out;
}

function wordsFrom(page: StudyLessonPage | null): [string, string][] {
  return (page?.definitions || [])
    .filter((d) => d.word || d.ar)
    .map((d) => [String(d.word || d.ar || "").trim(), String(d.meaning || d.en || "").trim()] as [string, string])
    .filter((w) => w[0]);
}

function pageExplain(page: StudyLessonPage | null, lessonTitle: string): string {
  const note = (page?.definitions || []).find((d) => d.role === "note" && d.text);
  if (note?.text) return String(note.text).trim();
  if (page?.note) return String(page.note).trim();
  if (page?.title && page.title !== lessonTitle) return page.title;
  return "";
}

export function LiveLessonPlayer({ lessonId, selfStudySessionId, onComplete, onBack }: Props) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [lesson, setLesson] = useState<StudyLessonPayload | null>(null);
  const [idx, setIdx] = useState(0);
  const [stage, setStage] = useState<Stage>("pages");
  const [taskIdx, setTaskIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [doneTasks, setDoneTasks] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [word, setWord] = useState(-1);
  const [runnerPageKeys, setRunnerPageKeys] = useState<string[]>([]);
  const playerRef = useRef<AudioPlayer | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  usePlayerFocus(Boolean(lesson) || loading);

  const pages = useMemo(() => (lesson ? lessonPages(lesson) : []), [lesson]);
  const activities = useMemo(
    () => (lesson?.activities || []).slice().sort((a, b) => (a.sequence || 0) - (b.sequence || 0)),
    [lesson],
  );
  const tasks = useMemo(() => tasksFrom(activities), [activities]);
  const page: StudyLessonPage | null = pages[idx] || null;
  const task = tasks[taskIdx] || null;
  const pageWords = wordsFrom(page);

  const stopHighlight = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setWord(-1);
  }, []);

  const stopAudio = useCallback(async () => {
    stopHighlight();
    const p = playerRef.current;
    playerRef.current = null;
    setPlaying(false);
    if (p) p.remove();
  }, [stopHighlight]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setErr("");
      try {
        const row = await studyLessonsApi.get(lessonId);
        if (cancelled) return;
        setLesson(row);
        setIdx(0);
        setStage(lessonPages(row).length ? "pages" : "tasks");
        setTaskIdx(0);
        setPicked(null);
        setDoneTasks({});
        if (selfStudySessionId) {
          try {
            const runner = await selfStudyApi.runner(selfStudySessionId);
            if (!cancelled) {
              setRunnerPageKeys(
                (runner.steps || [])
                  .filter((s) => s.key && (s.kind === "page" || s.kind === "cover" || !s.kind))
                  .map((s) => s.key),
              );
            }
          } catch {
            /* runner is optional; the lesson still opens */
          }
        }
      } catch (e) {
        if (!cancelled) setErr(userMessageFromError(e, ar ? "تعذّر فتح الدرس" : "Could not open this lesson"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, selfStudySessionId, ar]);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      const p = playerRef.current;
      playerRef.current = null;
      if (p) p.remove();
    };
  }, []);

  const playPageAudio = useCallback(async () => {
    if (!page) return;
    const url = pageAudio(page);
    await stopAudio();
    if (pageWords.length) {
      setPlaying(true);
      setWord(0);
      let i = 0;
      timer.current = setInterval(() => {
        i += 1;
        if (i >= pageWords.length) stopHighlight();
        else setWord(i);
      }, 700);
    }
    if (!url) {
      if (!pageWords.length) setPlaying(false);
      return;
    }
    setErr("");
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer({ uri: url });
      player.addListener("playbackStatusUpdate", (st) => {
        setPlaying(!!st.playing || Boolean(timer.current));
        if (st.didJustFinish) {
          setPlaying(false);
          stopHighlight();
        }
      });
      playerRef.current = player;
      player.play();
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : ar ? "تعذّر تشغيل الصوت" : "Could not play audio");
    }
  }, [page, pageWords.length, stopAudio, stopHighlight, ar]);

  const saveLessonProgress = useCallback(
    async (nextIdx: number, completed: boolean) => {
      if (!lesson) return;
      const total = Math.max(pages.length + tasks.length, 1);
      const doneAct = Object.values(doneTasks).filter(Boolean).length;
      const percent = completed ? 100 : Math.min(99, Math.round(((nextIdx + 1 + doneAct) / total) * 100));
      try {
        await studyLessonsApi.saveProgress({
          lesson_id: lesson.id,
          lesson_version: lesson.current_version || 1,
          percent,
          completed,
          resume: { mode: "pages", play_index: nextIdx, page_id: pages[nextIdx]?.id, stage },
        });
      } catch {
        /* non-blocking */
      }
    },
    [lesson, pages, tasks.length, doneTasks, stage],
  );

  const completeSelfStudy = useCallback(async () => {
    if (!selfStudySessionId) return;
    try {
      for (const key of runnerPageKeys) {
        if (!key.includes(`L${lessonId}:`)) continue;
        try {
          await selfStudyApi.completeStep(selfStudySessionId, { step_key: key });
        } catch {
          /* already complete or order-guarded */
        }
      }
      await selfStudyApi.completeSession(selfStudySessionId, {
        continue_position: { lesson_id: lessonId, source: "mobile-live-lesson" },
      });
    } catch {
      try {
        await selfStudyApi.saveProgress(selfStudySessionId, {
          continue_position: { lesson_id: lessonId, completed: true },
          status: "completed",
        });
      } catch {
        /* non-blocking */
      }
    }
  }, [selfStudySessionId, runnerPageKeys, lessonId]);

  const finishAll = async () => {
    await stopAudio();
    await saveLessonProgress(Math.max(pages.length - 1, 0), true);
    await completeSelfStudy();
    setStage("done");
  };

  const labels = ar
    ? {
        closeLesson: "إغلاق الدرس",
        bookmarkLesson: "حفظ الدرس",
        lesson: "درس",
        monthlyAssessment: "التقييم الشهري",
        listen: "استمع مع التمييز",
        playing: "جارٍ التشغيل…",
        previous: "السابق",
        next: "التالي",
        correct: "✓ ممتاز! إجابة صحيحة.",
        wrong: "ليست صحيحة — استمع مرة أخرى وحاول.",
        complete: "اكتمل الدرس!",
        words: "كلمات",
        stars: "النجوم",
        time: "الوقت",
        finish: "إنهاء الدرس",
      }
    : {};

  if (loading) {
    return (
      <View style={{ padding: 24, alignItems: "center" }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  if (err && !lesson) {
    return (
      <View>
        {onBack ? <SBtn label={ar ? "رجوع" : "Back"} onPress={onBack} /> : null}
        <SMuted style={{ textAlign: "right", marginTop: 12 }}>{err}</SMuted>
      </View>
    );
  }

  if (!lesson || (!pages.length && !tasks.length)) {
    return (
      <View>
        {onBack ? <SBtn label={ar ? "رجوع" : "Back"} onPress={onBack} /> : null}
        <SMuted style={{ textAlign: "right", marginTop: 12 }}>
          {ar ? "لا توجد صفحات في هذا الدرس بعد." : "This lesson has no pages yet."}
        </SMuted>
      </View>
    );
  }

  const totalSteps = Math.max(pages.length + tasks.length + 1, 1);
  const stepNow = stage === "pages" ? idx + 1 : stage === "tasks" ? pages.length + taskIdx + 1 : totalSteps;
  const body = page ? pageBody(page) : "";
  const explain = pageExplain(page, lesson.title);
  const learnContent: SelfLessonContent = {
    words: pageWords,
    explain,
    q: task?.q || "",
    choices: task?.choices || [],
    answer: -1,
  };
  const questionContent: SelfLessonContent = {
    words: pageWords,
    explain: task?.explain || "",
    q: task?.q || "",
    choices: task?.choices || [],
    answer: -1,
  };

  const go = (delta: -1 | 1) => {
    void (async () => {
      await stopAudio();
      if (stage === "pages") {
        if (delta < 0) {
          if (idx <= 0) return;
          const next = idx - 1;
          setIdx(next);
          void saveLessonProgress(next, false);
          return;
        }
        if (idx < pages.length - 1) {
          const next = idx + 1;
          setIdx(next);
          void saveLessonProgress(next, false);
          return;
        }
        await saveLessonProgress(Math.max(pages.length - 1, 0), false);
        if (tasks.length) {
          setStage("tasks");
          setTaskIdx(0);
          setPicked(null);
          return;
        }
        await finishAll();
        return;
      }
      if (stage === "tasks") {
        if (delta < 0) {
          if (taskIdx > 0) {
            setTaskIdx((n) => n - 1);
            setPicked(null);
            return;
          }
          if (pages.length) {
            setStage("pages");
            setIdx(pages.length - 1);
          }
          return;
        }
        if (task) setDoneTasks((d) => ({ ...d, [task.activityId]: true }));
        if (taskIdx < tasks.length - 1) {
          setTaskIdx((n) => n + 1);
          setPicked(null);
          return;
        }
        await finishAll();
      }
    })();
  };

  return (
    <View>
      <SelfLessonPage
        lesson={{ id: String(lesson.id), title: lesson.title, kind: "lesson", art: "school", mins: 0 }}
        content={stage === "tasks" ? questionContent : learnContent}
        step={stage === "pages" ? 0 : stage === "tasks" ? 1 : 2}
        answer={picked}
        playing={playing}
        word={word}
        body={stage === "pages" ? body : undefined}
        imageUri={stage === "pages" && page ? pageImage(page) : null}
        graded={false}
        canPrev={stage === "pages" ? idx > 0 : true}
        stepCount={totalSteps}
        stepNow={stepNow}
        completeNote={
          ar ? `${pages.length} صفحات من هذا الدرس.` : `${pages.length} pages from this lesson.`
        }
        kpiStars="—"
        labels={labels}
        onClose={() => {
          void stopAudio();
          onBack?.();
        }}
        onBookmark={() => undefined}
        onListen={() => void playPageAudio()}
        onStep={go}
        onAnswer={setPicked}
        onFinish={() => {
          void (async () => {
            if (onComplete) await onComplete();
            onBack?.();
          })();
        }}
      />
      {err ? <SMuted style={{ textAlign: "right", marginTop: 8 }}>{err}</SMuted> : null}
    </View>
  );
}
