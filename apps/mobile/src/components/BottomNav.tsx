import {
  BookOpen,
  ChartColumn,
  CheckSquare,
  FileText,
  Home,
  MessageCircle,
  UserRound,
  Users,
} from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import { accentFor, colors, type AppRole } from "../theme/colors";

export type TabId =
  | "home"
  | "children"
  | "messages"
  | "payments"
  | "account"
  | "classes"
  | "attendance"
  | "homework"
  | "progress"
  | "announcements"
  | "schools"
  | "availability"
  | "more";

type NavItem = { id: TabId; labelKey: string; Icon: typeof Home };

const NAV: Record<AppRole, NavItem[]> = {
  parent: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "children", labelKey: "nav.children", Icon: Users },
    { id: "homework", labelKey: "nav.homework", Icon: FileText },
    { id: "messages", labelKey: "nav.messages", Icon: MessageCircle },
    { id: "more", labelKey: "nav.more", Icon: UserRound },
  ],
  teacher: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
    { id: "attendance", labelKey: "nav.log", Icon: CheckSquare },
    { id: "homework", labelKey: "nav.tasks", Icon: FileText },
    { id: "more", labelKey: "nav.more", Icon: UserRound },
  ],
  student: [
    { id: "home", labelKey: "nav.home", Icon: Home },
    { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
    { id: "homework", labelKey: "nav.tasks", Icon: FileText },
    { id: "progress", labelKey: "nav.progress", Icon: ChartColumn },
    { id: "more", labelKey: "nav.more", Icon: UserRound },
  ],
};

/** Private freelancer: Classes + Profit (not school Log / Tasks). */
const PRIVATE_TEACHER_NAV: NavItem[] = [
  { id: "home", labelKey: "nav.home", Icon: Home },
  { id: "classes", labelKey: "nav.classes", Icon: BookOpen },
  { id: "progress", labelKey: "more.profit", Icon: ChartColumn },
  { id: "messages", labelKey: "nav.messages", Icon: MessageCircle },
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
  const items = role === "teacher" && teacherKind === "private" ? PRIVATE_TEACHER_NAV : NAV[role];
  const accent = accentFor(role);
  const primaryIds = new Set(items.map((i) => i.id));
  const highlight = primaryIds.has(active) ? active : "more";

  return (
    <View style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) }]}>
      {items.map(({ id, labelKey, Icon }) => {
        const on = highlight === id;
        return (
          <Pressable key={id} onPress={() => onChange(id)} style={[styles.btn, on && styles.btnOn]}>
            <Icon size={20} color={on ? accent : "rgba(255,255,255,0.55)"} strokeWidth={1.9} />
            <Text style={[styles.label, on && { color: colors.onBrand }]}>{t(labelKey)}</Text>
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
    backgroundColor: colors.brand,
    borderRadius: 26,
    flexDirection: "row",
    padding: 7,
    shadowColor: colors.brandDeep,
    shadowOpacity: 0.35,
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
  btnOn: { backgroundColor: "rgba(255,255,255,0.16)" },
  label: { fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.7)" },
});
