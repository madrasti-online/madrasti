/**
 * Notifications — exact ports of the zip's `notificationSwipeList(role)`, `swipeItem()` and `notificationsPage()`.
 * The same list is the body of the `notifications` drawer ("Swipe right to mark read · swipe left to delete").
 * Swipe right → `onRead(id)` (zip toasts "Marked as read"); swipe left → `onDelete(id)` (remove it; zip toasts "Deleted").
 */
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { SwipeRow, type SwipeActionTone } from "../../components/SwipeRow";
import { Chip } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { MenuHeading } from "./menu";

export type NotificationItem = { id: string; title: string; sub: string };

const defaultLabels = {
  title: "Notifications",
  hintDelete: "← Delete",
  hintRead: "Mark read →",
  read: "Read",
  delete: "Delete",
  swipe: "Swipe",
  drawerTitle: "Notifications",
  drawerSub: "Swipe right to mark read · swipe left to delete",
};
export type NotificationLabels = Partial<typeof defaultLabels>;

/** Zip mock notifications per role. */
export const zipNotifications: Record<"teacher" | "student" | "parent", NotificationItem[]> = {
  teacher: [
    { id: "t1", title: "11 submissions to review", sub: "Arabic A2 · due today" },
    { id: "t2", title: "Parent meeting at 14:30", sub: "Yousef Saleh · Online" },
    { id: "t3", title: "New guardian message", sub: "Omar Saleh · 8 min ago" },
  ],
  student: [
    { id: "s1", title: "Homework due Friday", sub: "Arabic Reading · Pages 24–28" },
    { id: "s2", title: "Teacher feedback ready", sub: "Arabic vocabulary quiz" },
    { id: "s3", title: "Class reminder", sub: "Wednesday Arabic · tomorrow 18:00" },
  ],
  parent: [
    { id: "p1", title: "School update", sub: "Parent meeting timetable changed" },
    { id: "p2", title: "Homework due", sub: "Yousef · Arabic Reading" },
    { id: "p3", title: "Payment receipt", sub: "£45.00 received" },
  ],
};

/** `swipeItem(title, sub, leftLabel, rightLabel, tone)` — `.list-body` + a "Swipe" `.status-chip`. */
export function SwipeItem({
  title,
  sub,
  leftLabel,
  rightLabel,
  tone = "good",
  chip = "Swipe",
  onSwipeRight,
  onSwipeLeft,
}: {
  title: string;
  sub: string;
  leftLabel?: string;
  rightLabel?: string;
  tone?: SwipeActionTone;
  chip?: string;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <SwipeRow leftLabel={leftLabel} rightLabel={rightLabel} leftTone={tone} onSwipeRight={onSwipeRight} onSwipeLeft={onSwipeLeft}>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
        <Text style={[styles.sub, { color: colors.muted }]}>{sub}</Text>
      </View>
      <Chip tone="good">{chip}</Chip>
    </SwipeRow>
  );
}

/** `.swipe-hint` (10px/600 muted, gap 12, margin 4 2 10) + rows (`.swipe-row` margin 8 0, collapsed → gap 8). */
export function NotificationSwipeList({
  items,
  onRead,
  onDelete,
  labels,
}: {
  items: NotificationItem[];
  onRead: (id: string) => void;
  onDelete: (id: string) => void;
  labels?: NotificationLabels;
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <View style={styles.hint}>
        <Text style={[styles.hintText, { color: colors.muted }]}>{L.hintDelete}</Text>
        <Text style={[styles.hintText, { color: colors.muted }]}>{L.hintRead}</Text>
      </View>
      <View style={styles.rows}>
        {items.map((x, i) => (
          <SwipeItem
            key={x.id}
            title={x.title}
            sub={x.sub}
            leftLabel={L.read}
            rightLabel={L.delete}
            chip={L.swipe}
            tone={i % 2 ? "blue" : "good"}
            onSwipeRight={() => onRead(x.id)}
            onSwipeLeft={() => onDelete(x.id)}
          />
        ))}
      </View>
    </View>
  );
}

export function NotificationsScreen({
  items,
  onRead,
  onDelete,
  onBack,
  labels,
}: {
  items: NotificationItem[];
  onRead: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
  labels?: NotificationLabels & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <NotificationSwipeList items={items} onRead={onRead} onDelete={onDelete} labels={labels} />
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4, marginHorizontal: 2, marginBottom: 10 },
  hintText: { fontSize: 10, fontWeight: "600" },
  rows: { gap: 8, marginBottom: 8 },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, fontWeight: "700" },
  sub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
});
