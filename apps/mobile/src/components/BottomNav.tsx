import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useI18n, useRtlFlip } from "../i18n";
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
  | "school_extras"
  | "find_school"
  | "find_tutor";
type NavItem = { id: TabId; labelKey: string; icon: IconName };

/** Same tabs, labels and icons as the design (madrasti.js `nav`). */
const NAV: Record<AppRole, NavItem[]> = {
  parent: [
    { id: "home", labelKey: "nav.home", icon: "home" },
    { id: "learn", labelKey: "nav.learn", icon: "book" },
    { id: "messages", labelKey: "nav.messages", icon: "msg" },
    { id: "payments", labelKey: "nav.payments", icon: "money" },
    { id: "more", labelKey: "nav.more", icon: "user" },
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
const QURAN_STUDENT_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", icon: "home" },
  { id: "quran", labelKey: "nav.quran", icon: "book" },
  { id: "progress", labelKey: "nav.progress", icon: "chart" },
  { id: "more", labelKey: "nav.more", icon: "user" },
];

function journeyNav(
  role: AppRole,
  teacherKind: TeacherKind | null | undefined,
  journeys: string[] | undefined,
  study: boolean,
  tutorStudent: boolean,
  kidSafe: boolean,
  scopes?: { attendance?: boolean; homework?: boolean } | null,
): NavItem[] {
  if (tutorStudent) return TUTOR_STUDENT_NAV;
  if (study) return SELF_NAV;
  if (role === "teacher" && teacherKind === "private") return PRIVATE_TEACHER_NAV;
  const set = new Set(journeys || []);
  if (kidSafe || role === "student") {
    if (set.has("self_study") && !set.has("school")) return SELF_NAV;
    if (set.has("quran") && !set.has("school") && !set.has("self_study")) return QURAN_STUDENT_NAV;
    if (set.has("tutor_student") && !set.has("school")) return TUTOR_STUDENT_NAV;
    const student = NAV.student.map((item) =>
      item.id === "classes" ? { ...item, labelKey: "nav.my_learning" } : item,
    );
    if (set.has("quran")) student.splice(3, 0, { id: "quran", labelKey: "nav.quran", icon: "book" });
    return student.slice(0, 5);
  }
  if (role === "teacher") {
    const teacher = [...NAV.teacher];
    if (scopes) {
      return teacher.filter((item) => {
        if (item.id === "attendance") return Boolean(scopes.attendance);
        if (item.id === "homework") return Boolean(scopes.homework);
        return true;
      });
    }
    return teacher;
  }
  if (role === "parent") {
    return NAV.parent;
  }
  return NAV[role];
}

export function BottomNav({
  role,
  teacherKind,
  active,
  onChange,
  study = false,
  tutorStudent = false,
  journeys,
  kidSafe = false,
  assistantScopes,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  active: TabId;
  onChange: (id: TabId) => void;
  study?: boolean;
  tutorStudent?: boolean;
  journeys?: string[];
  kidSafe?: boolean;
  assistantScopes?: { attendance?: boolean; homework?: boolean } | null;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const rtlFlip = useRtlFlip();
  const { colors, resolved } = useTheme();
  const { isTablet, width } = useTabletLayout();
  const items = journeyNav(role, teacherKind, journeys, study, tutorStudent, kidSafe, assistantScopes);
  const primaryIds = new Set(items.map((i) => i.id));
  const highlight = primaryIds.has(active) ? active : active === "children" ? "home" : "more";
  const navBg = study ? studyNav[resolved] : colors.solid;
  const offColor = study ? colors.onBrand : "rgba(255,255,255,0.55)";
  const navSide = isTablet ? Math.max(40, (width - Math.min(width - 80, 720)) / 2) : 12;

  return (
    <View
      style={[
        styles.wrap,
        rtlFlip && styles.wrapRtl,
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
  wrapRtl: { flexDirection: "row-reverse" },
  btn: {
    flex: 1,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  label: { fontSize: 10, fontWeight: "600" },
});
