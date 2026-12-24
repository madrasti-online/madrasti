/**
 * Madrasti UI kit — exact port of the design zip (madrati-learning-hub `styles.css`).
 * Every size, radius, weight and colour below is copied from that CSS; the zip is the source
 * of truth. Selectors are noted next to each block so they can be re-checked against it.
 */
import type { LucideIcon } from "lucide-react-native";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import Svg, { Circle } from "react-native-svg";
import { useAuth } from "../auth/AuthContext";
import { useI18n, useRtlFlip } from "../i18n";
import { uiAlignSelf, uiTextAlign } from "../i18n/arabicLayout";
import { useTabletLayout } from "../layout/useTabletLayout";
import { heroColors, type AppRole } from "../theme/colors";
import { shadows, type DesignTokens } from "../theme/designTokens";
import { useSurfaceBg } from "../theme/useSurfaceBg";
import { useTheme } from "../theme/ThemeContext";
import { radius, space } from "../theme/spacing";
import { HeroBackdrop } from "./HeroBackdrop";
import { Icon, type IconName } from "./icons/Icon";

export type Tone = "brand" | "amber" | "blue" | "rose" | "violet";

/** `--m-shadow-sm` for the current theme. */
export function useShadow(kind: "sm" | "lg" = "sm"): ViewStyle {
  const { resolved, colors } = useTheme();
  const s = shadows[kind];
  if (resolved === "dark") {
    return { shadowColor: "#000", shadowOpacity: kind === "sm" ? 0.45 : 0.7, shadowRadius: s.radius / 2, shadowOffset: { width: 0, height: s.offsetY }, elevation: s.elevation };
  }
  return {
    shadowColor: colors.ink,
    shadowOpacity: kind === "sm" ? 0.14 : 0.35,
    shadowRadius: s.radius / 2,
    shadowOffset: { width: 0, height: s.offsetY },
    elevation: s.elevation,
  };
}

/** Soft/ink pair used by `.list-icon`, `.kpi-icon`, `.avatar`, `.status-chip` variants. */
export function toneColors(colors: DesignTokens, tone: Tone | "good") {
  switch (tone) {
    case "amber":
      return { bg: colors.saffronSoft, fg: colors.saffronInk };
    case "blue":
      return { bg: colors.skySoft, fg: colors.sky };
    case "rose":
      return { bg: colors.roseSoft, fg: colors.rose };
    case "violet":
      return { bg: colors.plumSoft, fg: colors.plum };
    case "good":
      return { bg: colors.goodSoft, fg: colors.good };
    default:
      return { bg: colors.brandSoft, fg: colors.brand };
  }
}

/** `.main` — padding 6px 16px 110px, page background `--m-bg`. */
export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const surfaceBg = useSurfaceBg();
  const { isTablet, pagePad, contentMax } = useTabletLayout();
  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: surfaceBg,
          paddingTop: 6,
          paddingHorizontal: isTablet ? pagePad : space.lg,
          paddingBottom: 110,
          alignSelf: "center",
          width: "100%",
          maxWidth: isTablet ? contentMax : undefined,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** `.eyebrow` — 11px / 800 / uppercase / letter-spacing .12em, brand. */
export function Eyebrow({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <Text
      style={{
        fontSize: 11,
        color: colors.brand,
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: 0,
        ...uiTextAlign(isRtl),
        ...uiAlignSelf(isRtl),
      }}
    >
      {children}
    </Text>
  );
}

/** `h1` — display 28px, line-height 1.05, letter-spacing -.035em, margin-top 4. */
export function Title({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <Text
      style={{
        fontFamily: "BricolageGrotesque_700Bold",
        fontSize: 28,
        lineHeight: 29.4,
        color: colors.ink,
        letterSpacing: 0,
        marginTop: 4,
        ...uiTextAlign(isRtl),
        ...uiAlignSelf(isRtl),
      }}
    >
      {children}
    </Text>
  );
}

/** `.muted` — 12px / line-height 1.5. */
export function Subtitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{children}</Text>;
}

/** `.card` — panel, 1px line, radius 16. The running design sets `data-student-style` on every role, so `--m-style-radius` (16) wins over the base 24. `pad`: `list` = .pad (6/16), default 14/16. */
export function Card({
  children,
  style,
  pad = "md",
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  pad?: "list" | "md" | "none";
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <View
      style={[
        {
          backgroundColor: colors.panel,
          borderColor: colors.line,
          borderWidth: 1,
          borderRadius: 16,
          paddingVertical: pad === "list" ? 6 : pad === "md" ? 14 : 0,
          paddingHorizontal: pad === "none" ? 0 : 16,
        },
        shadow,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * `.hero` — radius 28, padding 20, role gradient + dotted overlay + ring.
 * `eyebrow` is the first `.muted` line (white 78%), `title` the `h2` (display, white).
 */
export function Hero({
  role,
  eyebrow,
  title,
  subtitle,
  children,
  privateTutor = false,
  titleSize = 19,
  right,
}: {
  role: AppRole;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  privateTutor?: boolean;
  titleSize?: number;
  /** Content on the right of the title block (e.g. a dark avatar), as .hero > .row. */
  right?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const [from] = heroColors(role, privateTutor);
  return (
    <View
      style={[
        styles.hero,
        { shadowColor: from, shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 18 }, elevation: 10 },
      ]}
    >
      <HeroBackdrop role={role} privateTutor={privateTutor} />
      <View style={right ? styles.heroRow : undefined}>
        <View style={right ? { flex: 1, minWidth: 0 } : undefined}>
          {eyebrow ? <Text style={styles.heroMuted}>{eyebrow}</Text> : null}
          <Text style={[styles.heroTitle, { color: colors.onBrand, fontSize: titleSize }]}>{title}</Text>
          {subtitle ? <Text style={styles.heroMuted}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** `.progress` — 8px, `--m-bg-deep` track, brand→saffron fill. */
export function ProgressBar({ value, onHero = false, height = 8 }: { value: number; onHero?: boolean; height?: number }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View
      style={{
        height,
        borderRadius: 999,
        overflow: "hidden",
        backgroundColor: onHero ? "rgba(255,255,255,0.18)" : colors.bgDeep,
      }}
    >
      <View style={{ width: `${pct}%`, height: "100%", borderRadius: 999, backgroundColor: onHero ? colors.saffron : colors.brand }} />
    </View>
  );
}

/** `.ring` — 52px conic ring with a 40px panel centre (72/56 in `.progress-ring-row`). */
export function Ring({
  value,
  label,
  color,
  size = 52,
}: {
  value: number;
  label?: string;
  color?: string;
  size?: number;
}) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, value));
  const inner = size === 52 ? 40 : size - 16;
  const stroke = (size - inner) / 2;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.line} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? colors.brand}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${(c * pct) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View
        style={{
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          backgroundColor: colors.panel,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: size === 52 ? 13 : 16, color: colors.ink }}>
          {label ?? `${Math.round(pct)}%`}
        </Text>
      </View>
    </View>
  );
}

/** `.kpi` — padding 13, radius 20, icon 30px/r10, value display 22px, label 10px/600. */
export function Kpi({
  label,
  value,
  tone = "brand",
  Icon: LucideIconProp,
  icon,
  ring,
  ringColor,
}: {
  label: string;
  value: string;
  tone?: "brand" | "saffron" | "sky";
  Icon?: LucideIcon;
  icon?: IconName;
  /** `.kpi.has-ring`: shows a progress ring (0–100) instead of the icon. */
  ring?: number;
  ringColor?: string;
  /** @deprecated currency is no longer split from the value (the design shows it inline). */
  currency?: string;
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  // decorateRings(): a value like "96%" turns the icon into a progress ring.
  const auto = ring === undefined ? /^(\d{1,3})%$/.exec(value.trim()) : null;
  if (auto) ring = Math.min(100, Number(auto[1]));
  const t = tone === "saffron" ? "amber" : tone === "sky" ? "blue" : "brand";
  const { bg, fg } = toneColors(colors, t);
  return (
    <View style={[styles.kpi, { backgroundColor: colors.panel, borderColor: colors.line }, shadow]}>
      {ring !== undefined ? (
        <View style={{ marginBottom: 8 }}>
          <Ring value={ring} color={ringColor ?? (tone === "saffron" ? colors.saffron : tone === "sky" ? colors.sky : colors.brand)} label={value} />
        </View>
      ) : (
        <View style={[styles.kpiIcon, { backgroundColor: bg }]}>
          {icon ? (
            <Icon name={icon} size={15} color={fg} strokeWidth={2} />
          ) : LucideIconProp ? (
            <LucideIconProp size={15} color={fg} strokeWidth={2} />
          ) : (
            <View style={[styles.kpiDot, { backgroundColor: fg }]} />
          )}
        </View>
      )}
      {ring === undefined ? (
        <Text style={[styles.kpiValue, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {value}
        </Text>
      ) : null}
      <Text style={[styles.kpiLabel, { color: colors.muted }]} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

/** `.list-item` — row, gap 12, padding 12/0, 1px bottom line (none on the last item). `.list-icon` 40px r14. */
export function ListItem({
  title,
  subtitle,
  right,
  onPress,
  icon,
  tone = "brand",
  last = false,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  icon?: IconName;
  tone?: Tone;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const { bg, fg } = toneColors(colors, tone);
  const body = (
    <View style={[styles.listItem, rtlFlip && { flexDirection: "row-reverse" }, { borderBottomColor: colors.line, borderBottomWidth: last ? 0 : 1 }]}>
      {icon ? (
        <View style={[styles.listIcon, { backgroundColor: bg }]}>
          <Icon name={icon} size={18} color={fg} strokeWidth={1.9} />
        </View>
      ) : null}
      <View style={styles.listBody}>
        <Text style={[styles.listTitle, { color: colors.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        {subtitle ? <Text style={[styles.listSub, { color: colors.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return <Pressable onPress={onPress}>{body}</Pressable>;
}

/** `.status-chip` — 10px/700, padding 5/9, pill. */
export function Chip({
  children,
  tone = "good",
}: {
  children: React.ReactNode;
  tone?: "good" | "amber" | "rose" | "blue";
}) {
  const { colors } = useTheme();
  const map = toneColors(colors, tone);
  return (
    <View style={[styles.chip, { backgroundColor: map.bg }]}>
      <Text style={[styles.chipText, { color: map.fg }]}>{children}</Text>
    </View>
  );
}

/** `.section-head` — h2 (display 18px, -.02em) and a 12px/700 brand action. */
export function SectionHead({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionHead}>
      <Text style={[styles.sectionHeadTitle, { color: colors.ink }]}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ color: colors.brand, fontSize: 12, fontWeight: "700" }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** `.quick` — radius 20, padding 14, icon 20px (stroke 1.8, brand), title 13/700, sub 10px. */
export function QuickTile({
  title,
  subtitle,
  Icon: LucideIconProp,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  Icon?: LucideIcon;
  icon?: IconName;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quick,
        { borderColor: colors.line, backgroundColor: colors.panel },
        shadow,
        pressed && { transform: [{ translateY: -2 }], borderColor: colors.brand },
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={colors.brand} strokeWidth={1.8} style={{ marginBottom: 10 }} /> : null}
      {!icon && LucideIconProp ? <LucideIconProp size={20} color={colors.brand} strokeWidth={1.8} /> : null}
      <Text style={[styles.quickTitle, { color: colors.ink }]}>{title}</Text>
      <Text style={[styles.quickSub, { color: colors.muted }]} numberOfLines={2}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

/**
 * `.btn` — `md`: 38px / radius 12 / 12px. `lg` (= `.btn.full`): 48px / radius 16 / 14px, and a
 * primary `lg` button uses the role hero gradient (`.btn.primary.full`).
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
  size = "lg",
  flat = false,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft" | "onHero" | "ghostHero";
  disabled?: boolean;
  loading?: boolean;
  size?: "md" | "lg";
  /** Use the flat solid colour for primary `lg` (Self Study context). */
  flat?: boolean;
}) {
  const { colors } = useTheme();
  const { role, teacherKind } = useAuth();
  const isPrimary = variant === "primary";
  const isOnHero = variant === "onHero";
  const isGhostHero = variant === "ghostHero";
  const lg = size === "lg";
  const gradient = isPrimary && lg && !flat;
  const labelColor = isPrimary
    ? colors.onSolid
    : isOnHero
      ? colors.onHeroInk
      : isGhostHero
        ? colors.onBrand
        : variant === "soft"
          ? colors.brandDeep
          : colors.ink;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        lg ? styles.btnLg : styles.btnMd,
        { borderColor: colors.line, backgroundColor: colors.panel },
        isPrimary && { backgroundColor: colors.solid, borderColor: colors.solid },
        gradient && { borderWidth: 0 },
        variant === "soft" && { backgroundColor: colors.brandSoft, borderColor: "transparent" },
        isOnHero && { backgroundColor: colors.onHeroBg, borderColor: "transparent" },
        isGhostHero && { backgroundColor: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.28)" },
        (disabled || loading) && { opacity: 0.55 },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      {gradient ? <HeroBackdrop role={role} privateTutor={role === "teacher" && teacherKind === "private"} plain /> : null}
      {loading ? (
        <ActivityIndicator color={labelColor} />
      ) : (
        <Text style={[lg ? styles.btnTextLg : styles.btnTextMd, { color: labelColor }]} numberOfLines={2}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** `.segment` — bg-deep track, radius 14, padding 4; active = panel + shadow (yellow once selected, see design). */
export function Segment<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.bgDeep }]}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[styles.segBtn, on && { backgroundColor: colors.select }]}
          >
            <Text style={{ fontSize: 11, fontWeight: "700", color: on ? colors.onSelect : colors.muted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `.field` — label 11px/700 uppercase .06em; input radius 14, padding 12/13, 13px; focus ring 3px brand-soft. */
export function Field({
  label,
  secureTextEntry,
  style,
  ...props
}: { label: string } & TextInputProps) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.muted, textAlign: isRtl ? "right" : "left" }]}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          isPassword && styles.inputRow,
          isPassword && styles.inputRowLtr,
          isPassword && {
            borderColor: focused ? colors.brand : colors.line,
            backgroundColor: colors.panel,
          },
        ]}
      >
        {focused ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: -3,
              left: -3,
              right: -3,
              bottom: -3,
              borderRadius: 17,
              borderWidth: 3,
              borderColor: colors.brandSoft,
            }}
          />
        ) : null}
        {isPassword && isRtl ? (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            style={styles.eyeBtn}
            accessibilityRole="button"
            accessibilityLabel={visible ? "Hide password" : "Show password"}
            hitSlop={8}
          >
            <Icon name="eye" size={18} color={colors.muted} strokeWidth={1.9} />
          </Pressable>
        ) : null}
        <TextInput
          placeholderTextColor={colors.muted}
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
            isPassword && styles.inputInRow,
            { textAlign: isRtl ? "right" : "left" },
            style,
          ]}
          secureTextEntry={isPassword ? !visible : false}
          {...props}
        />
        {isPassword && !isRtl ? (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            style={styles.eyeBtn}
            accessibilityRole="button"
            accessibilityLabel={visible ? "Hide password" : "Show password"}
            hitSlop={8}
          >
            <Icon name="eye" size={18} color={colors.muted} strokeWidth={1.9} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** `.empty-note` — padding 18, 1.5px dashed line, radius 20, centred muted 12px on panel. */
export function Empty({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.empty, { borderColor: colors.line, backgroundColor: colors.panel }]}>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center" }}>{text}</Text>
    </View>
  );
}

/** `.avatar` — 42px, radius 15, 12px/800; tones brand / blue / violet / dark. */
export function Avatar({
  initials,
  uri,
  tone = "brand",
  size = 42,
}: {
  initials: string;
  uri?: string | null;
  tone?: "brand" | "blue" | "violet" | "dark";
  size?: number;
}) {
  const { colors } = useTheme();
  const bg =
    tone === "blue" ? colors.skySoft : tone === "violet" ? colors.plumSoft : tone === "dark" ? colors.solid : colors.brandSoft;
  const fg =
    tone === "blue" ? colors.sky : tone === "violet" ? colors.plum : tone === "dark" ? colors.onSolid : colors.brandDeep;
  const r = Math.round(size * (15 / 42));
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: r, backgroundColor: bg }} />;
  }
  return (
    <View style={[styles.avatar, { backgroundColor: bg, width: size, height: size, borderRadius: r }]}>
      <Text style={[styles.avatarText, { color: fg, fontSize: Math.max(11, Math.round(size * (12 / 42))) }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 28,
    padding: 20,
    overflow: "hidden",
  },
  heroRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  heroMuted: { color: "rgba(255,255,255,0.78)", fontSize: 12, lineHeight: 18 },
  heroTitle: {
    fontFamily: "BricolageGrotesque_700Bold",
    letterSpacing: 0,
    marginTop: 3,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionHeadTitle: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 18,
    letterSpacing: 0,
  },
  quick: {
    flex: 1,
    minWidth: "46%",
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
  },
  quickTitle: { fontSize: 13, fontWeight: "700" },
  quickSub: { fontSize: 10, lineHeight: 14 },
  kpi: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderRadius: 20,
    padding: 13,
  },
  kpiIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  kpiDot: { width: 8, height: 8, borderRadius: 4 },
  kpiValue: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 22,
    lineHeight: 22,
    letterSpacing: -0.66,
    minWidth: 0,
  },
  kpiLabel: { fontSize: 10, fontWeight: "600", marginTop: 4 },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  listIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15.4, flexShrink: 1 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5, flexShrink: 0 },
  chipText: { fontSize: 10, fontWeight: "700" },
  btnMd: {
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  btnTextMd: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  btnLg: {
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginTop: 6,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  btnTextLg: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  segment: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.66,
  },
  inputWrap: { position: "relative", justifyContent: "center" },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 4,
  },
  inputRowLtr: { flexDirection: "row" },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 13,
  },
  inputInRow: {
    flex: 1,
    borderWidth: 0,
    backgroundColor: "transparent",
  },
  eyeBtn: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },
  empty: {
    padding: 18,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: 20,
    alignItems: "center",
  },
  avatar: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 12, fontWeight: "800" },
});
