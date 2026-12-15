import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { ChevronLeft, Star } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { directoryApi, mediaUrl, type GuestLesson, type GuestLessonCard, type GuestTask } from "../api/directory";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

type TaskMark = "yes" | "no" | null;

export function GuestLearn() {
  const { t } = useI18n();
  const [cards, setCards] = useState<GuestLessonCard[] | null>(null);
  const [lesson, setLesson] = useState<GuestLesson | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [correctCount, setCorrectCount] = useState(0);
  const [page, setPage] = useState(0);
  const [stage, setStage] = useState<"pages" | "tasks" | "result">("pages");
  const [taskIndex, setTaskIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [mark, setMark] = useState<"" | "yes" | "no">("");
  const [checking, setChecking] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [taskMarks, setTaskMarks] = useState<TaskMark[]>([]);
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let cancelled = false;
    void directoryApi
      .guestLessons()
      .then((row) => {
        if (!cancelled) setCards(row.lessons || []);
      })
      .catch(() => {
        if (!cancelled) setErr(t("guest.could_not_load"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      playerRef.current?.remove();
      playerRef.current = null;
    };
  }, [t]);

  const stop = () => {
    playerRef.current?.remove();
    playerRef.current = null;
    setPlaying(false);
  };

  const play = async (url: string) => {
    stop();
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer({ uri: url });
      player.addListener("playbackStatusUpdate", (status) => {
        setPlaying(!!status.playing);
        if (status.didJustFinish) setPlaying(false);
      });
      playerRef.current = player;
      player.play();
    } catch {
      setErr(t("guest.play_failed"));
    }
  };

  const task: GuestTask | undefined = lesson?.activities[taskIndex];

  const check = async () => {
    if (!task) return;
    setChecking(true);
    setMark("");
    try {
      const result = await directoryApi.guestLessonCheck({
        activity_id: task.id,
        question_index: task.question_index,
        option_index: task.kind === "choice" ? picked ?? undefined : undefined,
        token_ids: task.kind === "order" ? order : undefined,
        external_id: lesson?.external_id,
      });
      if (result.correct) {
        setMark("yes");
        setTaskMarks((rows) => {
          const next = [...rows];
          next[taskIndex] = "yes";
          return next;
        });
        if (taskMarks[taskIndex] !== "yes") setCorrectCount((count) => count + 1);
        if (lesson && taskIndex >= lesson.activities.length - 1) setStage("result");
      } else {
        setMark("no");
        setTaskMarks((rows) => {
          const next = [...rows];
          next[taskIndex] = "no";
          return next;
        });
        setMistakes((count) => count + 1);
      }
    } catch {
      setErr(t("guest.could_not_load"));
    } finally {
      setChecking(false);
    }
  };

  const openCard = (externalId: string) => {
    stop();
    setLoading(true);
    setErr("");
    setPage(0);
    setStage("pages");
    setTaskIndex(0);
    setPicked(null);
    setOrder([]);
    setMark("");
    setMistakes(0);
    setCorrectCount(0);
    setTaskMarks([]);
    void directoryApi
      .guestLesson(externalId)
      .then((row) => {
        setLesson(row);
        setTaskMarks((row.activities || []).map(() => null));
      })
      .catch(() => setErr(t("guest.could_not_load")))
      .finally(() => setLoading(false));
  };

  const detailLine = (card: GuestLessonCard) =>
    [
      card.minutes ? t("guest.card_minutes").replace("{n}", String(card.minutes)) : "",
      card.pages ? t("guest.card_pages").replace("{n}", String(card.pages)) : "",
      card.questions ? t("guest.card_questions").replace("{n}", String(card.questions)) : "",
    ]
      .filter(Boolean)
      .join(" · ");

  if (loading && !lesson) return <ActivityIndicator color={lightTokens.brand} />;
  if (!lesson) {
    return (
      <View style={styles.wrap}>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {(cards || []).map((card) => (
          <Pressable key={card.external_id} onPress={() => openCard(card.external_id)} style={styles.pick} accessibilityRole="button">
            <Text style={styles.pickTitle}>{card.title}</Text>
            {card.category ? <Text style={styles.pickCat}>{card.category}</Text> : null}
            {detailLine(card) ? <Text style={styles.pickMeta}>{detailLine(card)}</Text> : null}
          </Pressable>
        ))}
        {!err && cards && cards.length === 0 ? <Text style={styles.err}>{t("guest.could_not_load")}</Text> : null}
      </View>
    );
  }

  const current = lesson.pages[page];
  const image = mediaUrl(current?.image_url);
  const audio = mediaUrl(current?.audio_url);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => {
          stop();
          setLesson(null);
          setStage("pages");
          setErr("");
        }}
        style={styles.backPill}
        accessibilityRole="button"
      >
        <ChevronLeft size={16} color={lightTokens.onSolid} />
        <Text style={styles.backPillText}>{t("guest.back_list")}</Text>
      </Pressable>
      <Text style={styles.title}>{lesson.title}</Text>
      <Text style={styles.meta}>{lesson.external_id}{lesson.minutes ? ` · ${t("guest.about_minutes").replace("{n}", String(lesson.minutes))}` : ""}</Text>
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {stage === "pages" && current ? (
        <View style={styles.card}>
          <Text style={styles.meta}>{t("guest.page")} {page + 1} / {lesson.pages.length}</Text>
          {image ? <Image source={{ uri: image }} style={styles.image} /> : null}
          {current.text ? <Text style={styles.body}>{current.text}</Text> : null}
          {audio ? (
            <Pressable
              onPress={() => {
                if (playing) stop();
                else void play(audio);
              }}
              style={styles.gold}
            >
              <Text style={styles.goldText}>{playing ? t("guest.stop") : t("guest.listen")}</Text>
            </Pressable>
          ) : null}
          <View style={styles.row}>
            <Pressable disabled={page === 0} onPress={() => { stop(); setPage(page - 1); }} style={[styles.line, page === 0 && styles.off]}>
              <Text style={styles.lineText}>{t("guest.previous")}</Text>
            </Pressable>
            {page < lesson.pages.length - 1 ? (
              <Pressable onPress={() => { stop(); setPage(page + 1); }} style={styles.gold}>
                <Text style={styles.goldText}>{t("guest.next_page")}</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => {
                  stop();
                  if (!lesson.activities.length) setStage("result");
                  else {
                    setStage("tasks");
                    setTaskIndex(0);
                  }
                }}
                style={styles.gold}
              >
                <Text style={styles.goldText}>{lesson.activities.length ? t("guest.questions") : t("guest.finish")}</Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : null}

      {stage === "result" && lesson ? (
        <View style={styles.resultCard}>
          <View style={styles.resultHero}>
            <Star size={28} color={lightTokens.saffron} strokeWidth={1.8} />
            <Text style={styles.resultTitle}>{mistakes === 0 ? t("guest.well_done") : t("guest.finished_activities")}</Text>
            <Text style={styles.resultSub}>{t("guest.read_story_any_time")}</Text>
            {lesson.activities.length ? (
              <Text style={styles.resultScore}>{correctCount}/{lesson.activities.length}</Text>
            ) : null}
          </View>
          {lesson.activities.map((item, index) => {
            const ok = taskMarks[index] === "yes";
            return (
              <View key={`${item.id}-${index}`} style={[styles.resultRow, ok ? styles.resultRowOk : styles.resultRowBad]}>
                <Text style={styles.resultPrompt} numberOfLines={2}>{item.prompt}</Text>
                <Text style={[styles.resultTag, ok ? styles.resultTagOk : styles.resultTagBad]}>
                  {ok ? t("guest.tag_correct") : t("guest.tag_wrong")}
                </Text>
              </View>
            );
          })}
          <Text style={styles.keepLearning}>{t("guest.keep_learning")}</Text>
          {lesson.next_external_id ? (
            <Pressable
              onPress={() => {
                stop();
                setStage("pages");
                setPage(0);
                setTaskIndex(0);
                setPicked(null);
                setOrder([]);
                setMark("");
                setMistakes(0);
                setCorrectCount(0);
                setLoading(true);
                void directoryApi.guestLesson(lesson.next_external_id || undefined).then((row) => {
                  setLesson(row);
                  setTaskMarks((row.activities || []).map(() => null));
                  setLoading(false);
                }).catch(() => {
                  setErr(t("guest.could_not_load"));
                  setLoading(false);
                });
              }}
              style={styles.nextLesson}
            >
              <Text style={styles.nextLessonText}>{t("guest.next_lesson")} →</Text>
            </Pressable>
          ) : null}
          <View style={styles.resultActions}>
            <Pressable
              onPress={() => {
                stop();
                setStage("pages");
                setPage(0);
                setTaskIndex(0);
                setPicked(null);
                setOrder([]);
                setMark("");
              }}
              style={styles.readAgain}
            >
              <Text style={styles.readAgainText}>{t("guest.read_story_again")}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                stop();
                setStage("tasks");
                setTaskIndex(0);
                setPicked(null);
                setOrder([]);
                setMark("");
                setMistakes(0);
                setCorrectCount(0);
                setTaskMarks((lesson.activities || []).map(() => null));
              }}
              style={styles.repeatActs}
            >
              <Text style={styles.repeatActsText}>{t("guest.repeat_activities")}</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => router.push("/(auth)/register")} style={styles.saveResult}>
            <Text style={styles.saveResultText}>{t("guest.create_save_result")}</Text>
          </Pressable>
          <Text style={styles.guestNote}>{t("guest.guest_not_saved")}</Text>
        </View>
      ) : null}

      {stage === "tasks" && task ? (
        <View style={styles.card}>
          <Text style={styles.meta}>{t("guest.questions")} {taskIndex + 1} / {lesson.activities.length}</Text>
          <Text style={styles.prompt}>{task.prompt}</Text>
          {task.kind === "choice"
            ? (task.options || []).map((option, index) => (
                <Pressable key={option} onPress={() => { setPicked(index); setMark(""); }} style={[styles.option, picked === index && styles.optionOn]}>
                  <Text style={styles.optionText}>{option}</Text>
                </Pressable>
              ))
            : null}
          {task.kind === "order" ? (
            <View style={styles.wrap}>
              <Text style={styles.meta}>{t("guest.order_hint")}</Text>
              <View style={styles.row}>
                {(task.tokens || [])
                  .filter((token) => !order.includes(token.id))
                  .map((token) => (
                    <Pressable key={token.id} onPress={() => { setOrder([...order, token.id]); setMark(""); }} style={styles.option}>
                      <Text style={styles.optionText}>{token.text}</Text>
                    </Pressable>
                  ))}
              </View>
              <View style={styles.row}>
                {order.map((id) => {
                  const token = (task.tokens || []).find((item) => item.id === id);
                  return (
                    <Pressable key={id} onPress={() => setOrder(order.filter((item) => item !== id))} style={styles.optionOn}>
                      <Text style={styles.optionText}>{token?.text}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          {mark === "yes" ? <Text style={styles.good}>{t("guest.correct")}</Text> : null}
          {mark === "no" ? <Text style={styles.err}>{t("guest.try_again")}</Text> : null}
          <Pressable
            disabled={checking || (task.kind === "choice" ? picked == null : order.length === 0)}
            onPress={() => void check()}
            style={styles.gold}
          >
            <Text style={styles.goldText}>{t("guest.check")}</Text>
          </Pressable>
          <View style={styles.row}>
            <Pressable
              onPress={() => {
                setMark("");
                setPicked(null);
                setOrder([]);
                if (taskIndex === 0) setStage("pages");
                else setTaskIndex(taskIndex - 1);
              }}
              style={styles.line}
            >
              <Text style={styles.lineText}>{t("guest.previous")}</Text>
            </Pressable>
            {taskIndex < lesson.activities.length - 1 ? (
              <Pressable
                disabled={mark !== "yes" && mark !== "no"}
                onPress={() => {
                  // Require Check first — skipping unanswered must not reach a fake perfect score.
                  if (mark !== "yes" && mark !== "no") return;
                  setTaskIndex(taskIndex + 1);
                  setPicked(null);
                  setOrder([]);
                  setMark("");
                }}
                style={[styles.line, mark !== "yes" && mark !== "no" ? { opacity: 0.45 } : null]}
              >
                <Text style={styles.lineText}>{t("guest.next_page")}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {stage !== "result" ? (
        <Pressable onPress={() => router.push("/(auth)/register")} style={styles.line}>
          <Text style={styles.lineText}>{t("guest.register_more")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  backPill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: lightTokens.solid, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  backPillText: { color: lightTokens.onSolid, fontWeight: "700", fontSize: 13 },
  pick: { borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  pickTitle: { textAlign: "right", writingDirection: "rtl", fontSize: 17, lineHeight: 26, fontWeight: "800", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_700Bold" },
  pickCat: { textAlign: "right", writingDirection: "rtl", fontSize: 14, lineHeight: 22, fontWeight: "700", color: lightTokens.ink },
  pickMeta: { textAlign: "right", writingDirection: "rtl", fontSize: 13, lineHeight: 20, color: lightTokens.muted },
  title: { fontSize: 22, fontWeight: "700", color: lightTokens.ink, textAlign: "right", writingDirection: "rtl" },
  meta: { color: lightTokens.muted, fontSize: 12 },
  card: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 10 },
  image: { width: "100%", height: 180, borderRadius: 16, backgroundColor: lightTokens.bg },
  body: { fontSize: 20, lineHeight: 34, color: lightTokens.ink, textAlign: "right", writingDirection: "rtl", fontFamily: "IBMPlexSansArabic_600SemiBold" },
  prompt: { fontSize: 16, lineHeight: 26, color: lightTokens.ink, textAlign: "right", writingDirection: "rtl" },
  option: { borderRadius: 14, borderWidth: 1, borderColor: lightTokens.line, padding: 10 },
  optionOn: { borderRadius: 14, borderWidth: 1, borderColor: lightTokens.brand, backgroundColor: lightTokens.brandSoft, padding: 10 },
  optionText: { color: lightTokens.ink, textAlign: "right", writingDirection: "rtl" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  gold: { borderRadius: 16, backgroundColor: lightTokens.select, alignItems: "center", paddingVertical: 12, paddingHorizontal: 14 },
  goldText: { fontWeight: "800", color: lightTokens.onSelect },
  line: { borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, alignItems: "center", paddingVertical: 12, paddingHorizontal: 14 },
  lineText: { fontWeight: "700", color: lightTokens.brandDeep },
  off: { opacity: 0.4 },
  err: { color: lightTokens.rose, fontSize: 13 },
  good: { color: lightTokens.good, fontWeight: "700" },
  resultCard: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 16, gap: 10 },
  resultHero: { alignItems: "center", gap: 6, paddingBottom: 4 },
  resultTitle: { fontSize: 20, fontWeight: "800", color: lightTokens.ink, textAlign: "center" },
  resultSub: { fontSize: 13, color: lightTokens.muted, textAlign: "center" },
  resultScore: { fontSize: 36, fontWeight: "800", color: lightTokens.good, marginTop: 4 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 12 },
  resultRowOk: { backgroundColor: lightTokens.goodSoft },
  resultRowBad: { backgroundColor: lightTokens.roseSoft },
  resultPrompt: { flex: 1, fontSize: 14, lineHeight: 22, color: lightTokens.ink, textAlign: "right", writingDirection: "rtl", fontFamily: "IBMPlexSansArabic_600SemiBold" },
  resultTag: { fontSize: 12, fontWeight: "800" },
  resultTagOk: { color: lightTokens.good },
  resultTagBad: { color: lightTokens.rose },
  keepLearning: { color: lightTokens.good, fontWeight: "700", textAlign: "center", marginTop: 4 },
  nextLesson: { backgroundColor: lightTokens.brandDeep, borderRadius: 18, alignItems: "center", paddingVertical: 14 },
  nextLessonText: { color: lightTokens.onBrand, fontWeight: "800", fontSize: 15 },
  resultActions: { flexDirection: "row", gap: 8 },
  readAgain: { flex: 1, backgroundColor: lightTokens.skySoft, borderRadius: 16, alignItems: "center", paddingVertical: 12, paddingHorizontal: 8 },
  readAgainText: { color: lightTokens.sky, fontWeight: "800", fontSize: 12, textAlign: "center" },
  repeatActs: { flex: 1, borderWidth: 1, borderColor: lightTokens.line, borderRadius: 16, alignItems: "center", paddingVertical: 12, paddingHorizontal: 8 },
  repeatActsText: { color: lightTokens.ink, fontWeight: "800", fontSize: 12, textAlign: "center" },
  saveResult: { borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, alignItems: "center", paddingVertical: 12 },
  saveResultText: { color: lightTokens.brandDeep, fontWeight: "800", fontSize: 13 },
  guestNote: { color: lightTokens.muted, fontSize: 11, textAlign: "center" },
});
