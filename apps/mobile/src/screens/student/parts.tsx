/**
 * Student building blocks — the zip's shared classes as they render under
 * `.app-shell[data-student-style]` (madrasti.css). Local variants of `ui.tsx` because the
 * student styles change `--m-bg`, the soft tones, `--m-hero`, card radius/shadow, icon radius
 * and h1/h2/.eyebrow letter-spacing, which the shared kit does not read.
 */
import React, { useId, useState } from "react";
import {
  I18nManager,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient as SvgLinear, Mask, Path, Pattern, Rect, Stop } from "react-native-svg";

import { Icon, type IconName } from "../../components/icons/Icon";
import { useShadow } from "../../components/ui";
import { useI18n, useRtlFlip } from "../../i18n";
import { uiAlignSelf, uiTextAlign } from "../../i18n/arabicLayout";
import { useStudentColors, type StudentPalette } from "./StudentStyleContext";

export type SoftTone = "brand" | "amber" | "blue" | "rose" | "violet" | "good";
export type ChipTone = "good" | "amber" | "rose" | "blue";
export type Subject = "quran" | "arabic" | "tajweed" | "school" | "other";

/** `.list-icon.<tone>` / `.hw-icon.<tone>` soft background + ink. */
export function softTone(c: StudentPalette, tone: SoftTone = "brand") {
  switch (tone) {
    case "amber":
      return { bg: c.saffronSoft, fg: c.saffronInk };
    case "blue":
      return { bg: c.skySoft, fg: c.sky };
    case "rose":
      return { bg: c.roseSoft, fg: c.rose };
    case "violet":
      return { bg: c.plumSoft, fg: c.plum };
    case "good":
      return { bg: c.goodSoft, fg: c.good };
    default:
      return { bg: c.brandSoft, fg: c.brand };
  }
}

/** `[data-subject]` → `--subj` / `--subj-soft`. */
export function subjectColors(c: StudentPalette, s: Subject) {
  switch (s) {
    case "quran":
      return { fg: c.good, bg: c.goodSoft };
    case "arabic":
      return { fg: c.sky, bg: c.skySoft };
    case "tajweed":
      return { fg: c.plum, bg: c.plumSoft };
    case "school":
      return { fg: c.saffronInk, bg: c.saffronSoft };
    default:
      return { fg: c.brand, bg: c.brandSoft };
  }
}

/** `subjectOf(name)` from the zip. */
export function subjectOf(name: string): Subject {
  const n = String(name).toLowerCase();
  return /tajweed/.test(n) ? "tajweed" : /quran|hifz/.test(n) ? "quran" : /arabic/.test(n) ? "arabic" : /school/.test(n) ? "school" : "other";
}

/** `.list-icon` / `.hw-icon` radius: 14 clean, playful `16px 16px 16px 6px` (mirrored in RTL). */
export function iconRadius(c: StudentPalette, base = 14): ViewStyle {
  if (c.style !== "playful") return { borderRadius: base };
  return { borderTopStartRadius: 16, borderTopEndRadius: 16, borderBottomEndRadius: 16, borderBottomStartRadius: 6 };
}

/**
 * Page surface: `--m-bg` of the student style, plus the playful 28px grid
 * (`.main{background-image:linear-gradient(--m-style-rule 1px …)}`).
 * Extends under the scroll padding (6/16/110) so the whole `.main` takes the style colour.
 */
export function StudentPage({ children }: { children: React.ReactNode }) {
  const c = useStudentColors();
  const { height } = useWindowDimensions();
  const gid = `g${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <View style={{ minHeight: Math.max(0, height - 190) }}>
      <View pointerEvents="none" style={[styles.pageBg, { backgroundColor: c.bg }]}>
        {c.style === "playful" ? (
          <Svg width="100%" height="100%">
            <Defs>
              <Pattern id={gid} width="28" height="28" patternUnits="userSpaceOnUse">
                <Line x1="0" y1="0.5" x2="28" y2="0.5" stroke={c.rule} strokeWidth={1} />
                <Line x1="0.5" y1="0" x2="0.5" y2="28" stroke={c.rule} strokeWidth={1} />
              </Pattern>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid})`} />
          </Svg>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** `.eyebrow` — 11px / 800 / uppercase, brand; letter-spacing 0 under a student style. */
export function Eyebrow({ children, color }: { children: React.ReactNode; color?: string }) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  return <Text style={[styles.eyebrow, { color: color ?? c.brand }, uiTextAlign(isRtl), uiAlignSelf(isRtl)]}>{children}</Text>;
}

/** `h1` — display 28 / 1.05, letter-spacing 0 under a student style. */
export function H1({ children }: { children: React.ReactNode }) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  return <Text style={[styles.h1, { color: c.ink }, uiTextAlign(isRtl), uiAlignSelf(isRtl)]}>{children}</Text>;
}

/** `h2` — display 18, letter-spacing 0 under a student style. */
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  return <Text style={[styles.h2, { color: c.ink, textAlign: isRtl ? "right" : "left" }, style]}>{children}</Text>;
}

/** `h3` — 14px / 700. */
export function H3({ children }: { children: React.ReactNode }) {
  const c = useStudentColors();
  return <Text style={{ fontSize: 14, fontWeight: "700", color: c.ink }}>{children}</Text>;
}

/** `.muted` — 12px / 1.5. */
export function Muted({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const c = useStudentColors();
  return <Text style={[{ color: c.muted, fontSize: 12, lineHeight: 18 }, style]}>{children}</Text>;
}

/** `.greeting` — eyebrow + h1 on the left, optional button on the right (align flex-end). */
export function Greeting({ eyebrow, title, right }: { eyebrow: string; title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.greeting}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <H1>{title}</H1>
      </View>
      {right}
    </View>
  );
}

/** `.section` — margin-top 22. */
export function Section({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ marginTop: 22 }, style]}>{children}</View>;
}

/** `.section-head` — h2 + right slot (button / chip / muted note). */
export function SectionHead({
  title,
  right,
  style,
}: {
  title: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionHead, style]}>
      <H2>{title}</H2>
      {right}
    </View>
  );
}

/** `.card` (+ `.pad`) — radius 16 clean / 24 playful; shadow only in playful. `subject` = `.card[data-subject]`. */
export function Card({
  children,
  pad = "list",
  subject,
  style,
}: {
  children: React.ReactNode;
  /** `list` = `.pad` (6/16), `drawer` = `.drawer .card.pad` (14/16), `hw` = `.pad.hw-list` (4/16). */
  pad?: "list" | "drawer" | "hw" | "none";
  subject?: Subject;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const shadow = useShadow("sm");
  const pv = pad === "list" ? 6 : pad === "drawer" ? 14 : pad === "hw" ? 4 : 0;
  const sc = subject ? subjectColors(c, subject) : null;
  return (
    <View
      style={[
        {
          backgroundColor: c.panel,
          borderColor: c.line,
          borderWidth: 1,
          borderRadius: c.cardRadius,
          paddingVertical: pv,
          paddingHorizontal: pad === "none" ? 0 : 16,
        },
        sc && { borderStartWidth: 4, borderStartColor: sc.fg, paddingStart: 12 },
        c.cardShadow && shadow,
        style,
      ]}
    >
      {children}
    </View>
  );
}

/**
 * `.hero` backdrop with a flat `--m-hero`: `:before` 14px dots (white 14%) masked by
 * `linear-gradient(120deg, transparent 40%, black)`, `:after` 180px ring (28px, white 7%, right -70 / bottom -90).
 * SVG ids are per instance (several heroes / role dots share one web document).
 */
function FlatHeroBackdrop({ color }: { color: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
  };
  const { w, h } = size;
  const a = (120 * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  const rtl = I18nManager.isRTL;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }]} onLayout={onLayout}>
      {w > 0 ? (
        <Svg width={w} height={h}>
          <Defs>
            <SvgLinear
              id={`m${uid}`}
              gradientUnits="userSpaceOnUse"
              x1={w / 2 - (dx * len) / 2}
              y1={h / 2 - (dy * len) / 2}
              x2={w / 2 + (dx * len) / 2}
              y2={h / 2 + (dy * len) / 2}
            >
              <Stop offset="0.4" stopColor="#000" />
              <Stop offset="1" stopColor="#fff" />
            </SvgLinear>
            <Mask id={`k${uid}`} x="0" y="0" width={w} height={h} maskUnits="userSpaceOnUse">
              <Rect x="0" y="0" width={w} height={h} fill={`url(#m${uid})`} />
            </Mask>
            <Pattern id={`d${uid}`} width="14" height="14" patternUnits="userSpaceOnUse">
              <Circle cx="7" cy="7" r="1.2" fill="#fff" fillOpacity={0.14} />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width={w} height={h} fill={`url(#d${uid})`} mask={`url(#k${uid})`} />
          <Circle cx={rtl ? 20 : w - 20} cy={h} r={76} stroke="#fff" strokeOpacity={0.07} strokeWidth={28} fill="none" />
        </Svg>
      ) : null}
    </View>
  );
}

/** `.hero` under a student style: flat `--m-hero` + dotted overlay + ring, shadow 0 18 40 -16 brand-deep/60%. */
export function Hero({ children }: { children: React.ReactNode }) {
  const c = useStudentColors();
  return (
    <View style={styles.hero}>
      <FlatHeroBackdrop color={c.hero} />
      {children}
    </View>
  );
}

/** `.hero .muted` (white 78%). */
export function HeroMuted({ children }: { children: React.ReactNode }) {
  const { isRtl } = useI18n();
  return <Text style={[styles.heroMuted, { textAlign: isRtl ? "right" : "left" }]}>{children}</Text>;
}

/** `.status-chip` — 10px/700, padding 5/9, pill. */
export function Chip({ children, tone = "good", style }: { children: React.ReactNode; tone?: ChipTone; style?: StyleProp<ViewStyle> }) {
  const c = useStudentColors();
  const t = softTone(c, tone);
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }, style]}>
      <Text style={[styles.chipText, { color: t.fg }]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** `danger` = `.btn.danger-btn` (rose text/border); `dangerPrimary` = `.btn.primary.danger-btn` (rose fill). */
export type BtnVariant = "default" | "primary" | "soft" | "onHero" | "danger" | "dangerPrimary";

/**
 * `.btn` — 38px / r12 / 12px 700, inline (auto width) unless `full`.
 * `full` + `primary` = `.btn.primary.full` (48 / r16 / 14px, flat `--m-hero` under student styles).
 * `cta` = `.hw-cta` (min-height 48, full width, centred, gap 8, 20px icons).
 * `icon` = `.btn > svg` (16px, stroke 1.8) followed by a space.
 */
export function Btn({
  label,
  onPress,
  variant = "default",
  full = false,
  cta = false,
  icon,
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  variant?: BtnVariant;
  full?: boolean;
  cta?: boolean;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  const big = full && (variant === "primary" || variant === "dangerPrimary") && !cta;
  let bg = c.panel;
  let border = c.line;
  let fg = c.ink;
  let borderWidth = 1;
  if (variant === "primary") {
    bg = big ? c.hero : c.solid;
    border = c.solid;
    fg = c.onSolid;
    if (big) borderWidth = 0;
  } else if (variant === "soft") {
    bg = c.brandSoft;
    border = "transparent";
    fg = c.brandDeep;
  } else if (variant === "onHero") {
    bg = c.onHeroBg;
    fg = c.onHeroInk;
    borderWidth = 0;
  } else if (variant === "dangerPrimary") {
    bg = c.rose;
    border = c.rose;
    fg = c.onBrand;
    if (big) borderWidth = 0;
  } else if (variant === "danger") {
    fg = c.rose;
    border = `${c.rose}66`;
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, borderColor: border, borderWidth },
        isRtl && { flexDirection: "row-reverse" },
        big && styles.btnBig,
        cta && styles.btnCta,
        full || cta ? { alignSelf: "stretch" } : { alignSelf: isRtl ? "flex-end" : "flex-start" },
        pressed && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {icon ? (
        <Icon name={icon} size={cta ? 20 : 16} color={fg} strokeWidth={cta ? 1.9 : 1.8} round={cta} />
      ) : null}
      <Text style={[styles.btnText, big && { fontSize: 14 }, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** `.list-item` (`cardList(iconClass, icon, title, sub, right)`). */
export function ListItem({
  icon,
  tone = "brand",
  title,
  subtitle,
  right,
  last = false,
  onPress,
  style,
}: {
  icon?: IconName;
  tone?: SoftTone;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  last?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const t = softTone(c, tone);
  const body = (
    <View style={[styles.listItem, rtlFlip && { flexDirection: "row-reverse" }, { borderBottomColor: c.line, borderBottomWidth: last ? 0 : 1 }, style]}>
      {icon ? (
        <View style={[styles.listIcon, iconRadius(c), { backgroundColor: t.bg }]}>
          <Icon name={icon} size={18} color={t.fg} strokeWidth={1.9} />
        </View>
      ) : null}
      <View style={styles.listBody}>
        <Text style={[styles.listTitle, { color: c.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        {subtitle ? <Text style={[styles.listSub, { color: c.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

/** `menuLink(icon, title, subtitle, page)` — `.menu-link` row (min-height 72, padding 14/0) with a `›`. */
export function MenuLink({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress?: () => void;
}) {
  const c = useStudentColors();
  const t = softTone(c, "brand");
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.menuLink, rtlFlip && { flexDirection: "row-reverse" }, { borderBottomColor: c.line }, pressed && { backgroundColor: c.brandSoft }]}
    >
      <View style={[styles.listIcon, iconRadius(c), { backgroundColor: t.bg }]}>
        <Icon name={icon} size={18} color={t.fg} strokeWidth={1.9} />
      </View>
      <View style={styles.listBody}>
        <Text style={[styles.listTitle, { color: c.ink }, uiTextAlign(isRtl)]}>{title}</Text>
        <Text style={[styles.listSub, { color: c.muted }, uiTextAlign(isRtl)]}>{subtitle}</Text>
      </View>
      <Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={[{ fontSize: 16, color: c.ink }, isRtl && { transform: [{ scaleX: -1 }] }]}
      >
        ›
      </Text>
    </Pressable>
  );
}

/** `.ring` — conic ring (track `--m-line`) with a panel centre. 52/40 in a KPI, 72/56 in `.progress-ring-row`. */
export function Ring({
  value,
  label,
  color,
  size = 52,
  display = true,
}: {
  value: number;
  label?: string;
  color?: string;
  size?: number;
  /** KPI rings inherit the display font (`.kpi b`); elsewhere the `<b>` is body bold. */
  display?: boolean;
}) {
  const c = useStudentColors();
  const pct = Math.max(0, Math.min(100, value));
  const inner = size === 52 ? 40 : size - 16;
  const stroke = (size - inner) / 2;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.line} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color ?? c.brand}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${(circ * pct) / 100} ${circ}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c.panel, alignItems: "center", justifyContent: "center" }}>
        <Text
          style={[
            { fontSize: size === 52 ? 13 : 16, color: c.ink, fontWeight: "700" },
            display && { fontFamily: "BricolageGrotesque_700Bold" },
          ]}
        >
          {label ?? `${Math.round(pct)}%`}
        </Text>
      </View>
    </View>
  );
}

/**
 * `.kpi` (index = `:nth-child`): icon tones brand / saffron / sky, a `NN%` value becomes a ring
 * (`decorateRings()`), playful backgrounds sky-soft / saffron-soft / good-soft.
 */
export function Kpi({ index, icon, value, label }: { index: 0 | 1 | 2; icon: IconName; value: string; label: string }) {
  const c = useStudentColors();
  const shadow = useShadow("sm");
  const tones = [
    { bg: c.brandSoft, fg: c.brand, ring: c.brand, playful: c.skySoft },
    { bg: c.saffronSoft, fg: c.saffronInk, ring: c.saffron, playful: c.saffronSoft },
    { bg: c.skySoft, fg: c.sky, ring: c.sky, playful: c.goodSoft },
  ][index];
  const { isRtl } = useI18n();
  const m = /^(\d{1,3})%$/.exec(value.trim());
  const align = isRtl ? ("right" as const) : ("left" as const);
  return (
    <View
      style={[
        styles.kpi,
        { backgroundColor: c.style === "playful" ? tones.playful : c.panel, borderColor: c.line, alignItems: isRtl ? "flex-end" : "flex-start" },
        shadow,
      ]}
    >
      {m ? (
        <View style={{ marginBottom: 8 }}>
          <Ring value={Math.min(100, Number(m[1]))} label={value} color={tones.ring} />
        </View>
      ) : (
        <>
          <View style={[styles.kpiIcon, { backgroundColor: tones.bg }]}>
            <Icon name={icon} size={15} color={tones.fg} strokeWidth={2} />
          </View>
          <Text style={[styles.kpiValue, { color: c.ink, textAlign: align }]} numberOfLines={1}>
            {value}
          </Text>
        </>
      )}
      <Text style={[styles.kpiLabel, { color: c.muted, textAlign: align, alignSelf: "stretch" }]}>{label}</Text>
    </View>
  );
}

/** `.kpis` — 3 equal columns, gap 10. */
export function Kpis({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { isRtl } = useI18n();
  return <View style={[{ flexDirection: isRtl ? "row-reverse" : "row", gap: 10 }, style]}>{children}</View>;
}

/** `.quick` tile — radius 20, padding 14, 20px brand icon (stroke 1.8), title 13/700, sub 10px. */
export function Quick({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle: string; onPress?: () => void }) {
  const c = useStudentColors();
  const shadow = useShadow("sm");
  const { isRtl } = useI18n();
  const align = isRtl ? ("right" as const) : ("left" as const);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quick,
        { borderColor: pressed ? c.brand : c.line, backgroundColor: c.panel },
        shadow,
        pressed && { transform: [{ translateY: -2 }] },
      ]}
    >
      <Icon name={icon} size={20} color={c.brand} strokeWidth={1.8} style={{ marginBottom: 10, alignSelf: isRtl ? "flex-end" : "flex-start" }} />
      <Text style={[styles.quickTitle, { color: c.ink, textAlign: align }]}>{title}</Text>
      <Text style={[styles.quickSub, { color: c.muted, textAlign: align }]}>{subtitle}</Text>
    </Pressable>
  );
}

/** `.segment` — bg-deep track r14 p4 gap4; active = `--m-select` + shadow. */
export function Segment<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const shadow = useShadow("sm");
  return (
    <View style={[styles.segment, { backgroundColor: c.bgDeep }, style]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityState={{ selected: on }}
            style={[styles.segBtn, on && [{ backgroundColor: c.select }, shadow]]}
          >
            <Text style={{ fontSize: 11, fontWeight: "700", color: on ? c.onSelect : c.muted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `.progress` track (`--m-bg-deep`) with a solid brand `<i>` fill (`.hw-body .progress i`). */
export function ProgressLine({ value, height = 8, style }: { value: number; height?: number; style?: StyleProp<ViewStyle> }) {
  const c = useStudentColors();
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View style={[{ height, borderRadius: 999, overflow: "hidden", backgroundColor: c.bgDeep }, style]}>
      <View style={{ width: `${pct}%`, height: "100%", borderRadius: 999, backgroundColor: c.brand }} />
    </View>
  );
}

/** `subjectTag(name)` — `.subject-tag` pill in the subject colour. */
export function SubjectTag({ subject, label }: { subject: Subject; label: string }) {
  const c = useStudentColors();
  const s = subjectColors(c, subject);
  return (
    <View style={[styles.subjectTag, { backgroundColor: s.bg }]}>
      <Text style={{ fontSize: 10, fontWeight: "700", color: s.fg }}>{label}</Text>
    </View>
  );
}

/** `.avatar` — 42px r15; `icon` = `.role-option .avatar svg` (24px). */
export function Avatar({ tone = "brand", icon, initials }: { tone?: "brand" | "blue" | "violet" | "dark"; icon?: IconName; initials?: string }) {
  const c = useStudentColors();
  const bg = tone === "blue" ? c.skySoft : tone === "violet" ? c.plumSoft : tone === "dark" ? c.solid : c.brandSoft;
  const fg = tone === "blue" ? c.sky : tone === "violet" ? c.plum : tone === "dark" ? c.onSolid : c.brandDeep;
  return (
    <View style={[styles.avatar, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={24} color={fg} strokeWidth={1.9} /> : <Text style={{ fontSize: 12, fontWeight: "800", color: fg }}>{initials}</Text>}
    </View>
  );
}

/** `.field label` — 11px / 700 / uppercase / .06em, muted, margin-bottom 6. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  const c = useStudentColors();
  return <Text style={[styles.fieldLabel, { color: c.muted }]}>{children}</Text>;
}

function fieldBox(focused: boolean, c: StudentPalette): ViewStyle {
  return {
    borderWidth: 1,
    borderRadius: 14,
    borderColor: focused ? c.brand : c.line,
    backgroundColor: c.panel,
  };
}

function FocusRing({ c }: { c: StudentPalette }) {
  return <View pointerEvents="none" style={[styles.focusRing, { borderColor: c.brandSoft }]} />;
}

/** `.field` with an `<input>` / `<textarea>` (focus: brand border + 3px brand-soft ring). */
export function TextField({
  label,
  multiline,
  style,
  ...props
}: { label: string; style?: StyleProp<ViewStyle> } & TextInputProps) {
  const c = useStudentColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, style]}>
      <FieldLabel>{label}</FieldLabel>
      <View>
        {focused ? <FocusRing c={c} /> : null}
        <TextInput
          placeholderTextColor={c.muted}
          multiline={multiline}
          textAlignVertical={multiline ? "top" : "center"}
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
            fieldBox(focused, c),
            styles.input,
            { color: c.ink },
            multiline && { minHeight: 96 },
            { outlineStyle: "none" } as object,
          ]}
        />
      </View>
    </View>
  );
}

/** `.field` with a `<select>` — closed box shows the value + chevron, opens an option list. */
export function SelectField({
  label,
  options,
  value,
  onChange,
  style,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.field, style]}>
      <FieldLabel>{label}</FieldLabel>
      <View>
        {open ? <FocusRing c={c} /> : null}
        <Pressable onPress={() => setOpen((o) => !o)} style={[fieldBox(open, c), styles.select]} accessibilityRole="combobox">
          <Text style={{ flex: 1, fontSize: 13, color: c.ink }} numberOfLines={1}>
            {value}
          </Text>
          <Icon name="next" size={14} color={c.ink} strokeWidth={2} style={{ transform: [{ rotate: "90deg" }] }} />
        </Pressable>
      </View>
      {open ? (
        <View style={[styles.options, { borderColor: c.line, backgroundColor: c.panel }]}>
          {options.map((o) => (
            <Pressable
              key={o}
              onPress={() => {
                onChange(o);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.option, (pressed || o === value) && { backgroundColor: c.brandSoft }]}
            >
              <Text style={{ fontSize: 13, color: c.ink }}>{o}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** `.field` with an `<input type="file">` — the browser's "Choose File · No file chosen" control. */
export function FileField({
  label,
  fileName,
  onPick,
  chooseLabel = "Choose File",
  noFileLabel = "No file chosen",
  style,
}: {
  label: string;
  fileName?: string | null;
  onPick?: () => void;
  chooseLabel?: string;
  noFileLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useStudentColors();
  return (
    <View style={[styles.field, style]}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable onPress={onPick} style={[fieldBox(false, c), styles.file]}>
        <View style={[styles.fileBtn, { backgroundColor: c.dark ? "#3b3b3b" : "#efefef", borderColor: c.dark ? "#858585" : "#767676" }]}>
          <Text style={{ fontSize: 13, color: c.ink }}>{chooseLabel}</Text>
        </View>
        <Text style={{ fontSize: 13, color: c.ink, flex: 1 }} numberOfLines={1}>
          {fileName || noFileLabel}
        </Text>
      </Pressable>
    </View>
  );
}

/** `.lesson-choice` row with an 18px radio (accent `--m-brand`). */
export function RadioRow({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const c = useStudentColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked }} style={[styles.choice, { borderBottomColor: c.line }]}>
      <View style={[styles.radio, { borderColor: checked ? c.brand : c.dark ? "#858585" : "#767676", borderWidth: checked ? 2 : 1, backgroundColor: c.panel }]}>
        {checked ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand }} /> : null}
      </View>
      <Text style={{ fontSize: 16, color: c.ink, flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** `selfArt('school')` (also the fallback for unknown kinds such as `letters`), `.self-art` 60px. */
export function SelfArt({ size = 60 }: { size?: number }) {
  const c = useStudentColors();
  const playful = c.style === "playful";
  const fill = playful ? c.brandSoft : c.panel;
  const svgSize = playful ? size - 12 : size;
  return (
    <View
      style={[
        { width: size, height: size, alignItems: "center", justifyContent: "center" },
        playful && { backgroundColor: c.saffronSoft, borderRadius: 20, padding: 6 },
      ]}
    >
      <Svg width={svgSize} height={svgSize} viewBox="0 0 64 64">
        <Path d="M12 16h40v40H12z" fill={c.skySoft} stroke={c.sky} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
        <Path
          d="M32 16v40M18 25h8M38 25h8M18 35h8M38 35h8"
          fill={fill}
          stroke={c.brandDeep}
          strokeWidth={1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path d="m48 6 6 3-16 36-7-3z" fill={c.saffron} stroke={c.saffronInk} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  pageBg: { position: "absolute", top: -8, bottom: -110, left: -16, right: -16 },
  eyebrow: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0 },
  h1: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 28, lineHeight: 29.4, letterSpacing: 0, marginTop: 4 },
  h2: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, lineHeight: 21.6, letterSpacing: 0 },
  greeting: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 4, marginBottom: 16, gap: 10 },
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
  heroMuted: { color: "rgba(255,255,255,0.78)", fontSize: 12, lineHeight: 18 },
  chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5, flexShrink: 0 },
  chipText: { fontSize: 10, fontWeight: "700" },
  btn: {
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    overflow: "hidden",
  },
  btnBig: { height: 48, borderRadius: 16, marginTop: 6 },
  btnCta: { minHeight: 48, height: undefined, gap: 8, flexGrow: 1, flexBasis: 0 },
  btnText: { fontSize: 12, fontWeight: "700", textAlign: "center" },
  listItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  listIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700" },
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  menuLink: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 14, borderBottomWidth: 1 },
  kpi: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 20, padding: 13 },
  kpiIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  kpiValue: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 22, lineHeight: 22, letterSpacing: -0.66 },
  kpiLabel: { fontSize: 10, fontWeight: "600", marginTop: 4 },
  quick: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 20, padding: 14 },
  quickTitle: { fontSize: 13, fontWeight: "700" },
  quickSub: { fontSize: 10, lineHeight: 14 },
  segment: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  subjectTag: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 6 },
  avatar: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 11, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 },
  focusRing: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 17, borderWidth: 3 },
  input: { paddingHorizontal: 13, paddingVertical: 12, fontSize: 13 },
  select: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 13, paddingVertical: 12 },
  options: { marginTop: 4, borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  option: { paddingHorizontal: 13, paddingVertical: 10 },
  file: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 13, paddingVertical: 11 },
  fileBtn: { borderWidth: 1, borderRadius: 2, paddingHorizontal: 6, paddingVertical: 1 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  radio: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
});
