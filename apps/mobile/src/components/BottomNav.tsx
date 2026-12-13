import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import { useTabletLayout } from "../layout/useTabletLayout";
import { type AppRole } from "../theme/colors";
import { studyNav } from "../theme/designTokens";
import { useTheme } from "../theme/ThemeContext";
import { Icon, type IconName } from "./icons/Icon";

export type TabId =
  | "home"
  | "children"
  | "messages"
  | "payments"
  | "account"
  | "classes"
  | "attendance"
  | "homework"
  | "quran"
  | "progress"
  | "announcements"
  | "schools"
  | "availability"
  | "market"
  | "more"
  | "learn"
  | "practice"
  | "calendar"
  | "classroom"
  | "cashout"
  | "bank"
  | "recordings"
  | "documents"
  | "school_extras";
type NavItem = { id: TabId; labelKey: string; icon: IconName };

/** Same tabs, labels and icons as the design (madrasti.js `nav`). */
const NAV: Record<AppRole, NavItem[]> = {
  parent: [
    { id: "home", labelKey: "nav.home", icon: "home" },
    { id: "children", labelKey: "nav.children", icon: "people" },
    { id: "messages", labelKey: "nav.messages", icon: "msg" },
    { id: "payments", labelKey: "nav.payments", icon: "money" },
    { id: "more", labelKey: "nav.account", icon: "user" },
  ],
  teacher: [
    { id: "home", labelKey: "nav.home", icon: "home" },
    { id: "classes", labelKey: "nav.classes", icon: "book" },
    { id: "attendance", labelKey: "nav.attendance", icon: "check" },
    { id: "homework", labelKey: "nav.tasks", icon: "file" },
    { id: "more", labelKey: "nav.more", icon: "user" },
  ],
  student: [
    { id: "home", labelKey: "nav.home", icon: "home" },
    { id: "classes", labelKey: "nav.classes", icon: "book" },
    { id: "homework", labelKey: "nav.tasks", icon: "file" },
    { id: "progress", labelKey: "nav.progress", icon: "chart" },
    { id: "more", labelKey: "nav.more", icon: "user" },
  ],
  staff: [
    { id: "home", labelKey: "nav.home", icon: "home" },
    { id: "more", labelKey: "nav.account", icon: "user" },
  ],
};

/** Self-study student: Home, Learn, Practice, Progress, More. Teal bar. */
const SELF_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", icon: "home" },
  { id: "learn", labelKey: "nav.learn", icon: "book" },
  { id: "practice", labelKey: "nav.practice", icon: "game" },
  { id: "progress", labelKey: "nav.progress", icon: "chart" },
  { id: "more", labelKey: "nav.more", icon: "user" },
];

/** Student with a private tutor: Home, Calendar, Progress, More. Dark bar. */
const TUTOR_STUDENT_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", icon: "home" },
  { id: "calendar", labelKey: "nav.calendar", icon: "cal" },
  { id: "progress", labelKey: "nav.progress", icon: "chart" },
  { id: "more", labelKey: "nav.more", icon: "user" },
];

/** Private tutor: Home, Classes, Calendar, Market, More. */
const PRIVATE_TEACHER_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", icon: "home" },
  { id: "classes", labelKey: "nav.classes", icon: "book" },
  { id: "calendar", labelKey: "nav.calendar", icon: "cal" },
  { id: "market", labelKey: "nav.market", icon: "money" },
  { id: "more", labelKey: "nav.more", icon: "user" },
];

/**
 * Floating dark pill nav — design `.bottom-nav` / `.nav-btn`:
 * left/right 12, bottom 14, height 70, radius 26, padding 7, buttons radius 19,
 * 10px/600 labels at 55% white, active = solid yellow (--m-select) with --m-on-select ink.
 * `study` is the Self Study context (teal nav, white labels, Learn/Practice tabs).
 * `tutorStudent` is the 1:1 tutor context (dark nav, Calendar/Progress tabs).
 */
export function BottomNav({
  role,
  teacherKind,
  active,
  onChange,
  study = false,
  tutorStudent = false,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  active: TabId;
  onChange: (id: TabId) => void;
  study?: boolean;
  tutorStudent?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors, resolved } = useTheme();
  const { isTablet, width } = useTabletLayout();
  const items = tutorStudent
    ? TUTOR_STUDENT_NAV
    : study
      ? SELF_NAV
      : role === "teacher" && teacherKind === "private"
        ? PRIVATE_TEACHER_NAV
        : NAV[role];
  const primaryIds = new Set(items.map((i) => i.id));
  const highlight = primaryIds.has(active) ? active : "more";
  const navBg = study ? studyNav[resolved] : colors.solid;
  const offColor = study ? colors.onBrand : "rgba(255,255,255,0.55)";
  const navSide = isTablet ? Math.max(40, (width - Math.min(width - 80, 720)) / 2) : 12;

  return (
    <View
      style={[
        styles.wrap,
        {
          bottom: Math.max(insets.bottom, 14),
          backgroundColor: navBg,
          left: navSide,
          right: navSide,
          height: isTablet ? 76 : 70,
          shadowColor: colors.solid,
        },
      ]}
    >
      {items.map(({ id, labelKey, icon }) => {
        const on = highlight === id;
        const fg = on ? colors.onSelect : offColor;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            style={[styles.btn, on && { backgroundColor: colors.select }]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Icon name={icon} size={20} color={fg} strokeWidth={1.9} />
            <Text style={[styles.label, { color: fg }]}>{t(labelKey)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    height: 70,
    borderRadius: 26,
    flexDirection: "row",
    padding: 7,
    // 0 20px 40px -12px solid/55%
    shadowOpacity: 0.55,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  btn: {
    flex: 1,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  label: { fontSize: 10, fontWeight: "600" },
});
