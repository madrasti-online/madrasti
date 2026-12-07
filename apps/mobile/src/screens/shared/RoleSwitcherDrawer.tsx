/**
 * Role switcher — exact port of the zip's `openDrawer('roles')` body (`.role-list` of `.role-option`s).
 * Drawer title "Switch role", subtitle "Preview the same Madrasti app with each role and permission set."
 * `onSelect` = switchRole (zip closes the drawer and toasts "Switched to <Role> view").
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../components/icons/Icon";
import { useTheme } from "../../theme/ThemeContext";

export type RoleKey = "parent" | "teacher" | "student" | "tutor";
export type RoleChoice = { id: string; label: string; initial: string; sub: string };

/** Zip `roleInfo` + the role-option descriptions. */
export const zipRoles: RoleChoice[] = [
  { id: "parent", label: "Parent", initial: "P", sub: "Children, payments, meetings and school communication" },
  { id: "teacher", label: "Teacher", initial: "T", sub: "Assigned classes, attendance, homework and students" },
  { id: "student", label: "Student", initial: "S", sub: "Classes, homework, results and learning progress" },
  { id: "tutor", label: "Tutor", initial: "F", sub: "Freelance classes, calendar, profit and marketplace" },
];

export const roleSwitcherLabels = {
  title: "Switch role",
  sub: "Preview the same Madrasti app with each role and permission set.",
};

type AvatarTone = "brand" | "blue" | "violet" | "dark";

/**
 * `.role-option` — 1px line, radius 20, padding 14, row gap 12, panel; b 14px, small 11px muted.
 * Active: yellow border + 3px yellow/35% ring. Avatar = `.avatar` (42, r15, 12/800) with initials or a 24px icon.
 */
export function RoleOption({
  title,
  sub,
  active,
  onPress,
  tone = "brand",
  initials,
  icon,
}: {
  title: string;
  sub: string;
  active?: boolean;
  onPress: () => void;
  tone?: AvatarTone;
  initials?: string;
  icon?: IconName;
}) {
  const { colors } = useTheme();
  const bg = tone === "blue" ? colors.skySoft : tone === "violet" ? colors.plumSoft : tone === "dark" ? colors.solid : colors.brandSoft;
  const fg = tone === "blue" ? colors.sky : tone === "violet" ? colors.plum : tone === "dark" ? colors.onSolid : colors.brandDeep;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={[styles.option, { backgroundColor: colors.panel, borderColor: active ? colors.select : colors.line }]}
    >
      {active ? <View pointerEvents="none" style={[styles.ring, { borderColor: `${colors.select}59` }]} /> : null}
      <View style={[styles.avatar, { backgroundColor: bg }]}>
        {icon ? (
          <Icon name={icon} size={24} color={fg} strokeWidth={1.9} />
        ) : (
          <Text style={[styles.avatarText, { color: fg }]}>{initials}</Text>
        )}
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
        <Text style={[styles.sub, { color: colors.muted }]}>{sub}</Text>
      </View>
    </Pressable>
  );
}

export function RoleSwitcherDrawer({
  roles = zipRoles,
  current,
  onSelect,
}: {
  roles?: RoleChoice[];
  current: string;
  onSelect: (id: string) => void;
}) {
  return (
    <View style={styles.list}>
      {roles.map((r) => (
        <RoleOption
          key={r.id}
          title={r.label}
          sub={r.sub}
          initials={r.initial}
          tone={r.id === "teacher" ? "blue" : r.id === "student" ? "violet" : "dark"}
          active={current === r.id}
          onPress={() => onSelect(r.id)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  option: { borderWidth: 1, borderRadius: 20, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  ring: { position: "absolute", top: -4, left: -4, right: -4, bottom: -4, borderWidth: 3, borderRadius: 23 },
  avatar: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 12, fontWeight: "800" },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 14, fontWeight: "700" },
  /** Inline `<small>` in a 16px block: each line takes the parent's ~20px line box. */
  sub: { fontSize: 11, lineHeight: 20 },
});
