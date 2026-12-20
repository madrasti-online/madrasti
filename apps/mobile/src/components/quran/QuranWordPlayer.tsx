import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from "expo-audio";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18nManager, Pressable, StyleSheet, Text, View } from "react-native";

import type { QuranPlayerPayload, QuranPlayerTimestamp } from "../../api/quran";
import { useKidsTheme } from "../../theme/KidsThemeContext";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Chip } from "../ui";

function wordStartMs(ts: QuranPlayerTimestamp | undefined, wordPos: number): number | null {
  if (!ts) return null;
  for (const seg of ts.segments || []) {
    if (!Array.isArray(seg) || seg.length < 3) continue;
    if (Number(seg[0]) === Number(wordPos)) return Number(seg[1]);
  }
  return ts.timestamp_from != null ? Number(ts.timestamp_from) : null;
}

function wordEndMs(ts: QuranPlayerTimestamp | undefined, wordPos: number): number | null {
  if (!ts) return null;
  for (const seg of ts.segments || []) {
    if (!Array.isArray(seg) || seg.length < 3) continue;
    if (Number(seg[0]) === Number(wordPos)) return Number(seg[2]);
  }
  return null;
}

type Active = { verseKey: string; wordPos: number | null };

type FlowItem =
  | { kind: "word"; verseKey: string; wordPos: number; text: string }
  | { kind: "ayah"; verseKey: string; n: number }
  | { kind: "plain"; verseKey: string; text: string };

/** RTL mushaf-style player — continuous flow (not one line per ayah). Tap a word to hear it. */
export function QuranWordPlayer({
  payload,
  hideText = false,
  step,
}: {
  payload: QuranPlayerPayload;
  hideText?: boolean;
  /** Session step — Repeat uses same player as Listen (text visible), ayah tap = one ayah. */
  step?: string;
}) {
  const { colors } = useTheme();
  const kids = useKidsTheme();
  const playerRef = useRef<AudioPlayer | null>(null);
  const stopAtMs = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [err, setErr] = useState("");

  const accent = kids.enabled ? kids.theme.hero1 : colors.brand;
  const soft = kids.enabled ? kids.theme.navOn : colors.brandSoft;
  const cardBorder = kids.enabled ? kids.theme.cardBorder : colors.line;
  const audioUrl = payload.audio?.audio_url || "";

  const byVerse = useMemo(() => {
    const map = new Map<string, QuranPlayerTimestamp>();
    for (const t of payload.timestamps || []) {
      const key =
        t.verse_key ||
        (t.verse_number != null ? `${payload.chapter.chapter_number}:${t.verse_number}` : "");
      if (key) map.set(key, t);
    }
    return map;
  }, [payload.timestamps, payload.chapter.chapter_number]);

  /** Continuous mushaf stream — words wrap naturally, ayah markers inline. */
  const flow = useMemo(() => {
    const items: FlowItem[] = [];
    for (const v of payload.verses || []) {
      const words = (v.words || []).filter((w) => (w.char_type_name || "word") !== "end");
      if (words.length) {
        for (const w of words) {
          items.push({
            kind: "word",
            verseKey: v.verse_key,
            wordPos: Number(w.position),
            text: w.text_uthmani,
          });
        }
      } else if (v.text_uthmani) {
        items.push({ kind: "plain", verseKey: v.verse_key, text: v.text_uthmani });
      }
      items.push({ kind: "ayah", verseKey: v.verse_key, n: Number(v.verse_number) });
    }
    return items;
  }, [payload.verses]);

  useEffect(() => {
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    void (async () => {
      setReady(false);
      setErr("");
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          interruptionMode: "duckOthers",
          shouldPlayInBackground: false,
        });
        if (playerRef.current) {
          playerRef.current.remove();
          playerRef.current = null;
        }
        if (!audioUrl) {
          setErr("No audio for this surah yet");
          return;
        }
        const player = createAudioPlayer({ uri: audioUrl }, { updateInterval: 80 });
        if (cancelled) {
          player.remove();
          return;
        }
        sub = player.addListener("playbackStatusUpdate", (st: AudioStatus) => {
          setPlaying(!!st.playing);
          const t = Math.floor((st.currentTime || 0) * 1000);
          const stop = stopAtMs.current;
          if (stop != null && t >= stop) {
            player.pause();
            stopAtMs.current = null;
            return;
          }
          if (!payload.word_sync_ready) return;
          let hit: Active | null = null;
          for (const verse of payload.verses || []) {
            const ts = byVerse.get(verse.verse_key);
            if (!ts || ts.timestamp_from == null || ts.timestamp_to == null) continue;
            if (t < Number(ts.timestamp_from) || t > Number(ts.timestamp_to)) continue;
            let wordPos: number | null = null;
            for (const seg of ts.segments || []) {
              if (!Array.isArray(seg) || seg.length < 3) continue;
              const [idx, start, end] = seg;
              if (t >= Number(start) && t <= Number(end)) {
                wordPos = Number(idx);
                break;
              }
            }
            hit = { verseKey: verse.verse_key, wordPos };
            break;
          }
          setActive(hit);
        });
        playerRef.current = player;
        setReady(true);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Audio failed");
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
      const p = playerRef.current;
      playerRef.current = null;
      if (p) p.remove();
    };
  }, [audioUrl, byVerse, payload.verses, payload.word_sync_ready]);

  const playWord = useCallback(
    async (verseKey: string, wordPos: number) => {
      const player = playerRef.current;
      if (!player || !ready) return;
      const ts = byVerse.get(verseKey);
      const start = wordStartMs(ts, wordPos);
      if (start == null) return;
      const end = wordEndMs(ts, wordPos);
      stopAtMs.current = end != null ? end : start + 900;
      setActive({ verseKey, wordPos });
      try {
        await player.seekTo(Math.max(0, start) / 1000);
        player.play();
      } catch {
        /* ignore */
      }
    },
    [byVerse, ready],
  );

  const togglePlay = async () => {
    const player = playerRef.current;
    if (!player || !ready) return;
    stopAtMs.current = null;
    if (player.playing) player.pause();
    else player.play();
  };

  const playVerse = useCallback(
    async (verseKey: string) => {
      const player = playerRef.current;
      if (!player || !ready) return;
      const ts = byVerse.get(verseKey);
      if (ts?.timestamp_from == null) return;
      stopAtMs.current = ts.timestamp_to != null ? Number(ts.timestamp_to) : null;
      setActive({ verseKey, wordPos: null });
      try {
        await player.seekTo(Math.max(0, Number(ts.timestamp_from)) / 1000);
        player.play();
      } catch {
        /* ignore */
      }
    },
    [byVerse, ready],
  );

  const chapterTitle =
    payload.chapter.name_arabic || payload.chapter.name_simple || `Surah ${payload.chapter.chapter_number}`;

  return (
    <View style={[styles.wrap, { borderColor: cardBorder, backgroundColor: kids.enabled ? "rgba(255,255,255,0.94)" : colors.panel }]}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.surahAr, { color: colors.ink }]}>{chapterTitle}</Text>
          <Text style={[styles.meta, { color: colors.muted }]}>
            {payload.reciter?.name_ar || payload.reciter?.name_en || "Reciter"}
            {step === "repeat"
              ? " · tap an ayah number, then repeat after it"
              : payload.word_sync_ready
                ? " · tap a word to hear it"
                : " · listen mode"}
            {hideText ? " · text hidden" : ""}
          </Text>
        </View>
        {payload.word_sync_ready ? <Chip tone="good">Word sync</Chip> : <Chip tone="amber">Audio</Chip>}
      </View>

      {err ? <Text style={[styles.err, { color: colors.rose }]}>{err}</Text> : null}

      {!hideText ? (
        <View style={styles.mushaf} accessibilityRole="text">
          {flow.map((item, i) => {
            if (item.kind === "ayah") {
              return (
                <Pressable
                  key={`a-${item.verseKey}-${i}`}
                  onPress={() => void playVerse(item.verseKey)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    step === "repeat" ? `Play ayah ${item.n} then repeat` : `Play ayah ${item.n}`
                  }
                  hitSlop={4}
                  style={styles.ayahHit}
                >
                  <Text style={[styles.ayahNum, { color: accent, borderColor: soft }]}>{item.n}</Text>
                </Pressable>
              );
            }
            if (item.kind === "plain") {
              return (
                <Text key={`p-${item.verseKey}-${i}`} style={[styles.wordText, { color: colors.ink }]}>
                  {item.text}
                </Text>
              );
            }
            const on =
              active?.verseKey === item.verseKey && active.wordPos === item.wordPos;
            return (
              <Pressable
                key={`w-${item.verseKey}-${item.wordPos}-${i}`}
                onPress={() => void playWord(item.verseKey, item.wordPos)}
                style={[styles.word, on && { backgroundColor: soft, borderColor: accent }]}
                accessibilityRole="button"
                accessibilityLabel={`Play word ${item.text}`}
              >
                <Text style={[styles.wordText, { color: on ? accent : colors.ink }, on && styles.wordOn]}>
                  {item.text}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.hideHint, { color: colors.muted }]}>
          Text hidden — recite from memory. Use Record later to check against the reciter.
        </Text>
      )}

      <View style={styles.controls}>
        <Button
          label={
            !ready
              ? "Loading audio…"
              : playing
                ? "Pause"
                : step === "repeat"
                  ? "Play (then repeat)"
                  : "Play surah"
          }
          onPress={() => void togglePlay()}
          disabled={!ready}
          variant="primary"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1.5,
    borderRadius: 24,
    padding: 14,
    marginTop: 12,
    gap: 10,
  },
  head: { flexDirection: I18nManager.isRTL ? "row" : "row-reverse", alignItems: "flex-start", gap: 10 },
  surahAr: {
    fontSize: 16,
    fontWeight: "700",
    textAlign: "right",
    writingDirection: "rtl",
  },
  meta: { fontSize: 11, marginTop: 3, textAlign: "right" },
  err: { fontSize: 13 },
  mushaf: {
    width: "100%",
    flexDirection: I18nManager.isRTL ? "row" : "row-reverse",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 2,
    paddingVertical: 6,
  },
  word: {
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "transparent",
    paddingHorizontal: 3,
    paddingVertical: 2,
  },
  wordText: {
    fontSize: 18,
    lineHeight: 30,
    fontWeight: "600",
    writingDirection: "rtl",
  },
  wordOn: { fontWeight: "800" },
  ayahHit: { marginHorizontal: 2 },
  ayahNum: {
    fontSize: 10,
    fontWeight: "800",
    minWidth: 20,
    textAlign: "center",
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 2,
    overflow: "hidden",
    opacity: 0.9,
  },
  hideHint: { fontSize: 14, textAlign: "center", paddingVertical: 24 },
  controls: { marginTop: 4 },
});
