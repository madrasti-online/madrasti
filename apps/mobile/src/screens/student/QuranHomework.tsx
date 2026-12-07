/**
 * Student (school) · Quran homework — exact port of the zip's `quranHwPage()` with the
 * `hwListen` word highlight, `hwStopListen`, `hwStopRec`, `hwFmt` and `submitQuranHw` UI.
 * Recording and audio playback stay outside: the screen renders `recording` and calls back.
 */
import React, { useEffect, useRef, useState } from "react";
import { Animated, I18nManager, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { Btn, Card, Greeting, Muted, SectionHead, StudentPage } from "./parts";
import { HwStatusChip, type QuranHwStatus } from "./StudentHomework";
import { useStudentColors } from "./StudentStyleContext";

export type QuranHw = {
  id: string;
  surah: string;
  ayahs: string;
  due: string;
  teacher: string;
  status: QuranHwStatus;
  note: string;
  /** Words of each ayah. */
  ayat: string[][];
};

export type QuranRecording = {
  state: "idle" | "recording" | "ready";
  /** Seconds recorded (live while recording). */
  secs: number;
  /** A playable recording exists (`hwRec.url`). */
  hasAudio?: boolean;
};

export type QuranHomeworkProps = {
  hw: QuranHw;
  recording: QuranRecording;
  onBack: () => void;
  onStartRec: () => void;
  onStopRec: () => void;
  onSubmit: () => void;
  onPlayRecording?: () => void;
  /** Controlled listen state (audio sync). Omit both to use the zip's 650ms demo highlight. */
  listening?: boolean;
  activeWord?: number;
  onListen?: (totalWords: number) => void;
  onStopListen?: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Quran homework · {ayahs}",
  back: "Back",
  due: "{teacher} · Due {due}",
  listen: "1 · Listen",
  demoRecitation: "Demo recitation",
  listenHighlight: "Listen with highlight",
  stop: "Stop",
  record: "2 · Record",
  recording: "Recording…",
  stopRecording: "Stop recording",
  ready: "Recording ready",
  recordAgain: "Record again",
  submit: "Submit",
  tapToRecord: "Tap to record your recitation",
  startRecording: "Start recording",
  submittedTo: "Submitted to {teacher}",
  waiting: "Waiting for feedback",
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** `hwFmt(s)` → `m:ss`. */
export function hwFmt(s: number): string {
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export function QuranHomework(p: QuranHomeworkProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = useStudentColors();
  const total = p.hw.ayat.reduce((n, a) => n + a.length, 0);

  // `hwListen(total)` demo: advance one word every 650ms, clear at the end.
  const controlled = p.listening !== undefined;
  const [demoWord, setDemoWord] = useState(-1);
  const [demoOn, setDemoOn] = useState(false);
  useEffect(() => {
    if (controlled || !demoOn) return;
    setDemoWord(0);
    const t = setInterval(() => {
      setDemoWord((w) => {
        if (w + 1 >= total) {
          setDemoOn(false);
          return -1;
        }
        return w + 1;
      });
    }, 650);
    return () => clearInterval(t);
  }, [controlled, demoOn, total]);
  const listening = controlled ? Boolean(p.listening) : demoOn;
  const word = controlled ? (p.activeWord ?? -1) : demoWord;
  const toggleListen = () => {
    if (listening) {
      if (!controlled) {
        setDemoOn(false);
        setDemoWord(-1);
      }
      p.onStopListen?.();
    } else {
      if (!controlled) setDemoOn(true);
      p.onListen?.(total);
    }
  };

  // `hwStartRec()` begins with `hwStopListen()`.
  const startRec = () => {
    if (listening) toggleListen();
    p.onStartRec();
  };

  let n = 0;
  const rec = p.recording;
  return (
    <StudentPage>
      <Greeting
        eyebrow={fill(L.eyebrow, { ayahs: p.hw.ayahs })}
        title={p.hw.surah}
        right={<Btn label={L.back} onPress={p.onBack} />}
      />
      <View style={styles.rowMeta}>
        <Muted>{fill(L.due, { teacher: p.hw.teacher, due: p.hw.due })}</Muted>
        <HwStatusChip status={p.hw.status} />
      </View>

      <Card style={{ marginTop: 22 }}>
        <SectionHead title={L.listen} right={<Muted style={{ fontSize: 11, lineHeight: 16.5 }}>{L.demoRecitation}</Muted>} />
        <View style={[styles.mushaf, { backgroundColor: c.saffronSoft }]}>
          {p.hw.ayat.map((a, ai) => (
            <View key={ai} style={[styles.ayah, { flexDirection: I18nManager.isRTL ? "row" : "row-reverse" }]}>
              {a.map((w) => {
                const i = n++;
                const on = word === i;
                const read = word > i;
                return (
                  <View key={i} style={styles.wordBox}>
                    <View style={[styles.word, on && { backgroundColor: c.saffron }]}>
                      <Text style={[styles.wordText, { color: on ? c.ink : read ? c.brandDeep : c.ink }]}>{w}</Text>
                    </View>
                  </View>
                );
              })}
              <View style={styles.wordBox}>
                <View style={[styles.ayahNo, { borderColor: c.saffronInk }]}>
                  <Text style={{ fontSize: 12, color: c.saffronInk }}>{ai + 1}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
        <Btn
          variant="soft"
          cta
          icon={listening ? "stop" : "play"}
          label={listening ? L.stop : L.listenHighlight}
          onPress={toggleListen}
        />
      </Card>

      <Card style={{ marginTop: 22 }}>
        <SectionHead title={L.record} />
        <Muted style={{ fontSize: 12 }}>{p.hw.note}</Muted>
        {rec.state === "recording" ? (
          <>
            <View style={styles.recLive}>
              <RecDot color={c.rose} />
              <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 28, color: c.ink }}>{hwFmt(rec.secs)}</Text>
              <Muted>{L.recording}</Muted>
            </View>
            <Btn variant="primary" cta icon="stop" label={L.stopRecording} onPress={p.onStopRec} />
          </>
        ) : rec.state === "ready" || rec.secs ? (
          <View>
            <RecDone title={L.ready} sub={`${hwFmt(rec.secs)} · ${p.hw.surah}`} />
            {rec.hasAudio ? <AudioBar secs={rec.secs} onPlay={p.onPlayRecording} /> : null}
            <View style={styles.actions}>
              <Btn cta icon="mic" label={L.recordAgain} onPress={startRec} />
              <Btn variant="primary" cta icon="upload" label={L.submit} onPress={p.onSubmit} />
            </View>
          </View>
        ) : (
          <View>
            <Pressable
              onPress={startRec}
              accessibilityLabel={L.startRecording}
              style={({ pressed }) => [styles.recBtn, { backgroundColor: c.rose, shadowColor: c.rose }, pressed && { transform: [{ scale: 0.96 }] }]}
            >
              <Icon name="mic" size={30} color={c.panel} strokeWidth={1.9} round />
            </Pressable>
            <Muted style={{ textAlign: "center" }}>{L.tapToRecord}</Muted>
          </View>
        )}
      </Card>

      {p.hw.status === "submitted" ? (
        <RecDone title={fill(L.submittedTo, { teacher: p.hw.teacher })} sub={L.waiting} card />
      ) : null}
    </StudentPage>
  );
}

/** `.rec-done` — good-soft panel, check icon, ink title + muted line. `card` = `.card.pad.section.rec-done`. */
function RecDone({ title, sub, card }: { title: string; sub: string; card?: boolean }) {
  const c = useStudentColors();
  return (
    <View
      style={[
        styles.recDone,
        { backgroundColor: c.goodSoft },
        card && { borderWidth: 1, borderColor: c.line, borderRadius: c.cardRadius },
      ]}
    >
      <Icon name="check" size={20} color={c.good} strokeWidth={1.9} round />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontWeight: "700", fontSize: 16, color: c.ink }}>{title}</Text>
        <Text style={{ fontSize: 13, color: c.muted }}>{sub}</Text>
      </View>
    </View>
  );
}

/** `.rec-dot` — 12px rose dot, `recPulse` 1s (opacity .3 at 50%). */
function RecDot({ color }: { color: string }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 0.3, duration: 500, useNativeDriver: true }),
        Animated.timing(a, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return <Animated.View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color, opacity: a }} />;
}

/** `<audio controls class="rec-audio">` — the browser's default player bar (width 100%, mt 12). */
function AudioBar({ secs, onPlay }: { secs: number; onPlay?: () => void }) {
  const c = useStudentColors();
  const bg = c.dark ? "#3b3b3b" : "#f1f3f4";
  const fg = c.dark ? "#ffffff" : "#000000";
  return (
    <View style={[styles.audio, { backgroundColor: bg }]}>
      <Pressable onPress={onPlay} hitSlop={8} accessibilityLabel="Play">
        <Icon name="play" size={16} color={fg} strokeWidth={1.9} />
      </Pressable>
      <Text style={{ fontSize: 13, color: fg }}>{`0:00 / ${hwFmt(secs)}`}</Text>
      <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: c.dark ? "#6b6b6b" : "#c4c7c9" }} />
    </View>
  );
}

const styles = StyleSheet.create({
  rowMeta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  mushaf: { borderRadius: 18, padding: 16, marginTop: 4, marginBottom: 12 },
  ayah: { flexWrap: "wrap", columnGap: 6 },
  wordBox: { height: 50.4, justifyContent: "center" },
  word: { paddingVertical: 2, paddingHorizontal: 4, borderRadius: 8 },
  wordText: { fontFamily: "IBMPlexSansArabic_400Regular", fontSize: 24, lineHeight: 31 },
  ayahNo: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  recLive: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 16 },
  recDone: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 16, padding: 12, marginTop: 8 },
  recBtn: {
    width: 76,
    height: 76,
    borderRadius: 26,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    marginBottom: 8,
    shadowOpacity: 0.35,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  audio: { flexDirection: "row", alignItems: "center", gap: 12, height: 54, borderRadius: 27, paddingHorizontal: 18, marginTop: 12 },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
});
