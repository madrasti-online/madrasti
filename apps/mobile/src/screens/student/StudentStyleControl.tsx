/**
 * "My style" picker — the zip's `studentStyleControl()` / `setStudentStyle(style)`
 * (`.student-styles` grid with Playful and Clean preview cards). Used on Appearance and
 * Preferences for the student role; the choice is a prop callback.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { SectionHead, SelfArt } from "./parts";
import { useStudentColors, type StudentStyle } from "./StudentStyleContext";

export type StudentStyleControlProps = {
  value: StudentStyle;
  onChange: (s: StudentStyle) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { title: "My style", playful: "Playful", clean: "Clean" };

export function StudentStyleControl(p: StudentStyleControlProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = useStudentColors();
  return (
    <View style={{ marginTop: 22 }}>
      <SectionHead title={L.title} />
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Student style">
        {(["playful", "clean"] as const).map((k) => {
          const on = p.value === k;
          return (
            <View key={k} style={[styles.cell, on && { borderRadius: 18, borderWidth: 2, borderColor: c.select, margin: -2 }]}>
              <Pressable
                onPress={() => p.onChange(k)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.card, { backgroundColor: c.panel, borderColor: on ? c.select : c.line }]}
              >
                <View style={[styles.preview, { backgroundColor: k === "playful" ? c.skySoft : c.bg }]}>
                  {k === "playful" ? <SelfArt size={56} /> : <Icon name="book" size={46} color={c.brand} strokeWidth={1.9} />}
                  <View style={styles.lines}>
                    <View style={[styles.line, { backgroundColor: k === "playful" ? c.saffron : c.line }]} />
                    <View style={[styles.line, { width: "65%", backgroundColor: k === "playful" ? c.panel : c.brandSoft }]} />
                  </View>
                </View>
                <View style={[styles.label, on && { backgroundColor: c.select, borderRadius: 8, marginTop: 8 }]}>
                  <Text style={{ fontWeight: "700", fontSize: 13, color: on ? c.onSelect : c.ink }}>{k === "playful" ? L.playful : L.clean}</Text>
                  {on ? <Icon name="check" size={18} color={c.onSelect} strokeWidth={1.9} /> : null}
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 12, marginBottom: 22 },
  cell: { flex: 1, minWidth: 0 },
  card: { borderWidth: 1, borderRadius: 16, padding: 8 },
  preview: { alignItems: "center", justifyContent: "center", gap: 12, height: 128, borderRadius: 10, overflow: "hidden" },
  lines: { gap: 5, width: "70%" },
  line: { height: 8, borderRadius: 4 },
  label: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, minHeight: 48, padding: 6 },
});
