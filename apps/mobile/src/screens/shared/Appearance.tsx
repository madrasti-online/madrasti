/**
 * Appearance — exact ports of the zip's `themeControl()` (Light / Dark / System segment), `studentStyleControl()`
 * (Playful / Clean cards, students only) and `appearancePage()`. `setTheme` / `setStudentStyle` are the
 * `onChange` handlers supplied by the caller.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { SectionHead } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import type { ThemePref } from "../../theme/ThemeContext";
import { MenuHeading } from "./menu";
import { SegmentControl, SelfArt } from "./parts";

export type StudentStyle = "playful" | "clean";

const defaultLabels = {
  title: "Appearance",
  light: "Light",
  dark: "Dark",
  system: "System",
  myStyle: "My style",
  playful: "Playful",
  clean: "Clean",
};
export type AppearanceLabels = Partial<typeof defaultLabels>;

export function ThemeControl({
  value,
  onChange,
  labels,
}: {
  value: ThemePref;
  onChange: (t: ThemePref) => void;
  labels?: AppearanceLabels;
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <SegmentControl<ThemePref>
      value={value}
      onChange={onChange}
      options={[
        { id: "light", label: L.light },
        { id: "dark", label: L.dark },
        { id: "system", label: L.system },
      ]}
    />
  );
}

/**
 * `.student-styles` — 2 columns, gap 12, margin-bottom 22, after a `.section` "My style" head.
 * `.student-style` border line r16 panel padding 8 (active: yellow border + 2px yellow outline);
 * `.style-preview` 128px r10 (--m-bg; Playful sky-soft) with art + two 8px lines;
 * `.style-label` 13/700 min-height 48 padding 6 (active: yellow, r8, margin-top 8, check icon).
 */
export function StudentStyleControl({
  value,
  onChange,
  labels,
}: {
  value: StudentStyle;
  onChange: (s: StudentStyle) => void;
  labels?: AppearanceLabels;
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const options: [StudentStyle, string][] = [
    ["playful", L.playful],
    ["clean", L.clean],
  ];
  return (
    <View>
      <View style={{ marginTop: 22 }}>
        <SectionHead title={L.myStyle} />
      </View>
      <View style={styles.grid} accessibilityRole="radiogroup">
        {options.map(([k, label]) => {
          const on = value === k;
          const playful = k === "playful";
          return (
            <Pressable
              key={k}
              onPress={() => onChange(k)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.card, { backgroundColor: colors.panel, borderColor: on ? colors.select : colors.line }]}
            >
              {on ? <View pointerEvents="none" style={[styles.outline, { borderColor: colors.select }]} /> : null}
              <View style={[styles.preview, { backgroundColor: playful ? colors.skySoft : colors.bg }]}>
                {playful ? (
                  <View style={value === "playful" ? [styles.playfulArt, { backgroundColor: colors.saffronSoft }] : undefined}>
                    <SelfArt size={value === "playful" ? 44 : 56} fill={value === "clean" ? colors.panel : undefined} />
                  </View>
                ) : (
                  <Icon name="book" size={46} color={colors.brand} strokeWidth={1.9} />
                )}
                <View style={styles.lines}>
                  <View style={[styles.line, { backgroundColor: playful ? colors.saffron : colors.line }]} />
                  <View style={[styles.line, { width: "65%", backgroundColor: playful ? colors.panel : colors.brandSoft }]} />
                </View>
              </View>
              <View style={[styles.label, on && { backgroundColor: colors.select, borderRadius: 8, marginTop: 8 }]}>
                <Text style={[styles.labelText, { color: on ? colors.onSelect : colors.ink }]}>{label}</Text>
                {on ? <Icon name="check" size={18} color={colors.onSelect} strokeWidth={1.9} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function AppearanceScreen({
  theme,
  onThemeChange,
  studentStyle,
  onStudentStyleChange,
  onBack,
  labels,
}: {
  theme: ThemePref;
  onThemeChange: (t: ThemePref) => void;
  /** Only students get the style picker (pass both to show it). */
  studentStyle?: StudentStyle;
  onStudentStyleChange?: (s: StudentStyle) => void;
  onBack: () => void;
  labels?: AppearanceLabels & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <ThemeControl value={theme} onChange={onThemeChange} labels={labels} />
      {studentStyle && onStudentStyleChange ? (
        <StudentStyleControl value={studentStyle} onChange={onStudentStyleChange} labels={labels} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 12, marginBottom: 22 },
  card: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 16, padding: 8, justifyContent: "center" },
  outline: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderWidth: 2, borderRadius: 18 },
  preview: { height: 128, borderRadius: 10, overflow: "hidden", alignItems: "center", justifyContent: "center", gap: 12 },
  playfulArt: { borderRadius: 20, padding: 6 },
  lines: { width: "70%", gap: 5 },
  line: { height: 8, borderRadius: 4, width: "100%" },
  label: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    minHeight: 48,
    padding: 6,
  },
  labelText: { fontSize: 13, fontWeight: "700" },
});
