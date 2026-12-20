import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18nManager, Image, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../../api/client";
import { selfStudyApi } from "../../api/selfStudy";
import {
  lessonPages,
  pageAudio,
  pageBody,
  pageImage,
  studyLessonsApi,
  type StudyLessonActivity,
  type StudyLessonPage,
  type StudyLessonPayload,
} from "../../api/studyLessons";
import { useKidsTheme } from "../../theme/KidsThemeContext";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Chip, Empty } from "../ui";

type Stage = "pages" | "tasks" | "done";

type Props = {
  lessonId: number;
  /** Self Study session id — advances runner / completes session on finish. */
  selfStudySessionId?: number | null;
  onComplete?: () => void | Promise<void>;
  onBack?: () => void;
};

/** In-app Arabic lesson: pages + approved audio + practice tasks (no invented games). */
export function ArabicLessonPlayer({ lessonId, selfStudySessionId, onComplete, onBack }: Props) {
  const { colors } = useTheme();
  const kids = useKidsTheme();
  const border = kids.enabled ? kids.theme.cardBorder : colors.line;
  const styles = useMemo(() => makeStyles(colors, border), [colors, border]);

  const [lesson, setLesson] = useState<StudyLessonPayload | null>(null);
  const [idx, setIdx] = useState(0);
  const [stage, setStage] = useState<Stage>("pages");
  const [doneTasks, setDoneTasks] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [runnerPageKeys, setRunnerPageKeys] = useState<string[]>([]);
  const playerRef = useRef<AudioPlayer | null>(null);

  const pages = useMemo(() => (lesson ? lessonPages(lesson) : []), [lesson]);
  const activities: StudyLessonActivity[] = useMemo(
    () => (lesson?.activities || []).slice().sort((a, b) => (a.sequence || 0) - (b.sequence || 0)),
    [lesson],
  );
  const page: StudyLessonPage | null = pages[idx] || null;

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
        setStage("pages");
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
            /* runner optional — lesson can still open */
          }
        }
      } catch (e) {
        if (!cancelled) setErr(userMessageFromError(e, "تعذّر فتح الدرس"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lessonId, selfStudySessionId]);

  useEffect(() => {
    return () => {
      const p = playerRef.current;
      playerRef.current = null;
      if (p) p.remove();
    };
  }, []);

  const stopAudio = useCallback(async () => {
    const p = playerRef.current;
    playerRef.current = null;
    setPlaying(false);
    if (p) p.remove();
  }, []);

  const playPageAudio = useCallback(async () => {
    if (!page) return;
    const url = pageAudio(page);
    if (!url) return;
    setErr("");
    try {
      await stopAudio();
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer({ uri: url });
      player.addListener("playbackStatusUpdate", (st) => {
        setPlaying(!!st.playing);
        if (st.didJustFinish) setPlaying(false);
      });
      playerRef.current = player;
      player.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "تعذّر تشغيل الصوت");
    }
  }, [page, stopAudio]);

  const saveLessonProgress = useCallback(
    async (nextIdx: number, completed: boolean) => {
      if (!lesson) return;
      const total = Math.max(pages.length + activities.length, 1);
      const doneAct = Object.values(doneTasks).filter(Boolean).length;
      const percent = completed
        ? 100
        : Math.min(99, Math.round(((nextIdx + 1 + doneAct) / total) * 100));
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
    [lesson, pages, activities.length, doneTasks, stage],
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
        continue_position: { lesson_id: lessonId, source: "mobile-arabic-reader" },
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

  const go = async (delta: number) => {
    await stopAudio();
    const next = Math.max(0, Math.min(pages.length - 1, idx + delta));
    setIdx(next);
    void saveLessonProgress(next, false);
  };

  const goToTasksOrFinish = async () => {
    await stopAudio();
    await saveLessonProgress(pages.length - 1, false);
    if (activities.length) {
      setStage("tasks");
      return;
    }
    await finishAll();
  };

  const finishAll = async () => {
    await stopAudio();
    await saveLessonProgress(pages.length - 1, true);
    await completeSelfStudy();
    setStage("done");
    if (onComplete) await onComplete();
    onBack?.();
  };

  if (loading) {
    return (
      <View>
        {onBack ? <Button label="رجوع" variant="secondary" onPress={onBack} /> : null}
        <Text style={styles.hint}>جارٍ تحميل الدرس…</Text>
      </View>
    );
  }

  if (err && !lesson) {
    return (
      <View>
        {onBack ? <Button label="رجوع" variant="secondary" onPress={onBack} /> : null}
        <Text style={styles.err}>{err}</Text>
      </View>
    );
  }

  if (!lesson || (!pages.length && !activities.length)) {
    return (
      <View>
        {onBack ? <Button label="رجوع" variant="secondary" onPress={onBack} /> : null}
        <Empty text="لا توجد صفحات في هذا الدرس بعد." />
      </View>
    );
  }

  if (stage === "tasks") {
    const required = activities;
    const doneN = required.filter((a) => doneTasks[a.id]).length;
    return (
      <View>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.lessonEyebrow}>تدريب</Text>
            <Text style={styles.lessonTitle}>{lesson.title}</Text>
          </View>
          {onBack ? <Button label="رجوع" variant="secondary" onPress={onBack} /> : null}
        </View>
        <Text style={styles.meta}>
          مهام التدريب {doneN}/{required.length} — علّم كل مهمة بعد أن تنهيها.
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {required.map((a) => (
          <View key={a.id} style={styles.card}>
            <View style={styles.itemHead}>
              <Text style={styles.pageTitle}>{a.title || `مهمة ${a.id}`}</Text>
              {doneTasks[a.id] ? <Chip tone="good">تم</Chip> : <Chip tone="amber">للإنجاز</Chip>}
            </View>
            {a.description ? <Text style={styles.hint}>{a.description}</Text> : null}
            {a.activity_type ? <Text style={styles.hint}>النوع: {a.activity_type}</Text> : null}
            <Button
              label={doneTasks[a.id] ? "مكتملة" : "تحديد كمكتملة"}
              variant={doneTasks[a.id] ? "secondary" : "primary"}
              disabled={Boolean(doneTasks[a.id])}
              onPress={() => setDoneTasks((d) => ({ ...d, [a.id]: true }))}
            />
          </View>
        ))}
        <View style={styles.nav}>
          <Button label="العودة إلى الصفحات" variant="secondary" onPress={() => setStage("pages")} />
          <Button
            label={doneN < required.length ? "إنهاء على أي حال" : "إنهاء الدرس"}
            onPress={() => void finishAll()}
          />
        </View>
      </View>
    );
  }

  const img = page ? pageImage(page) : null;
  const body = page ? pageBody(page) : "";
  const audioUrl = page ? pageAudio(page) : null;

  return (
    <View>
      <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.lessonEyebrow}>اللغة العربية</Text>
            <Text style={styles.lessonTitle}>{lesson.title}</Text>
          </View>
        {onBack ? <Button label="رجوع" variant="secondary" onPress={onBack} /> : null}
      </View>
      <Text style={styles.meta}>
        الصفحة {Math.min(idx + 1, pages.length)} من {pages.length}
        {activities.length ? ` · ثم ${activities.length} من مهام التدريب` : ""}
      </Text>
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {pages.length ? (
        <View style={styles.card}>
          {img ? (
            <Image source={{ uri: img }} style={styles.image} resizeMode="contain" accessibilityLabel="صورة الدرس" />
          ) : null}
          {page?.title ? <Text style={styles.pageTitle}>{page.title}</Text> : null}
          {body ? (
            <Text style={styles.body} accessibilityRole="text">
              {body}
            </Text>
          ) : null}
          {(page?.definitions || []).length ? (
            <View style={styles.defs}>
              {(page?.definitions || []).map((d, i) => (
                <Text key={i} style={styles.defLine}>
                  {[d.word || d.ar, d.meaning || d.en].filter(Boolean).join(" — ")}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={styles.audioRow}>
            {audioUrl ? (
              <Button
                label={playing ? "إيقاف الصوت" : "استمع"}
                variant="soft"
                onPress={() => {
                  if (playing && playerRef.current) {
                    playerRef.current.pause();
                    setPlaying(false);
                    return;
                  }
                  void playPageAudio();
                }}
              />
            ) : (
              <Chip tone="amber">لا يوجد صوت معتمد</Chip>
            )}
          </View>
        </View>
      ) : null}

      <View style={styles.nav}>
        <Button label="السابق" variant="secondary" disabled={idx <= 0} onPress={() => void go(-1)} />
        {idx < pages.length - 1 ? (
          <Button label="الصفحة التالية" onPress={() => void go(1)} />
        ) : (
          <Button
            label={activities.length ? "مهام التدريب" : "إنهاء الدرس"}
            onPress={() => void goToTasksOrFinish()}
          />
        )}
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"], border: string) {
  return StyleSheet.create({
    topRow: { flexDirection: I18nManager.isRTL ? "row" : "row-reverse", alignItems: "flex-end", gap: 10, marginBottom: 6 },
    lessonEyebrow: { fontSize: 11, fontWeight: "800", color: colors.brand, textAlign: "right", writingDirection: "rtl" },
    lessonTitle: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 28, lineHeight: 29.4, color: colors.ink, marginTop: 4, textAlign: "right", writingDirection: "rtl" },
    meta: { color: colors.muted, fontSize: 12, marginTop: 4, textAlign: "right", writingDirection: "rtl" },
    hint: { color: colors.muted, marginTop: 8, fontSize: 12, lineHeight: 18, textAlign: "right", writingDirection: "rtl" },
    err: { color: colors.rose, marginTop: 8, fontSize: 13, textAlign: "right", writingDirection: "rtl" },
    card: {
      marginTop: 12,
      borderWidth: 1.5,
      borderColor: border,
      borderRadius: 22,
      padding: 14,
      backgroundColor: "rgba(255,255,255,0.96)",
      gap: 10,
    },
    image: { width: "100%", aspectRatio: 4 / 3, borderRadius: 16, backgroundColor: "#F3F4F6" },
    pageTitle: {
      fontFamily: "BricolageGrotesque_700Bold",
      fontSize: 20,
      color: colors.ink,
      textAlign: "right",
      writingDirection: "rtl",
      flex: 1,
    },
    body: {
      fontSize: 22,
      lineHeight: 38,
      color: colors.ink,
      fontWeight: "600",
      textAlign: "right",
      writingDirection: "rtl",
    },
    defs: { gap: 4, marginTop: 4 },
    defLine: { color: colors.muted, fontSize: 13, textAlign: "right", writingDirection: "rtl" },
    audioRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    nav: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
    itemHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  });
}
