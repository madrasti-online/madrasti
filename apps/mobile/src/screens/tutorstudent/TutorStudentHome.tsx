/**
 * Private Tutor Student · Home — exact port of the zip's `tutorStudentHome()`
 * (student role, studentContext 'tutor', clean student style).
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { Chip, QuickTile } from "../../components/ui";
import { SCard, SGreet, SListRow } from "../self/more/parts";

export type TutorStudentHomeProps = {
  avatar: string;
  /** "1:1 Arabic with Ustadha Huda" */
  title: string;
  /** "Thursday · 16:00 · 45 min online" */
  nextLesson: string;
  /** "Practise family words before Thursday" */
  tutorNotes: string;
  onCalendar: () => void;
  onProgress: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Private tutor",
  nextLesson: "Next lesson",
  scheduled: "Scheduled",
  tutorNotes: "Tutor notes",
  calendar: "Calendar",
  calendarSub: "Your tutor sessions",
  progress: "Progress",
  progressSub: "Your learning",
};

export function TutorStudentHome(p: TutorStudentHomeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SGreet avatar={p.avatar} tone="blue" eyebrow={L.eyebrow} title={p.title} />
      {/* .section after .self-greet: 22px collapses with the greet's 20px */}
      <SCard study="tutor" style={{ marginTop: 2 }}>
        <SListRow icon="cal" tone="blue" title={L.nextLesson} subtitle={p.nextLesson} right={<Chip tone="blue">{L.scheduled}</Chip>} />
        <SListRow icon="file" title={L.tutorNotes} subtitle={p.tutorNotes} last />
      </SCard>
      <Section style={{ flexDirection: "row", gap: 10 }}>
        <QuickTile icon="cal" title={L.calendar} subtitle={L.calendarSub} onPress={p.onCalendar} />
        <QuickTile icon="chart" title={L.progress} subtitle={L.progressSub} onPress={p.onProgress} />
      </Section>
    </View>
  );
}
