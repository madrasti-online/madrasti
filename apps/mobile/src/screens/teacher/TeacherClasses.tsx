/**
 * Teacher · My classes — exact port of the zip's `teacherClasses()` list view
 * (pages/teacherClasses.js). Opening a class / student is done by the caller (`openClass`,
 * `openStudent`), which then renders `TeacherClassPage` / `TeacherStudentPage`.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { Card, Chip, Eyebrow, ListItem, SectionHead, Title } from "../../components/ui";
import { Btn, GreetingRow, Quick, QuickGrid } from "./parts";
import { needsAttention, toneOfClass, type TeacherClass } from "./types";

export type TeacherClassesProps = {
  classes: TeacherClass[];
  onCalendar: () => void;
  onOpenClass: (classId: string) => void;
  onOpenStudent: (classId: string, studentId: string) => void;
  onQuickNote: () => void;
  onSafeguarding: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Teaching",
  title: "My classes",
  calendar: "Calendar",
  students: "students",
  needAttention: "need attention",
  allGood: "All good",
  needingAttention: "Students needing attention",
  attendance: "Attendance",
  quickNote: "Quick note",
  quickNoteSub: "Progress or behaviour note",
  safeguarding: "Safeguarding",
  safeguardingSub: "Restricted escalation",
};

export function TeacherClasses(p: TeacherClassesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const all = p.classes.flatMap((c) => c.students.filter(needsAttention).map((s) => ({ s, c })));
  return (
    <View>
      <GreetingRow right={<Btn label={L.calendar} onPress={p.onCalendar} />}>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{L.title}</Title>
      </GreetingRow>

      <Card pad="list">
        {p.classes.map((c) => {
          const n = c.students.filter(needsAttention).length;
          const count = c.students.length || c.studentCount || 0;
          const checked = c.students.length > 0;
          return (
            <ListItem
              key={c.id}
              icon="book"
              tone={toneOfClass(c.icon)}
              title={c.name}
              subtitle={`${c.time} · ${count} ${L.students}`}
              right={
                !checked ? null : n ? (
                  <Chip tone="rose">{`${n} ${L.needAttention}`}</Chip>
                ) : (
                  <Chip tone="good">{L.allGood}</Chip>
                )
              }
              onPress={() => p.onOpenClass(c.id)}
              last
            />
          );
        })}
      </Card>

      <Section>
        <Card pad="list">
          <SectionHead title={L.needingAttention} />
          {all.map(({ s, c }) => (
            <ListItem
              key={`${c.id}:${s.id}`}
              icon="people"
              tone={s.tags.includes("attention") ? "rose" : "amber"}
              title={s.name}
              subtitle={`${c.name} · ${L.attendance} ${s.att}%`}
              onPress={() => p.onOpenStudent(c.id, s.id)}
              last
            />
          ))}
        </Card>
      </Section>

      <Section>
        <QuickGrid>
          <Quick icon="plus" title={L.quickNote} subtitle={L.quickNoteSub} onPress={p.onQuickNote} />
          <Quick icon="shield" title={L.safeguarding} subtitle={L.safeguardingSub} onPress={p.onSafeguarding} />
        </QuickGrid>
      </Section>
    </View>
  );
}
