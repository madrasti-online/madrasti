/** Private Tutor Student · Progress — exact port of the zip's `tutorStudentProgress()`. */
import React from "react";
import { Text, View } from "react-native";

import { Section } from "../../components/parts";
import { useTheme } from "../../theme/ThemeContext";
import { SCard, SHead, SListRow, SMuted, SRing } from "../self/more/parts";

export type TutorStudentProgressProps = {
  pct: number;
  /** "Beginner Arabic · Level A1" */
  course: string;
  /** "4 of 10 tutor sessions completed" */
  sessions: string;
  feedback: string;
  nextGoal: string;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Private tutor",
  title: "Arabic progress",
  ring: "Arabic",
  feedback: "Tutor feedback",
  nextGoal: "Next goal",
  note: "Sample tutor progress.",
};

export function TutorStudentProgress(p: TutorStudentProgressProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} study="tutor" />
      {/* .card.pad.self-overall — padding 16 !important beats the tutor .pad */}
      <SCard style={{ flexDirection: "row", alignItems: "center", gap: 16, padding: 16 }}>
        <SRing pct={p.pct} label={L.ring} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{p.course}</Text>
          <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>{p.sessions}</Text>
        </View>
      </SCard>
      <Section>
        <SCard study="tutor">
          <SListRow icon="chart" tone="blue" title={L.feedback} subtitle={p.feedback} />
          <SListRow icon="book" title={L.nextGoal} subtitle={p.nextGoal} last />
        </SCard>
      </Section>
      <SMuted>{L.note}</SMuted>
    </View>
  );
}
