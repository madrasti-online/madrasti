/**
 * Live Quran dash + player. Verses, reciter, audio, and homework come from the Quran API.
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { router, type Href } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { userMessageFromError } from "../../../api/client";
import { quranApi, type QuranPlayerPayload, type QuranPlayerVerse } from "../../../api/quran";
import { QuranRecorder } from "../../../components/quran/QuranRecorder";
import { useI18n } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SMuted } from "./parts";
import { SelfQuranDash } from "./SelfQuranDash";
import { usePlayerFocus } from "./focusMode";
import { SelfQuranPlayer } from "./SelfQuranPlayer";
import type { SelfQuranPlan, SelfVerseMarks } from "./types";

const SETUP_QURAN = "/(auth)/setup-quran" as Href;

type ReciterRow = { id: number; name_en: string; name_ar?: string | null };

function verseWords(verse: QuranPlayerVerse): string[] {
  const words = (verse.words || [])
    .filter((w) => !w.char_type_name || w.char_type_name === "word")
    .map((w) => String(w.text_uthmani || "").trim())
    .filter(Boolean);
  if (words.length) return words;
  return String(verse.text_uthmani || "")
    .split(/\s+/)
    .filter(Boolean);
}

function chapterOf(key: string | undefined): number | null {
  const n = Number(String(key || "").split(":")[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function emptyMarks(n: number): SelfVerseMarks[] {
  return Array.from({ length: n }, () => ({ practised: false, self: false, parent: false }));
}

function planFromPlayer(
  player: QuranPlayerPayload,
  verses: QuranPlayerVerse[],
  reciter: string,
  extra: Partial<SelfQuranPlan>,
): SelfQuranPlan {
  return {
    surah: player.chapter.name_simple || `Surah ${player.chapter.chapter_number}`,
    surahAr: player.chapter.name_arabic || player.chapter.name_simple || "",
    reciter,
    verses: verses.map(verseWords),
    verseNumbers: verses.map((v) => v.verse_number),
    marks: emptyMarks(verses.length),
    ...extra,
  };
}

export function LiveQuran({
  homeworkId,
  onClosePlayer,
}: {
  homeworkId?: number | null;
  onClosePlayer?: () => void;
}) {
  const { colors } = useTheme();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [plan, setPlan] = useState<SelfQuranPlan | null>(null);
  const [reciters, setReciters] = useState<ReciterRow[]>([]);
  const [playerPayload, setPlayerPayload] = useState<QuranPlayerPayload | null>(null);
  const [verses, setVerses] = useState<QuranPlayerVerse[]>([]);
  const [playingOpen, setPlayingOpen] = useState(false);
  const [verse, setVerse] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [word, setWord] = useState(-1);
  const [repeat, setRepeat] = useState(false);
  const [group, setGroup] = useState(false);
  const [hide, setHide] = useState(false);
  const [reps, setReps] = useState(1);
  const [recording, setRecording] = useState(false);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [schoolMode, setSchoolMode] = useState(false);
  const [marks, setMarks] = useState<SelfVerseMarks[]>([]);
  const audioRef = useRef<AudioPlayer | null>(null);
  usePlayerFocus(playingOpen && Boolean(plan));
  const stopAt = useRef<number | null>(null);
  const reciterId = useRef<number | undefined>(undefined);

  const stopAudio = useCallback(() => {
    const p = audioRef.current;
    audioRef.current = null;
    setPlaying(false);
    setWord(-1);
    if (p) p.remove();
  }, []);

  const loadDash = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [today, reciterRes] = await Promise.all([
        quranApi.meToday().catch(() => null),
        quranApi.meReciters().catch(() => ({ reciters: [] as ReciterRow[] })),
      ]);
      const rows = reciterRes.reciters || [];
      setReciters(rows);
      const programme = (today?.programme || null) as Record<string, unknown> | null;
      const queue = (today?.queue || null) as Record<string, unknown> | null;
      const keys = Array.isArray(queue?.all) ? (queue?.all as string[]) : [];
      const newKeys = Array.isArray(queue?.new) ? (queue?.new as string[]) : [];
      const recentKeys = Array.isArray(queue?.recent) ? (queue?.recent as string[]) : [];
      const olderKeys = Array.isArray(queue?.older) ? (queue?.older as string[]) : [];
      const chosenId = Number(programme?.reciter_id || 0) || undefined;
      reciterId.current = chosenId;
      const chosen = rows.find((r) => r.id === chosenId);
      const reciterName = chosen ? (ar && chosen.name_ar ? chosen.name_ar : chosen.name_en) : rows[0] ? (ar && rows[0].name_ar ? rows[0].name_ar : rows[0].name_en) : "";
      if (!programme || !keys.length) {
        setPlan(null);
        setPlayerPayload(null);
        setVerses([]);
        return;
      }
      const chapter = chapterOf(keys[0]) || Number(programme.goal_chapter || programme.start_surah || 0);
      if (!chapter) {
        setPlan(null);
        return;
      }
      const payload = await quranApi.mePlayerChapter(chapter, chosenId);
      const wanted = new Set(keys);
      const picked = (payload.verses || []).filter((v) => wanted.has(v.verse_key)).sort((a, b) => a.verse_number - b.verse_number);
      const useVerses = picked.length ? picked : payload.verses || [];
      setPlayerPayload(payload);
      setVerses(useVerses);
      const todayIdx = useVerses.map((v, i) => (newKeys.includes(v.verse_key) ? i : -1)).filter((i) => i >= 0);
      // todayIdx is computed after verses are sorted by ayah number.
      setMarks(emptyMarks(useVerses.length));
      setPlan(
        planFromPlayer(payload, useVerses, reciterName, {
          target: [...keys].sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1])).join(" · "),
          today: todayIdx,
          recent: [...recentKeys].sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1])).join(" · "),
          older: [...olderKeys].sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1])).join(" · "),
        }),
      );
    } catch (e) {
      setErr(userMessageFromError(e, ar ? "تعذّر تحميل القرآن" : "Could not load Quran"));
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, [ar]);

  useEffect(() => {
    if (homeworkId) {
      setLoading(false);
      return () => stopAudio();
    }
    void loadDash();
    return () => stopAudio();
  }, [homeworkId, loadDash, stopAudio]);

  const openPlayer = async (assignmentId?: number | null) => {
    setErr("");
    stopAudio();
    try {
      if (assignmentId) {
        let row = await quranApi.studentHomeworkGet(assignmentId);
        let sid = row.session?.id ? Number(row.session.id) : null;
        if (!sid) {
          const started = await quranApi.studentStartSession(assignmentId);
          sid = Number(started.session?.id);
          row = await quranApi.studentHomeworkGet(assignmentId);
        }
        if (!row.player?.verses?.length) throw new Error(ar ? "المشغّل غير جاهز" : "Player not ready");
        setSchoolMode(true);
        setSessionId(sid);
        setPlayerPayload(row.player);
        setVerses(row.player.verses);
        setMarks(emptyMarks(row.player.verses.length));
        setPlan(
          planFromPlayer(row.player, row.player.verses, plan?.reciter || "", {
            target: String(row.assignment?.title || ""),
          }),
        );
      } else {
        const started = await quranApi.meStartSession();
        const sid = Number(started.session?.id);
        if (!sid) throw new Error(ar ? "لا توجد جلسة" : "No session");
        const row = await quranApi.meGetSession(sid);
        if (!row.player?.verses?.length) throw new Error(row.player?.error || (ar ? "المشغّل غير جاهز" : "Player not ready"));
        setSchoolMode(false);
        setSessionId(sid);
        setPlayerPayload(row.player);
        setVerses(row.player.verses);
        setMarks(emptyMarks(row.player.verses.length));
        setPlan(planFromPlayer(row.player, row.player.verses, plan?.reciter || row.player.reciter?.name_en || "", {}));
      }
      setVerse(0);
      setHide(false);
      setRecording(false);
      setPlayingOpen(true);
    } catch (e) {
      setErr(userMessageFromError(e, ar ? "تعذّر بدء الجلسة" : "Could not start the session"));
    }
  };

  useEffect(() => {
    if (homeworkId) void openPlayer(homeworkId);
    // Open the assigned homework player once when the id is provided.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeworkId]);

  const playCurrent = async () => {
    const payload = playerPayload;
    const current = verses[verse];
    const url = payload?.audio?.audio_url;
    if (!payload || !current || !url) return;
    try {
      if (playing && audioRef.current) {
        audioRef.current.pause();
        setPlaying(false);
        return;
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      if (!audioRef.current) {
        const player = createAudioPlayer({ uri: url });
        player.addListener("playbackStatusUpdate", (st) => {
          setPlaying(!!st.playing);
          const ms = (st.currentTime || 0) * 1000;
          if (stopAt.current != null && ms >= stopAt.current) {
            player.pause();
            setPlaying(false);
            setWord(-1);
            if (repeat) void playCurrent();
          }
          const ts = (payload.timestamps || []).find((t) => t.verse_key === current.verse_key || t.verse_number === current.verse_number);
          const segs = ts?.segments || [];
          let hit = -1;
          segs.forEach((seg, i) => {
            const start = Number(seg[1]);
            const end = Number(seg[2]);
            if (Number.isFinite(start) && ms >= start && (!Number.isFinite(end) || ms <= end)) hit = i;
          });
          if (hit >= 0) setWord(hit);
          if (st.didJustFinish) {
            setPlaying(false);
            setWord(-1);
          }
        });
        audioRef.current = player;
      }
      const ts = (payload.timestamps || []).find((t) => t.verse_key === current.verse_key || t.verse_number === current.verse_number);
      if (ts?.timestamp_from != null) {
        stopAt.current = ts.timestamp_to != null ? Number(ts.timestamp_to) : null;
        await audioRef.current.seekTo(Math.max(0, Number(ts.timestamp_from)) / 1000);
      } else {
        stopAt.current = null;
      }
      audioRef.current.play();
    } catch (e) {
      setErr(e instanceof Error ? e.message : ar ? "تعذّر تشغيل التلاوة" : "Could not play recitation");
    }
  };

  const setReciter = async (name: string) => {
    const row = reciters.find((r) => r.name_en === name || r.name_ar === name);
    if (!row) return;
    reciterId.current = row.id;
    setPlan((p) => (p ? { ...p, reciter: ar && row.name_ar ? row.name_ar : row.name_en } : p));
    try {
      await quranApi.meAdjustProgramme({ reciter_id: row.id });
      await loadDash();
      if (playingOpen && sessionId && !schoolMode) await openPlayer(null);
    } catch (e) {
      setErr(userMessageFromError(e, ar ? "تعذّر تغيير القارئ" : "Could not change reciter"));
    }
  };

  if (loading) {
    return (
      <View style={{ padding: 24, alignItems: "center" }}>
        <ActivityIndicator color={colors.brand} />
      </View>
    );
  }

  if (playingOpen && plan) {
    const livePlan = { ...plan, marks: marks.length ? marks : plan.marks };
    return (
      <View>
        <SelfQuranPlayer
          plan={livePlan}
          verse={verse}
          playing={playing}
          word={word}
          repeat={repeat}
          group={group}
          hide={hide}
          reps={reps}
          recording={recording}
          reciters={reciters.map((r) => (ar && r.name_ar ? r.name_ar : r.name_en))}
          onClose={() => {
            stopAudio();
            setPlayingOpen(false);
            setRecording(false);
            onClosePlayer?.();
            void loadDash();
          }}
          onBookmark={() => undefined}
          onSetReciter={(name) => void setReciter(name)}
          onVerse={(delta) => {
            stopAudio();
            setVerse((n) => Math.max(0, Math.min(verses.length - 1, n + delta)));
          }}
          onPlay={() => void playCurrent()}
          onToggle={(k) => {
            if (k === "repeat") setRepeat((v) => !v);
            if (k === "group") setGroup((v) => !v);
            if (k === "hide") setHide((v) => !v);
          }}
          onReps={setReps}
          onRecord={() => setRecording((v) => !v)}
          onMark={(i, kind) => {
            setMarks((rows) => {
              const next = rows.slice();
              const cur = next[i] || { practised: false, self: false, parent: false };
              next[i] = kind === "practised" ? { ...cur, practised: true } : { ...cur, self: true };
              return next;
            });
            if (kind === "self" && sessionId && !schoolMode) {
              void quranApi.meSelfAssess(sessionId, "mastered").catch(() => undefined);
            }
          }}
          recordingPlayer={
            recording && sessionId ? (
              <QuranRecorder
                submitLabel={ar ? "إرسال التسجيل" : "Send recording"}
                onUpload={async (form) => {
                  if (schoolMode) {
                    await quranApi.studentUploadRecording(sessionId, form);
                    await quranApi.studentSubmit(sessionId);
                  } else {
                    await quranApi.meUploadRecording(sessionId, form);
                  }
                }}
                onSubmitted={() => setRecording(false)}
              />
            ) : undefined
          }
          labels={{
            demo: "",
            closePlayer: ar ? "إغلاق" : "Close player",
            ayah: ar ? "آية" : "Ayah",
            play: ar ? "تشغيل" : "Play",
            pause: ar ? "إيقاف" : "Pause",
          }}
        />
        {err ? <SMuted style={{ textAlign: "right" }}>{err}</SMuted> : null}
      </View>
    );
  }

  if (!plan) {
    return (
      <View style={{ gap: 12 }}>
        <SMuted style={{ textAlign: "right" }}>
          {err || (ar ? "لا يوجد برنامج قرآن على الخادم بعد." : "No Quran programme is on the server yet.")}
        </SMuted>
        <SBtn variant="primary" label={ar ? "تعديل الخطة" : "Edit plan"} onPress={() => router.push(SETUP_QURAN)} />
      </View>
    );
  }

  return (
    <View>
      {err ? <SMuted style={{ textAlign: "right", marginBottom: 8 }}>{err}</SMuted> : null}
      <SelfQuranDash
        plan={{ ...plan, marks: marks.length ? marks : plan.marks }}
        reciters={reciters.map((r) => (ar && r.name_ar ? r.name_ar : r.name_en))}
        onSetReciter={(name) => void setReciter(name)}
        onStartQuran={() => void openPlayer(null)}
        onOpenVerse={(i) => {
          void openPlayer(null).then(() => setVerse(i));
        }}
        labels={{
          currentSurah: ar ? "السورة الحالية" : "Current Surah",
          target: ar ? "الهدف" : "Target",
          todaysNewVerses: ar ? "آيات اليوم الجديدة" : "Today's new verses",
          ayah: ar ? "آية" : "Ayah",
          and: ar ? "و" : "&",
          continueMemorisation: ar ? "متابعة الحفظ" : "Continue memorisation",
          recentRevision: ar ? "مراجعة قريبة" : "Recent revision",
          everyTwoDays: plan.recent ? "" : ar ? "لا مراجعة قريبة اليوم" : "No recent revision today",
          olderRevision: ar ? "مراجعة أقدم" : "Older revision",
          olderSub: plan.older || (ar ? "لا مراجعة أقدم اليوم" : "No older revision today"),
          personalPlan: ar ? "الخطة الشخصية" : "Personal plan",
          personalPlanSub: plan.target || "",
          reciter: ar ? "القارئ" : "Reciter",
          verseStatus: ar ? "حالة الآيات" : "Verse status",
          practised: ar ? "تدرّب" : "Practised",
          selfReported: ar ? "أبلغ بنفسه" : "Self-reported",
          parentConfirmed: ar ? "أكّده ولي الأمر" : "Parent-confirmed",
          note: ar
            ? "التدريب والإبلاغ الذاتي غير موثّقين. ولي الأمر فقط يؤكد الحفظ."
            : "Practice and self-reports are not verified. Only a parent can confirm memorisation.",
        }}
      />
    </View>
  );
}
