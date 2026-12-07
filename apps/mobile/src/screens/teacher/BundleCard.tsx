/**
 * Lesson-library weekly homework card — exact port of the zip's `bundleCard(b)` (teacher view)
 * (pages/bundleCard.js). `.card.pad.section.homework-bundle`.
 */
import React from "react";
import { Text, View } from "react-native";

import { Card, Chip } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, H2, Muted } from "./parts";
import { bundleCompleted, type HomeworkBundle, type LessonLibraryItem } from "./types";

export type BundleCardProps = {
  bundle: HomeworkBundle;
  className: string;
  library: LessonLibraryItem[];
  onOpen: (id: string) => void;
  /** first card after a section head still has `.section` (margin-top 22) */
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  week: "Week",
  due: "Due",
  lessons: "lessons",
  studentsComplete: "students complete",
  track: "Track students",
};

export function BundleCard({ bundle: b, className, library, onOpen, labels }: BundleCardProps) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const done = b.recipients.filter((id) => bundleCompleted(b, id)).length;
  const total = b.recipients.length;
  return (
    <Card pad="list" style={{ marginTop: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <Chip tone="blue">{`${L.week} ${b.week}`}</Chip>
        <Muted>{`${L.due} ${b.due}`}</Muted>
      </View>
      <H2>{b.name}</H2>
      <Muted>{`${className} · ${b.lessons.length} ${L.lessons}`}</Muted>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12, marginBottom: 16 }}>
        {b.lessons.map((id) => (
          <Chip key={id} tone="good">
            {library.find((l) => l.id === id)?.name || id}
          </Chip>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink, flex: 1 }}>{`${done}/${total} ${L.studentsComplete}`}</Text>
        <Btn variant="primary" label={L.track} onPress={() => onOpen(b.id)} />
      </View>
    </Card>
  );
}
