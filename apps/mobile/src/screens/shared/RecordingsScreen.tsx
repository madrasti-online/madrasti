/**
 * Lesson recordings — exact port of the zip's `recordingsPage()`: heading + `.empty-menu`
 * (column, align start, gap 12, padding 24 0) with a blue camera `.list-icon`, h2 and a muted line.
 * When real recordings exist they are listed as `cardList` rows.
 */
import React from "react";
import { StyleSheet, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { toneColors } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { CardList, MenuHeading } from "./menu";
import { H2, Muted } from "./parts";

export type RecordingItem = { id: string; title: string; sub: string };

const defaultLabels = {
  title: "Lesson recordings",
  emptyTitle: "No recordings yet",
  emptyText: "Published lesson recordings will appear here.",
};

export function RecordingsScreen({
  recordings = [],
  onOpen,
  onBack,
  labels,
}: {
  recordings?: RecordingItem[];
  onOpen?: (id: string) => void;
  onBack: () => void;
  labels?: Partial<typeof defaultLabels> & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const blue = toneColors(colors, "blue");
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      {recordings.length ? (
        <View>
          {recordings.map((r, i) => (
            <CardList
              key={r.id}
              tone="blue"
              icon="camera"
              title={r.title}
              sub={r.sub}
              last={i === recordings.length - 1}
              onPress={onOpen ? () => onOpen(r.id) : undefined}
            />
          ))}
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={[styles.icon, { backgroundColor: blue.bg }]}>
            <Icon name="camera" size={18} color={blue.fg} strokeWidth={1.9} />
          </View>
          <H2>{L.emptyTitle}</H2>
          <Muted>{L.emptyText}</Muted>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "flex-start", gap: 12, paddingVertical: 24 },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
