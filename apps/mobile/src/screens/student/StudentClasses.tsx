/** Student (school) · Classes — exact port of the zip's `studentClasses()`. */
import React from "react";

import { Btn, Card, Chip, Greeting, ListItem, StudentPage, type ChipTone, type SoftTone } from "./parts";

export type StudentClassRow = {
  id: string;
  name: string;
  /** "17:00 · Room 2 · Ust. Mariam" */
  subtitle: string;
  tone?: SoftTone;
  chip?: { label: string; tone?: ChipTone };
};

export type StudentClassesProps = {
  classes: StudentClassRow[];
  onCalendar: () => void;
  onOpenClass?: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { eyebrow: "Schedule", title: "My classes", calendar: "Calendar" };

export function StudentClasses(p: StudentClassesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={L.title} right={<Btn label={L.calendar} onPress={p.onCalendar} />} />
      <Card>
        {p.classes.map((c, i) => (
          <ListItem
            key={c.id}
            icon="book"
            tone={c.tone}
            title={c.name}
            subtitle={c.subtitle}
            last={i === p.classes.length - 1}
            onPress={p.onOpenClass ? () => p.onOpenClass?.(c.id) : undefined}
            right={c.chip ? <Chip tone={c.chip.tone}>{c.chip.label}</Chip> : undefined}
          />
        ))}
      </Card>
    </StudentPage>
  );
}
