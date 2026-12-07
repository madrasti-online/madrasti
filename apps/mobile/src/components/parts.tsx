/**
 * Design-specific building blocks that appear on several screens of the zip
 * (`.child-card`, `.context-card`, ...). Values copied from the zip's styles.css.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../theme/ThemeContext";
import { Avatar } from "./ui";

/** `.child-strip` child pill: min-width 150, padding 10/12/10/10, radius 20, avatar + name + "Age n". */
export function ChildCard({
  name,
  sub,
  avatar,
  tone = "brand",
  active,
  onPress,
}: {
  name: string;
  sub: string;
  avatar: string;
  tone?: "brand" | "blue" | "violet" | "dark";
  active?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={active ? { borderRadius: 20, borderWidth: 3, borderColor: `${colors.select}59`, margin: -3 } : { margin: 0 }}>
      <Pressable
        onPress={onPress}
        style={[
          styles.child,
          { backgroundColor: colors.panel, borderColor: active ? colors.select : colors.line },
          active && { margin: 0 },
        ]}
      >
        <Avatar initials={avatar} tone={tone} />
        <View>
          <Text style={[styles.childName, { color: colors.ink }]}>{name}</Text>
          <Text style={[styles.childSub, { color: colors.muted }]}>{sub}</Text>
        </View>
      </Pressable>
    </View>
  );
}

/** `.context-card`: min-width 156, radius 20, padding 12/14, tag 9px/800, title 13px, sub 11px. Active = yellow. */
export function ContextCard({
  tag,
  title,
  sub,
  active,
  onPress,
}: {
  tag: string;
  title: string;
  sub: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const fg = active ? colors.onSelect : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.context,
        { backgroundColor: active ? colors.select : colors.panel, borderColor: active ? colors.select : colors.line },
      ]}
    >
      <Text style={[styles.tag, { color: active ? colors.onSelect : colors.brand }]}>{tag}</Text>
      <Text style={[styles.contextTitle, { color: fg }]}>{title}</Text>
      <Text style={[styles.contextSub, { color: active ? colors.onSelect : colors.muted }]}>{sub}</Text>
    </Pressable>
  );
}

/** `.greeting` — eyebrow + h1 block, margin 4/0/16. */
export function Greeting({ children }: { children: React.ReactNode }) {
  return <View style={{ marginTop: 4, marginBottom: 16 }}>{children}</View>;
}

/** `.section` — margin-top 22. */
export function Section({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[{ marginTop: 22 }, style]}>{children}</View>;
}

/** Horizontal strip used by `.child-strip` / `.context-strip` (gap 10, padding 2/2/4). */
export const stripStyle = { gap: 10, paddingTop: 2, paddingHorizontal: 2, paddingBottom: 4 } as const;

const styles = StyleSheet.create({
  child: {
    minWidth: 150,
    paddingTop: 10,
    paddingRight: 12,
    paddingBottom: 10,
    paddingLeft: 10,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  childName: { fontSize: 13, fontWeight: "700" },
  childSub: { fontSize: 10, marginTop: 2 },
  context: { minWidth: 156, borderWidth: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  tag: { fontSize: 9, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.9 },
  contextTitle: { fontSize: 13, fontWeight: "700", marginTop: 5 },
  contextSub: { fontSize: 11 },
});
