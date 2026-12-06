import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Swipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";

import { useTheme } from "../theme/ThemeContext";
import { Avatar } from "./ui";

type Props = {
  name: string;
  status?: "present" | "absent" | "late" | null;
  onPresent: () => void;
  onAbsent: () => void;
};

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Swipe right → present (green). Swipe left → absent (red). */
export function SwipeAttendanceRow({ name, status, onPresent, onAbsent }: Props) {
  const ref = useRef<SwipeableMethods>(null);
  const { colors } = useTheme();
  const styles = makeStyles(colors);

  const left = () => (
    <View style={[styles.action, styles.present]}>
      <Text style={styles.actionText}>Present</Text>
    </View>
  );
  const right = () => (
    <View style={[styles.action, styles.absent]}>
      <Text style={styles.actionText}>Absent</Text>
    </View>
  );

  return (
    <Swipeable
      ref={ref}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={left}
      renderRightActions={right}
      onSwipeableOpen={(direction) => {
        // Swipe right opens left actions → present; swipe left → absent
        if (direction === SwipeDirection.RIGHT) onPresent();
        else onAbsent();
        ref.current?.close();
      }}
    >
      <View style={[styles.row, status === "present" && styles.rowPresent, status === "absent" && styles.rowAbsent]}>
        <Avatar initials={initials(name)} tone={status === "absent" ? "dark" : "brand"} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.hint}>→ Present · ← Absent</Text>
        </View>
        <Pressable onPress={onPresent} style={[styles.chip, status === "present" && styles.chipOnGood]}>
          <Text style={[styles.chipText, status === "present" && styles.chipTextOn]}>✓</Text>
        </Pressable>
        <Pressable onPress={onAbsent} style={[styles.chip, status === "absent" && styles.chipOnBad]}>
          <Text style={[styles.chipText, status === "absent" && styles.chipTextOn]}>✗</Text>
        </Pressable>
      </View>
    </Swipeable>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 12,
      backgroundColor: colors.panel,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    rowPresent: { backgroundColor: colors.goodSoft },
    rowAbsent: { backgroundColor: colors.roseSoft },
    name: { fontSize: 14, fontWeight: "700", color: colors.ink },
    hint: { fontSize: 10, color: colors.muted, marginTop: 2 },
    action: { justifyContent: "center", width: 96, paddingHorizontal: 12 },
    present: { backgroundColor: colors.good },
    absent: { backgroundColor: colors.rose, alignItems: "flex-end" },
    actionText: { color: "#fff", fontWeight: "800", fontSize: 12 },
    chip: {
      width: 34,
      height: 34,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.bg,
    },
    chipOnGood: { backgroundColor: colors.good, borderColor: colors.good },
    chipOnBad: { backgroundColor: colors.rose, borderColor: colors.rose },
    chipText: { fontWeight: "800", color: colors.ink },
    chipTextOn: { color: "#fff" },
  });
}
