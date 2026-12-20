/** Self Study · Learn › Arabic — port of the zip's `selfArabicJourney()`. */
import React from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Line } from "react-native-svg";

import { useTheme } from "../../../theme/ThemeContext";
import { NodeChip, pageDir, SEyebrow, SH2, SMuted, SProgress, SSection, SSectionHead, SelfArt, SelfHero } from "./parts";
import type { SelfLesson, SelfUnit } from "./types";

export type SelfArabicJourneyProps = {
  /** "A1 · Beginner Arabic" */
  level: string;
  lessonsDone: number;
  lessonsTotal: number;
  /** Width of the hero progress bar (zip: done items / 9). */
  pct: number;
  units: SelfUnit[];
  onOpenLesson: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  currentLevel: "Current level",
  of: "of",
  lessonsCompleted: "lessons completed",
  lesson: "Lesson",
  revisionCheckpoint: "Revision checkpoint",
  monthlyAssessment: "Monthly assessment",
  min: "min",
  completed: "Completed",
  resume: "Resume",
  upNext: "Up next",
  locked: "Locked",
};

export function SelfArabicJourney(p: SelfArabicJourneyProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <SSection>
        <SelfHero>
          <SEyebrow onHero>{L.currentLevel}</SEyebrow>
          <SH2 style={{ color: colors.onBrand }}>{p.level}</SH2>
          <SMuted style={{ color: "rgba(255,255,255,0.78)" }}>{`${p.lessonsDone} ${L.of} ${p.lessonsTotal} ${L.lessonsCompleted}`}</SMuted>
          <SProgress value={p.pct} onHero />
        </SelfHero>
      </SSection>
      {p.units.map((u) => (
        <SSection key={u.id}>
          <SSectionHead title={u.title} />
          <View style={{ gap: 12, paddingStart: 12 }}>
            {/* .self-path:before — 2px dashed rail behind the nodes */}
            <View pointerEvents="none" style={{ position: "absolute", top: 35, bottom: 35, start: 36, width: 2 }}>
              <Svg width={2} height="100%">
                <Line x1="1" y1="0" x2="1" y2="100%" stroke={colors.line} strokeWidth={2} strokeDasharray="6 6" />
              </Svg>
            </View>
            {u.lessons.map((l, i) => (
              <PathNode key={`${l.id}-${i}`} lesson={l} L={L} onOpen={() => p.onOpenLesson(l.id)} />
            ))}
          </View>
        </SSection>
      ))}
    </View>
  );
}

function PathNode({ lesson: l, L, onOpen }: { lesson: SelfLesson; L: typeof defaultLabels; onOpen: () => void }) {
  const { colors } = useTheme();
  const s = l.status;
  const open = s === "done" || s === "current";
  const kindLabel = l.kind === "checkpoint" ? L.revisionCheckpoint : l.kind === "assessment" ? L.monthlyAssessment : L.lesson;
  return (
    <Pressable
      onPress={open ? onOpen : undefined}
      disabled={!open}
      accessibilityLabel={`${l.title} · ${s}`}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderWidth: 1,
          borderColor: colors.line,
          borderRadius: 16,
          backgroundColor: colors.panel,
          paddingVertical: 14,
          paddingHorizontal: 10,
          minHeight: 96,
        },
        l.kind !== "lesson" && { borderStyle: "dashed" },
        s === "current" && { borderWidth: 2, borderColor: colors.brand, backgroundColor: colors.brandSoft },
        s === "locked" && { opacity: 0.5 },
        s === "upcoming" && { opacity: 0.8 },
      ]}
    >
      <SelfArt kind={l.art} size={48} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 10, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", color: colors.brand, marginBottom: 5 }}>
          {`${kindLabel} · ${l.mins} ${L.min}`}
        </Text>
        <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.ink }}>{l.title}</Text>
        <Text style={[{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }, pageDir()]}>{l.ar}</Text>
      </View>
      <NodeChip tone={s === "done" ? "good" : s === "current" ? "blue" : s === "upcoming" ? "amber" : "rose"}>
        {s === "done" ? L.completed : s === "current" ? L.resume : s === "upcoming" ? L.upNext : L.locked}
      </NodeChip>
    </Pressable>
  );
}
