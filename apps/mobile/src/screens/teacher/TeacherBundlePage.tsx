/**
 * Teacher · Weekly homework detail — exact port of the zip's `bundlePage()` teacher view
 * (pages/bundlePage.js): lessons + per-student completion rows.
 */
import React from "react";
import { Text, View } from "react-native";

import { Chip, Eyebrow, ListItem, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, GreetingRow, Muted, SectionHeadRow } from "./parts";
import { bundleCompleted, type HomeworkBundle, type LessonLibraryItem, type TeacherClass } from "./types";

export type TeacherBundlePageProps = {
  bundle: HomeworkBundle;
  cls: TeacherClass;
  library: LessonLibraryItem[];
  onBack: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  week: "Week",
  back: "Back",
  due: "Due",
  lessons: "Lessons",
  min: "min",
  library: "Library",
  completion: "Student completion",
  lessonsComplete: "lessons complete",
  completed: "Completed",
  inProgress: "In progress",
  notStarted: "Not started",
};

export function TeacherBundlePage(p: TeacherBundlePageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const b = p.bundle;
  const lessons = b.lessons.map((id) => p.library.find((l) => l.id === id)).filter(Boolean) as LessonLibraryItem[];
  return (
    <View>
      <GreetingRow right={<Btn label={L.back} onPress={p.onBack} />}>
        <Eyebrow>{`${L.week} ${b.week}`}</Eyebrow>
        <Title>{b.name}</Title>
      </GreetingRow>
      <Muted>{`${p.cls.name} · ${L.due} ${b.due}`}</Muted>

      <SectionHeadRow title={L.lessons} style={{ marginTop: 22 }} />
      {lessons.map((l) => (
        <ListItem
          key={l.id}
          icon="book"
          tone="blue"
          title={l.name}
          subtitle={`${l.kind} · ${l.mins} ${L.min}`}
          right={<Chip tone="blue">{L.library}</Chip>}
        />
      ))}

      <SectionHeadRow
        title={L.completion}
        style={{ marginTop: 22 }}
        right={<Chip tone="good">{`${b.recipients.filter((id) => bundleCompleted(b, id)).length}/${b.recipients.length}`}</Chip>}
      />
      {b.recipients.map((id) => {
        const st = p.cls.students.find((s) => s.id === id);
        const done = b.completion[id] || [];
        const complete = bundleCompleted(b, id);
        return (
          <View
            key={id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingVertical: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.line,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink }}>{st?.name || id}</Text>
              <Text style={{ fontSize: 12, marginTop: 4, color: colors.muted }}>{`${done.length}/${b.lessons.length} ${L.lessonsComplete}`}</Text>
            </View>
            <Chip tone={complete ? "good" : done.length ? "blue" : "amber"}>
              {complete ? L.completed : done.length ? L.inProgress : L.notStarted}
            </Chip>
          </View>
        );
      })}
    </View>
  );
}
