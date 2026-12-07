/**
 * Drawer body "Take attendance" — exact port of the zip's `attendanceForm()` + `cycleAttendance()`
 * (pages/attendanceForm.js, cycleAttendance.js; swipe behaviour from initSwipes()).
 * Swipe right = Present, swipe left = Absent, tap the status pill to cycle Not set → Present → Late → Absent.
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Button } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { ListBody, SquareAvatar, SwipeRow } from "./parts";
import { initialsOf } from "./types";

export type AttendanceStatus = "unset" | "present" | "late" | "absent";
export type AttendanceStudent = { id: string; name: string; sub: string };

export type AttendanceDrawerProps = {
  students: AttendanceStudent[];
  initial?: Record<string, AttendanceStatus>;
  onSave: (statuses: Record<string, AttendanceStatus>) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  hintLeft: "← Swipe left = Absent",
  hintRight: "Swipe right = Present →",
  hintTap: "Tap status = Late",
  present: "Present",
  absent: "Absent",
  late: "Late",
  unset: "Not set",
  save: "Save attendance",
};

const ORDER: AttendanceStatus[] = ["unset", "present", "late", "absent"];

/** `.swipe-state` — 11px/700, padding 6/10, pill; present/absent/late colours. */
function StatePill({ status, label, onPress }: { status: AttendanceStatus; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  const c =
    status === "present"
      ? { bg: colors.goodSoft, fg: colors.good }
      : status === "absent"
        ? { bg: colors.roseSoft, fg: colors.rose }
        : status === "late"
          ? { bg: colors.saffronSoft, fg: colors.saffronInk }
          : { bg: colors.bgDeep, fg: colors.muted };
  return (
    <Pressable onPress={onPress} hitSlop={6} style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, backgroundColor: c.bg }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: c.fg }}>{label}</Text>
    </Pressable>
  );
}

export function AttendanceDrawer(p: AttendanceDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const [st, setSt] = useState<Record<string, AttendanceStatus>>(p.initial ?? {});
  const set = (id: string, s: AttendanceStatus) => setSt((m) => ({ ...m, [id]: s }));
  const label = (s: AttendanceStatus) => (s === "present" ? L.present : s === "absent" ? L.absent : s === "late" ? L.late : L.unset);
  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 4, marginHorizontal: 2, marginBottom: 2 }}>
        {[L.hintLeft, L.hintRight, L.hintTap].map((h) => (
          <Text key={h} style={{ fontSize: 10, fontWeight: "600", color: colors.muted }}>
            {h}
          </Text>
        ))}
      </View>
      <View style={{ paddingBottom: 2 }}>
        {p.students.map((s) => {
          const cur = st[s.id] ?? "unset";
          return (
            <SwipeRow
              key={s.id}
              startLabel={L.present}
              endLabel={L.absent}
              onStart={() => set(s.id, "present")}
              onEnd={() => set(s.id, "absent")}
            >
              <SquareAvatar initials={initialsOf(s.name)} />
              <ListBody title={s.name} subtitle={s.sub} />
              <StatePill status={cur} label={label(cur)} onPress={() => set(s.id, ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]!)} />
            </SwipeRow>
          );
        })}
      </View>
      <Button label={L.save} onPress={() => p.onSave(st)} />
    </View>
  );
}
