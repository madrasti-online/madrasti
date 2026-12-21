/**
 * Student (school) · Quran homework — exact port of the zip's `quranHwPage()` with the
 * `hwListen` word highlight, `hwStopListen`, `hwStopRec`, `hwFmt` and `submitQuranHw` UI.
 * Recording and audio playback stay outside: the screen renders `recording` and calls back.
 */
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
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { quranApi } from "../../api/quran";
import { arabicAlign, rtlRow } from "../../i18n/arabicLayout";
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
  /** Surah number used to load the website translation. */
  chapter?: number;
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
  /** Subscribed learners can send the recording to their Quran tutor. */
  subscribed?: boolean;
  onSendToTutor?: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const QURAN_STEPS: { id: string; label: string; Icon: LucideIcon }[] = [
  { id: "revision", label: "Revision", Icon: RefreshCcw },
  { id: "listen", label: "Listen", Icon: Headphones },
  { id: "repeat", label: "Repeat", Icon: Repeat2 },
  { id: "memorise", label: "Memorise", Icon: Brain },
  { id: "record", label: "Record", Icon: CircleDot },
  { id: "compare", label: "Compare", Icon: GitCompare },
  { id: "assess", label: "Assess", Icon: ClipboardCheck },
  { id: "done", label: "Done", Icon: CheckCircle2 },
];

type TranslationEdition = { id: number; language: string; name: string };
const EDITION_KEY = "quran-translation-edition";

const RTL_LANGUAGE = /arabic|urdu|persian|farsi|hebrew|divehi|pashto|sindhi|uyghur|uighur|dari|kurdish/i;

function languageLabel(language: string) {
  if (/^[a-z][a-z ,]*$/.test(language)) return language.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return language;
}

function meaningDirection(language: string, editionName: string): "rtl" | "ltr" {
  if (/\b(roman|latin)\b/i.test(editionName)) return "ltr";
  return RTL_LANGUAGE.test(language) ? "rtl" : "ltr";
}

function preferredEdition(list: TranslationEdition[]) {
  return list.find((edition) => !/transliterat/i.test(edition.name)) ?? list[0];
}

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
  const [step, setStep] = useState("listen");
  const [langOpen, setLangOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [editions, setEditions] = useState<TranslationEdition[] | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogTry, setCatalogTry] = useState(0);
  const [edition, setEdition] = useState<TranslationEdition | null>(null);
  useEffect(() => {
    let cancel = false;
    void AsyncStorage.getItem(EDITION_KEY)
      .then((raw) => {
        if (cancel || !raw) return;
        try {
          const saved = JSON.parse(raw) as TranslationEdition;
          if (saved?.id) setEdition(saved);
        } catch {
          /* ignore a bad cache */
        }
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);
  const [verses, setVerses] = useState<Record<string, string> | null>(null);
  const [verseError, setVerseError] = useState<string | null>(null);
  const [verseLoading, setVerseLoading] = useState(false);
  const [query, setQuery] = useState("");
  const hideText = step === "memorise";
  const direction = edition ? meaningDirection(edition.language, edition.name) : "ltr";

  useEffect(() => {
    if (!langOpen || editions) return;
    let cancel = false;
    setCatalogLoading(true);
    setCatalogError(null);
    quranApi
      .translationEditions()
      .then((result) => {
        if (!cancel) setEditions(result.editions);
      })
      .catch(() => {
        if (!cancel) setCatalogError("Translation languages could not be loaded.");
      })
      .finally(() => {
        if (!cancel) setCatalogLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [langOpen, editions, catalogTry]);

  useEffect(() => {
    const chapter = p.hw.chapter;
    if (!edition || !chapter) {
      setVerses(null);
      setVerseLoading(false);
      return;
    }
    let cancel = false;
    setVerseLoading(true);
    setVerseError(null);
    quranApi
      .translationChapter(edition.id, chapter)
      .then((result) => {
        if (!cancel) setVerses(result.verses);
      })
      .catch(() => {
        if (!cancel) setVerseError("The translation for this surah could not be loaded.");
      })
      .finally(() => {
        if (!cancel) setVerseLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [edition, p.hw.chapter]);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const map = new Map<string, TranslationEdition[]>();
    for (const item of editions ?? []) {
      if (needle && !`${item.language} ${item.name}`.toLowerCase().includes(needle)) continue;
      const list = map.get(item.language) ?? [];
      list.push(item);
      map.set(item.language, list);
    }
    return [...map.entries()];
  }, [editions, query]);

  const chooseEdition = (next: TranslationEdition | null) => {
    setEdition(next);
    setQuery("");
    setLangOpen(false);
    if (next) void AsyncStorage.setItem(EDITION_KEY, JSON.stringify(next)).catch(() => undefined);
    else void AsyncStorage.removeItem(EDITION_KEY).catch(() => undefined);
  };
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
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconStrip} style={{ flex: 1 }}>
          {QURAN_STEPS.map((item) => {
            const on = step === item.id;
            return (
              <Pressable key={item.id} onPress={() => setStep(item.id)} style={styles.iconBtn} accessibilityLabel={item.label}>
                <View style={[styles.iconCircle, { borderColor: c.line, backgroundColor: c.panel }, on && { backgroundColor: c.brand, borderColor: c.brand }]}>
                  <item.Icon size={20} color={on ? "#fff" : c.ink} strokeWidth={1.75} />
                </View>
                <Text style={{ fontSize: 10, fontWeight: "700", color: on ? c.brandDeep : c.muted }} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable onPress={() => setLangOpen(true)} style={styles.iconBtn} accessibilityLabel="Translate">
          <View style={[styles.iconCircle, { borderColor: c.brand, backgroundColor: edition ? c.brand : c.brandSoft }]}>
            <Languages size={20} color={edition ? "#fff" : c.brandDeep} strokeWidth={1.75} />
          </View>
          <Text style={{ fontSize: 10, fontWeight: "700", color: c.brandDeep }} numberOfLines={1}>
            {edition ? languageLabel(edition.language) : "Translate"}
          </Text>
        </Pressable>
      </View>

      <View style={styles.rowMeta}>
        <Muted>{fill(L.due, { teacher: p.hw.teacher, due: p.hw.due })}</Muted>
        <HwStatusChip status={p.hw.status} />
      </View>

      <Card style={{ marginTop: 22 }}>
        <SectionHead title={L.listen} right={<Muted style={{ fontSize: 11, lineHeight: 16.5 }}>{L.demoRecitation}</Muted>} />
        {edition ? (
          <View style={styles.txPage}>
            {verseLoading ? <Text style={styles.txStatus}>Loading translation…</Text> : null}
            {verseError ? <Text style={styles.txStatus}>{verseError}</Text> : null}
            {p.hw.ayat.map((a, ai) => {
              const key = p.hw.chapter ? `${p.hw.chapter}:${ai + 1}` : String(ai + 1);
              const meaning = verses?.[key];
              return (
                <View key={key} style={styles.txAyah}>
                  <View style={styles.txLine}>
                    <Text style={styles.txRef}>{key}</Text>
                    {hideText ? (
                      <Text style={styles.txHidden}>Text hidden · recite from memory</Text>
                    ) : (
                      <Text style={[styles.txArabic, arabicAlign()]}>{a.join(" ")}</Text>
                    )}
                  </View>
                  {!hideText && !verseLoading && !verseError ? (
                    <Text style={[styles.txMeaning, direction === "rtl" ? [styles.txRtl, arabicAlign()] : styles.txLtr]}>
                      {meaning || "No translation available for this ayah."}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            <Text style={styles.txCredit}>Translation: {edition.name}</Text>
          </View>
        ) : (
          <View style={[styles.mushaf, { backgroundColor: c.saffronSoft }]}>
            {hideText ? (
              <Text style={{ textAlign: "center", color: c.ink, fontWeight: "700", paddingVertical: 24 }}>Text hidden · recite from memory</Text>
            ) : null}
            {p.hw.ayat.map((a, ai) => (
              <View key={ai} style={[styles.ayah, rtlRow]}>
                {!hideText && a.map((w) => {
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
        )}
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
            {p.subscribed ? (
              <Btn
                variant="soft"
                cta
                icon="upload"
                label={sent ? "Sent to your Quran tutor" : "Send to my Quran tutor"}
                onPress={() => {
                  setSent(true);
                  p.onSendToTutor?.();
                }}
              />
            ) : (
              <Muted style={{ textAlign: "center", marginTop: 8 }}>Subscribe to send this recording to your Quran tutor.</Muted>
            )}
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
      <Modal visible={langOpen} transparent animationType="fade" onRequestClose={() => setLangOpen(false)}>
        <Pressable onPress={() => setLangOpen(false)} style={styles.sheetBackdrop}>
          <Pressable onPress={() => undefined} style={[styles.sheet, { backgroundColor: c.panel, borderColor: c.line }]}>
            <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 20, color: c.ink }}>Translation</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search languages or editions"
              placeholderTextColor={c.muted}
              style={[styles.search, { color: c.ink, borderColor: c.line, backgroundColor: c.bgDeep }]}
            />
            <Pressable onPress={() => chooseEdition(null)} style={[styles.langRow, !edition && { backgroundColor: c.brandSoft }]}>
              <Text style={{ color: c.ink, fontWeight: "700" }}>No translation</Text>
            </Pressable>
            {catalogLoading ? <Muted>Loading languages…</Muted> : null}
            {catalogError ? (
              <Pressable onPress={() => setCatalogTry((n) => n + 1)}>
                <Text style={{ color: c.rose }}>{catalogError} Retry</Text>
              </Pressable>
            ) : null}
            <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
              {groups.map(([language, list]) => (
                <View key={language} style={{ marginBottom: 8 }}>
                  <Pressable onPress={() => chooseEdition(preferredEdition(list))} style={styles.langRow}>
                    <Text style={{ color: c.ink, fontWeight: "700" }}>{languageLabel(language)}</Text>
                  </Pressable>
                  {list.map((item) => {
                    const on = edition?.id === item.id;
                    return (
                      <Pressable key={item.id} onPress={() => chooseEdition(item)} style={[styles.editionRow, on && { backgroundColor: c.brandSoft }]}>
                        <Text style={{ color: on ? c.brandDeep : c.muted, fontWeight: on ? "700" : "500" }}>{item.name}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              {!catalogLoading && !catalogError && groups.length === 0 ? <Muted>No translations found.</Muted> : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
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
  iconStrip: { gap: 4, paddingVertical: 8, paddingHorizontal: 2 },
  iconBtn: { width: 64, alignItems: "center", gap: 4 },
  iconCircle: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(7,35,42,0.46)", justifyContent: "center", alignItems: "center", padding: 22 },
  sheet: { width: "100%", maxWidth: 340, maxHeight: "86%", borderRadius: 28, borderWidth: 1, padding: 18, gap: 10 },
  search: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  langRow: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8 },
  editionRow: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 },
  txPage: { backgroundColor: "#fffdf7", borderWidth: 1, borderColor: "#d3dbcf", borderRadius: 14, marginTop: 4, marginBottom: 12, overflow: "hidden" },
  txAyah: { paddingHorizontal: 14, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#d3dbcf" },
  txLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  txRef: { color: "#295e4d", backgroundColor: "#f0f5eb", borderWidth: 1, borderColor: "#d3dbcf", borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, fontSize: 12, fontWeight: "700", overflow: "hidden" },
  txArabic: { flex: 1, textAlign: "right", writingDirection: "rtl", color: "#203b33", fontFamily: "IBMPlexSansArabic_400Regular", fontSize: 22, lineHeight: 36 },
  txHidden: { flex: 1, color: "#52635c", fontWeight: "700" },
  txMeaning: { marginTop: 8, color: "#203b33", fontSize: 16, lineHeight: 26 },
  txLtr: { textAlign: "left", writingDirection: "ltr" },
  txRtl: { textAlign: "right", writingDirection: "rtl" },
  txCredit: { paddingHorizontal: 14, paddingVertical: 10, color: "#52635c", fontSize: 12 },
  txStatus: { paddingHorizontal: 14, paddingTop: 12, color: "#52635c", fontSize: 13 },
  rowMeta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  mushaf: { borderRadius: 18, padding: 16, marginTop: 4, marginBottom: 12 },
  ayah: { width: "100%", flexWrap: "wrap", justifyContent: "flex-start", columnGap: 6 },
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
