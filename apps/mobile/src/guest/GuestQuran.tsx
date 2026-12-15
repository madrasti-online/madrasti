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
  Brain,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  GitCompare,
  Headphones,
  CircleDot,
  Languages,
  RefreshCcw,
  Repeat2,
  Sparkles,
  type LucideIcon,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";

import { directoryApi, type GuestQuran as GuestQuranData, type GuestQuranPart, type GuestTranslation } from "../api/directory";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

const STEPS: { id: string; labelKey: string; Icon: LucideIcon }[] = [
  { id: "revision", labelKey: "guest.revision", Icon: RefreshCcw },
  { id: "listen", labelKey: "guest.listen", Icon: Headphones },
  { id: "repeat", labelKey: "guest.repeat", Icon: Repeat2 },
  { id: "memorise", labelKey: "guest.memorise", Icon: Brain },
  { id: "record", labelKey: "guest.record", Icon: CircleDot },
  { id: "compare", labelKey: "guest.compare", Icon: GitCompare },
  { id: "assess", labelKey: "guest.assess", Icon: ClipboardCheck },
  { id: "done", labelKey: "guest.done_step", Icon: CheckCircle2 },
];

const SURAH_PAGE = 3;
const AYAH_PAGE = 3;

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

export function GuestQuran() {
  const { t } = useI18n();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const [parts, setParts] = useState<GuestQuranPart[] | null>(null);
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
  const [editions, setEditions] = useState<GuestTranslation[] | null>(null);
  const [editionsLoading, setEditionsLoading] = useState(false);
  const [edition, setEdition] = useState<GuestTranslation | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string> | null>(null);
  const [meaningLoading, setMeaningLoading] = useState(false);
  const [langQuery, setLangQuery] = useState("");
  const [part, setPart] = useState<{ chapter: number; from: number | null; to: number | null }>({ chapter: 1, from: null, to: null });
  const [listPage, setListPage] = useState(0);
  const [ayahPage, setAyahPage] = useState(0);
  const playerRef = useRef<AudioPlayer | null>(null);
  const alive = useRef(true);
  const ayahPageRef = useRef(0);
  const verseCountRef = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      releasePlayer(playerRef.current);
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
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
  }, [t]);

  useEffect(() => {
    if (!opened) return;
    let cancelled = false;
    setLoading(true);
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
  }, [part, t]);

  const stop = () => {
    releasePlayer(playerRef.current);
    playerRef.current = null;
    setPlaying(false);
    setSource("");
    setNow(0);
  };

  const advanceAyahPage = () => {
    const total = verseCountRef.current;
    if (!total) return;
    const pages = Math.max(1, Math.ceil(total / AYAH_PAGE));
    const next = Math.min(ayahPageRef.current + 1, pages - 1);
    ayahPageRef.current = next;
    setAyahPage(next);
  };

  const playUri = async (uri: string, nextSource: "" | "reciter" | "mine" = "") => {
    stop();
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
        setPlaying(!!status.playing);
        if (typeof status.currentTime === "number") setNow(Math.floor(status.currentTime * 1000));
        if (status.didJustFinish) {
          setPlaying(false);
          setSource("");
          setNow(0);
          if (nextSource === "reciter") advanceAyahPage();
        }
      });
      playerRef.current = player;
      setSource(nextSource);
      player.play();
    } catch {
      if (alive.current) setErr(t("guest.play_failed"));
    }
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
    setMeaningLoading(true);
    setMeanings(null);
    void directoryApi
      .guestQuranTranslation(next.id, data?.chapter_number)
      .then((row) => {
        if (alive.current) setMeanings(row.meanings || {});
      })
      .catch(() => {
        if (alive.current) setErr(t("guest.could_not_load"));
      })
      .finally(() => {
        if (alive.current) setMeaningLoading(false);
      });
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

  if (loading) return <ActivityIndicator color={lightTokens.brand} />;
  if (!data?.verses?.length) return <Text style={styles.err}>{err || t("guest.could_not_load")}</Text>;

  const hideText = step === "memorise";
  const arabicTitle = data.name_arabic || t("guest.fatiha");
  const englishTitle = data.name_simple || "";
  const meaningRtl = Boolean(edition && RTL_LANGUAGE.test(edition.language));
  verseCountRef.current = data.verses.length;
  const ayahPages = Math.max(1, Math.ceil(data.verses.length / AYAH_PAGE));
  const safeAyah = Math.min(ayahPage, ayahPages - 1);
  ayahPageRef.current = safeAyah;
  const verseSlice = data.verses.slice(safeAyah * AYAH_PAGE, safeAyah * AYAH_PAGE + AYAH_PAGE);
  const canListen = (step === "listen" || step === "repeat" || step === "revision") && Boolean(data.audio_url);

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
      <View style={styles.topActions}>
        {canListen ? (
          <Pressable onPress={() => (playing && source === "reciter" ? stop() : void playUri(data.audio_url || "", "reciter"))} style={styles.listenTop}>
            <Headphones size={18} color={lightTokens.onSelect} />
            <Text style={styles.listenTopText}>{playing && source === "reciter" ? t("guest.stop") : t("guest.listen")}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={openLanguages} style={[styles.translateTop, edition && styles.translateOn]} accessibilityRole="button">
          <Languages size={18} color={edition ? lightTokens.onSelect : lightTokens.brandDeep} />
          <Text style={[styles.listenTopText, !edition && { color: lightTokens.brandDeep }]}>
            {edition ? edition.language : t("guest.translate")}
          </Text>
        </Pressable>
      </View>
      {edition ? (
        <Text style={styles.credit} numberOfLines={1}>
          {t("guest.translation")}: {edition.name}
        </Text>
      ) : meaningLoading ? (
        <Text style={styles.credit} numberOfLines={1}>{t("guest.translation_loading")}</Text>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.steps}>
        {STEPS.map((item) => {
          const on = step === item.id;
          return (
            <Pressable key={item.id} onPress={() => { setStep(item.id); setAyahPage(0); ayahPageRef.current = 0; }} style={[styles.step, on && styles.stepOn]}>
              <item.Icon size={18} color={on ? lightTokens.onSelect : lightTokens.brandDeep} />
              <Text style={[styles.stepText, on && styles.stepTextOn]}>{t(item.labelKey)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {step !== "done" ? (
        <View style={styles.card}>
          <Text style={styles.meta}>{t("guest.page")} {safeAyah + 1} / {ayahPages}</Text>
          {verseSlice.map((verse) => {
            const index = data.verses.findIndex((item) => item.verse_key === verse.verse_key);
            return (
            <View key={verse.verse_key} style={[styles.verse, playing && index === active.verse && styles.verseOn]}>
              <Text style={styles.meta}>{verse.verse_key}</Text>
              {!hideText ? (
                <Text style={styles.arabic}>
                  {(verse.words.length ? verse.words : [{ text: verse.text_uthmani }]).map((word, wordIndex) => (
                    <Text
                      key={`${verse.verse_key}-${word.position ?? wordIndex}`}
                      style={playing && index === active.verse && word.position === active.word ? styles.wordOn : undefined}
                    >
                      {word.text}{" "}
                    </Text>
                  ))}
                </Text>
              ) : (
                <Text style={styles.meta}>{t("guest.memorise")}</Text>
              )}
              {!hideText && meanings?.[verse.verse_key] ? (
                <Text style={[styles.meaning, meaningRtl ? styles.meaningRtl : styles.meaningLtr]}>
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
                const next = safeAyah - 1;
                ayahPageRef.current = next;
                setAyahPage(next);
              }}
              style={[styles.pageBtn, safeAyah === 0 && styles.pageOff]}
            >
              <Text style={styles.pageText}>{t("guest.previous")}</Text>
            </Pressable>
            <Pressable
              disabled={safeAyah >= ayahPages - 1}
              onPress={() => {
                stop();
                const next = safeAyah + 1;
                ayahPageRef.current = next;
                setAyahPage(next);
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
                setEdition(null);
                setMeanings(null);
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
          <Pressable onPress={() => (playing && source === "reciter" ? stop() : void playUri(data.audio_url || "", "reciter"))} style={styles.gold}>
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
  quranCard: { flexDirection: "row", direction: "ltr", alignItems: "center", justifyContent: "space-between", gap: 12, borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingHorizontal: 16, paddingVertical: 14 },
  surahIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: lightTokens.brandSoft, alignItems: "center", justifyContent: "center" },
  quranEn: { flex: 1, gap: 4 },
  quranAr: { flexShrink: 1, textAlign: "right", writingDirection: "rtl", fontSize: 22, lineHeight: 32, fontWeight: "800", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_700Bold" },
  notice: { alignSelf: "center", maxWidth: "100%", backgroundColor: lightTokens.saffronSoft, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
  noticeText: { color: lightTokens.saffronInk, fontSize: 13, fontWeight: "700", textAlign: "center" },
  titleRow: { flexDirection: "row", direction: "ltr", alignItems: "center", justifyContent: "space-between", gap: 12 },
  titleEn: { flexShrink: 1, fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  title: { flexShrink: 1, fontSize: 26, fontWeight: "700", color: lightTokens.ink, textAlign: "right", fontFamily: "IBMPlexSansArabic_700Bold" },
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
  card: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 12 },
  verse: { gap: 4, borderRadius: 14, padding: 4 },
  verseOn: { backgroundColor: lightTokens.brandSoft },
  meta: { color: lightTokens.muted, fontSize: 12 },
  arabic: { fontSize: 22, lineHeight: 40, textAlign: "right", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_600SemiBold" },
  wordOn: { backgroundColor: lightTokens.select, color: lightTokens.onSelect },
  meaning: { fontSize: 14, lineHeight: 22, color: lightTokens.ink },
  meaningRtl: { textAlign: "right", writingDirection: "rtl" },
  meaningLtr: { textAlign: "left", writingDirection: "ltr" },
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
