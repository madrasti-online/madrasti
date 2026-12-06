import {
  BookOpen,
  Calendar,
  CheckSquare,
  CreditCard,
  FileText,
  Home,
  MessageCircle,
  Store,
  UserRound,
  Users,
} from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import { useTabletLayout } from "../layout/useTabletLayout";
import { type AppRole } from "../theme/colors";
import { useKidsTheme } from "../theme/KidsThemeContext";
import { useTheme } from "../theme/ThemeContext";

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
  | "more";

type NavItem = { id: TabId; labelKey: string; Icon: typeof Home };

const NAV: Record<AppRole, NavItem[]> = {
  parent: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "children", labelKey: "nav.children", Icon: Users },
    { id: "messages", labelKey: "nav.messages", Icon: MessageCircle },
    { id: "payments", labelKey: "nav.payments", Icon: CreditCard },
    { id: "more", labelKey: "nav.account", Icon: UserRound },
  ],
  teacher: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
    { id: "attendance", labelKey: "nav.attendance", Icon: CheckSquare },
    { id: "homework", labelKey: "nav.homework", Icon: FileText },
    { id: "more", labelKey: "nav.more", Icon: UserRound },
  ],
  student: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
    { id: "homework", labelKey: "nav.homework", Icon: FileText },
    { id: "more", labelKey: "nav.more", Icon: UserRound },
  ],
};

/** Private tutor: Home, Classes, Calendar, Market, More. */
const PRIVATE_TEACHER_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", Icon: Home },
  { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
  { id: "availability", labelKey: "nav.calendar", Icon: Calendar },
  { id: "market", labelKey: "nav.market", Icon: Store },
  { id: "more", labelKey: "nav.more", Icon: UserRound },
];

export function BottomNav({
  role,
  teacherKind,
  active,
  onChange,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  active: TabId;
  onChange: (id: TabId) => void;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { colors } = useTheme();
  const kids = useKidsTheme();
  const { isTablet, width } = useTabletLayout();
  const items = role === "teacher" && teacherKind === "private" ? PRIVATE_TEACHER_NAV : NAV[role];
  const primaryIds = new Set(items.map((i) => i.id));
  const highlight = primaryIds.has(active) ? active : "more";
  const kidsNav = kids.enabled && role === "student";
  const navBg = kidsNav
    ? kids.band === "13-16"
      ? kids.theme.hero0
      : "rgba(255,255,255,0.95)"
    : colors.solid;
  const onColor = kidsNav
    ? kids.band === "13-16"
      ? "#FFFFFF"
      : kids.theme.hero0
    : colors.onSelect;
  const offColor = kidsNav
    ? kids.band === "13-16"
      ? "rgba(255,255,255,0.55)"
      : colors.muted
    : "rgba(255,255,255,0.55)";
  const onBg = kidsNav
    ? kids.band === "13-16"
      ? "rgba(255,255,255,0.15)"
      : kids.theme.navOn
    : colors.select;
  const navSide = isTablet ? Math.max(40, (width - Math.min(width - 80, 720)) / 2) : 12;

  return (
    <View
      style={[
        styles.wrap,
        {
          bottom: Math.max(insets.bottom, 14),
          backgroundColor: navBg,
          borderWidth: kidsNav && kids.band !== "13-16" ? 1 : 0,
          borderColor: kids.theme.cardBorder,
          left: navSide,
          right: navSide,
          height: isTablet ? 76 : 70,
        },
      ]}
    >
      {items.map(({ id, labelKey, Icon }) => {
        const on = highlight === id;
        return (
          <Pressable
            key={id}
            onPress={() => onChange(id)}
            style={[styles.btn, on && { backgroundColor: onBg }]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Icon size={20} color={on ? onColor : offColor} strokeWidth={1.9} />
            <Text style={[styles.label, { color: offColor }, on && { color: onColor, fontWeight: "700" }]}>
              {t(labelKey)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 12,
    right: 12,
    height: 70,
    borderRadius: 26,
    flexDirection: "row",
    padding: 7,
    shadowColor: "#0A1A20",
    shadowOpacity: 0.4,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  btn: {
    flex: 1,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  label: { fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.55)" },
});
