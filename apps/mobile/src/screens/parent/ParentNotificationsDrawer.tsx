/**
 * Parent · Notifications drawer body — exact port of the zip's `notificationSwipeList('parent')`
 * (pages/notificationSwipeList.js): swipe hint + `swipeItem` rows (Read / Delete, every 2nd row blue).
 */
import React from "react";
import { Text, View } from "react-native";

import { useTheme } from "../../theme/ThemeContext";
import { SwipeRow } from "./parts";

export const parentNotificationsDrawerHead = {
  title: "Notifications",
  subtitle: "Swipe right to mark read · swipe left to delete",
};

export type ParentNotification = { id: string; title: string; body: string };

export type ParentNotificationsDrawerProps = {
  items: ParentNotification[];
  /** Swiped right: the zip toasts "Marked as read". */
  onRead: (id: string) => void;
  /** Swiped left: the row is removed and the zip toasts "Deleted". */
  onDelete: (id: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  hintDelete: "← Delete",
  hintRead: "Mark read →",
  read: "Read",
  delete: "Delete",
  swipe: "Swipe",
};

export function ParentNotificationsDrawer(p: ParentNotificationsDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap", marginTop: 4, marginHorizontal: 2, marginBottom: 10 }}>
        <Text style={{ fontSize: 10, color: colors.muted, fontWeight: "600" }}>{L.hintDelete}</Text>
        <Text style={{ fontSize: 10, color: colors.muted, fontWeight: "600" }}>{L.hintRead}</Text>
      </View>
      {p.items.map((n, i) => (
        <SwipeRow
          key={n.id}
          title={n.title}
          subtitle={n.body}
          leftLabel={L.read}
          rightLabel={L.delete}
          chip={L.swipe}
          leftTone={i % 2 ? "blue" : undefined}
          onRead={() => p.onRead(n.id)}
          onDelete={() => p.onDelete(n.id)}
        />
      ))}
    </View>
  );
}
