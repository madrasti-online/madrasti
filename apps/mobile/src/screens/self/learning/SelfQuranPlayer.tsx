/**
 * Self Study · Quran player — port of the zip's `selfQuranPlayer()` (+ `selfVerse`, `selfToggle`,
 * `selfQuranPlay`, `selfMark`, `selfBookmark`, `selfSetReciter`). Reciter audio, word timing and
 * recording are external: the caller drives `playing` / `word` and handles the callbacks.
 */
import React from "react";
import { I18nManager, Pressable, Text, View } from "react-native";

import { Icon } from "../../../components/icons/Icon";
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
  onPlay: () => void;
  onToggle: (k: "repeat" | "group" | "hide") => void;
  onReps: (n: number) => void;
  onRecord: () => void;
  onMark: (i: number, kind: "practised" | "self") => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  closePlayer: "Close player",
  bookmarkVerse: "Bookmark verse",
  ayah: "Ayah",
  reciter: "Reciter",
  hiddenNote: "Text hidden · recite from memory",
  previousVerse: "Previous verse",
  nextVerse: "Next verse",
  play: "Play",
  pause: "Pause",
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
          <View style={{ flexDirection: I18nManager.isRTL ? "row" : "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 10, zIndex: 2 }}>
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
            />
          </View>
          {p.hide ? <SMuted>{L.hiddenNote}</SMuted> : null}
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

      <SSection style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <SBtn
          icon="repeat"
          label={L.repeatVerse}
          variant={p.repeat ? "selected" : "default"}
          onPress={() => p.onToggle("repeat")}
          style={{ flexBasis: "45%", flexGrow: 1 }}
        />
        <SBtn
          icon="repeat"
          label={`${L.repeatGroup} 1–${total}`}
          variant={p.group ? "selected" : "default"}
          onPress={() => p.onToggle("group")}
          style={{ flexBasis: "45%", flexGrow: 1 }}
        />
        <SBtn
          icon="eye"
          label={L.hideText}
          variant={p.hide ? "selected" : "default"}
          onPress={() => p.onToggle("hide")}
          style={{ flexBasis: "45%", flexGrow: 1 }}
        />
        {/* label.btn.self-reps */}
        <View
          style={{
            flexBasis: "45%",
            flexGrow: 1,
            minHeight: 48,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.panel,
            paddingVertical: 10,
            paddingHorizontal: 14,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            zIndex: 3,
          }}
        >
          <Text style={{ fontSize: 12, lineHeight: 16.8, fontWeight: "700", color: colors.ink }}>{L.repeatTimes}</Text>
          <SelectBox
            kind="bare"
            value={String(p.reps)}
            options={["1", "3", "5", "10"]}
            onChange={(s) => p.onReps(Number(s))}
            accessibilityLabel={L.repetitions}
          />
        </View>
      </SSection>

      <SSection>
        <SCard>
          <SSectionHead title={L.recordTitle} />
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <SBtn
              icon="mic"
              label={p.recording ? L.stopRecording : L.record}
              variant={p.recording ? "danger" : "soft"}
              onPress={p.onRecord}
            />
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

      {L.demo ? <SelfDemo>{L.demo}</SelfDemo> : null}
    </View>
  );
}
