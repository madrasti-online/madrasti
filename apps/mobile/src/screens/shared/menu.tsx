/**
 * Shared More-menu pieces — ports of the zip's `menuLink()`, `menuHeading()`, `cardList()` and `.menu-list`.
 * Role screens reuse `MenuLink` / `MenuHeading` / `MenuList` / `CardList`.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../components/icons/Icon";
import { Button, Eyebrow, ListItem, Title, toneColors, type Tone } from "../../components/ui";
import { useI18n, useRtlFlip } from "../../i18n";
import { uiTextAlign } from "../../i18n/arabicLayout";
import { useTheme } from "../../theme/ThemeContext";

/** `.menu-list` — plain grid column; the last `.list-item` child has no bottom line. */
export function MenuList({ children }: { children: React.ReactNode }) {
  return <View>{children}</View>;
}

/**
 * `.menu-link` — row, gap 12, min-height 72, padding 14 0, 1px bottom line, transparent (hover/press: brand-soft);
 * `.list-icon` 40/r14 + `.list-body` (13/700 + 11px muted) + a 16px "›" (mirrored in RTL).
 */
export function MenuLink({
  icon,
  title,
  subtitle,
  onPress,
  tone = "brand",
  last = false,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
  tone?: Tone;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const { bg, fg } = toneColors(colors, tone);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.link,
        rtlFlip && styles.linkRtl,
        { borderBottomColor: colors.line, borderBottomWidth: last ? 0 : 1 },
        (pressed || hovered) && { backgroundColor: colors.brandSoft },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: bg }]}>
        <Icon name={icon} size={18} color={fg} strokeWidth={1.9} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.title, { color: colors.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        <Text style={[styles.sub, { color: colors.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text>
      </View>
      <Text
        style={[styles.chev, { color: colors.ink }, isRtl && { transform: [{ scaleX: -1 }] }]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        ›
      </Text>
    </Pressable>
  );
}

/** `menuHeading(title)` — `.greeting` (row, align end, margin 4/0/16) with eyebrow "More", h1 and a "Back" `.btn`. */
export function MenuHeading({
  title,
  onBack,
  eyebrow = "More",
  backLabel = "Back",
}: {
  title: string;
  onBack?: () => void;
  eyebrow?: string;
  backLabel?: string;
}) {
  return (
    <View style={styles.greeting}>
      <View style={{ flexShrink: 1 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Title>{title}</Title>
      </View>
      {onBack ? <Button size="md" variant="secondary" label={backLabel} onPress={onBack} /> : null}
    </View>
  );
}

/** `cardList(iconClass, icon, title, sub, right)` — a `.list-item` with a toned `.list-icon`. */
export function CardList({
  tone = "brand",
  icon,
  title,
  sub,
  right,
  last,
  onPress,
}: {
  tone?: Tone;
  icon: IconName;
  title: string;
  sub: string;
  right?: React.ReactNode;
  last?: boolean;
  onPress?: () => void;
}) {
  return <ListItem icon={icon} tone={tone} title={title} subtitle={sub} right={right} last={last} onPress={onPress} />;
}

const styles = StyleSheet.create({
  greeting: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 4,
    marginBottom: 16,
  },
  linkRtl: { flexDirection: "row-reverse" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 14,
  },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, fontWeight: "700" },
  sub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  chev: { fontSize: 16 },
});
