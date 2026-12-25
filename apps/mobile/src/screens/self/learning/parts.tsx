/**
 * Self Study building blocks — exact ports of the zip's self-study classes (`madrasti.css`,
 * `.app-shell[data-study="self"]` + `[data-student-style="clean"]`, the default student style).
 * The shared kit (`ui.tsx`) uses the adult values (letter-spacing, 38px buttons, card radius 24 +
 * shadow), so the self-study variants live here.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  I18nManager,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient as SvgLinear, Mask, Pattern, Rect, Stop, SvgXml } from "react-native-svg";

import { Icon, type IconName } from "../../../components/icons/Icon";
import { ICON_DATA } from "../../../components/icons/iconData";
import { toneColors, useShadow } from "../../../components/ui";
import { arabicAlign, rtlRow, uiAlignSelf, uiTextAlign } from "../../../i18n/arabicLayout";
import { useI18n } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import type { DesignTokens } from "../../../theme/designTokens";
import type { SelfArtKind, SelfTone, SelfVerseMarks } from "./types";

/** Arabic lesson and surah text always starts on the right, in every UI language. */
export function pageDir(): TextStyle {
  return arabicAlign();
}

/** `--m-font-arabic` (IBM Plex Sans Arabic). */
export const AR_FONT = "IBMPlexSansArabic_400Regular";
export const AR_FONT_BOLD = "IBMPlexSansArabic_700Bold";
const DISPLAY = "BricolageGrotesque_700Bold";

/** `.list-icon.<tone>` / `.self-cat.<tone>` colours. */
export function selfTone(colors: DesignTokens, tone: SelfTone) {
  return toneColors(colors, tone === "" ? "brand" : tone);
}

/** `--m-hero` of the clean student style: brand-deep (light) / solid (dark). */
export function useSelfHeroColor() {
  const { colors, resolved } = useTheme();
  return resolved === "dark" ? colors.solid : colors.brandDeep;
}

/** `--m-shadow-sm` — exact CSS (with the -8px spread) on web, the shared approximation on native. */
export function useSelfShadowSm(): ViewStyle {
  const { resolved } = useTheme();
  const native = useShadow("sm");
  if (Platform.OS !== "web") return native;
  const boxShadow =
    resolved === "dark"
      ? "0 1px 2px rgba(0,0,0,.3), 0 6px 18px -8px rgba(0,0,0,.45)"
      : "0 1px 2px rgba(18,51,58,.06), 0 6px 18px -8px rgba(18,51,58,.14)";
  return { boxShadow } as ViewStyle;
}

/** `.section` — margin-top 22. */
export function SSection({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ marginTop: 22 }, style]}>{children}</View>;
}

/** `.eyebrow` (self: letter-spacing 0). In a `.hero` it takes `--m-accent` (saffron). */
export function SEyebrow({ children, onHero = false, style }: { children: React.ReactNode; onHero?: boolean; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <Text style={[{ fontSize: 11, fontWeight: "800", textTransform: "uppercase", color: onHero ? colors.saffron : colors.brand }, uiTextAlign(isRtl), uiAlignSelf(isRtl), style]}>
      {children}
    </Text>
  );
}

/** `h1` (self: letter-spacing 0) — display 28px / 1.05, margin-top 4. */
export function SH1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return <Text style={[{ fontFamily: DISPLAY, fontSize: 28, lineHeight: 29.4, marginTop: 4, color: colors.ink, width: "100%" }, uiTextAlign(isRtl), style]}>{children}</Text>;
}

/** `h2` (self: letter-spacing 0) — display 18px. */
export function SH2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return <Text style={[{ fontFamily: DISPLAY, fontSize: 18, lineHeight: 21.6, color: colors.ink }, uiTextAlign(isRtl), style]}>{children}</Text>;
}

/** `.muted` — 12px / 1.5. */
export function SMuted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const { colors } = useTheme();
  return <Text style={[{ color: colors.muted, fontSize: 12, lineHeight: 18 }, style]}>{children}</Text>;
}

/** `selfHead(eyebrow, title, back)` — `.greeting` row with an optional Back button. */
export function SelfHead({
  eyebrow,
  title,
  backLabel,
  onBack,
}: {
  eyebrow: string;
  title: string;
  backLabel?: string;
  onBack?: () => void;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 4, marginBottom: 16 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SEyebrow>{eyebrow}</SEyebrow>
        <SH1>{title}</SH1>
      </View>
      {onBack ? <SBtn label={backLabel || "Back"} onPress={onBack} /> : null}
    </View>
  );
}

/** `.section-head` (self) — h2 + a 12px/700 brand action or any right node (status chip). */
export function SSectionHead({
  title,
  actionLabel,
  onAction,
  right,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  right?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  return (
    <View style={{ flexDirection: isRtl ? "row-reverse" : "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
      <SH2 style={{ flexShrink: 1, textAlign: isRtl ? "right" : "left" }}>{title}</SH2>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={{ color: colors.brand, fontSize: 12, fontWeight: "700" }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
      {right}
    </View>
  );
}

/** `.card` under the clean student style: radius 16, no shadow. `pad` = `.card.pad` (self: 16). */
export function SCard({
  children,
  style,
  pad = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  pad?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: 16 }, pad && { padding: 16 }, style]}>
      {children}
    </View>
  );
}

/** `.self-empty` card — centred column, padding 28/20, gap 14. */
export function SEmptyCard({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <SCard pad={false} style={[{ paddingVertical: 28, paddingHorizontal: 20, alignItems: "center", gap: 14 }, style]}>
      {children}
    </SCard>
  );
}

let backdropSeq = 0;

/**
 * `.hero` backdrop for the clean student style: flat `--m-hero`, `:before` 14px dots (white 14%)
 * masked by `linear-gradient(120deg, transparent 40%, black)`, `:after` 180px ring (28px, white 7%)
 * at right -70 / bottom -90. Own SVG ids so several heroes can share a page on web.
 */
function FlatHeroBackdrop({ color }: { color: string }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = useRef(`shb${++backdropSeq}`).current;
  const rtl = I18nManager.isRTL;
  const { w, h } = size;
  const a = (120 * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== w || height !== h) setSize({ w: width, h: height });
      }}
    >
      {w > 0 ? (
        <Svg width={w} height={h}>
          <Defs>
            <SvgLinear
              id={`${id}m`}
              gradientUnits="userSpaceOnUse"
              x1={w / 2 - (dx * len) / 2}
              y1={h / 2 - (dy * len) / 2}
              x2={w / 2 + (dx * len) / 2}
              y2={h / 2 + (dy * len) / 2}
            >
              <Stop offset="0.4" stopColor="#000" />
              <Stop offset="1" stopColor="#fff" />
            </SvgLinear>
            <Mask id={`${id}k`} x="0" y="0" width={w} height={h}>
              <Rect x="0" y="0" width={w} height={h} fill={`url(#${id}m)`} />
            </Mask>
            <Pattern id={`${id}d`} width="14" height="14" patternUnits="userSpaceOnUse">
              <Circle cx="7" cy="7" r="1.2" fill="#fff" fillOpacity={0.14} />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width={w} height={h} fill={`url(#${id}d)`} mask={`url(#${id}k)`} />
          {/* `.hero:after` is content-box: 180px + 28px border = 236px outer, right -70 / bottom -90. */}
          <Circle cx={rtl ? 48 : w - 48} cy={h - 28} r={104} stroke="#fff" strokeOpacity={0.07} strokeWidth={28} fill="none" />
        </Svg>
      ) : null}
    </View>
  );
}

/** `.hero` with the clean student `--m-hero` (flat), dotted overlay and ring. */
export function SelfHero({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const flat = useSelfHeroColor();
  const { colors } = useTheme();
  const box: StyleProp<ViewStyle> = [
    { borderRadius: 28, padding: 20, overflow: "hidden" },
    Platform.OS === "web"
      ? ({ boxShadow: `0 18px 40px -16px ${colors.brandDeep}99` } as ViewStyle)
      : { shadowColor: colors.brandDeep, shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 18 }, elevation: 10 },
    style,
  ];
  const inner = (
    <>
      <FlatHeroBackdrop color={flat} />
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [box, pressed && { transform: [{ scale: 0.99 }] }]}>
        {inner}
      </Pressable>
    );
  }
  return <View style={box}>{inner}</View>;
}

/** `.progress` (self) — 8px pill, bg-deep track, brand fill; on a hero: white 18% / saffron. */
export function SProgress({ value, onHero = false, style }: { value: number; onHero?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View
      style={[
        { height: 8, borderRadius: 999, overflow: "hidden", backgroundColor: onHero ? "rgba(255,255,255,0.18)" : colors.bgDeep },
        style,
      ]}
    >
      <View style={{ width: `${pct}%`, height: "100%", borderRadius: 999, backgroundColor: onHero ? colors.saffron : colors.brand }} />
    </View>
  );
}

type BtnVariant = "default" | "primary" | "soft" | "onHero" | "selected" | "danger";

/**
 * `.btn` inside Self Study: min-height 48, padding 10/14, radius 12, 12px/700, line-height 1.4,
 * gap 8, icons 18px. `full` + `primary` = `.btn.primary.full` (radius 16, 14px, margin-top 6, solid).
 */
export function SBtn({
  label,
  icon,
  iconAfter,
  variant = "default",
  full = false,
  disabled = false,
  onPress,
  style,
  children,
}: {
  label?: string;
  icon?: IconName;
  iconAfter?: IconName;
  variant?: BtnVariant;
  full?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const primaryFull = variant === "primary" && full;
  const fg =
    variant === "primary"
      ? colors.onSolid
      : variant === "soft"
        ? colors.brandDeep
        : variant === "onHero"
          ? colors.onHeroInk
          : variant === "selected"
            ? colors.onSelect
            : variant === "danger"
              ? colors.rose
              : colors.ink;
  const bg =
    variant === "primary"
      ? colors.solid
      : variant === "soft"
        ? colors.brandSoft
        : variant === "onHero"
          ? colors.onHeroBg
          : variant === "selected"
            ? colors.select
            : colors.panel;
  const border =
    variant === "primary"
      ? colors.solid
      : variant === "soft" || variant === "onHero"
        ? "transparent"
        : variant === "selected"
          ? colors.select
          : variant === "danger"
            ? `${colors.rose}66`
            : colors.line;
  const flipIcon = I18nManager.isRTL && (icon === "prev" || icon === "next" || iconAfter === "prev" || iconAfter === "next");
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          borderRadius: primaryFull ? 16 : 12,
          borderWidth: variant === "onHero" ? 0 : 1,
          borderColor: border,
          backgroundColor: bg,
          paddingVertical: 10,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        },
        primaryFull && { marginTop: 6 },
        full && { alignSelf: "stretch" },
        disabled && { opacity: 0.5 },
        pressed && !disabled && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={fg} strokeWidth={1.9} flip={flipIcon} /> : null}
      {label ? (
        <Text
          style={{
            color: fg,
            fontSize: primaryFull ? 14 : 12,
            lineHeight: primaryFull ? 19.6 : 16.8,
            fontWeight: "700",
            textAlign: "center",
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
      ) : null}
      {children}
      {iconAfter ? <Icon name={iconAfter} size={18} color={fg} strokeWidth={1.9} flip={flipIcon} /> : null}
    </Pressable>
  );
}

/** `.icon-btn` — 40px, radius 14, 1px line, panel, 18px icon. */
export function IconBtn({
  icon,
  onPress,
  label,
  flip = false,
}: {
  icon: IconName;
  onPress?: () => void;
  label: string;
  flip?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          width: 40,
          height: 40,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.panel,
          alignItems: "center",
          justifyContent: "center",
        },
        pressed && { transform: [{ scale: 0.94 }] },
      ]}
    >
      <Icon name={icon} size={18} color={colors.ink} strokeWidth={1.9} flip={flip} />
    </Pressable>
  );
}

/** `.self-player-top` — close button, progress, optional "n/total" and bookmark. */
export function PlayerTop({
  pct,
  count,
  onClose,
  closeLabel,
  onBookmark,
  bookmarkLabel,
}: {
  pct: number;
  count?: string;
  onClose: () => void;
  closeLabel: string;
  onBookmark?: () => void;
  bookmarkLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 10, marginBottom: 22 }}>
      <IconBtn icon="close" label={closeLabel} onPress={onClose} />
      <SProgress value={pct} style={{ flex: 1 }} />
      {count ? <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted }}>{count}</Text> : null}
      {onBookmark ? <IconBtn icon="bookmark" label={bookmarkLabel || "Bookmark"} onPress={onBookmark} /> : null}
    </View>
  );
}

/** `.self-player-nav` — two equal buttons, gap 10, margin-top 22. */
export function PlayerNav({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: "row", justifyContent: "space-between", gap: 10, marginTop: 22 }, style]}>{children}</View>;
}

/** `.status-chip` variant used by `.self-node` (9px, padding 5/7). */
export function NodeChip({ children, tone }: { children: React.ReactNode; tone: "good" | "blue" | "amber" | "rose" }) {
  const { colors } = useTheme();
  const t = toneColors(colors, tone === "blue" ? "blue" : tone === "amber" ? "amber" : tone === "rose" ? "rose" : "good");
  return (
    <View style={{ backgroundColor: t.bg, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 7 }}>
      <Text style={{ fontSize: 9, fontWeight: "700", color: t.fg }}>{children}</Text>
    </View>
  );
}

/** `.list-icon` (40px, radius 14) with a tone. */
export function ListIcon({ icon, tone = "" }: { icon: IconName; tone?: SelfTone }) {
  const { colors } = useTheme();
  const t = selfTone(colors, tone);
  return (
    <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
      <Icon name={icon} size={18} color={t.fg} strokeWidth={1.9} />
    </View>
  );
}

/** `.list-body` — b 13/700 + small 11px muted. */
export function ListBody({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const align = isRtl ? ("right" as const) : ("left" as const);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.ink, textAlign: align }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted, textAlign: align }}>{sub}</Text> : null}
      {children}
    </View>
  );
}

/**
 * `.list-item` — row, gap 12, padding 12/0. `divider` draws the 1px bottom line; `.self-link`
 * rows have none (`border:0`).
 */
export function SListItem({
  icon,
  tone = "",
  lead,
  title,
  sub,
  right,
  divider = false,
  onPress,
  children,
}: {
  icon?: IconName;
  tone?: SelfTone;
  lead?: React.ReactNode;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  divider?: boolean;
  onPress?: () => void;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const row = (
    <View
      style={{
        flexDirection: isRtl ? "row-reverse" : "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 12,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: colors.line,
      }}
    >
      {lead ?? (icon ? <ListIcon icon={icon} tone={tone} /> : null)}
      <ListBody title={title} sub={sub}>
        {children}
      </ListBody>
      {right}
    </View>
  );
  if (!onPress) return row;
  return <Pressable onPress={onPress}>{row}</Pressable>;
}

/** `.ayah-no` — 26px circle, 1.5px saffron-ink border, 12px. */
export function AyahNo({ n }: { n: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        borderWidth: 1.5,
        borderColor: colors.saffronInk,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: 12, color: colors.saffronInk }}>{n}</Text>
    </View>
  );
}

/** `selfMarkChips(m)` — Practised / Self-reported / Parent-confirmed marks. */
export function MarkChips({
  marks,
  labels,
}: {
  marks: SelfVerseMarks;
  labels: { practised: string; self: string; parent: string };
}) {
  const { colors } = useTheme();
  const item = (on: boolean, parent: boolean, icon: IconName, text: string) => {
    const c = on ? (parent ? colors.sky : colors.brand) : colors.muted;
    return (
      <View key={text} style={{ flexDirection: "row", alignItems: "center", gap: 4, opacity: on ? 1 : 0.6 }}>
        <Icon name={icon} size={12} color={c} strokeWidth={1.9} />
        <Text style={{ fontSize: 9, color: c }}>{text}</Text>
      </View>
    );
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 6 }}>
      {item(marks.practised, false, "headphones", labels.practised)}
      {item(marks.self, false, "check", labels.self)}
      {item(marks.parent, true, "shield", labels.parent)}
    </View>
  );
}

/** `.self-ring` — conic brand ring (padding 6) on brand-soft, panel centre; `big` = 94px. */
export function SelfRing({ pct, label, big = false }: { pct: number; label?: string; big?: boolean }) {
  const { colors } = useTheme();
  const size = big ? 94 : 70;
  const stroke = 6;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <View style={{ width: size, height: size, padding: 6 }}>
      <Svg width={size} height={size} style={[StyleSheet.absoluteFill, { transform: [{ rotate: "-90deg" }] }]}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.brandSoft} strokeWidth={stroke} fill="none" />
        {p > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={colors.brand}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${(c * p) / 100} ${c}`}
          />
        ) : null}
      </Svg>
      <View style={{ flex: 1, borderRadius: 999, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontFamily: DISPLAY, fontSize: big ? 24 : 18, color: colors.ink }}>{p}%</Text>
        {label ? <Text style={{ fontSize: 9, color: colors.muted }}>{label}</Text> : null}
      </View>
    </View>
  );
}

function artXml(kind: SelfArtKind, c: DesignTokens, fill: string) {
  const base = `stroke="${c.brandDeep}" fill="${fill}"`;
  const blue = `stroke="${c.sky}" fill="${c.skySoft}"`;
  const rose = `stroke="${c.rose}" fill="${c.roseSoft}"`;
  const gold = `stroke="${c.saffronInk}" fill="${c.saffron}"`;
  const text = (x: number, y: number, s: string) =>
    `<text x="${x}" y="${y}" text-anchor="middle" fill="${c.brandDeep}" stroke="none" font-family="${AR_FONT_BOLD}" font-size="24" font-weight="700">${s}</text>`;
  const d: Record<SelfArtKind, string> = {
    family: `<circle ${blue} cx="20" cy="22" r="8"/><circle ${rose} cx="45" cy="22" r="8"/><path ${blue} d="M8 51V43a12 12 0 0 1 24 0v8z"/><path ${rose} d="M33 51V43a12 12 0 0 1 24 0v8z"/><circle ${gold} cx="32" cy="39" r="6"/><path ${gold} d="M23 58v-8a9 9 0 0 1 18 0v8z"/>`,
    school: `<path ${blue} d="M12 16h40v40H12z"/><path ${base} d="M32 16v40M18 25h8M38 25h8M18 35h8M38 35h8"/><path ${gold} d="m48 6 6 3-16 36-7-3z"/>`,
    wave: `<path ${blue} d="M6 12h52v36H6z"/>${text(32, 36, "أ ب")}<path ${gold} d="M19 48h26v7H19z"/>`,
    chat: `<path ${blue} d="M7 10h44v31H25L13 52V41H7z"/>${text(30, 32, "مَن؟")}<circle ${gold} cx="50" cy="48" r="10"/>`,
    star: `<path ${gold} d="m32 5 8 17 19 3-14 13 3 19-16-9-17 9 3-19L5 25l19-3z"/>`,
    target: `<circle ${blue} cx="32" cy="32" r="25"/><circle ${gold} cx="32" cy="32" r="16"/><circle ${base} cx="32" cy="32" r="6"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d[kind] ?? d.school}</svg>`;
}

/**
 * `.self-art` — 60px drawing (`selfArt(kind)`) or a design icon drawn the same way
 * (stroke brand-deep, fill = panel in the clean style). `size` 48 (path node), 84 (`.big`), 110 (lesson).
 */
export function SelfArt({ kind, icon, size = 60 }: { kind?: SelfArtKind; icon?: IconName; size?: number }) {
  const { colors } = useTheme();
  const xml = icon
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${colors.panel}" stroke="${colors.brandDeep}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON_DATA[icon]}</svg>`
    : artXml(kind ?? "school", colors, colors.panel);
  return (
    <View style={{ width: size, height: size, flexShrink: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

/** `.self-choice` — 64px Arabic answer button; `right` / `wrong` states. */
export function SelfChoice({
  text,
  state,
  onPress,
  disabled,
}: {
  text: string;
  state?: "right" | "wrong";
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        minHeight: 64,
        borderWidth: 1,
        borderColor: state === "right" ? colors.good : state === "wrong" ? colors.rose : colors.line,
        backgroundColor: state === "right" ? colors.goodSoft : state === "wrong" ? colors.roseSoft : colors.panel,
        borderRadius: 18,
        padding: 12,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: AR_FONT, fontSize: 24, color: colors.ink, textAlign: "center" }}>{text}</Text>
    </Pressable>
  );
}

/** `.self-choices` — column, gap 12, margin 22/0. */
export function SelfChoices({ children }: { children: React.ReactNode }) {
  return <View style={{ gap: 12, marginVertical: 22 }}>{children}</View>;
}

/** `.self-feedback` — padding 12, radius 12, 13px; right = good, wrong = rose. */
export function SelfFeedback({ right, children }: { right: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ padding: 12, borderRadius: 12, backgroundColor: right ? colors.goodSoft : colors.roseSoft }}>
      <Text style={{ fontSize: 13, lineHeight: 17, color: right ? colors.good : colors.rose }}>{children}</Text>
    </View>
  );
}

/**
 * Arabic words laid out right-to-left with `.qw` highlight boxes (padding 2/4, radius 8).
 * `on` = `--m-select` (self), `read` = brand-deep text. `lineHeight` is the paragraph line box.
 */
export function ArabicWords({
  words,
  fontSize,
  lineHeight,
  active = -1,
  readUpTo = -1,
  trailing,
  hidden = false,
  onWord,
}: {
  words: string[];
  fontSize: number;
  lineHeight: number;
  active?: number;
  readUpTo?: number;
  trailing?: React.ReactNode;
  hidden?: boolean;
  onWord?: (index: number) => void;
}) {
  const { colors } = useTheme();
  const glyph = Math.round(fontSize * 1.4);
  return (
    <View
      style={{
        width: "100%",
        ...rtlRow,
        flexWrap: "wrap",
        justifyContent: "flex-start",
        columnGap: Math.round(fontSize * 0.24),
        opacity: hidden ? 0 : 1,
      }}
    >
      {words.map((w, i) => {
        const on = i === active;
        const read = i < readUpTo;
        return (
          <Pressable
            key={`${i}-${w}`}
            onPress={onWord ? () => onWord(i) : undefined}
            disabled={!onWord}
            accessibilityRole={onWord ? "button" : undefined}
            accessibilityLabel={onWord ? w : undefined}
            style={{ height: lineHeight, justifyContent: "center" }}
          >
            <View style={{ paddingVertical: 2, paddingHorizontal: 4, borderRadius: 8, backgroundColor: on ? colors.select : "transparent" }}>
              <Text
                style={{
                  fontFamily: AR_FONT,
                  fontSize,
                  lineHeight: glyph,
                  writingDirection: "rtl",
                  color: on ? colors.onSelect : read ? colors.brandDeep : colors.ink,
                }}
              >
                {w}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {trailing ? <View style={{ height: lineHeight, justifyContent: "center" }}>{trailing}</View> : null}
    </View>
  );
}

function Chevron({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Line x1="6" y1="9" x2="12" y2="15" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      <Line x1="12" y1="15" x2="18" y2="9" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Native `<select>` look-alike: value + chevron; tapping opens the option list under it.
 * `kind`: `field` (`.field select`), `reciter` (`.self-reciter`), `bare` (`.self-reps select`).
 */
export function SelectBox({
  value,
  options,
  onChange,
  kind = "field",
  accessibilityLabel,
  style,
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  kind?: "field" | "reciter" | "bare";
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const shadow = useSelfShadowSm();
  const [open, setOpen] = useState(false);
  const fontSize = kind === "field" ? 13 : kind === "reciter" ? 11 : 14;
  const box: ViewStyle =
    kind === "field"
      ? { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 13 }
      : kind === "reciter"
        ? { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 12, padding: 10 }
        : {};
  return (
    <View style={[{ zIndex: open ? 20 : 0 }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => setOpen((o) => !o)}
        style={[box, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }]}
      >
        <Text style={{ fontSize, color: colors.ink, flexShrink: 1 }} numberOfLines={1}>
          {value}
        </Text>
        <Chevron color={colors.ink} size={kind === "reciter" ? 13 : 14} />
      </Pressable>
      {open ? (
        <View
          style={[
            {
              position: "absolute",
              top: "100%",
              start: 0,
              minWidth: "100%",
              marginTop: 4,
              backgroundColor: colors.panel,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: 12,
              paddingVertical: 4,
            },
            shadow,
          ]}
        >
          {options.map((o) => (
            <Pressable
              key={o}
              onPress={() => {
                setOpen(false);
                onChange(o);
              }}
              style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: o === value ? colors.brandSoft : "transparent" }}
            >
              <Text style={{ fontSize, color: colors.ink }} numberOfLines={1}>
                {o}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** `.self-demo` — 10px muted note. */
export function SelfDemo({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 10, lineHeight: 15, color: colors.muted }}>{children}</Text>;
}

/** `.kpi` used on the lesson-complete card (no icon, centred text). */
export function SelfKpi({ value, label, style }: { value: string; label: string; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const shadow = useSelfShadowSm();
  return (
    <View style={[{ padding: 13, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: "center" }, shadow, style]}>
      <Text style={{ fontFamily: DISPLAY, fontSize: 22, lineHeight: 22, letterSpacing: -0.66, color: colors.ink }}>{value}</Text>
      <Text style={{ fontSize: 10, fontWeight: "600", marginTop: 4, color: colors.muted }}>{label}</Text>
    </View>
  );
}

/** Pulsing skeleton card (`.self-loading .card`: brand-soft, 128px, opacity 1 → .35, 1.2s alternate). */
export function SkeletonCard() {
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
  return (
    <Animated.View
      style={{ height: 128, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.brandSoft, opacity: v }}
    />
  );
}
