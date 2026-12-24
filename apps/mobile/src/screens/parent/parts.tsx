/**
 * Parent-local building blocks for zip classes that have no shared primitive yet
 * (`menuHeading`, `.menu-link`, `.btn` variants, `.field select/textarea`, `.swipe-row`).
 * Values copied from the zip's madrasti.css; selectors noted per block.
 */
import React, { useRef, useState } from "react";
import {
  Animated,
  I18nManager,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import { HeroBackdrop } from "../../components/HeroBackdrop";
import { Icon, type IconName } from "../../components/icons/Icon";
import { Eyebrow, Title, useShadow } from "../../components/ui";
import { useI18n, useRtlFlip } from "../../i18n";
import { uiTextAlign } from "../../i18n/arabicLayout";
import { heroColors } from "../../theme/colors";
import { useTheme } from "../../theme/ThemeContext";

/** `.greeting` with a right-hand action: flex, align-items flex-end, space-between, gap 10, margin 4/0/16. */
export function GreetingRow({
  eyebrow,
  title,
  right,
}: {
  eyebrow: string;
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.greeting}>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <Title>{title}</Title>
      </View>
      {right}
    </View>
  );
}

/**
 * `.btn` (38px / r12 / 12px 700, padding 0 14).
 * `default` = panel + line, `primary` = solid, `onHero` = `.btn.on-hero`, `danger` = `.btn.danger-btn`
 * (rose text, rose 40% border), `dangerFull` = `.btn.primary.full.danger-btn` (48px / r16 / 14px, rose fill).
 */
export function PButton({
  label,
  onPress,
  variant = "default",
  full = false,
  icon,
  align = "center",
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: "default" | "primary" | "onHero" | "danger" | "dangerFull";
  full?: boolean;
  icon?: IconName;
  align?: "center" | "start";
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const big = variant === "dangerFull";
  const bg =
    variant === "primary"
      ? colors.solid
      : variant === "onHero"
        ? colors.onHeroBg
        : variant === "dangerFull"
          ? colors.rose
          : colors.panel;
  const fg =
    variant === "primary"
      ? colors.onSolid
      : variant === "onHero"
        ? colors.onHeroInk
        : variant === "danger"
          ? colors.rose
          : variant === "dangerFull"
            ? colors.onBrand
            : colors.ink;
  const border =
    variant === "primary"
      ? colors.solid
      : variant === "onHero" || variant === "dangerFull"
        ? "transparent"
        : variant === "danger"
          ? `${colors.rose}66`
          : colors.line;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        big ? styles.btnLg : styles.btn,
        { backgroundColor: bg, borderColor: border, borderWidth: variant === "onHero" || big ? 0 : 1 },
        full ? { alignSelf: "stretch" } : { alignSelf: "flex-start" },
        align === "start" && { justifyContent: "flex-start" },
        pressed && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={fg} strokeWidth={1.8} /> : null}
      <Text style={[big ? styles.btnTextLg : styles.btnText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** `.menu-link` — row, gap 12, min-height 72, padding 14/0, 1px bottom line, `.list-icon` + body + `›`. */
export function MenuLink({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuLink,
        rtlFlip && { flexDirection: "row-reverse" },
        { borderBottomColor: colors.line },
        pressed && { backgroundColor: colors.brandSoft },
      ]}
    >
      <View style={[styles.listIcon, { backgroundColor: colors.brandSoft }]}>
        <Icon name={icon} size={18} color={colors.brand} strokeWidth={1.9} />
      </View>
      <View style={styles.listBody}>
        <Text style={[styles.listTitle, { color: colors.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        <Text style={[styles.listSub, { color: colors.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text>
      </View>
      <Text
        aria-hidden
        style={[{ color: colors.ink, fontSize: 16 }, isRtl && { transform: [{ scaleX: -1 }] }]}
      >
        ›
      </Text>
    </Pressable>
  );
}

/** `.field label` — 11px / 700 / uppercase / .06em, muted, margin-bottom 6. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[styles.fieldLabel, { color: colors.muted }]}>{children}</Text>;
}

/** `.field input` / `.field textarea` (min-height 96) — r14, padding 12/13, 13px; focus = brand border + 3px brand-soft ring. */
export function PField({
  label,
  multiline,
  style,
  editable = true,
  ...props
}: { label: string } & TextInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <View>
        {focused ? <View pointerEvents="none" style={[styles.focusRing, { borderColor: colors.brandSoft }]} /> : null}
        <TextInput
          placeholderTextColor={colors.muted}
          multiline={multiline}
          editable={editable}
          {...props}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              borderColor: focused ? colors.brand : colors.line,
              backgroundColor: colors.panel,
              color: colors.ink,
            },
            // inline <textarea> sits on a text baseline: the .field box is 3.2px taller than the textarea
            multiline && { minHeight: 96, textAlignVertical: "top", marginBottom: 3.2 },
            style,
          ]}
        />
      </View>
    </View>
  );
}

/** `.field select` — same box as an input with the native chevron; opens an inline option list. */
export function PSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <View>
        {open ? <View pointerEvents="none" style={[styles.focusRing, { borderColor: colors.brandSoft }]} /> : null}
        <Pressable
          onPress={() => setOpen((o) => !o)}
          style={[
            styles.input,
            styles.select,
            { borderColor: open ? colors.brand : colors.line, backgroundColor: colors.panel },
          ]}
        >
          <Text style={{ flex: 1, fontSize: 13, color: colors.ink }} numberOfLines={1}>
            {value}
          </Text>
          <Icon name="next" size={14} color={colors.ink} strokeWidth={2.6} style={{ transform: [{ rotate: "90deg" }] }} />
        </Pressable>
      </View>
      {open ? (
        <View style={[styles.options, { backgroundColor: colors.panel, borderColor: colors.line }]}>
          {options.map((o) => (
            <Pressable
              key={o}
              onPress={() => {
                onChange(o);
                setOpen(false);
              }}
              style={({ pressed }) => [
                styles.option,
                (pressed || o === value) && { backgroundColor: colors.brandSoft },
              ]}
            >
              <Text style={{ fontSize: 13, color: colors.ink }}>{o}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * `.context-card` (min-width 156, r20, padding 12/14). The tag and small are inline inside the
 * button, so each sits in a 20px line box (button font 16px, line-height normal): card = 87.4px.
 * Active = yellow `--m-select`.
 */
export function ContextCardExact({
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
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.context,
        { backgroundColor: active ? colors.select : colors.panel, borderColor: active ? colors.select : colors.line },
      ]}
    >
      <View style={[styles.lineBox, { paddingBottom: 1.6 }]}>
        <Text style={[styles.tag, { color: active ? colors.onSelect : colors.brand }]}>{tag}</Text>
      </View>
      <Text style={[styles.contextTitle, { color: active ? colors.onSelect : colors.ink }]}>{title}</Text>
      <View style={[styles.lineBox, { paddingBottom: 0.8 }]}>
        <Text style={[styles.contextSub, { color: active ? colors.onSelect : colors.muted }]}>{sub}</Text>
      </View>
    </Pressable>
  );
}

/**
 * `.quick` (r20, padding 14, 20px brand icon + 10 gap, b 13px). The inline `small` (10px) sits in
 * line boxes of the button's 16px strut (~20.2px each), so a one-line tile is 96.8px tall.
 */
export function QuickTileExact({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quick,
        { borderColor: pressed ? colors.brand : colors.line, backgroundColor: colors.panel },
        shadow,
        pressed && { transform: [{ translateY: -2 }] },
      ]}
    >
      <Icon name={icon} size={20} color={colors.brand} strokeWidth={1.8} style={{ marginBottom: 10 }} />
      <Text style={[styles.quickTitle, { color: colors.ink }]}>{title}</Text>
      <View style={{ paddingTop: 2.7, marginBottom: -2.5 }}>
        <Text style={[styles.quickSub, { color: colors.muted }]}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

/** `.muted` paragraph — 12px / line-height 1.5. */
export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  const { colors } = useTheme();
  return <Text style={[{ color: colors.muted, fontSize: 12, lineHeight: 18 }, style]}>{children}</Text>;
}

/** `.hero` box (r28, padding 20, role gradient + dots + ring) with free content. */
export function HeroBox({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const [from] = heroColors("parent", false);
  return (
    <View
      style={[
        styles.hero,
        { shadowColor: from, shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 18 }, elevation: 10 },
        style,
      ]}
    >
      <HeroBackdrop role="parent" />
      {children}
    </View>
  );
}

/**
 * `.swipe-row` + `.swipe-card.list-item` (zip `swipeItem` / `initSwipes`): drag ±105px,
 * past 62px commits — right = mark read (row fades to .45 for 220ms), left = slides out and is removed.
 */
export function SwipeRow({
  title,
  subtitle,
  leftLabel,
  rightLabel,
  chip,
  leftTone,
  onRead,
  onDelete,
}: {
  title: string;
  subtitle: string;
  leftLabel: string;
  rightLabel: string;
  chip: string;
  leftTone?: "blue" | "amber";
  onRead: () => void;
  onDelete: () => void;
}) {
  const { colors } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const width = useRef(0);
  const [gone, setGone] = useState(false);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e, g) => x.setValue(Math.max(-105, Math.min(105, g.dx))),
      onPanResponderRelease: (_e, g) => {
        const dx = Math.max(-105, Math.min(105, g.dx));
        if (Math.abs(dx) <= 62) {
          Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: false }).start();
          return;
        }
        if (dx > 0) {
          Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: false }).start();
          opacity.setValue(0.45);
          setTimeout(() => {
            opacity.setValue(1);
            onRead();
          }, 220);
        } else {
          Animated.timing(x, { toValue: -1.1 * (width.current || 400), duration: 180, useNativeDriver: false }).start();
          setTimeout(() => {
            setGone(true);
            onDelete();
          }, 180);
        }
      },
      onPanResponderTerminate: () => Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: false }).start(),
    }),
  ).current;
  if (gone) return null;
  const leftBg = leftTone === "blue" ? colors.sky : leftTone === "amber" ? colors.saffronInk : colors.good;
  return (
    <Animated.View
      style={[styles.swipeRow, { backgroundColor: colors.bgDeep, opacity }]}
      onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
    >
      <View style={styles.swipeActions}>
        <View style={[styles.swipeAction, { backgroundColor: leftBg, justifyContent: "flex-start" }]}>
          <Text style={[styles.swipeActionText, { color: colors.onBrand }]}>{leftLabel}</Text>
        </View>
        <View style={[styles.swipeAction, { backgroundColor: colors.rose, justifyContent: "flex-end" }]}>
          <Text style={[styles.swipeActionText, { color: colors.onBrand }]}>{rightLabel}</Text>
        </View>
      </View>
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.swipeCard,
          { backgroundColor: colors.panel, borderColor: colors.line, transform: [{ translateX: x }] },
        ]}
      >
        <View style={styles.listBody}>
          <Text style={[styles.listTitle, { color: colors.ink }]}>{title}</Text>
          <Text style={[styles.listSub, { color: colors.muted }]}>{subtitle}</Text>
        </View>
        <View style={[styles.chip, { backgroundColor: colors.goodSoft }]}>
          <Text style={[styles.chipText, { color: colors.good }]}>{chip}</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export const pstyles = StyleSheet.create({
  /** `.list-body b` */
  listTitle: { fontSize: 13, fontWeight: "700" },
  /** `.list-body small` */
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  /** `.app-shell h2` */
  h2: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, lineHeight: 21.6, letterSpacing: -0.36 },
});

const styles = StyleSheet.create({
  greeting: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 4,
    marginBottom: 16,
  },
  btn: {
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnText: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  btnLg: {
    height: 48,
    borderRadius: 16,
    marginTop: 6,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  btnTextLg: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  menuLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  listIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700" },
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 11, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12, fontSize: 13 },
  select: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  focusRing: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 17, borderWidth: 3 },
  options: { marginTop: 6, borderWidth: 1, borderRadius: 14, paddingVertical: 4, overflow: "hidden" },
  option: { paddingHorizontal: 13, paddingVertical: 10 },
  hero: { borderRadius: 28, padding: 20, overflow: "hidden" },
  context: { minWidth: 156, borderWidth: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  lineBox: { height: 20, justifyContent: "flex-end" },
  quick: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 20, padding: 14 },
  quickTitle: { fontSize: 13, lineHeight: 16.8, fontWeight: "700" },
  quickSub: { fontSize: 10, lineHeight: 20.2 },
  tag: { fontSize: 9, lineHeight: 11.2, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.9 },
  contextTitle: { fontSize: 13, lineHeight: 16.8, fontWeight: "700", marginTop: 5 },
  contextSub: { fontSize: 11, lineHeight: 13.6 },
  // `margin: 8px 0` between block siblings collapses to one 8px gap.
  swipeRow: { borderRadius: 20, marginBottom: 8, overflow: "hidden" },
  swipeActions: {
    position: "absolute",
    top: 2,
    bottom: 2,
    left: 2,
    right: 2,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  swipeAction: { width: 96, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 14 },
  swipeActionText: { fontSize: 12, fontWeight: "700" },
  swipeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    zIndex: 2,
  },
  chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, flexShrink: 0 },
  chipText: { fontSize: 10, fontWeight: "700" },
});
