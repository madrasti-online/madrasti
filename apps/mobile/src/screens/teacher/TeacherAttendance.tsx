/**
 * Teacher · Attendance — exact port of the zip's `teacherAttendance()` (pages/teacherAttendance.js).
 */
import React from "react";
import { View } from "react-native";

import { Card, Chip, Eyebrow, ListItem, Title, type Tone } from "../../components/ui";
import { Btn, GreetingRow } from "./parts";
import type { ChipTone } from "./types";

export type TeacherAttendanceClass = { id: string; title: string; sub: string; tone?: Tone; chip: string; chipTone: ChipTone };

export type TeacherAttendanceProps = {
  classes: TeacherAttendanceClass[];
  onStart?: () => void;
  onOpenClass?: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Attendance",
  title: "Take attendance",
  start: "Start",
};

export function TeacherAttendance(p: TeacherAttendanceProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <GreetingRow right={p.onStart ? <Btn variant="primary" label={L.start} onPress={p.onStart} /> : undefined}>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{L.title}</Title>
      </GreetingRow>
      <Card pad="list">
        {p.classes.map((c, i) => (
          <ListItem
            key={c.id}
            icon="check"
            tone={c.tone}
            title={c.title}
            subtitle={c.sub}
            right={<Chip tone={c.chipTone}>{c.chip}</Chip>}
            onPress={p.onOpenClass ? () => p.onOpenClass?.(c.id) : undefined}
            last={i === p.classes.length - 1}
          />
        ))}
      </Card>
    </View>
  );
}
