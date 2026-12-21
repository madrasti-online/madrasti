import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from "expo-audio";
import {
  BookOpen,
  Brain,
  ChevronLeft,
  ClipboardCheck,
  EyeOff,
  GitCompare,
  Headphones,
  Languages,
  LogOut,
  Mic,
  Play,
  Repeat2,
  Sparkles,
  Square,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";

import { directoryApi, type GuestQuran as GuestQuranData, type GuestQuranPart, type GuestTranslation } from "../api/directory";
import { QuranLessonMenu, type QuranDockSub } from "../components/quran/QuranLessonMenu";
import { useI18n } from "../i18n";
import { useHasFocusDock, useSetFocusDock } from "../screens/self/learning/focusMode";
import { arabicAlign, rtlRow } from "../i18n/arabicLayout";
import { lightTokens } from "../theme/designTokens";

const SURAH_PAGE = 7;
const EDITION_KEY = "guest-quran-edition";
/** Smaller default so more ayahs fit one screen without scrolling. */
const FONT_SIZES = [16, 18, 20, 22, 26] as const;
const DEFAULT_FONT = 18;
const FONT_KEY = "guest-quran-font-size";

function ayahsPerPage(fontSize: number): number {
  if (fontSize <= 16) return 5;
  if (fontSize <= 18) return 4;
  if (fontSize <= 22) return 3;
  return 2;
}

const RTL_LANGUAGE = /arabic|urdu|persian|farsi|hebrew|divehi|pashto|sindhi|uyghur|uighur|dari|kurdish/i;

const FLAGS: Record<string, string> = {
  english: "🇬🇧", arabic: "🇸🇦", urdu: "🇵🇰", french: "🇫🇷", spanish: "🇪🇸", german: "🇩🇪",
  turkish: "🇹🇷", indonesian: "🇮🇩", malay: "🇲🇾", bengali: "🇧🇩", hindi: "🇮🇳", persian: "🇮🇷",
  farsi: "🇮🇷", russian: "🇷🇺", chinese: "🇨🇳", japanese: "🇯🇵", korean: "🇰🇷", italian: "🇮🇹",
  portuguese: "🇵🇹", dutch: "🇳🇱", swedish: "🇸🇪", norwegian: "🇳🇴", danish: "🇩🇰", finnish: "🇫🇮",
  polish: "🇵🇱", romanian: "🇷🇴", greek: "🇬🇷", albanian: "🇦🇱", bosnian: "🇧🇦", somali: "🇸🇴",
  swahili: "🇰🇪", hausa: "🇳🇬", pashto: "🇦🇫", kurdish: "🇮🇶", hebrew: "🇮🇱", thai: "🇹🇭",
  vietnamese: "🇻🇳", tamil: "🇱🇰", uzbek: "🇺🇿", azerbaijani: "🇦🇿", kazakh: "🇰🇿",
};

function placeName(place: string | null | undefined, t: (key: string) => string): string {
  const key = (place || "").trim().toLowerCase();
  if (key === "makkah" || key === "mecca") return t("guest.makkah");
  if (key === "madinah" || key === "medina") return t("guest.madinah");
  return "";
}

function flagFor(language: string): string {
  const key = language.toLowerCase();
  const hit = Object.keys(FLAGS).find((name) => key.includes(name));
  return hit ? FLAGS[hit] : "🌐";
}

function releasePlayer(player: AudioPlayer | null) {
  if (!player) return;
  try {
    player.pause();
  } catch {
    /* already stopped */
  }
  try {
    player.remove();
  } catch {
    /* already released */
  }
}

type PlayOpts = { fromMs?: number; stopAt?: number | null; follow?: boolean };

function stampFor(data: GuestQuranData, verse: GuestQuranData["verses"][number]) {
  return data.timestamps.find((item) => item.verse_key === verse.verse_key || item.verse_number === verse.verse_number);
}

function pageStartMs(data: GuestQuranData, page: number, per: number): number {
  const verse = data.verses[page * per];
  if (!verse) return 0;
  const from = Number(stampFor(data, verse)?.timestamp_from);
  return Number.isFinite(from) ? from : 0;
}

function pageEndMs(data: GuestQuranData, page: number, per: number): number | null {
  const verse = data.verses[Math.min(data.verses.length, page * per + per) - 1];
  if (!verse) return null;
  const to = Number(stampFor(data, verse)?.timestamp_to);
  return Number.isFinite(to) ? to : null;
}

function wordSpan(data: GuestQuranData, verse: GuestQuranData["verses"][number], position: number) {
  const stamp = stampFor(data, verse);
  for (const segment of stamp?.segments || []) {
    if (segment.length < 3) continue;
    if (Number(segment[0]) !== position) continue;
    const from = Number(segment[1]);
    const to = Number(segment[2]);
    if (!Number.isFinite(from)) return null;
    return { from, to: Number.isFinite(to) ? to : from + 900 };
  }
  const from = Number(stamp?.timestamp_from);
  const to = Number(stamp?.timestamp_to);
  if (!Number.isFinite(from)) return null;
  return { from, to: Number.isFinite(to) ? to : from + 2500 };
}

export function GuestQuran({
  preview,
  onLessonChange,
  onExitMain,
  onDock,
}: {
  preview?: {
    parts: GuestQuranPart[];
    chapter: GuestQuranData;
    edition: GuestTranslation;
    meanings: Record<string, string>;
  };
  onLessonChange?: (open: boolean) => void;
  onExitMain?: () => void;
  onDock?: (menu: React.ReactNode) => void;
} = {}) {
  const { t, isRtl } = useI18n();
  const hosted = useHasFocusDock();
  const setDock = useSetFocusDock();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const [parts, setParts] = useState<GuestQuranPart[] | null>(preview?.parts || null);
  const [opened, setOpened] = useState(false);
  const [data, setData] = useState<GuestQuranData | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState("revision");
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState<"" | "reciter" | "mine">("");
  const [now, setNow] = useState(0);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [editions, setEditions] = useState<GuestTranslation[] | null>(preview ? [preview.edition] : null);
  const [editionsLoading, setEditionsLoading] = useState(false);
  const [edition, setEdition] = useState<GuestTranslation | null>(preview?.edition || null);
  const [meanings, setMeanings] = useState<Record<string, string> | null>(preview?.meanings || null);
  const [meaningLoading, setMeaningLoading] = useState(false);
  const [langQuery, setLangQuery] = useState("");
  const [part, setPart] = useState<{ chapter: number; from: number | null; to: number | null }>({ chapter: 1, from: null, to: null });
  const [listPage, setListPage] = useState(0);
  const [ayahPage, setAyahPage] = useState(0);
  const [fontSize, setFontSize] = useState<number>(DEFAULT_FONT);
  const [continueListen, setContinueListen] = useState(false);
  const recActions = useRef({ start: async () => undefined as void, stop: async () => undefined as void });
  const [panel, setPanel] = useState<"listen" | "repeat" | "memorise" | "record">("listen");
  const [repeatMode, setRepeatMode] = useState<"off" | "ayah" | "page" | "surah">("off");
  const playerRef = useRef<AudioPlayer | null>(null);
  const stopAtRef = useRef<number | null>(null);
  const alive = useRef(true);
  const ayahPageRef = useRef(0);
  const verseCountRef = useRef(0);
  const ayahPageSizeRef = useRef(ayahsPerPage(DEFAULT_FONT));
  const autoAdvanceRef = useRef(false);
  const repeatModeRef = useRef<"off" | "ayah" | "page" | "surah">("off");
  const ayahStartRef = useRef(0);
  const ayahEndRef = useRef<number | null>(null);
  const dataRef = useRef<GuestQuranData | null>(null);
  const nextPartRef = useRef<{ chapter: number; from: number | null; to: number | null } | null>(null);

  useEffect(() => {
    alive.current = true;
    void AsyncStorage.getItem(FONT_KEY)
      .then((raw) => {
        const n = Number(raw);
        if (FONT_SIZES.includes(n as (typeof FONT_SIZES)[number])) setFontSize(n);
      })
      .catch(() => undefined);
    if (!preview) {
      void AsyncStorage.getItem(EDITION_KEY)
        .then((raw) => {
          if (!alive.current || !raw) return;
          try {
            const saved = JSON.parse(raw) as GuestTranslation;
            if (saved?.id) setEdition(saved);
          } catch {
            /* ignore a bad cache */
          }
        })
        .catch(() => undefined);
    }
    return () => {
      alive.current = false;
      releasePlayer(playerRef.current);
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    ayahPageSizeRef.current = ayahsPerPage(fontSize);
  }, [fontSize]);

  useEffect(() => {
    if (preview) {
      setParts(preview.parts);
      return;
    }
    let cancelled = false;
    void directoryApi
      .guestQuranParts()
      .then((row) => {
        if (!cancelled) setParts(row.parts || []);
      })
      .catch(() => {
        if (!cancelled) setErr(t("guest.could_not_load"));
      });
    return () => {
      cancelled = true;
    };
  }, [t, preview]);

  useEffect(() => {
    if (!opened) return;
    let cancelled = false;
    setLoading(true);
    if (preview) {
      setData(preview.chapter);
      setMeanings(preview.meanings);
      setEdition(preview.edition);
      setLoading(false);
      return;
    }
    const key = `guest-quran:${part.chapter}:${part.from || 0}:${part.to || 0}`;
    void (async () => {
      const raw = await AsyncStorage.getItem(key).catch(() => null);
      if (!cancelled && raw) {
        try {
          const cached = JSON.parse(raw) as GuestQuranData;
          if (cached.verses?.length) {
            setData(cached);
            setLoading(false);
          }
        } catch {
          /* ignore a bad cache */
        }
      }
      try {
        const row = await directoryApi.guestQuran(part.chapter, part.from, part.to);
        if (cancelled) return;
        setData(row);
        setErr("");
        void AsyncStorage.setItem(key, JSON.stringify(row));
      } catch {
        if (!cancelled) setErr(t("guest.could_not_load"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [part, t, preview]);

  const stop = () => {
    autoAdvanceRef.current = false;
    stopAtRef.current = null;
    setContinueListen(false);
    releasePlayer(playerRef.current);
    playerRef.current = null;
    setPlaying(false);
    setSource("");
    setNow(0);
  };

  const goAyahPage = (page: number) => {
    ayahPageRef.current = page;
    setAyahPage(page);
  };

  const advanceAyahPage = () => {
    const total = verseCountRef.current;
    if (!total) return false;
    const per = ayahPageSizeRef.current;
    const pages = Math.max(1, Math.ceil(total / per));
    if (ayahPageRef.current >= pages - 1) return false;
    goAyahPage(ayahPageRef.current + 1);
    return true;
  };

  const playUri = async (uri: string, nextSource: "" | "reciter" | "mine" = "", opts: PlayOpts = {}) => {
    releasePlayer(playerRef.current);
    playerRef.current = null;
    setPlaying(false);
    setSource("");
    setNow(0);
    const follow = nextSource === "reciter" && opts.follow !== false && opts.stopAt == null;
    autoAdvanceRef.current = follow;
    stopAtRef.current = opts.stopAt ?? null;
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      if (!alive.current) return;
      const player = createAudioPlayer({ uri }, { updateInterval: 80 });
      if (!alive.current) {
        releasePlayer(player);
        return;
      }
      player.addListener("playbackStatusUpdate", (status) => {
        if (!alive.current || playerRef.current !== player) return;
        const ms = typeof status.currentTime === "number" ? status.currentTime * 1000 : 0;
        if (stopAtRef.current != null && ms >= stopAtRef.current) {
          try {
            player.pause();
          } catch {
            /* already stopped */
          }
          const loop = repeatModeRef.current;
          const end = stopAtRef.current;
          stopAtRef.current = null;
          if ((loop === "ayah" || loop === "page") && dataRef.current?.audio_url) {
            const start = loop === "ayah" ? ayahStartRef.current : pageStartMs(dataRef.current, ayahPageRef.current, ayahPageSizeRef.current);
            void playUri(dataRef.current.audio_url, "reciter", { fromMs: start, stopAt: end, follow: false });
            return;
          }
          setPlaying(false);
          setSource("");
          return;
        }
        setPlaying(!!status.playing);
        if (typeof status.currentTime === "number") setNow(Math.floor(ms));
        if (status.didJustFinish) {
          setPlaying(false);
          setSource("");
          setNow(0);
          if (nextSource !== "reciter" || !autoAdvanceRef.current) return;
          if ((repeatModeRef.current === "page" || repeatModeRef.current === "ayah") && dataRef.current?.audio_url) {
            const page = ayahPageRef.current;
            const per = ayahPageSizeRef.current;
            const from = repeatModeRef.current === "ayah" ? ayahStartRef.current : pageStartMs(dataRef.current, page, per);
            const end = repeatModeRef.current === "ayah" ? ayahEndRef.current : pageEndMs(dataRef.current, page, per);
            void playUri(dataRef.current.audio_url, "reciter", { fromMs: from, stopAt: end, follow: false });
            return;
          }
          if (repeatModeRef.current === "surah" && dataRef.current?.audio_url) {
            void playUri(dataRef.current.audio_url, "reciter", { fromMs: 0, follow: true });
            return;
          }
          if (advanceAyahPage()) return;
          const nxt = nextPartRef.current;
          if (nxt) {
            setContinueListen(true);
            setAyahPage(0);
            ayahPageRef.current = 0;
            setPart(nxt);
          } else {
            autoAdvanceRef.current = false;
          }
        }
      });
      playerRef.current = player;
      setSource(nextSource);
      if (opts.fromMs && opts.fromMs > 0) {
        await player.seekTo(opts.fromMs / 1000);
      }
      if (!alive.current || playerRef.current !== player) return;
      player.play();
    } catch {
      if (alive.current) setErr(t("guest.play_failed"));
    }
  };

  const changeFont = (delta: -1 | 1) => {
    setFontSize((cur) => {
      const idx = FONT_SIZES.indexOf(cur as (typeof FONT_SIZES)[number]);
      const at = idx >= 0 ? idx : FONT_SIZES.indexOf(DEFAULT_FONT);
      const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, at + delta))];
      void AsyncStorage.setItem(FONT_KEY, String(next));
      const per = ayahsPerPage(next);
      ayahPageSizeRef.current = per;
      const verse = Math.max(0, ayahPageRef.current * ayahsPerPage(cur));
      goAyahPage(Math.floor(verse / per));
      return next;
    });
  };

  const openLanguages = () => {
    setLangOpen(true);
    if (editions || editionsLoading) return;
    setEditionsLoading(true);
    void AsyncStorage.getItem("guest-quran-editions")
      .then((raw) => {
        if (!alive.current || !raw) return;
        try {
          const cached = JSON.parse(raw) as GuestTranslation[];
          if (Array.isArray(cached) && cached.length) setEditions(cached);
        } catch {
          /* ignore a bad cache */
        }
      })
      .catch(() => undefined);
    void directoryApi
      .guestQuranTranslations()
      .then((row) => {
        if (!alive.current) return;
        setEditions(row.editions || []);
        void AsyncStorage.setItem("guest-quran-editions", JSON.stringify(row.editions || []));
      })
      .catch(() => {
        if (alive.current) setErr(t("guest.could_not_load"));
      })
      .finally(() => {
        if (alive.current) setEditionsLoading(false);
      });
  };

  const chooseEdition = (next: GuestTranslation) => {
    setEdition(next);
    setLangOpen(false);
    setMeanings(null);
    void AsyncStorage.setItem(EDITION_KEY, JSON.stringify(next)).catch(() => undefined);
  };

  const cancelTranslation = () => {
    setEdition(null);
    setMeanings(null);
    setMeaningLoading(false);
    void AsyncStorage.removeItem(EDITION_KEY).catch(() => undefined);
  };

  const grouped = useMemo(() => {
    const map = new Map<string, GuestTranslation[]>();
    for (const item of editions || []) {
      const list = map.get(item.language) || [];
      list.push(item);
      map.set(item.language, list);
    }
    return [...map.entries()];
  }, [editions]);

  const active = useMemo(() => {
    if (!playing || !data) return { verse: -1, word: -1 };
    for (let index = 0; index < data.timestamps.length; index += 1) {
      const stamp = data.timestamps[index];
      const from = Number(stamp.timestamp_from);
      const to = Number(stamp.timestamp_to);
      if (!Number.isFinite(from) || !Number.isFinite(to) || now < from || now > to) continue;
      const verseNumber = stamp.verse_number || index + 1;
      const verse = data.verses.findIndex((item) => item.verse_number === verseNumber);
      let word = -1;
      for (const segment of stamp.segments || []) {
        if (segment.length < 3) continue;
        const [position, start, end] = segment;
        if (now >= Number(start) && now <= Number(end)) {
          word = Number(position);
          break;
        }
      }
      return { verse: verse >= 0 ? verse : index, word };
    }
    return { verse: -1, word: -1 };
  }, [data, now, playing]);

  // Follow the recited ayah onto the next screen while Listen is running (unless Stop).
  useEffect(() => {
    if (!playing || !autoAdvanceRef.current || active.verse < 0) return;
    const per = ayahPageSizeRef.current;
    const page = Math.floor(active.verse / per);
    if (page !== ayahPageRef.current) goAyahPage(page);
  }, [active.verse, playing]);

  useEffect(() => {
    if (!data) {
      nextPartRef.current = null;
      return;
    }
    nextPartRef.current = data.next_chapter
      ? { chapter: data.next_chapter, from: data.next_verse_from ?? null, to: data.next_verse_to ?? null }
      : null;
  }, [data]);

  useEffect(() => {
    if (!continueListen || !data?.audio_url || loading) return;
    setContinueListen(false);
    if (!autoAdvanceRef.current) return;
    void playUri(data.audio_url, "reciter", { fromMs: pageStartMs(data, 0, ayahPageSizeRef.current), follow: true });
    // playUri is stable enough for this auto-continue path
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [continueListen, data, loading]);

  useEffect(() => {
    onLessonChange?.(opened);
  }, [opened, onLessonChange]);

  const exitToMain = () => {
    stop();
    setOpened(false);
    setErr("");
    onExitMain?.();
  };

  const perPageNow = ayahsPerPage(fontSize);
  const ayahPagesNow = data?.verses?.length ? Math.max(1, Math.ceil(data.verses.length / perPageNow)) : 1;
  const safeAyahNow = Math.min(ayahPage, ayahPagesNow - 1);
  const listeningOpen = playing && source === "reciter";
  const canListenNow = Boolean(data?.audio_url) || Boolean(preview);
  dataRef.current = data;
  repeatModeRef.current = repeatMode;

  const verseWindow = (verseIndex: number) => {
    const verse = data?.verses[verseIndex];
    if (!data || !verse) return { from: 0, to: null as number | null };
    const stamp = stampFor(data, verse);
    const from = Number(stamp?.timestamp_from);
    const to = Number(stamp?.timestamp_to);
    return { from: Number.isFinite(from) ? from : 0, to: Number.isFinite(to) ? to : null };
  };

  const playFromOpenPage = (mode: "off" | "ayah" | "page" | "surah" = "off") => {
    repeatModeRef.current = mode;
    setRepeatMode(mode);
    if (preview && !data?.audio_url) {
      setPlaying(true);
      setSource("reciter");
      return;
    }
    if (!data?.audio_url) return;
    if (mode === "ayah") {
      const index = safeAyahNow * perPageNow;
      const span = verseWindow(index);
      ayahStartRef.current = span.from;
      ayahEndRef.current = span.to;
      void playUri(data.audio_url, "reciter", { fromMs: span.from, stopAt: span.to, follow: false });
      return;
    }
    const fromMs = pageStartMs(data, safeAyahNow, perPageNow);
    if (mode === "page") {
      void playUri(data.audio_url, "reciter", { fromMs, stopAt: pageEndMs(data, safeAyahNow, perPageNow), follow: false });
      return;
    }
    void playUri(data.audio_url, "reciter", { fromMs, follow: true });
  };

  const lessonMenu = useMemo(() => {
    if (!opened) return null;
    const subs: QuranDockSub[] =
      panel === "listen"
        ? [
            { id: "play", label: t("guest.play_now"), Icon: Play, selected: listeningOpen, disabled: !canListenNow || listeningOpen, onPress: () => playFromOpenPage("off") },
            { id: "stop", label: t("guest.stop"), Icon: Square, disabled: !listeningOpen, onPress: stop },
            { id: "translate", label: t("guest.translate"), Icon: Languages, selected: Boolean(edition), onPress: openLanguages },
            ...(edition ? [{ id: "off", label: t("guest.translation_off"), Icon: X, onPress: cancelTranslation }] : []),
          ]
        : panel === "repeat"
          ? [
              { id: "ayah", label: t("guest.repeat_ayah"), Icon: Repeat2, selected: repeatMode === "ayah", disabled: !canListenNow, onPress: () => playFromOpenPage("ayah") },
              { id: "page", label: t("guest.repeat_page"), Icon: BookOpen, selected: repeatMode === "page", disabled: !canListenNow, onPress: () => playFromOpenPage("page") },
              { id: "surah", label: t("guest.repeat_surah"), Icon: Headphones, selected: repeatMode === "surah", disabled: !canListenNow, onPress: () => playFromOpenPage("surah") },
            ]
          : panel === "memorise"
            ? [
                { id: "new", label: t("guest.new_item"), Icon: EyeOff, selected: step === "memorise", onPress: () => { stop(); setStep("memorise"); } },
                { id: "continue", label: t("guest.continue_item"), Icon: BookOpen, selected: step !== "memorise" && step !== "assess", onPress: () => { stop(); setStep("listen"); } },
                { id: "test", label: t("guest.test_item"), Icon: ClipboardCheck, selected: step === "assess", onPress: () => { stop(); setStep("assess"); } },
              ]
            : [
                {
                  id: "record",
                  label: recState.isRecording ? t("guest.stop") : t("guest.record"),
                  Icon: recState.isRecording ? Square : Mic,
                  selected: recState.isRecording,
                  onPress: () => void (recState.isRecording ? recActions.current.stop() : recActions.current.start()),
                },
                {
                  id: "saved",
                  label: t("guest.saved"),
                  Icon: Play,
                  disabled: !recordingUri,
                  selected: playing && source === "mine",
                  onPress: () => {
                    if (!recordingUri) return;
                    if (playing && source === "mine") stop();
                    else void playUri(recordingUri, "mine");
                  },
                },
                { id: "compare", label: t("guest.compare"), Icon: GitCompare, selected: step === "compare", onPress: () => { stop(); setStep("compare"); } },
              ];
    return (
      <QuranLessonMenu
        rtl={isRtl}
        active={panel}
        onTab={(id) => setPanel(id as typeof panel)}
        onExit={exitToMain}
        tabs={[
          { id: "listen", label: t("guest.listen"), Icon: Headphones },
          { id: "repeat", label: t("guest.repeat"), Icon: Repeat2 },
          { id: "memorise", label: t("guest.memorise"), Icon: Brain },
          { id: "record", label: t("guest.record"), Icon: Mic },
          { id: "exit", label: t("guest.exit_main"), Icon: LogOut, exit: true },
        ]}
        subs={subs}
      />
    );
    // Handlers close over the latest lesson state listed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, panel, step, listeningOpen, canListenNow, safeAyahNow, edition, data, fontSize, repeatMode, recordingUri, playing, source, recState.isRecording, preview, t, isRtl]);

  useEffect(() => {
    const publish = onDock ?? (hosted ? setDock : null);
    if (!publish) return;
    publish(lessonMenu);
    return () => publish(null);
  }, [lessonMenu, onDock, hosted, setDock]);

  useEffect(() => {
    if (preview || !edition || !data?.chapter_number) return;
    let cancelled = false;
    setMeaningLoading(true);
    void directoryApi
      .guestQuranTranslation(edition.id, data.chapter_number)
      .then((row) => {
        if (!cancelled && alive.current) setMeanings(row.meanings || {});
      })
      .catch(() => {
        if (!cancelled && alive.current) setErr(t("guest.could_not_load"));
      })
      .finally(() => {
        if (!cancelled && alive.current) setMeaningLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [edition, data?.chapter_number, preview, t]);

  const startRec = async () => {
    setErr("");
    stop();
    setRecordingUri(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setErr(t("guest.mic_denied"));
        return;
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        interruptionMode: "doNotMix",
        shouldPlayInBackground: false,
      });
      if (!alive.current) return;
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      setErr(t("guest.play_failed"));
    }
  };

  const stopRec = async () => {
    try {
      await recorder.stop();
      setRecordingUri(recorder.uri);
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
    } catch {
      setErr(t("guest.play_failed"));
    }
  };
  recActions.current = { start: startRec, stop: stopRec };

  const openPart = (item: GuestQuranPart) => {
    stop();
    setErr("");
    setData(null);
    setStep("listen");
    setAyahPage(0);
    ayahPageRef.current = 0;
    setPart({ chapter: item.chapter, from: item.verse_from ?? null, to: item.verse_to ?? null });
    setOpened(true);
  };

  if (!opened) {
    const all = parts || [];
    const listPages = Math.max(1, Math.ceil(all.length / SURAH_PAGE));
    const safeList = Math.min(listPage, listPages - 1);
    const slice = all.slice(safeList * SURAH_PAGE, safeList * SURAH_PAGE + SURAH_PAGE);
    return (
      <View style={styles.wrap}>
        <Pressable onPress={() => router.push("/(auth)/login")} style={styles.notice}>
          <Text style={styles.noticeText}>{t("guest.quran_unlock")}</Text>
        </Pressable>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {parts === null && !err ? <ActivityIndicator color={lightTokens.brand} /> : null}
        {slice.map((item) => {
          const place = placeName(item.revelation_place, t);
          const ayahs = item.verses_count ? t("guest.ayahs").replace("{n}", String(item.verses_count)) : "";
          const detail = [ayahs, place].filter(Boolean).join(" · ");
          return (
            <Pressable key={`${item.chapter}-${item.verse_from || 0}-${item.verse_to || 0}`} onPress={() => openPart(item)} style={styles.quranCard} accessibilityRole="button">
              <View style={styles.surahIcon}>
                <Sparkles size={18} color={lightTokens.brand} />
              </View>
              <View style={styles.quranEn}>
                {item.name_simple ? <Text style={styles.titleEn}>{item.name_simple}</Text> : null}
                {detail ? <Text style={styles.meta}>{detail}</Text> : null}
              </View>
              {item.name_arabic ? <Text style={styles.quranAr}>{item.name_arabic}</Text> : null}
            </Pressable>
          );
        })}
        {all.length > SURAH_PAGE ? (
          <View style={styles.pager}>
            <Pressable disabled={safeList === 0} onPress={() => setListPage(safeList - 1)} style={[styles.pageBtn, safeList === 0 && styles.pageOff]}>
              <Text style={styles.pageText}>{t("guest.previous")}</Text>
            </Pressable>
            <Text style={styles.meta}>{t("guest.page")} {safeList + 1} / {listPages}</Text>
            <Pressable disabled={safeList >= listPages - 1} onPress={() => setListPage(safeList + 1)} style={[styles.pageBtn, safeList >= listPages - 1 && styles.pageOff]}>
              <Text style={styles.pageText}>{t("guest.next_page")}</Text>
            </Pressable>
          </View>
        ) : null}
        {!err && parts && parts.length === 0 ? <Text style={styles.err}>{t("guest.could_not_load")}</Text> : null}
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.wrap}>
        <Pressable onPress={exitToMain} style={styles.exitBtn} accessibilityRole="button">
          <Text style={styles.exitText}>{t("guest.exit_main")}</Text>
        </Pressable>
        <ActivityIndicator color={lightTokens.brand} />
      </View>
    );
  }
  if (!data?.verses?.length) {
    return (
      <View style={styles.wrap}>
        <Pressable onPress={exitToMain} style={styles.exitBtn} accessibilityRole="button">
          <Text style={styles.exitText}>{t("guest.exit_main")}</Text>
        </Pressable>
        <Text style={styles.err}>{err || t("guest.could_not_load")}</Text>
      </View>
    );
  }

  const hideText = step === "memorise";
  const arabicTitle = data.name_arabic || t("guest.fatiha");
  const englishTitle = data.name_simple || "";
  const meaningRtl = Boolean(edition && RTL_LANGUAGE.test(edition.language));
  verseCountRef.current = data.verses.length;
  const perPage = ayahsPerPage(fontSize);
  ayahPageSizeRef.current = perPage;
  const ayahPages = Math.max(1, Math.ceil(data.verses.length / perPage));
  const safeAyah = Math.min(ayahPage, ayahPages - 1);
  ayahPageRef.current = safeAyah;
  const verseSlice = data.verses.slice(safeAyah * perPage, safeAyah * perPage + perPage);
  const canListen = Boolean(data.audio_url);
  const listeningNow = playing && source === "reciter";
  const playFromPage = () => {
    if (!data.audio_url) return;
    void playUri(data.audio_url, "reciter", { fromMs: pageStartMs(data, safeAyah, perPage), follow: true });
  };
  const playWord = (verse: GuestQuranData["verses"][number], position: number) => {
    if (!data.audio_url) return;
    const span = wordSpan(data, verse, position);
    if (!span) return;
    // A tapped word plays once. Leave ayah, page, or surah repeat so the word does not loop.
    repeatModeRef.current = "off";
    setRepeatMode("off");
    void playUri(data.audio_url, "reciter", { fromMs: span.from, stopAt: span.to, follow: false });
  };
  const jumpPage = (page: number) => {
    stop();
    goAyahPage(page);
  };
  const arabicStyle = { fontSize, lineHeight: Math.round(fontSize * 1.7) };
  const meaningStyle = { fontSize: Math.max(12, fontSize - 4), lineHeight: Math.round(Math.max(12, fontSize - 4) * 1.45) };
  const fontIdx = FONT_SIZES.indexOf(fontSize as (typeof FONT_SIZES)[number]);
  const canSmaller = fontIdx > 0;
  const canBigger = fontIdx >= 0 && fontIdx < FONT_SIZES.length - 1;

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => {
          stop();
          setOpened(false);
          setErr("");
        }}
        style={styles.backPill}
        accessibilityRole="button"
      >
        <ChevronLeft size={16} color={lightTokens.onSolid} />
        <Text style={styles.backPillText}>{t("guest.back_list")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/(auth)/login")} style={styles.notice}>
        <Text style={styles.noticeText}>{t("guest.quran_unlock")}</Text>
      </Pressable>
      <View style={styles.titleRow}>
        {englishTitle ? <Text style={styles.titleEn}>{englishTitle}</Text> : null}
        <Text style={styles.title}>{arabicTitle}</Text>
      </View>
      <Text style={styles.hint}>{t("guest.tap_word")}</Text>
      {!onDock && !hosted ? lessonMenu : null}
      {edition ? (
        <Text style={styles.credit} numberOfLines={1}>
          {t("guest.translation")}: {edition.name}
        </Text>
      ) : meaningLoading ? (
        <Text style={styles.credit} numberOfLines={1}>{t("guest.translation_loading")}</Text>
      ) : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {step !== "done" ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.meta}>{t("guest.page")} {safeAyah + 1} / {ayahPages}</Text>
            <View style={styles.fontRow} accessibilityLabel={t("guest.text_size")}>
              <Pressable
                disabled={!canSmaller}
                onPress={() => changeFont(-1)}
                style={[styles.fontBtn, !canSmaller && styles.pageOff]}
                accessibilityRole="button"
                accessibilityLabel={t("guest.smaller_text")}
              >
                <Text style={styles.fontBtnText}>A−</Text>
              </Pressable>
              <Pressable
                disabled={!canBigger}
                onPress={() => changeFont(1)}
                style={[styles.fontBtn, !canBigger && styles.pageOff]}
                accessibilityRole="button"
                accessibilityLabel={t("guest.bigger_text")}
              >
                <Text style={styles.fontBtnText}>A+</Text>
              </Pressable>
            </View>
          </View>
          {verseSlice.map((verse) => {
            const index = data.verses.findIndex((item) => item.verse_key === verse.verse_key);
            return (
            <View key={verse.verse_key} style={[styles.verse, playing && index === active.verse && styles.verseOn]}>
              <Text style={styles.meta}>{verse.verse_key}</Text>
              {!hideText ? (
                <View style={[styles.wordRow, rtlRow]}>
                  {(verse.words.length ? verse.words : [{ text: verse.text_uthmani, position: 1 }]).map((word, wordIndex) => {
                    const position = word.position ?? wordIndex + 1;
                    const on = playing && index === active.verse && position === active.word;
                    return (
                      <Pressable
                        key={`${verse.verse_key}-${position}`}
                        onPress={() => playWord(verse, position)}
                        accessibilityRole="button"
                        accessibilityLabel={word.text}
                      >
                        <Text style={[styles.arabic, arabicStyle, on && styles.wordOn]}>{word.text}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.meta}>{t("guest.memorise")}</Text>
              )}
              {!hideText && meanings?.[verse.verse_key] ? (
                <Text style={[styles.meaning, meaningStyle, meaningRtl ? styles.meaningRtl : styles.meaningLtr]}>
                  {meanings[verse.verse_key]}
                </Text>
              ) : null}
            </View>
            );
          })}
          <View style={styles.pager}>
            <Pressable
              disabled={safeAyah === 0}
              onPress={() => {
                stop();
                goAyahPage(safeAyah - 1);
              }}
              style={[styles.pageBtn, safeAyah === 0 && styles.pageOff]}
            >
              <Text style={styles.pageText}>{t("guest.previous")}</Text>
            </Pressable>
            <Pressable
              disabled={safeAyah >= ayahPages - 1}
              onPress={() => {
                stop();
                goAyahPage(safeAyah + 1);
              }}
              style={[styles.pageBtn, safeAyah >= ayahPages - 1 && styles.pageOff]}
            >
              <Text style={styles.pageText}>{t("guest.next_page")}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.prompt}>{t("guest.session_done")}</Text>
          {data.next_chapter ? (
            <Pressable
              onPress={() => {
                stop();
                setStep("revision");
                setLoading(true);
                setPart({ chapter: data.next_chapter || 1, from: data.next_verse_from ?? null, to: data.next_verse_to ?? null });
              }}
              style={styles.gold}
            >
              <Text style={styles.goldText}>{t("guest.next_quran")}</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => {
                stop();
                router.push("/(auth)/register");
              }}
              style={styles.gold}
            >
              <Text style={styles.goldText}>{t("guest.register_quran")}</Text>
            </Pressable>
          )}
        </View>
      )}

      {step === "record" ? (
        <Pressable onPress={() => void (recState.isRecording ? stopRec() : startRec())} style={styles.gold}>
          <Text style={styles.goldText}>{recState.isRecording ? t("guest.stop") : t("guest.record")}</Text>
        </Pressable>
      ) : null}
      {step === "compare" && recordingUri && data.audio_url ? (
        <View style={styles.pair}>
          <Pressable onPress={() => (playing && source === "reciter" ? stop() : playFromPage())} style={styles.gold}>
            <Text style={styles.goldText}>{playing && source === "reciter" ? t("guest.stop") : t("guest.listen")}</Text>
          </Pressable>
          <Pressable onPress={() => (playing && source === "mine" ? stop() : void playUri(recordingUri, "mine"))} style={styles.lineBtn}>
            <Text style={styles.lineBtnText}>{playing && source === "mine" ? t("guest.stop") : t("guest.your_recording")}</Text>
          </Pressable>
        </View>
      ) : null}
      {step === "compare" && !recordingUri ? <Text style={styles.meta}>{t("guest.record_first")}</Text> : null}
      {step === "assess" ? (
        <View style={styles.card}>
          <Text style={styles.meta}>{t("guest.not_scored")}</Text>
          <Pressable
            onPress={() => {
              stop();
              router.push("/(auth)/register");
            }}
            style={styles.gold}
          >
            <Text style={styles.goldText}>{t("guest.register_quran")}</Text>
          </Pressable>
        </View>
      ) : null}

      <Modal visible={langOpen} transparent animationType="fade" onRequestClose={() => setLangOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setLangOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>{t("guest.choose_translation")}</Text>
            <TextInput
              value={langQuery}
              onChangeText={setLangQuery}
              placeholder={t("guest.search_language")}
              placeholderTextColor={lightTokens.muted}
              style={styles.langSearch}
            />
            {editionsLoading ? <ActivityIndicator color={lightTokens.brand} /> : null}
            <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetBody}>
              {grouped
                .map(([language, items]) => {
                  const needle = langQuery.trim().toLowerCase();
                  const kept = items.filter((item) => !needle || language.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle));
                  return [language, kept] as const;
                })
                .filter(([, items]) => items.length)
                .map(([language, items]) => (
                <View key={language} style={styles.langBlock}>
                  <Text style={styles.langHeading}>{flagFor(language)}  {language}</Text>
                  {items.map((item) => {
                    const on = edition?.id === item.id;
                    return (
                      <Pressable key={item.id} onPress={() => chooseEdition(item)} style={[styles.langCard, on && styles.langCardOn]}>
                        <Text style={styles.langName}>{item.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
            {edition ? (
              <Pressable
                onPress={() => {
                  cancelTranslation();
                  setLangOpen(false);
                }}
                style={styles.lineBtn}
              >
                <Text style={styles.lineBtnText}>{t("guest.cancel_translation")}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setLangOpen(false)} style={styles.lineBtn}>
              <Text style={styles.lineBtnText}>{t("guest.not_now")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  backPill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 2, backgroundColor: lightTokens.solid, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  backPillText: { color: lightTokens.onSolid, fontWeight: "700", fontSize: 13 },
  quranCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 16, paddingVertical: 14 },
  surahIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: lightTokens.brandSoft, alignItems: "center", justifyContent: "center" },
  quranEn: { flex: 1, gap: 4 },
  quranAr: { flexShrink: 1, ...arabicAlign(), fontSize: 22, lineHeight: 32, fontWeight: "800", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_700Bold" },
  notice: { alignSelf: "center", maxWidth: "100%", backgroundColor: lightTokens.saffronSoft, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  noticeText: { color: lightTokens.saffronInk, fontSize: 13, fontWeight: "700", textAlign: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  titleEn: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  title: { flexShrink: 1, fontSize: 26, fontWeight: "700", color: lightTokens.ink, ...arabicAlign(), fontFamily: "IBMPlexSansArabic_700Bold" },
  steps: { gap: 8, paddingVertical: 4 },
  step: { width: 74, borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", paddingVertical: 8, gap: 4 },
  stepOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  stepText: { fontSize: 10, fontWeight: "700", color: lightTokens.brandDeep },
  stepTextOn: { color: lightTokens.onSelect },
  topActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  translateTop: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  credit: { color: lightTokens.muted, fontSize: 13 },
  translateOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  card: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 10 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  fontRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  fontBtn: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, paddingHorizontal: 10, paddingVertical: 4 },
  fontBtnText: { fontWeight: "800", color: lightTokens.ink, fontSize: 13 },
  verse: { gap: 2, borderRadius: 14, padding: 2 },
  verseOn: { backgroundColor: lightTokens.brandSoft },
  meta: { color: lightTokens.muted, fontSize: 12 },
  arabic: { fontSize: 18, lineHeight: 30, ...arabicAlign(), color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_600SemiBold" },
  wordOn: { backgroundColor: lightTokens.select, color: lightTokens.onSelect },
  wordRow: { flexWrap: "wrap", alignItems: "center", gap: 6, width: "100%" },
  menu: { gap: 8, padding: 10, borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel },
  menuRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  menuBtn: { flexGrow: 1, minWidth: 64, borderRadius: 14, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, alignItems: "center", paddingVertical: 10, paddingHorizontal: 8 },
  menuBtnOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  menuBtnText: { fontSize: 12, fontWeight: "800", color: lightTokens.ink },
  menuBtnTextOn: { color: lightTokens.onSelect },
  subRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  subBtn: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, paddingHorizontal: 12, paddingVertical: 8 },
  subBtnOn: { backgroundColor: lightTokens.brand, borderColor: lightTokens.brand },
  subBtnText: { fontSize: 12, fontWeight: "700", color: lightTokens.ink },
  subBtnTextOn: { color: lightTokens.onBrand },
  pageChip: { minWidth: 36, height: 36, borderRadius: 12, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  pageChipOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  pageChipText: { fontWeight: "800", color: lightTokens.ink, fontSize: 13 },
  pageChipTextOn: { color: lightTokens.onSelect },
  exitBtn: { borderRadius: 14, backgroundColor: lightTokens.solid, paddingVertical: 10, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  exitText: { color: lightTokens.onSolid, fontWeight: "800", fontSize: 13 },
  hint: { color: lightTokens.muted, fontSize: 12, flexShrink: 1 },
  meaning: { fontSize: 13, lineHeight: 20, color: lightTokens.ink },
  meaningRtl: arabicAlign(),
  meaningLtr: { textAlign: "left", writingDirection: "ltr", alignSelf: "stretch" },
  prompt: { fontSize: 18, fontWeight: "700", color: lightTokens.ink },
  pair: { gap: 8 },
  gold: { borderRadius: 16, backgroundColor: lightTokens.select, alignItems: "center", paddingVertical: 12 },
  goldText: { fontWeight: "800", color: lightTokens.onSelect },
  listenTop: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 16,
    backgroundColor: lightTokens.select,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  listenTopText: { fontWeight: "800", color: lightTokens.onSelect, fontSize: 13 },
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  pageBtn: { borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, paddingHorizontal: 12, paddingVertical: 8 },
  pageOff: { opacity: 0.4 },
  pageText: { fontWeight: "700", color: lightTokens.ink, fontSize: 12 },
  err: { color: lightTokens.rose, fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: "rgba(7,35,42,0.45)", justifyContent: "flex-end" },
  sheet: { maxHeight: "78%", backgroundColor: lightTokens.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, gap: 12 },
  sheetTitle: { fontSize: 18, fontWeight: "800", color: lightTokens.ink },
  langSearch: { borderWidth: 1, borderColor: lightTokens.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, color: lightTokens.ink, fontSize: 14 },
  sheetScroll: { flexGrow: 0 },
  sheetBody: { gap: 14, paddingBottom: 8 },
  langBlock: { gap: 8 },
  langHeading: { fontSize: 13, fontWeight: "800", color: lightTokens.brandDeep },
  langCard: { borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.bg, paddingHorizontal: 14, paddingVertical: 12 },
  langCardOn: { borderColor: lightTokens.brand, backgroundColor: lightTokens.brandSoft },
  langName: { fontSize: 14, fontWeight: "700", color: lightTokens.ink },
  lineBtn: { alignItems: "center", paddingVertical: 8 },
  lineBtnText: { fontWeight: "700", color: lightTokens.brandDeep },
});
