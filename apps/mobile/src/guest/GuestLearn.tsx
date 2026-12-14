import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { BookOpen, Volume2 } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { getApiBaseUrl } from "../api/config";
import { directoryApi, type GuestLesson } from "../api/directory";
import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

const FALLBACK: GuestLesson = {
  external_id: "MAD-AR-0027",
  title: "رحلة إلى الحديقة",
  category: "stories",
  level: "L2",
  minutes: 5,
  audio_url: null,
};

export function GuestLearn() {
  const { t } = useI18n();
  const [lesson, setLesson] = useState<GuestLesson>(FALLBACK);
  const [playing, setPlaying] = useState(false);
  const [err, setErr] = useState("");
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let cancelled = false;
    void directoryApi.guestLesson().then((row) => {
      if (!cancelled && row?.title) setLesson(row);
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      const player = playerRef.current;
      playerRef.current = null;
      player?.remove();
    };
  }, []);

  const play = async () => {
    setErr("");
    const raw = lesson.audio_url || "";
    const url = raw.startsWith("http")
      ? raw
      : raw.startsWith("/")
        ? `${getApiBaseUrl().replace(/\/api\/v1$/, "")}${raw}`
        : "";
    if (!url) {
      setErr(t("guest.play_failed"));
      return;
    }
    try {
      const current = playerRef.current;
      playerRef.current = null;
      current?.remove();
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

  const minutes = lesson.minutes ? t("guest.about_minutes").replace("{n}", String(lesson.minutes)) : "";

  return (
    <View style={styles.wrap}>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>{t("guest.demo_note")}</Text>
      </View>
      <View style={styles.card}>
        <View style={styles.icon}>
          <BookOpen size={22} color={lightTokens.onSelect} />
        </View>
        <Text style={styles.meta}>{t("guest.level_story")}</Text>
        <Text style={styles.title}>{lesson.title}</Text>
        <Text style={styles.id}>{lesson.external_id}{minutes ? ` · ${minutes}` : ""}</Text>
        <Pressable onPress={() => void play()} style={styles.play}>
          <Volume2 size={16} color="#fff" />
          <Text style={styles.playText}>{playing ? t("guest.playing") : t("guest.play")}</Text>
        </Pressable>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
      <Pressable onPress={() => router.push("/(auth)/register")} style={styles.more}>
        <Text style={styles.moreText}>{t("guest.register_more")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  banner: { borderRadius: 20, backgroundColor: lightTokens.saffronSoft, padding: 14 },
  bannerText: { color: lightTokens.saffronInk, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  card: { borderRadius: 24, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 16, gap: 8 },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: lightTokens.saffron, alignItems: "center", justifyContent: "center" },
  meta: { fontSize: 11, fontWeight: "800", color: lightTokens.brand },
  title: { fontSize: 26, fontWeight: "700", color: lightTokens.ink, fontFamily: "IBMPlexSansArabic_700Bold", writingDirection: "rtl" },
  id: { fontSize: 12, color: lightTokens.muted },
  play: { marginTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: lightTokens.brand, borderRadius: 16, paddingVertical: 14 },
  playText: { color: "#fff", fontWeight: "800" },
  err: { color: lightTokens.rose, fontSize: 12 },
  more: { borderRadius: 18, borderWidth: 1, borderColor: lightTokens.line, paddingVertical: 14, alignItems: "center", backgroundColor: lightTokens.panel },
  moreText: { color: lightTokens.brand, fontWeight: "800" },
});
