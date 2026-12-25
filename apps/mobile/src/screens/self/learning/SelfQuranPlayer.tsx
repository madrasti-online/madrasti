/**
 * Self Study · Quran player — port of the zip's `selfQuranPlayer()` (+ `selfVerse`, `selfToggle`,
 * `selfQuranPlay`, `selfMark`, `selfBookmark`, `selfSetReciter`). Reciter audio, word timing and
 * recording are external: the caller drives `playing` / `word` and handles the callbacks.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BookOpen, Brain, ClipboardCheck, EyeOff, GitCompare, Headphones, Languages, LogOut, Mic, Play, Repeat2, Square, X } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { I18nManager, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { quranApi } from "../../../api/quran";
import { QuranLessonMenu, type QuranDockSub } from "../../../components/quran/QuranLessonMenu";
import { useI18n } from "../../../i18n";
import { rtlRow } from "../../../i18n/arabicLayout";
import { Icon } from "../../../components/icons/Icon";
import { useHasFocusDock, useSetFocusDock } from "./focusMode";
import { useTheme } from "../../../theme/ThemeContext";
import {
  ArabicWords,
  AyahNo,
  IconBtn,
  MarkChips,
  PlayerNav,
  PlayerTop,
  SBtn,
  SCard,
  SEyebrow,
  SH2,
  SMuted,
  SSection,
  SSectionHead,
  SelectBox,
  SelfDemo,
} from "./parts";
import { QuranHeroPanel } from "./SelfQuranDash";
import type { SelfQuranPlan } from "./types";

export type SelfQuranPlayerProps = {
  plan: SelfQuranPlan;
  /** 0-based verse index. */
  verse: number;
  playing: boolean;
  /** Highlighted word (-1 = none); earlier words show as read. */
  word: number;
  repeat: boolean;
  group: boolean;
  hide: boolean;
  reps: number;
  recording: boolean;
  /** Player for the learner's own recording, shown instead of the "Stays on this device" note. */
  recordingPlayer?: React.ReactNode;
  reciters: string[];
  onClose: () => void;
  onBookmark: () => void;
  onSetReciter: (r: string) => void;
  onVerse: (delta: -1 | 1) => void;
  onJump?: (index: number) => void;
  onWord?: (index: number) => void;
  onPlay: () => void;
  onRestart?: () => void;
  onToggle: (k: "repeat" | "group" | "hide") => void;
  onReps: (n: number) => void;
  onRecord: () => void;
  onMark: (i: number, kind: "practised" | "self") => void;
  onRepeatMode?: (mode: "one" | "range" | "all") => void;
  chapter?: number;
  verseKey?: string;
  /** Design preview only: show this translation without the live API. */
  previewTranslation?: { name: string; lines: string[] };
  labels?: Partial<typeof defaultLabels>;
};

const FLAGS: Record<string, string> = {
  english: "🇬🇧", arabic: "🇸🇦", urdu: "🇵🇰", french: "🇫🇷", spanish: "🇪🇸", german: "🇩🇪",
  turkish: "🇹🇷", indonesian: "🇮🇩", malay: "🇲🇾", bengali: "🇧🇩", hindi: "🇮🇳", persian: "🇮🇷",
  farsi: "🇮🇷", russian: "🇷🇺", chinese: "🇨🇳", japanese: "🇯🇵", korean: "🇰🇷", italian: "🇮🇹",
  portuguese: "🇵🇹", dutch: "🇳🇱", swedish: "🇸🇪", norwegian: "🇳🇴", danish: "🇩🇰", finnish: "🇫🇮",
  polish: "🇵🇱", romanian: "🇷🇴", greek: "🇬🇷", albanian: "🇦🇱", bosnian: "🇧🇦", somali: "🇸🇴",
  swahili: "🇰🇪", hausa: "🇳🇬", pashto: "🇦🇫", kurdish: "🇮🇶", hebrew: "🇮🇱", thai: "🇹🇭",
  vietnamese: "🇻🇳", tamil: "🇱🇰", uzbek: "🇺🇿", azerbaijani: "🇦🇿", kazakh: "🇰🇿",
};

function flagFor(language: string): string {
  const key = language.toLowerCase();
  const hit = Object.keys(FLAGS).find((name) => key.includes(name));
  return hit ? FLAGS[hit] : "🌐";
}

const defaultLabels = {
  closePlayer: "Exit",
  listen: "Listen",
  ayahs: "Ayahs",
  repeat: "Repeat",
  memorise: "Memorise",
  recordMenu: "Record",
  one: "One",
  range: "Range",
  all: "All",
  verseRepeat: "Verse",
  groupRepeat: "Group",
  allRepeat: "All",
  newItem: "New",
  continueItem: "Continue",
  testItem: "Test",
  saved: "Saved",
  compare: "Compare",
  translate: "Translate",
  translationOff: "Off",
  changeTranslation: "Change language",
  cancelTranslation: "Turn translation off",
  chooseTranslation: "Choose language",
  tapWord: "Tap a word to hear it",
  bookmarkVerse: "Bookmark verse",
  ayah: "Ayah",
  reciter: "Reciter",
  hiddenNote: "Text hidden · recite from memory",
  previousVerse: "Previous verse",
  nextVerse: "Next verse",
  play: "Play",
  pause: "Pause",
  stop: "Stop",
  recordTab: "Record",
  repeatVerse: "Repeat verse",
  repeatGroup: "Repeat group",
  hideText: "Hide text",
  repeatTimes: "Repeat ×",
  repetitions: "Repetitions",
  recordTitle: "Record my recitation",
  record: "Record",
  stopRecording: "Stop recording",
  staysOnDevice: "Stays on this device",
  myPractice: "My practice",
  markPractice: "Mark practice completed",
  memorised: "I've memorised it",
  practised: "Practised",
  selfReported: "Self-reported",
  parentConfirmed: "Parent-confirmed",
  note: "Practised and self-reported memorisation are not verified. A parent can confirm memorisation.",
  demo: "Reciter audio connects later — highlighting is timed for preview.",
};

export function SelfQuranPlayer(p: SelfQuranPlayerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const hosted = useHasFocusDock();
  const setDock = useSetFocusDock();
  const [panel, setPanel] = useState<"listen" | "repeat" | "memorise" | "record">("listen");
  const [repeatScope, setRepeatScope] = useState<"verse" | "group" | "all">("verse");
  const [langOpen, setLangOpen] = useState(false);
  const [langQuery, setLangQuery] = useState("");
  const [editions, setEditions] = useState<Array<{ id: number; language: string; name: string }> | null>(null);
  const [edition, setEdition] = useState<{ id: number; language: string; name: string } | null>(
    p.previewTranslation ? { id: 0, language: "english", name: p.previewTranslation.name } : null,
  );
  const [meanings, setMeanings] = useState<Record<string, string> | null>(null);
  const actions = React.useRef(p);
  actions.current = p;
  const langActions = React.useRef({ openLanguages: () => {}, cancelTranslation: () => {} });
  useEffect(() => {
    if (p.previewTranslation) return;
    let cancel = false;
    void AsyncStorage.getItem("quran-translation-edition")
      .then((raw) => {
        if (cancel || !raw) return;
        try {
          const saved = JSON.parse(raw) as { id: number; language: string; name: string };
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
  useEffect(() => {
    if (p.previewTranslation) return;
    if (!edition || !p.chapter) {
      setMeanings(null);
      return;
    }
    let cancel = false;
    void quranApi
      .translationChapter(edition.id, p.chapter)
      .then((row) => {
        if (!cancel) setMeanings(row.verses || {});
      })
      .catch(() => {
        if (!cancel) setMeanings(null);
      });
    return () => {
      cancel = true;
    };
  }, [edition, p.chapter, p.previewTranslation]);
  const openLanguages = () => {
    setLangOpen(true);
    if (editions) return;
    void quranApi
      .translationEditions()
      .then((row) => setEditions(row.editions || []))
      .catch(() => setEditions([]));
  };
  const chooseEdition = (next: { id: number; language: string; name: string }) => {
    setEdition(next);
    setLangOpen(false);
    void AsyncStorage.setItem("quran-translation-edition", JSON.stringify(next)).catch(() => undefined);
  };
  const cancelTranslation = () => {
    setEdition(null);
    setMeanings(null);
    void AsyncStorage.removeItem("quran-translation-edition").catch(() => undefined);
  };
  langActions.current = { openLanguages, cancelTranslation };
  const lessonMenu = useMemo(() => {
      const setMode = (mode: "verse" | "group" | "all") => {
      setRepeatScope(mode);
      const a = actions.current;
      const mapped = mode === "verse" ? "one" : mode === "group" ? "range" : "all";
      if (a.onRepeatMode) a.onRepeatMode(mapped);
      if (mode === "all") a.onJump?.(0);
      if (a.onRestart) a.onRestart();
      else if (!a.playing) a.onPlay();
    };
    const subs: QuranDockSub[] =
      panel === "listen"
        ? [
            { id: "play", label: L.play, Icon: Play, selected: p.playing, disabled: p.playing, onPress: () => { if (!actions.current.playing) actions.current.onPlay(); } },
            { id: "stop", label: L.stop, Icon: Square, disabled: !p.playing, onPress: () => { if (actions.current.playing) actions.current.onPlay(); } },
            { id: "translate", label: L.translate, Icon: Languages, selected: Boolean(edition), onPress: () => langActions.current.openLanguages() },
            ...(edition ? [{ id: "off", label: L.translationOff, Icon: X, onPress: () => langActions.current.cancelTranslation() }] : []),
          ]
        : panel === "repeat"
          ? [
              { id: "verse", label: L.verseRepeat, Icon: Repeat2, selected: repeatScope === "verse" && p.repeat, onPress: () => setMode("verse") },
              { id: "group", label: L.groupRepeat, Icon: BookOpen, selected: repeatScope === "group" && p.group, onPress: () => setMode("group") },
              { id: "all", label: L.allRepeat, Icon: Headphones, selected: repeatScope === "all" && p.group, onPress: () => setMode("all") },
            ]
          : panel === "memorise"
            ? [
                { id: "new", label: L.newItem, Icon: EyeOff, selected: p.hide, onPress: () => { if (!actions.current.hide) actions.current.onToggle("hide"); } },
                { id: "continue", label: L.continueItem, Icon: BookOpen, selected: !p.hide, onPress: () => { if (actions.current.hide) actions.current.onToggle("hide"); } },
                { id: "test", label: L.testItem, Icon: ClipboardCheck, onPress: () => actions.current.onMark(actions.current.verse, "self") },
              ]
            : [
                { id: "record", label: p.recording ? L.stopRecording : L.record, Icon: p.recording ? Square : Mic, selected: p.recording, onPress: () => actions.current.onRecord() },
                { id: "saved", label: L.saved, Icon: Play, onPress: () => { if (!actions.current.recording) actions.current.onRecord(); } },
                { id: "compare", label: L.compare, Icon: GitCompare, onPress: () => { if (!actions.current.playing) actions.current.onPlay(); } },
              ];
    return (
      <QuranLessonMenu
        rtl={isRtl}
        active={panel}
        onTab={(id) => setPanel(id as typeof panel)}
        onExit={() => actions.current.onClose()}
        tabs={[
          { id: "listen", label: L.listen, Icon: Headphones },
          { id: "repeat", label: L.repeat, Icon: Repeat2 },
          { id: "memorise", label: L.memorise, Icon: Brain },
          { id: "record", label: L.recordMenu, Icon: Mic },
          { id: "exit", label: L.closePlayer, Icon: LogOut, exit: true },
        ]}
        subs={subs}
      />
    );
  }, [edition, isRtl, p.group, p.hide, p.playing, p.recording, p.recordingPlayer, p.repeat, p.verse, panel, repeatScope]);
  useEffect(() => {
    if (!hosted) return;
    setDock(lessonMenu);
    return () => setDock(null);
  }, [hosted, lessonMenu, setDock]);
  const q = p.plan;
  const v = p.verse;
  const words = q.verses[v] || [];
  const m = q.marks[v] || { practised: false, self: false, parent: false };
  const total = q.verses.length;
  const ayahNo = q.verseNumbers?.[v] ?? v + 1;
  const rtl = I18nManager.isRTL;

  return (
    <View>
      <PlayerTop
        pct={Math.round(((v + 1) / total) * 100)}
        count={`${v + 1}/${total}`}
        onClose={p.onClose}
        closeLabel={L.closePlayer}
        onBookmark={p.onBookmark}
        bookmarkLabel={L.bookmarkVerse}
      />

      <SSection style={{ marginTop: 0, zIndex: 2 }}>
        <QuranHeroPanel>
          <View style={{ ...rtlRow, alignItems: "center", justifyContent: "space-between", gap: 10, zIndex: 2 }}>
            <View style={{ flexShrink: 1, alignItems: "flex-end" }}>
              <SEyebrow style={{ textAlign: "right" }}>{q.surah}</SEyebrow>
              <SH2 style={{ textAlign: "right" }}>{`${L.ayah} ${ayahNo}`}</SH2>
            </View>
            <SelectBox
              kind="reciter"
              value={q.reciter}
              options={p.reciters}
              onChange={p.onSetReciter}
              accessibilityLabel={L.reciter}
              style={{ maxWidth: 180, width: "100%", flexShrink: 1 }}
            />
          </View>
          <View style={{ marginTop: 28 }}>
            <ArabicWords
              words={words}
              fontSize={29}
              lineHeight={60.9}
              active={p.word}
              readUpTo={p.word}
              hidden={p.hide}
              trailing={<AyahNo n={ayahNo} />}
              onWord={p.onWord}
            />
          </View>
          {p.hide ? <SMuted>{L.hiddenNote}</SMuted> : null}
          {!p.hide && edition && (p.previewTranslation?.lines[p.verse] || (p.verseKey && meanings?.[p.verseKey])) ? (
            <Text style={{ marginTop: 10, color: colors.ink, fontSize: 15, lineHeight: 22, textAlign: "left" }}>
              {p.previewTranslation?.lines[p.verse] || meanings?.[p.verseKey || ""]}
            </Text>
          ) : null}
          {edition && !p.hide ? <SMuted style={{ marginTop: 4 }}>{edition.name}</SMuted> : null}
        </QuranHeroPanel>
      </SSection>

      <SSection style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 28 }}>
        <IconBtn icon="prev" label={L.previousVerse} onPress={() => p.onVerse(-1)} flip={rtl} />
        <Pressable
          onPress={p.onPlay}
          accessibilityRole="button"
          accessibilityLabel={p.playing ? L.pause : L.play}
          style={{ width: 68, height: 68, borderRadius: 24, backgroundColor: colors.brand, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name={p.playing ? "pause" : "play"} size={27} color={colors.onBrand} strokeWidth={1.9} />
        </Pressable>
        <IconBtn icon="next" label={L.nextVerse} onPress={() => p.onVerse(1)} flip={rtl} />
      </SSection>

      {hosted ? null : (
        <>
          <SSection style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <SBtn icon="repeat" label={L.repeatVerse} variant={p.repeat ? "selected" : "default"} onPress={() => p.onToggle("repeat")} style={{ flexBasis: "45%", flexGrow: 1 }} />
            <SBtn icon="repeat" label={`${L.repeatGroup} 1–${total}`} variant={p.group ? "selected" : "default"} onPress={() => p.onToggle("group")} style={{ flexBasis: "45%", flexGrow: 1 }} />
            <SBtn icon="eye" label={L.hideText} variant={p.hide ? "selected" : "default"} onPress={() => p.onToggle("hide")} style={{ flexBasis: "45%", flexGrow: 1 }} />
          </SSection>
          <SSection>
            <SCard>
              <SSectionHead title={L.recordTitle} />
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <SBtn icon="mic" label={p.recording ? L.stopRecording : L.record} variant={p.recording ? "danger" : "soft"} onPress={p.onRecord} />
                {p.recordingPlayer ?? <SMuted>{L.staysOnDevice}</SMuted>}
              </View>
            </SCard>
          </SSection>
          <SSection>
            <SCard>
              <SSectionHead title={L.myPractice} />
              <MarkChips marks={m} labels={{ practised: L.practised, self: L.selfReported, parent: L.parentConfirmed }} />
              <PlayerNav>
                <SBtn icon="check" label={L.markPractice} onPress={() => p.onMark(v, "practised")} style={{ flex: 1, minWidth: 0 }} />
                <SBtn variant="primary" label={L.memorised} onPress={() => p.onMark(v, "self")} style={{ flex: 1, minWidth: 0 }} />
              </PlayerNav>
              <SMuted>{L.note}</SMuted>
            </SCard>
          </SSection>
        </>
      )}
      {hosted && (panel === "record" || p.recording) ? (
        <SSection>
          <SCard>
            <SSectionHead title={L.recordTitle} />
            {p.recordingPlayer ?? <SMuted>{p.recording ? L.stopRecording : L.staysOnDevice}</SMuted>}
          </SCard>
        </SSection>
      ) : null}

      {hosted ? null : lessonMenu}

      <Modal visible={langOpen} transparent animationType="fade" onRequestClose={() => setLangOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(7,35,42,0.45)", justifyContent: "flex-end" }} onPress={() => setLangOpen(false)}>
          <Pressable style={{ maxHeight: "70%", width: "100%", maxWidth: 480, alignSelf: "center", backgroundColor: colors.panel, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 8 }} onPress={() => undefined}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: colors.ink, textAlign: isRtl ? "right" : "left" }}>{L.chooseTranslation}</Text>
            <TextInput
              value={langQuery}
              onChangeText={setLangQuery}
              placeholder={isRtl ? "ابحث عن لغة" : "Search language"}
              placeholderTextColor={colors.muted}
              style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, textAlign: isRtl ? "right" : "left" }}
            />
            <ScrollView>
              {Object.entries(
                (editions || []).reduce<Record<string, Array<{ id: number; language: string; name: string }>>>((groups, item) => {
                  const key = item.language || "Other";
                  groups[key] = groups[key] || [];
                  groups[key].push(item);
                  return groups;
                }, {}),
              )
                .map(([language, items]) => {
                  const needle = langQuery.trim().toLowerCase();
                  const kept = items.filter((item) => !needle || language.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle));
                  return [language, kept] as const;
                })
                .filter(([, items]) => items.length)
                .map(([language, items]) => (
                  <View key={language} style={{ marginBottom: 8 }}>
                    <Text style={{ fontWeight: "800", color: colors.ink, marginBottom: 4, textAlign: isRtl ? "right" : "left" }}>
                      {`${flagFor(language)}  ${language}`}
                    </Text>
                    {items.map((item) => (
                      <Pressable key={item.id} onPress={() => chooseEdition(item)} style={{ paddingVertical: 10 }}>
                        <Text style={{ color: colors.ink, fontWeight: "700", textAlign: isRtl ? "right" : "left" }}>{item.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                ))}
            </ScrollView>
            {edition ? (
              <Pressable
                onPress={() => {
                  cancelTranslation();
                  setLangOpen(false);
                }}
                style={{ paddingVertical: 10 }}
              >
                <Text style={{ color: colors.brand, fontWeight: "800", textAlign: "center" }}>{L.cancelTranslation}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {L.demo ? <SelfDemo>{L.demo}</SelfDemo> : null}
    </View>
  );
}
