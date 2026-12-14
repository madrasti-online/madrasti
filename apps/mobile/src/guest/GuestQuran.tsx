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
  ClipboardCheck,
  GitCompare,
  Headphones,
  CircleDot,
  Languages,
  RefreshCcw,
  Repeat2,
  type LucideIcon,
} from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { directoryApi, type GuestQuran as GuestQuranData } from "../api/directory";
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

export function GuestQuran() {
  const { t } = useI18n();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const [data, setData] = useState<GuestQuranData | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState("revision");
  const [translate, setTranslate] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [assessed, setAssessed] = useState(false);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let cancelled = false;
    void directoryApi
      .guestQuran()
      .then((row) => {
        if (!cancelled) setData(row);
      })
      .catch(() => {
        if (!cancelled) setErr(t("guest.play_failed"));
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
    playerRef.current?.pause();
    playerRef.current?.remove();
    playerRef.current = null;
    setPlaying(false);
    setNow(0);
  };

  const playUri = async (uri: string) => {
    stop();
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer({ uri });
      player.addListener("playbackStatusUpdate", (status) => {
        setPlaying(!!status.playing);
        if (typeof status.currentTime === "number") setNow(Math.floor(status.currentTime * 1000));
        if (status.didJustFinish) {
          setPlaying(false);
          setNow(0);
        }
      });
      playerRef.current = player;
      player.play();
    } catch {
      setErr(t("guest.play_failed"));
    }
  };

  const startRec = async () => {
    setErr("");
    stop();
    setRecordingUri(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setErr(t("guest.location_denied"));
        return;
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        interruptionMode: "doNotMix",
        shouldPlayInBackground: false,
      });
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

  if (loading) return <ActivityIndicator color={lightTokens.brand} />;
  if (!data?.verses?.length) return <Text style={styles.err}>{err || t("guest.play_failed")}</Text>;

  const hideText = step === "memorise";
  const title = data.name_arabic || data.name_simple || t("guest.fatiha");
  let activeVerse = 0;
  let activeWord = -1;
  for (const stamp of data.timestamps) {
    const from = stamp.timestamp_from;
    const to = stamp.timestamp_to;
    if (from == null || to == null || now < from || now > to) continue;
    activeVerse = (stamp.verse_number || 1) - 1;
    for (const segment of stamp.segments || []) {
      if (segment.length < 3) continue;
      const [index, start, end] = segment;
      if (now >= start && now <= end) activeWord = index;
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.note}>{t("guest.fatiha_sub")}</Text>
      <Text style={styles.title}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.steps}>
        {STEPS.map((item) => {
          const on = step === item.id;
          return (
            <Pressable key={item.id} onPress={() => setStep(item.id)} style={[styles.step, on && styles.stepOn]}>
              <item.Icon size={16} color={on ? lightTokens.onSelect : lightTokens.brandDeep} />
              <Text style={[styles.stepText, on && styles.stepTextOn]}>{t(item.labelKey)}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable onPress={() => setTranslate(!translate)} style={[styles.translate, translate && styles.translateOn]}>
        <Languages size={14} color={translate ? lightTokens.onSelect : lightTokens.brandDeep} />
        <Text style={[styles.stepText, translate && styles.stepTextOn]}>{t("guest.translate")}</Text>
      </Pressable>
      {translate && data.edition?.name ? <Text style={styles.meta}>{t("guest.translation")}: {data.edition.name}</Text> : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {step !== "done" ? (
        <View style={styles.card}>
          {data.verses.map((verse, index) => (
            <View key={verse.verse_key} style={styles.verse}>
              <Text style={styles.meta}>{verse.verse_key}</Text>
              {!hideText ? (
                <Text style={styles.arabic}>
                  {(verse.words.length ? verse.words : [{ text: verse.text_uthmani }]).map((word, wordIndex) => (
                    <Text key={`${verse.verse_key}-${wordIndex}`} style={playing && index === activeVerse && word.position === activeWord ? styles.wordOn : undefined}>
                      {word.text}{" "}
                    </Text>
                  ))}
                </Text>
              ) : (
                <Text style={styles.meta}>{t("guest.memorise")}</Text>
              )}
              {translate && !hideText && data.meanings?.[verse.verse_key] ? (
                <Text style={styles.meaning}>{data.meanings[verse.verse_key]}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.prompt}>{t("guest.session_done")}</Text>
          <Text style={styles.meta}>{t("guest.register_quran")}</Text>
          <Pressable onPress={() => router.push("/(auth)/register")} style={styles.gold}>
            <Text style={styles.goldText}>{t("guest.register_quran")}</Text>
          </Pressable>
        </View>
      )}

      {(step === "listen" || step === "repeat" || step === "revision") && data.audio_url ? (
        <Pressable onPress={() => (playing ? stop() : void playUri(data.audio_url || ""))} style={styles.gold}>
          <Text style={styles.goldText}>{playing ? t("guest.stop") : t("guest.listen")}</Text>
        </Pressable>
      ) : null}
      {step === "record" ? (
        <Pressable onPress={() => void (recState.isRecording ? stopRec() : startRec())} style={styles.gold}>
          <Text style={styles.goldText}>{recState.isRecording ? t("guest.stop") : t("guest.record")}</Text>
        </Pressable>
      ) : null}
      {step === "compare" && recordingUri ? (
        <Pressable onPress={() => void playUri(recordingUri)} style={styles.gold}>
          <Text style={styles.goldText}>{playing ? t("guest.stop") : t("guest.compare")}</Text>
        </Pressable>
      ) : null}
      {step === "compare" && !recordingUri ? <Text style={styles.meta}>{t("guest.record_first")}</Text> : null}
      {step === "assess" ? (
        <Pressable onPress={() => setAssessed(true)} style={styles.gold}>
          <Text style={styles.goldText}>{assessed ? t("guest.correct") : t("guest.assess")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  note: { color: lightTokens.good, fontSize: 12, fontWeight: "700" },
  title: { fontSize: 26, fontWeight: "700", color: lightTokens.ink, textAlign: "right", fontFamily: "IBMPlexSansArabic_700Bold" },
  steps: { gap: 8, paddingVertical: 4 },
  step: { width: 74, borderRadius: 16, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, alignItems: "center", paddingVertical: 8, gap: 4 },
  stepOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  stepText: { fontSize: 10, fontWeight: "700", color: lightTokens.brandDeep },
  stepTextOn: { color: lightTokens.onSelect },
  translate: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: lightTokens.line, paddingHorizontal: 12, paddingVertical: 8 },
  translateOn: { backgroundColor: lightTokens.select, borderColor: lightTokens.select },
  card: { borderRadius: 22, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 14, gap: 12 },
  verse: { gap: 4 },
  meta: { color: lightTokens.muted, fontSize: 12 },
  arabic: { fontSize: 22, lineHeight: 40, textAlign: "right", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_600SemiBold" },
  wordOn: { backgroundColor: lightTokens.select, color: lightTokens.onSelect },
  meaning: { fontSize: 14, lineHeight: 22, color: lightTokens.ink },
  prompt: { fontSize: 18, fontWeight: "700", color: lightTokens.ink },
  gold: { borderRadius: 16, backgroundColor: lightTokens.select, alignItems: "center", paddingVertical: 12 },
  goldText: { fontWeight: "800", color: lightTokens.onSelect },
  err: { color: lightTokens.rose, fontSize: 13 },
});
