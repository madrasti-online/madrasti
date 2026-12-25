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
import { SelfQuranDash, type QuranSurahCard } from "./SelfQuranDash";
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
  onPlayerOpen,
}: {
  homeworkId?: number | null;
  onClosePlayer?: () => void;
  onPlayerOpen?: (open: boolean) => void;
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
  const [surahChapters, setSurahChapters] = useState<number[]>([]);
  const [surahIndex, setSurahIndex] = useState(0);
  const [surahCards, setSurahCards] = useState<QuranSurahCard[]>([]);
  const queueRef = useRef({
    keys: [] as string[],
    newKeys: [] as string[],
    recent: [] as string[],
    older: [] as string[],
    reciterName: "",
  });
  const audioRef = useRef<AudioPlayer | null>(null);
  usePlayerFocus(playingOpen && Boolean(plan));
  useEffect(() => {
    onPlayerOpen?.(playingOpen && Boolean(plan));
  }, [playingOpen, plan, onPlayerOpen]);
  const stopAt = useRef<number | null>(null);
  const reciterId = useRef<number | undefined>(undefined);
  const playState = useRef({ repeat, group, verse, verses, payload: playerPayload, playing });
  // Verse index is owned by playback and the jump handlers. Copying React state
  // back over it on every render drops the verse that just finished.
  playState.current.repeat = repeat;
  playState.current.group = group;
  playState.current.verses = verses;
  playState.current.payload = playerPayload;
  playState.current.playing = playing;
  const playVerseAt = useRef<(index: number) => Promise<void>>(async () => undefined);
  const wordClip = useRef(false);
  const clipDone = useRef(false);

  const stopAudio = useCallback(() => {
    const p = audioRef.current;
    audioRef.current = null;
    setPlaying(false);
    setWord(-1);
    if (p) p.remove();
  }, []);

  const showSurah = useCallback(
    async (chapter: number, chapters: number[], full = false) => {
      const queue = queueRef.current;
      const payload = await quranApi.mePlayerChapter(chapter, reciterId.current);
      const wanted = new Set(full ? [] : queue.keys.filter((key) => chapterOf(key) === chapter));
      const picked = (payload.verses || [])
        .filter((v) => wanted.has(v.verse_key))
        .sort((a, b) => a.verse_number - b.verse_number);
      const useVerses = picked.length ? picked : payload.verses || [];
      const chapterKeys = queue.keys.filter((key) => chapterOf(key) === chapter);
      setSurahChapters(chapters);
      setPlayerPayload(payload);
      setVerses(useVerses);
      const todayIdx = useVerses.map((v, i) => (queue.newKeys.includes(v.verse_key) ? i : -1)).filter((i) => i >= 0);
      setMarks(emptyMarks(useVerses.length));
      setPlan(
        planFromPlayer(payload, useVerses, queue.reciterName, {
          target: chapterKeys
            .map((key) => key.split(":")[1])
            .filter(Boolean)
            .join(" · "),
          today: todayIdx,
          recent: queue.recent
            .filter((key) => chapterOf(key) === chapter)
            .map((key) => key.split(":")[1])
            .join(" · "),
          older: queue.older
            .filter((key) => chapterOf(key) === chapter)
            .map((key) => key.split(":")[1])
            .join(" · "),
        }),
      );
    },
    [],
  );

  const loadDash = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [today, reciterRes, library] = await Promise.all([
        quranApi.meToday().catch(() => null),
        quranApi.meReciters().catch(() => ({ reciters: [] as ReciterRow[] })),
        quranApi.meChapters().catch(() => ({ chapters: [] })),
      ]);
      setSurahCards(
        (library.chapters || []).map((row) => ({
          chapter: row.chapter_number,
          name: row.name_simple || `Surah ${row.chapter_number}`,
          nameAr: row.name_arabic || row.name_simple || "",
          ayahs: row.verses_count,
          place: row.revelation_place === "makkah" ? (ar ? "مكية" : "Makkah") : row.revelation_place === "madinah" ? (ar ? "مدنية" : "Madinah") : "",
        })),
      );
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
      queueRef.current = { keys, newKeys, recent: recentKeys, older: olderKeys, reciterName };
      const libraryChapters = (library.chapters || []).map((row) => row.chapter_number).filter((n) => n > 0);
      if (!programme || !keys.length) {
        if (!libraryChapters.length) {
          setPlan(null);
          setPlayerPayload(null);
          setVerses([]);
          setSurahChapters([]);
          return;
        }
        setSurahIndex(0);
        await showSurah(libraryChapters[0]!, libraryChapters, true);
        return;
      }
      const chapters = [...new Set(keys.map((key) => chapterOf(key)).filter((n): n is number => Boolean(n)))];
      const chapter = chapters[0] || Number(programme.goal_chapter || programme.start_surah || 0);
      if (!chapter) {
        setPlan(null);
        return;
      }
      setSurahIndex(Math.max(0, libraryChapters.indexOf(chapter)));
      await showSurah(chapter, libraryChapters.length ? libraryChapters : chapters);
    } catch (e) {
      setErr(userMessageFromError(e, ar ? "تعذّر تحميل القرآن" : "Could not load Quran"));
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, [ar, showSurah]);

  useEffect(() => {
    if (homeworkId) {
      setLoading(false);
      return () => stopAudio();
    }
    void loadDash();
    return () => stopAudio();
  }, [homeworkId, loadDash, stopAudio]);

  const openChapterPlayer = async (chapter: number, chapters: number[]) => {
    setErr("");
    stopAudio();
    await showSurah(chapter, chapters, true);
    setVerse(0);
    playState.current.verse = 0;
    setHide(false);
    setRecording(false);
    setPlayingOpen(true);
  };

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
        const chapter = surahChapters[surahIndex] || 0;
        const chapters = surahChapters.length ? surahChapters : chapter ? [chapter] : [];
        try {
          const started = await quranApi.meStartSession();
          const sid = Number(started.session?.id);
          if (!sid) throw new Error(ar ? "لا توجد جلسة" : "No session");
          const row = await quranApi.meGetSession(sid);
          if (!row.player?.verses?.length) throw new Error(row.player?.error || (ar ? "المشغّل غير جاهز" : "Player not ready"));
          setSchoolMode(false);
          setSessionId(sid);
          const sessionChapter = chapter || row.player.chapter.chapter_number;
          const payload =
            sessionChapter && sessionChapter !== row.player.chapter.chapter_number
              ? await quranApi.mePlayerChapter(sessionChapter, reciterId.current)
              : row.player;
          const useVerses = payload.verses || [];
          setPlayerPayload(payload);
          setVerses(useVerses);
          setMarks(emptyMarks(useVerses.length));
          setPlan(planFromPlayer(payload, useVerses, plan?.reciter || payload.reciter?.name_en || "", {}));
        } catch (sessionErr) {
          if (!chapter) throw sessionErr;
          await openChapterPlayer(chapter, chapters);
          return;
        }
      }
      setVerse(0);
      playState.current.verse = 0;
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

  const ensurePlayer = (url: string) => {
    if (audioRef.current) return audioRef.current;
    const player = createAudioPlayer({ uri: url });
    player.addListener("playbackStatusUpdate", (st) => {
      setPlaying(!!st.playing);
      const ms = (st.currentTime || 0) * 1000;
      const live = playState.current;
      const verseNow = live.verses[live.verse];
      const finishClip = () => {
        if (clipDone.current) return;
        clipDone.current = true;
        player.pause();
        setPlaying(false);
        setWord(-1);
        stopAt.current = null;
        if (wordClip.current) {
          wordClip.current = false;
          return;
        }
        if (live.repeat) {
          void playVerseAt.current(live.verse);
          return;
        }
        if (live.group) {
          const next = live.verse + 1 < live.verses.length ? live.verse + 1 : 0;
          playState.current.verse = next;
          setVerse(next);
          void playVerseAt.current(next);
        }
      };
      if (stopAt.current != null && ms >= stopAt.current) {
        finishClip();
        return;
      }
      if (!wordClip.current) {
        const ts = (live.payload?.timestamps || []).find((t) => t.verse_key === verseNow?.verse_key || t.verse_number === verseNow?.verse_number);
        const segs = ts?.segments || [];
        let hit = -1;
        segs.forEach((seg, i) => {
          const start = Number(seg[1]);
          const end = Number(seg[2]);
          if (Number.isFinite(start) && ms >= start && (!Number.isFinite(end) || ms <= end)) hit = i;
        });
        if (hit >= 0) setWord(hit);
      }
      if (st.didJustFinish) finishClip();
    });
    audioRef.current = player;
    return player;
  };

  const playWord = async (index: number) => {
    const payload = playState.current.payload;
    const current = playState.current.verses[playState.current.verse];
    const url = payload?.audio?.audio_url;
    if (!payload || !current || !url) return;
    const ts = (payload.timestamps || []).find((t) => t.verse_key === current.verse_key || t.verse_number === current.verse_number);
    const seg = (ts?.segments || [])[index];
    const start = seg ? Number(seg[1]) : Number(ts?.timestamp_from);
    const end = seg ? Number(seg[2]) : Number(ts?.timestamp_to);
    if (!Number.isFinite(start)) {
      void playCurrent();
      return;
    }
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = ensurePlayer(url);
      wordClip.current = true;
      clipDone.current = false;
      stopAt.current = Number.isFinite(end) ? end : start + 900;
      await player.seekTo(Math.max(0, start) / 1000);
      setWord(index);
      player.play();
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : ar ? "تعذّر تشغيل التلاوة" : "Could not play recitation");
    }
  };

  const playVerseAtIndex = async (index: number) => {
    const payload = playState.current.payload;
    const current = playState.current.verses[index];
    const url = payload?.audio?.audio_url;
    if (!payload || !current || !url) return;
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = ensurePlayer(url);
      wordClip.current = false;
      clipDone.current = false;
      playState.current.verse = index;
      setVerse(index);
      const ts = (payload.timestamps || []).find((t) => t.verse_key === current.verse_key || t.verse_number === current.verse_number);
      if (ts?.timestamp_from != null) {
        stopAt.current = ts.timestamp_to != null ? Number(ts.timestamp_to) : null;
        await player.seekTo(Math.max(0, Number(ts.timestamp_from)) / 1000);
      } else {
        stopAt.current = null;
      }
      player.play();
      setPlaying(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : ar ? "تعذّر تشغيل التلاوة" : "Could not play recitation");
    }
  };
  playVerseAt.current = playVerseAtIndex;

  const playCurrent = async () => {
    if (playState.current.playing && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }
    await playVerseAtIndex(playState.current.verse);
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
          chapter={playerPayload?.chapter.chapter_number}
          verseKey={verses[verse]?.verse_key}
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
            setVerse((n) => {
              const next = Math.max(0, Math.min(verses.length - 1, n + delta));
              playState.current.verse = next;
              return next;
            });
          }}
          onJump={(index) => {
            stopAudio();
            const next = Math.max(0, Math.min(verses.length - 1, index));
            playState.current.verse = next;
            setVerse(next);
          }}
          onWord={(index) => void playWord(index)}
          onPlay={() => void playCurrent()}
          onRestart={() => {
            stopAudio();
            void playVerseAt.current(playState.current.verse);
          }}
          onRepeatMode={(mode) => {
            setRepeat(mode === "one");
            setGroup(mode !== "one");
            playState.current.repeat = mode === "one";
            playState.current.group = mode !== "one";
          }}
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
            closePlayer: ar ? "خروج" : "Exit",
            ayah: ar ? "آية" : "Ayah",
            play: ar ? "تشغيل" : "Play",
            pause: ar ? "إيقاف" : "Pause",
            listen: ar ? "استماع" : "Listen",
            ayahs: ar ? "الآيات" : "Ayahs",
            repeat: ar ? "تكرار" : "Repeat",
            memorise: ar ? "احفظ" : "Memorise",
            recordMenu: ar ? "تسجيل" : "Record",
            one: ar ? "واحدة" : "One",
            range: ar ? "مدى" : "Range",
            all: ar ? "الكل" : "All",
            verseRepeat: ar ? "آية" : "Verse",
            groupRepeat: ar ? "مجموعة" : "Group",
            allRepeat: ar ? "الكل" : "All",
            newItem: ar ? "جديد" : "New",
            continueItem: ar ? "متابعة" : "Continue",
            testItem: ar ? "اختبار" : "Test",
            saved: ar ? "محفوظ" : "Saved",
            compare: ar ? "مقارنة" : "Compare",
            translate: ar ? "ترجمة" : "Translate",
            translationOff: ar ? "إيقاف" : "Off",
            changeTranslation: ar ? "تغيير اللغة" : "Change language",
            cancelTranslation: ar ? "إيقاف الترجمة" : "Turn translation off",
            chooseTranslation: ar ? "اختر اللغة" : "Choose language",
            tapWord: ar ? "اضغط أي كلمة لتسمعها" : "Tap a word to hear it",
            stop: ar ? "إيقاف" : "Stop",
            recordTab: ar ? "تسجيل" : "Record",
            record: ar ? "تسجيل" : "Record",
            stopRecording: ar ? "إيقاف التسجيل" : "Stop recording",
            repeatVerse: ar ? "كرّر الآية" : "Repeat verse",
            hideText: ar ? "أخفِ النص" : "Hide text",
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
        surahs={surahCards}
        selectedChapter={surahChapters[surahIndex]}
        onSelectSurah={(chapter) => {
          const chapters = surahCards.map((row) => row.chapter);
          const next = Math.max(0, surahCards.findIndex((row) => row.chapter === chapter));
          setSurahIndex(next);
          setSurahChapters(chapters);
          void openChapterPlayer(chapter, chapters).catch((e) => {
            setErr(userMessageFromError(e, ar ? "تعذّر فتح السورة" : "Could not open this surah"));
          });
        }}
        plan={{ ...plan, marks: marks.length ? marks : plan.marks }}
        reciters={reciters.map((r) => (ar && r.name_ar ? r.name_ar : r.name_en))}
        onSetReciter={(name) => void setReciter(name)}
        onStartQuran={() => void openPlayer(null)}
        onOpenVerse={(i) => {
          const chapter = surahChapters[surahIndex] || surahCards[0]?.chapter || 0;
          const chapters = surahChapters.length ? surahChapters : surahCards.map((row) => row.chapter);
          void openChapterPlayer(chapter, chapters)
            .then(() => {
              playState.current.verse = i;
              setVerse(i);
            })
            .catch((e) => {
              setErr(userMessageFromError(e, ar ? "تعذّر فتح السورة" : "Could not open this surah"));
            });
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
          surahs: ar ? "السور" : "Surahs",
          previous: ar ? "السابق" : "Previous",
          next: ar ? "التالي" : "Next",
          page: ar ? "صفحة" : "Page",
        }}
      />
    </View>
  );
}
