/**
 * Student-context building blocks of the zip (Self Study + Private Tutor Student), copied from
 * madrasti.css. Both contexts run with the default student style `clean`
 * (`.app-shell[data-student-style="clean"]`): cards radius 16 without shadow, flat hero
 * (`--m-hero: var(--m-brand-deep)`, dark: `--m-solid`), h1/h2/eyebrow letter-spacing 0.
 * `study="self"` adds the `[data-study="self"]` rules (48px buttons, `.card.pad` 16px).
 */
import React, { useEffect, useRef } from "react";
import {
  Animated,
  I18nManager,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SvgXml } from "react-native-svg";

import { HeroBackdrop } from "../../../components/HeroBackdrop";
import { ICON_DATA } from "../../../components/icons/iconData";
import { Icon, type IconName } from "../../../components/icons/Icon";
import { toneColors, useShadow, type Tone } from "../../../components/ui";
import type { DesignTokens } from "../../../theme/designTokens";
import { useI18n, useRtlFlip } from "../../../i18n";
import { uiAlignSelf, uiTextAlign } from "../../../i18n/arabicLayout";
import { useTheme } from "../../../theme/ThemeContext";

export type Study = "self" | "tutor";

/** `{name}` placeholders → values (labels keep the zip's English text as default). */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
}

/** `.eyebrow` — 11px / 800 / uppercase, letter-spacing 0 in the student style. */
export function SEyebrow({ children, color, style }: { children: React.ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return <Text style={[s.eyebrow, { color: color ?? colors.brand }, uiTextAlign(isRtl), uiAlignSelf(isRtl), style]}>{children}</Text>;
}

/** `h1` — display 28px, line-height 1.05, margin-top 4 (letter-spacing 0 in the student style). */
export function SH1({ children, size = 28, lineHeight, style }: { children: React.ReactNode; size?: number; lineHeight?: number; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <Text style={[s.h1, { color: colors.ink, fontSize: size, lineHeight: lineHeight ?? size * 1.05, width: "100%" }, uiTextAlign(isRtl), uiAlignSelf(isRtl), style]}>{children}</Text>
  );
}

/** `h2` — display 18px (letter-spacing 0 in the student style). */
export function SH2({ children, color, style }: { children: React.ReactNode; color?: string; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return <Text style={[s.h2, { color: color ?? colors.ink, width: "100%" }, uiTextAlign(isRtl), style]}>{children}</Text>;
}

/** `.muted` — 12px / line-height 1.5. */
export function SMuted({ children, style, demo }: { children: React.ReactNode; style?: StyleProp<TextStyle>; demo?: boolean }) {
  const { colors } = useTheme();
  return <Text style={[s.muted, { color: colors.muted }, demo && s.demo, style]}>{children}</Text>;
}

/**
 * `.btn` in the student contexts.
 * self:  min-height 48, padding 10/14, radius 12, 12px/700, line-height 1.4, inline-flex gap 8, svg 18.
 * tutor: height 38, padding 0 14, radius 12, 12px/700.
 * `primary` + `full` = `.btn.primary.full`: radius 16, 14px, margin-top 6 (self: solid; tutor: hero).
 */
export function SBtn({
  label,
  onPress,
  variant = "default",
  full = false,
  icon,
  selected = false,
  disabled = false,
  study = "self",
  style,
  textStyle,
  children,
  accessibilityLabel,
}: {
  label?: string;
  onPress?: () => void;
  variant?: "default" | "primary" | "soft";
  full?: boolean;
  icon?: IconName;
  selected?: boolean;
  disabled?: boolean;
  study?: Study;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  children?: React.ReactNode;
  accessibilityLabel?: string;
}) {
  const { colors, resolved } = useTheme();
  const self = study === "self";
  const primary = variant === "primary";
  const bigPrimary = primary && full;
  const heroFlat = resolved === "dark" ? colors.solid : colors.brandDeep;
  let bg = colors.panel;
  let border = colors.line;
  let fg = colors.ink;
  if (primary) {
    bg = colors.solid;
    border = colors.solid;
    fg = colors.onSolid;
    if (bigPrimary && !self) {
      bg = heroFlat;
      border = "transparent";
    }
  } else if (variant === "soft") {
    bg = colors.brandSoft;
    border = "transparent";
    fg = colors.brandDeep;
  }
  if (selected) {
    bg = colors.select;
    border = colors.select;
    fg = colors.onSelect;
  }
  const fontSize = bigPrimary ? 14 : 12;
  const boxStyle = (pressed: boolean): StyleProp<ViewStyle> => [
    self ? s.btnSelf : s.btnTutor,
    { backgroundColor: bg, borderColor: border },
    bigPrimary && { borderRadius: 16, marginTop: 6 },
    bigPrimary && !self && { height: 48, borderWidth: 0 },
    full && { alignSelf: "stretch" },
    disabled && self && { opacity: 0.5 },
    pressed && { transform: [{ scale: 0.96 }] },
    style,
  ];
  const content = (
    <>
      {icon ? <Icon name={icon} size={self ? 18 : 16} color={fg} strokeWidth={self ? 1.9 : 1.8} flip={I18nManager.isRTL && (icon === "prev" || icon === "next")} /> : null}
      {label ? (
        <Text style={[{ fontSize, fontWeight: "700", color: fg, textAlign: "center" }, self && { lineHeight: fontSize * 1.4 }, textStyle]}>
          {label}
        </Text>
      ) : null}
      {children}
    </>
  );
  // `<span class="btn">` inside a pressable card: looks like a button, the card handles the press.
  if (!onPress && !disabled) return <View style={boxStyle(false)}>{content}</View>;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => boxStyle(pressed)}
    >
      {content}
    </Pressable>
  );
}

/** `.greeting` + selfHead(): eyebrow, h1 and an optional Back `.btn`. */
export function SHead({
  eyebrow,
  title,
  onBack,
  backLabel = "Back",
  study = "self",
}: {
  eyebrow: string;
  title: string;
  onBack?: () => void;
  backLabel?: string;
  study?: Study;
}) {
  return (
    <View style={s.greeting}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SEyebrow>{eyebrow}</SEyebrow>
        <SH1>{title}</SH1>
      </View>
      {onBack ? <SBtn label={backLabel} onPress={onBack} study={study} /> : null}
    </View>
  );
}

/** `.self-greet` — avatar 48/r16 + eyebrow + h1 24px (line-height 1.15), margin 4/0/20. */
export function SGreet({ avatar, tone, eyebrow, title }: { avatar: string; tone: "violet" | "blue"; eyebrow: string; title: string }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  return (
    <View style={s.selfGreet}>
      <View style={[s.selfAvatar, { backgroundColor: t.bg }]}>
        <Text style={{ fontSize: 12, fontWeight: "800", color: t.fg }}>{avatar}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SEyebrow>{eyebrow}</SEyebrow>
        <SH1 size={24} lineHeight={27.6}>
          {title}
        </SH1>
      </View>
    </View>
  );
}

/**
 * `.card` in the clean student style (radius 16, no shadow). `pad` = `.card.pad`:
 * 16px in Self Study, 6/16 in the tutor context.
 */
export function SCard({
  children,
  study = "self",
  pad = true,
  style,
}: {
  children: React.ReactNode;
  study?: Study;
  pad?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        s.card,
        { backgroundColor: colors.panel, borderColor: colors.line },
        pad && (study === "self" ? { padding: 16 } : { paddingVertical: 6, paddingHorizontal: 16 }),
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** `.section-head` with a student-style h2 (letter-spacing 0) and any right-hand node. */
export function SSectionHead({ title, right, style }: { title: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.sectionHead, style]}>
      <SH2>{title}</SH2>
      {right}
    </View>
  );
}

/** `.hero` with the clean student backdrop (flat brand-deep, dots + ring kept). */
export function SHero({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, resolved } = useTheme();
  return (
    <View style={[s.hero, style]}>
      <HeroBackdrop role="student" flat={resolved === "dark" ? colors.solid : colors.brandDeep} />
      {children}
    </View>
  );
}

/** `.self-ring` — 70px (big 94px) conic ring, 6px track, panel centre, value + small label. */
export function SRing({ pct, label, big = false }: { pct: number; label?: string; big?: boolean }) {
  const { colors } = useTheme();
  const size = big ? 94 : 70;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${colors.brandSoft}" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${colors.brand}" stroke-width="${stroke}" stroke-dasharray="${(c * p) / 100} ${c}"/></svg>`;
  return (
    <View style={{ width: size, height: size, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
      <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: "-90deg" }] }]}>
        <SvgXml xml={xml} width={size} height={size} />
      </View>
      <View
        style={{
          width: size - stroke * 2,
          height: size - stroke * 2,
          borderRadius: size,
          backgroundColor: colors.panel,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: big ? 24 : 18, color: colors.ink }}>{p}%</Text>
        {label ? <Text style={{ fontSize: 9, color: colors.muted }}>{label}</Text> : null}
      </View>
    </View>
  );
}

/** `.self-streak` — flame 18px + "<b>4-day</b> streak" (the b is 13px via `.list-body b`). */
export function SStreak({ days, streak }: { days: string; streak: string }) {
  const { colors } = useTheme();
  return (
    <View style={s.streak}>
      <Icon name="flame" size={18} color={colors.saffronInk} strokeWidth={1.9} />
      <View style={{ flexDirection: "row", alignItems: "baseline" }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.saffronInk }}>{days}</Text>
        <Text style={{ fontSize: 11, color: colors.saffronInk }}> {streak}</Text>
      </View>
    </View>
  );
}

/** selfArt() drawings (64×64) — classes turned into fills/strokes from `.self-art svg .gold/.blue/.rose`. */
const DRAWINGS = {
  family:
    '<circle class="blue" cx="20" cy="22" r="8"/><circle class="rose" cx="45" cy="22" r="8"/><path class="blue" d="M8 51V43a12 12 0 0 1 24 0v8z"/><path class="rose" d="M33 51V43a12 12 0 0 1 24 0v8z"/><circle class="gold" cx="32" cy="39" r="6"/><path class="gold" d="M23 58v-8a9 9 0 0 1 18 0v8z"/>',
  school:
    '<path class="blue" d="M12 16h40v40H12z"/><path d="M32 16v40M18 25h8M38 25h8M18 35h8M38 35h8"/><path class="gold" d="m48 6 6 3-16 36-7-3z"/>',
  wave: '<path class="blue" d="M6 12h52v36H6z"/><text x="32" y="36" text-anchor="middle">أ ب</text><path class="gold" d="M19 48h26v7H19z"/>',
  chat: '<path class="blue" d="M7 10h44v31H25L13 52V41H7z"/><text x="30" y="32" text-anchor="middle">مَن؟</text><circle class="gold" cx="50" cy="48" r="10"/>',
  star: '<path class="gold" d="m32 5 8 17 19 3-14 13 3 19-16-9-17 9 3-19L5 25l19-3z"/>',
  target: '<circle class="blue" cx="32" cy="32" r="25"/><circle class="gold" cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="6"/>',
} as const;
export type ArtKind = keyof typeof DRAWINGS;

function paintArt(markup: string, c: DesignTokens) {
  return markup
    .replace(/class="gold"/g, `fill="${c.saffron}" stroke="${c.saffronInk}"`)
    .replace(/class="blue"/g, `fill="${c.skySoft}" stroke="${c.sky}"`)
    .replace(/class="rose"/g, `fill="${c.roseSoft}" stroke="${c.rose}"`)
    .replace(
      /<text /g,
      `<text fill="${c.brandDeep}" stroke="none" font-family="IBMPlexSansArabic_700Bold" font-size="24" font-weight="700" `,
    );
}

/**
 * `.self-art` — 60px (big 84px) box. Either a selfArt() drawing or an icon from `I`, both drawn
 * with `stroke: brand-deep; stroke-width 1.9; round caps` and the clean-style `fill: panel`.
 */
export function SelfArt({ kind, icon, big = false, size }: { kind?: ArtKind; icon?: IconName; big?: boolean; size?: number }) {
  const { colors } = useTheme();
  const px = size ?? (big ? 84 : 60);
  const inner = icon ? ICON_DATA[icon] : paintArt(DRAWINGS[kind ?? "school"], colors);
  const vb = icon ? 24 : 64;
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="${px}" height="${px}" fill="${colors.panel}" stroke="${colors.brandDeep}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  return (
    <View style={{ width: px, height: px, flexShrink: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={xml} width={px} height={px} />
    </View>
  );
}

/** `.self-badge` — saffron-soft tile, icon 28px saffron-ink, 10px name (+ small Earned/Locked). */
export function SBadge({ icon, name, earned, sub }: { icon: IconName; name: string; earned: boolean; sub?: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        s.badge,
        earned
          ? { backgroundColor: colors.saffronSoft }
          : { backgroundColor: colors.panel, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line, opacity: 0.6 },
      ]}
    >
      <Icon name={icon} size={28} color={colors.saffronInk} strokeWidth={1.9} />
      <Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "700", color: colors.ink, textAlign: "center" }}>{name}</Text>
      {sub ? <Text style={{ fontSize: 10, color: colors.muted, textAlign: "center" }}>{sub}</Text> : null}
    </View>
  );
}

/** `.self-badges` — 3-column grid, gap 8. */
export function SBadgeGrid({ children }: { children: React.ReactNode[] }) {
  const rows: React.ReactNode[][] = [];
  children.forEach((c, i) => {
    if (i % 3 === 0) rows.push([]);
    rows[rows.length - 1]!.push(c);
  });
  return (
    <View style={{ gap: 8 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8 }}>
          {r.map((c, j) => (
            <View key={j} style={{ flex: 1, minWidth: 0 }}>
              {c}
            </View>
          ))}
          {r.length < 3 ? Array.from({ length: 3 - r.length }, (_, k) => <View key={`f${k}`} style={{ flex: 1 }} />) : null}
        </View>
      ))}
    </View>
  );
}

/** `.menu-link` — list-icon + title/sub + "›", min-height 72, padding 14/0, bottom line. */
export function MenuLink({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle: string; onPress: () => void }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [s.menuLink, rtlFlip && { flexDirection: "row-reverse" }, { borderBottomColor: colors.line }, pressed && { backgroundColor: colors.brandSoft }]}
    >
      <View style={[s.listIcon, { backgroundColor: colors.brandSoft }]}>
        <Icon name={icon} size={18} color={colors.brand} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[{ fontSize: 13, fontWeight: "700", color: colors.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        <Text style={[{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text>
      </View>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[{ fontSize: 16, color: colors.ink }, isRtl && { transform: [{ scaleX: -1 }] }]}
      >
        ›
      </Text>
    </Pressable>
  );
}

/** `.list-item` rendered by cardList() / the zip's own list rows (shared ListItem has no custom left node). */
export function SListRow({
  icon,
  tone = "brand",
  title,
  subtitle,
  right,
  last = false,
  onPress,
}: {
  icon: IconName;
  tone?: Tone;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  last?: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone);
  const body = (
    <View style={[s.listItem, { borderBottomColor: colors.line, borderBottomWidth: last ? 0 : 1 }]}>
      <View style={[s.listIcon, { backgroundColor: t.bg }]}>
        <Icon name={icon} size={18} color={t.fg} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{title}</Text>
        {subtitle ? <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** `.progress` in Self Study — 8px bg-deep track, flat brand fill. */
export function SProgress({ pct, style }: { pct: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={[{ height: 8, borderRadius: 999, overflow: "hidden", backgroundColor: colors.bgDeep }, style]}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", borderRadius: 999, backgroundColor: colors.brand }} />
    </View>
  );
}

/** `.kpi` (no icon) — padding 13, radius 20, shadow-sm; b display 22, span 10px/600. */
export function SKpi({ value, label }: { value: string; label: string }) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <View style={[s.kpi, { backgroundColor: colors.panel, borderColor: colors.line }, shadow]}>
      <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 22, lineHeight: 22, letterSpacing: -0.66, color: colors.ink }}>{value}</Text>
      <Text style={{ fontSize: 10, marginTop: 4, fontWeight: "600", color: colors.muted }}>{label}</Text>
    </View>
  );
}

/** `.self-player-top` — close icon-btn, flexible progress, "n/total". */
export function SPlayerTop({ pct, count, onClose, closeLabel }: { pct: number; count: string; onClose: () => void; closeLabel: string }) {
  const { colors } = useTheme();
  return (
    <View style={s.playerTop}>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
        style={({ pressed }) => [s.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }, pressed && { transform: [{ scale: 0.94 }] }]}
      >
        <Icon name="close" size={18} color={colors.ink} strokeWidth={1.9} />
      </Pressable>
      <SProgress pct={pct} style={{ flex: 1 }} />
      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted }}>{count}</Text>
    </View>
  );
}

/** `.self-loading .card` skeleton — 128px brand-soft block pulsing to opacity .35 (1.2s alternate). */
export function SSkeleton() {
  const { colors } = useTheme();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.35, duration: 1200, useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 1200, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[s.card, { height: 128, backgroundColor: colors.brandSoft, borderColor: colors.line, opacity: v }]} />;
}

const s = StyleSheet.create({
  eyebrow: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0 },
  h1: { fontFamily: "BricolageGrotesque_700Bold", letterSpacing: 0, marginTop: 4 },
  h2: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, letterSpacing: 0 },
  muted: { fontSize: 12, lineHeight: 18 },
  demo: { fontSize: 10, lineHeight: 15 },
  greeting: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 4, marginBottom: 16, gap: 10 },
  selfGreet: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4, marginBottom: 20 },
  selfAvatar: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  card: { borderWidth: 1, borderRadius: 16 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  hero: {
    borderRadius: 28,
    padding: 20,
    overflow: "hidden",
    shadowColor: "#004655",
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 18 },
    elevation: 10,
  },
  btnSelf: {
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnTutor: {
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  streak: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  badge: { alignItems: "center", paddingVertical: 12, paddingHorizontal: 6, borderRadius: 20, gap: 8, flex: 1 },
  menuLink: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 14, borderBottomWidth: 1 },
  listItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  listIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  kpi: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 20, padding: 13 },
  playerTop: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 10, marginBottom: 22 },
  iconBtn: { width: 40, height: 40, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
