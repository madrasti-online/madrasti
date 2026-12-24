/**
 * Teacher-local building blocks for zip classes that the shared kit (ui.tsx / parts.tsx)
 * does not cover: `.greeting` with an action, `.btn` (md) variants, `.quick-grid`,
 * `.swipe-row`, `select` / date / file fields and the `label.row` toggle rows.
 * Values are copied from madrasti.css next to each block.
 */
import React, { useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  I18nManager,
  PanResponder,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { Icon, type IconName } from "../../components/icons/Icon";
import { useI18n } from "../../i18n";
import { uiTextAlign } from "../../i18n/arabicLayout";
import { Chip, useShadow } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { TEACHER_TAGS, type StudentTagKey } from "./types";

/** `.greeting` — flex row, align flex-end, space-between, gap 10, margin 4/0/16. */
export function GreetingRow({ children, right, style }: { children: React.ReactNode; right?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.greeting, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {right}
    </View>
  );
}

/** `.app-shell h2` — display 18px, letter-spacing -.02em. */
export function H2({ children, style, center }: { children: React.ReactNode; style?: StyleProp<TextStyle>; center?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[styles.h2, { color: colors.ink }, center && { textAlign: "center" }, style]}>{children}</Text>;
}

/** `.app-shell h3` — 14px / 700. */
export function H3({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 14, fontWeight: "700", color: colors.ink }}>{children}</Text>;
}

/** `.muted` — 12px / line-height 1.5. */
export function Muted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text style={[styles.muted, { color: colors.muted }, style]}>{children}</Text>;
}

export type BtnVariant = "default" | "primary" | "soft" | "selected" | "link" | "danger" | "onHero" | "ghostHero";

/**
 * `.btn` — 38px, radius 12, padding 0/14, 12px/700. Variants: `.primary`, `.soft`, `.selected`,
 * `.danger-btn`, `.on-hero`, `.ghost-hero`; `link` = `.section-head button` (no border/background, brand).
 * `icon` = the inline 16px svg (`.btn > svg`, stroke 1.8) before the label.
 */
export function Btn({
  label,
  onPress,
  variant = "default",
  icon,
  full,
  style,
  children,
}: {
  label?: string;
  onPress?: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const v = {
    default: { bg: colors.panel, border: colors.line, fg: colors.ink },
    primary: { bg: colors.solid, border: colors.solid, fg: colors.onSolid },
    soft: { bg: colors.brandSoft, border: "transparent", fg: colors.brandDeep },
    selected: { bg: colors.select, border: colors.select, fg: colors.onSelect },
    link: { bg: "transparent", border: "transparent", fg: colors.brand },
    danger: { bg: colors.panel, border: `${colors.rose}66`, fg: colors.rose },
    onHero: { bg: colors.onHeroBg, border: "transparent", fg: colors.onHeroInk },
    ghostHero: { bg: "rgba(255,255,255,0.14)", border: "rgba(255,255,255,0.28)", fg: colors.onBrand },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: v.bg, borderColor: v.border },
        full ? { alignSelf: "stretch" } : null,
        pressed && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {children ?? (
        <View style={styles.btnInner}>
          {icon ? <Icon name={icon} size={16} color={v.fg} strokeWidth={1.8} /> : null}
          {label ? <Text style={[styles.btnText, { color: v.fg }]}>{label}</Text> : null}
        </View>
      )}
    </Pressable>
  );
}

/** `.btn.primary.full.danger-btn` (48px rose) or `.btn.full.danger-btn` (38px outline). */
export function DangerButton({ label, onPress, solid }: { label: string; onPress: () => void; solid?: boolean }) {
  const { colors } = useTheme();
  if (!solid) return <Btn label={label} onPress={onPress} variant="danger" full />;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.btnLg, { backgroundColor: colors.rose }, pressed && { transform: [{ scale: 0.96 }] }]}
    >
      <Text style={{ fontSize: 14, fontWeight: "700", color: colors.onBrand }}>{label}</Text>
    </Pressable>
  );
}

/** `.section-head` with an arbitrary right side (chip / button). */
export function SectionHeadRow({ title, right, style }: { title: string; right?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.sectionHead, style]}>
      <H2>{title}</H2>
      {right}
    </View>
  );
}

/** `.quick-grid` — 2 columns, gap 10 (an odd last tile keeps half width). */
export function QuickGrid({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const items = React.Children.toArray(children);
  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={[{ gap: 10 }, style]}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10, alignItems: "stretch" }}>
          {r}
          {r.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** `.quick` — radius 20, padding 14, icon 20 (stroke 1.8, brand, mb 10), b 13px, small 10px/1.4. */
export function Quick({ icon, title, subtitle, onPress }: { icon?: IconName; title: string; subtitle: string; onPress?: () => void }) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.quick,
        { borderColor: colors.line, backgroundColor: colors.panel },
        shadow,
        pressed && { transform: [{ translateY: -2 }], borderColor: colors.brand },
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={colors.brand} strokeWidth={1.8} style={{ marginBottom: 10 }} /> : null}
      <Text style={[styles.quickTitle, { color: colors.ink }]}>{title}</Text>
      <Text style={[styles.quickSub, { color: colors.muted }]}>{subtitle}</Text>
    </Pressable>
  );
}

/** `tagChips(tags)` — `.status-chip.student-tag` per tag. */
export function TagChips({
  tags,
  gap = 4,
  center,
  labels,
}: {
  tags: StudentTagKey[];
  gap?: number;
  center?: boolean;
  labels?: Partial<Record<StudentTagKey, string>>;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap, justifyContent: center ? "center" : "flex-start" }}>
      {tags.map((k) => (
        <Chip key={k} tone={TEACHER_TAGS[k][0]}>
          {labels?.[k] ?? TEACHER_TAGS[k][1]}
        </Chip>
      ))}
    </View>
  );
}

/** `.avatar` with explicit size (the CSS keeps radius 15 at every size). */
export function SquareAvatar({
  initials,
  tone = "brand",
  size = 42,
  fontSize = 12,
}: {
  initials: string;
  tone?: "brand" | "blue";
  size?: number;
  fontSize?: number;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 15,
        backgroundColor: tone === "blue" ? colors.skySoft : colors.brandSoft,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Text style={{ fontSize, fontWeight: "800", color: tone === "blue" ? colors.sky : colors.brandDeep }}>{initials}</Text>
    </View>
  );
}

/** The design's toggle control (project rule: Switch, never a checkbox). */
export function Toggle({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label?: string }) {
  const { colors } = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      trackColor={{ true: colors.brand, false: colors.line }}
      thumbColor={colors.panel}
      {...({ activeThumbColor: colors.panel } as object)}
    />
  );
}

/** `label.row` (padding 10/0) — text or chip on the left, toggle on the right. */
export function ToggleRow({
  label,
  left,
  value,
  onValueChange,
}: {
  label?: string;
  left?: React.ReactNode;
  value: boolean;
  onValueChange: (v: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => onValueChange(!value)} style={styles.toggleRow}>
      {left ?? <Text style={{ fontSize: 16, color: colors.ink, flex: 1 }}>{label}</Text>}
      <Toggle value={value} onValueChange={onValueChange} label={label} />
    </Pressable>
  );
}

/** `.field label` */
export function FieldLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.fieldLabel, { color: colors.muted }]}>{children}</Text>;
}

/** `.field select` — same box as inputs (radius 14, padding 12/13, 13px) plus the native chevron. */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  style,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value) ?? options[0];
  return (
    <View style={[styles.field, style]}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="combobox"
        style={[styles.box, styles.selectBox, { borderColor: open ? colors.brand : colors.line, backgroundColor: colors.panel }]}
      >
        <Text style={{ flex: 1, fontSize: 13, color: colors.ink }} numberOfLines={1}>
          {current?.label}
        </Text>
        <Icon name="next" size={14} color={colors.ink} strokeWidth={2.4} style={{ transform: [{ rotate: "90deg" }] }} />
      </Pressable>
      {open ? (
        <View style={[styles.options, { borderColor: colors.line, backgroundColor: colors.panel }]}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={[styles.option, on && { backgroundColor: colors.brandSoft }]}
              >
                <Text style={{ fontSize: 13, color: on ? colors.brandDeep : colors.ink, fontWeight: on ? "700" : "400" }}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** `.field input` (text / number / date / search) — radius 14, padding 12/13, 13px, focus ring. */
export function InputField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  trailingIcon,
  maxLength,
  style,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "number-pad";
  multiline?: boolean;
  trailingIcon?: IconName;
  maxLength?: number;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, style]}>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ justifyContent: "center" }}>
        {focused ? <View pointerEvents="none" style={[styles.ring, { borderColor: colors.brandSoft }]} /> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          keyboardType={keyboardType}
          multiline={multiline}
          maxLength={maxLength}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            styles.box,
            { borderColor: focused ? colors.brand : colors.line, backgroundColor: colors.panel, color: colors.ink, fontSize: 13 },
            multiline && { minHeight: 96, textAlignVertical: "top" },
            trailingIcon && { paddingEnd: 40 },
            { outlineStyle: "none" } as object,
          ]}
        />
        {trailingIcon ? (
          <View pointerEvents="none" style={styles.trailing}>
            <Icon name={trailingIcon} size={15} color={colors.ink} strokeWidth={2} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** `.field input[type=file]` — "Choose File" + file name inside the input box. */
export function FileField({
  label,
  fileName,
  onPick,
  chooseLabel = "Choose File",
  noFileLabel = "No file chosen",
}: {
  label: string;
  fileName?: string;
  onPick: () => void;
  chooseLabel?: string;
  noFileLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable onPress={onPick} style={[styles.box, styles.fileBox, { borderColor: colors.line, backgroundColor: colors.panel }]}>
        <View style={[styles.fileBtn, { backgroundColor: colors.bgDeep, borderColor: colors.muted }]}>
          <Text style={{ fontSize: 13, color: colors.ink }}>{chooseLabel}</Text>
        </View>
        <Text style={{ fontSize: 13, color: colors.ink, flex: 1 }} numberOfLines={1}>
          {fileName || noFileLabel}
        </Text>
      </Pressable>
    </View>
  );
}

/** `.form-grid` — two columns, gap 0/10. */
export function FormGrid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: "row", gap: 10 }}>{React.Children.map(children, (c) => <View style={{ flex: 1, minWidth: 0 }}>{c}</View>)}</View>;
}

export type SwipeTone = "good" | "rose" | "amber" | "blue";

/**
 * `.swipe-row` — bg-deep track (radius 20, margin 8/0) with two `.swipe-action`s (96px) under a
 * draggable `.swipe-card`. Drag is clamped to ±105px; past 62px it commits (initSwipes()).
 * `onStart` = the start-side action (revealed by dragging toward the end), `onEnd` = the other one.
 */
export function SwipeRow({
  startLabel,
  endLabel,
  startTone = "good",
  endTone = "rose",
  onStart,
  onEnd,
  children,
  cardStyle,
  style,
}: {
  style?: ViewStyle;
  startLabel: string;
  endLabel: string;
  startTone?: SwipeTone;
  endTone?: SwipeTone;
  onStart: () => void;
  onEnd: () => void;
  children: React.ReactNode;
  cardStyle?: ViewStyle;
}) {
  const { colors } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const handlers = useRef({ onStart, onEnd });
  handlers.current = { onStart, onEnd };
  const toneBg = (t: SwipeTone) => (t === "amber" ? colors.saffronInk : t === "blue" ? colors.sky : t === "rose" ? colors.rose : colors.good);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => x.setValue(Math.max(-105, Math.min(105, g.dx))),
        onPanResponderRelease: (_, g) => {
          const dx = Math.max(-105, Math.min(105, g.dx));
          Animated.timing(x, { toValue: 0, duration: 200, easing: Easing.ease, useNativeDriver: false }).start();
          if (Math.abs(dx) > 62) {
            const towardEnd = I18nManager.isRTL ? dx < 0 : dx > 0;
            if (towardEnd) handlers.current.onStart();
            else handlers.current.onEnd();
          }
        },
        onPanResponderTerminate: () => {
          Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: false }).start();
        },
      }),
    [x],
  );
  return (
    <View style={[styles.swipeRow, { backgroundColor: colors.bgDeep }, style]}>
      <View style={styles.swipeActions}>
        <View style={[styles.swipeAction, { backgroundColor: toneBg(startTone), justifyContent: "flex-start" }]}>
          <Text style={[styles.swipeActionText, { color: colors.onBrand }]}>{startLabel}</Text>
        </View>
        <View style={[styles.swipeAction, { backgroundColor: toneBg(endTone), justifyContent: "flex-end" }]}>
          <Text style={[styles.swipeActionText, { color: colors.onBrand }]}>{endLabel}</Text>
        </View>
      </View>
      <Animated.View
        {...responder.panHandlers}
        style={[
          styles.swipeCard,
          { backgroundColor: colors.panel, borderColor: colors.line, transform: [{ translateX: x }] },
          cardStyle,
        ]}
      >
        {children}
      </Animated.View>
    </View>
  );
}

/** `.list-body` — b 13px/700, small 11px muted (mt 2, lh 1.4). */
export function ListBody({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={[{ fontSize: 13, fontWeight: "700", color: colors.ink }, uiTextAlign(isRtl)]}>{title}</Text>
      {subtitle ? <Text style={[{ fontSize: 11, marginTop: 2, lineHeight: 15.4, color: colors.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 4, marginBottom: 16 },
  h2: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, letterSpacing: -0.36 },
  muted: { fontSize: 12, lineHeight: 18 },
  btn: { height: 38, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  btnInner: { flexDirection: "row", alignItems: "center", gap: 4 },
  btnText: { fontSize: 12, fontWeight: "700" },
  btnLg: { height: 48, borderRadius: 16, marginTop: 6, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  quick: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 20, padding: 14 },
  quickTitle: { fontSize: 13, fontWeight: "700" },
  quickSub: { fontSize: 10, lineHeight: 14 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 10 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 11, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 },
  box: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12 },
  selectBox: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingStart: 17, paddingEnd: 12 },
  options: { marginTop: 4, borderWidth: 1, borderRadius: 14, paddingVertical: 4, overflow: "hidden" },
  option: { paddingHorizontal: 17, paddingVertical: 10 },
  ring: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 17, borderWidth: 3 },
  trailing: { position: "absolute", end: 13, top: 0, bottom: 0, justifyContent: "center" },
  fileBox: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 9 },
  fileBtn: { borderWidth: 1, borderRadius: 3, paddingHorizontal: 7, paddingVertical: 2 },
  /* margin 8/0 in CSS collapses between rows; here rows only carry the top margin */
  swipeRow: { position: "relative", overflow: "hidden", borderRadius: 20, marginTop: 8 },
  swipeActions: {
    position: "absolute",
    top: 2,
    bottom: 2,
    start: 2,
    end: 2,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "stretch",
  },
  swipeAction: { width: 96, flexDirection: "row", alignItems: "center", paddingHorizontal: 14 },
  swipeActionText: { fontSize: 12, fontWeight: "700" },
  swipeCard: {
    zIndex: 2,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
