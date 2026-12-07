/**
 * Private tutor — local building blocks for zip classes that the shared kit does not cover
 * (`.btn` variants with icons / danger / on-hero, `.greeting` with an action, `.subject-tag`,
 * `.menu-link`, `.payout-row`, `.fee-notice`, `.kpis` inside a card, `<select>` fields).
 * Every number is copied from the zip's madrasti.css (selector noted on each block).
 */
import React, { useEffect, useState } from "react";
import { I18nManager, Pressable, StyleSheet, Switch, Text, TextInput, View, type TextStyle, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { HeroBackdrop } from "../../components/HeroBackdrop";
import { Icon, type IconName } from "../../components/icons/Icon";
import { useShadow } from "../../components/ui";
import type { DesignTokens } from "../../theme/designTokens";
import { useTheme } from "../../theme/ThemeContext";
import { SUBJECT_LABEL, subjectOf, type Subject } from "./model";

/** `[data-subject]` → `--subj` / `--subj-soft`. */
export function subjectColors(colors: DesignTokens, s: Subject) {
  switch (s) {
    case "quran":
      return { fg: colors.good, bg: colors.goodSoft };
    case "arabic":
      return { fg: colors.sky, bg: colors.skySoft };
    case "tajweed":
      return { fg: colors.plum, bg: colors.plumSoft };
    case "school":
      return { fg: colors.saffronInk, bg: colors.saffronSoft };
    default:
      return { fg: colors.brand, bg: colors.brandSoft };
  }
}

/** `dir="ltr"` for a short value (masked account, timer) inside RTL text: wrap in LRM marks. */
export function ltr(v: string) {
  return `\u200E${v}\u200E`;
}

/** Ticks every second while `active` (zip `updateLiveTimers` interval). */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/*
 * The zip shell always carries `data-student-style` (empty for adult roles), so
 * `.app-shell[data-student-style] h1,h2,.eyebrow{letter-spacing:0}` and
 * `.app-shell[data-student-style] .card{border-radius:16px}` apply to every role as rendered.
 */
export const CARD_RADIUS = 16;

/** `.app-shell h2` — display 18px (letter-spacing 0, see above). */
export function H2({ children, size = 18, style }: { children: React.ReactNode; size?: number; style?: TextStyle }) {
  const { colors } = useTheme();
  return <Text style={[{ fontFamily: "BricolageGrotesque_700Bold", fontSize: size, color: colors.ink }, style]}>{children}</Text>;
}

/** `.eyebrow` — 11px / 800 / uppercase, brand (letter-spacing 0 as rendered). */
export function ZEyebrow({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 11, color: colors.brand, fontWeight: "800", textTransform: "uppercase" }}>{children}</Text>;
}

/** `h1` — display 28px, line-height 1.05, margin-top 4 (letter-spacing 0 as rendered). */
export function ZTitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 28, lineHeight: 29.4, color: colors.ink, marginTop: 4 }}>{children}</Text>;
}

/** `.card` — panel, 1px line, radius 16 (as rendered), shadow-sm; `pad` = `.pad` 6/16, `hero+` = 14/16. */
export function ZCard({ children, style, padV = 6 }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[]; padV?: number }) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <View
      style={[
        { backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: CARD_RADIUS, paddingVertical: padV, paddingHorizontal: 16 },
        shadow,
        style as ViewStyle,
      ]}
    >
      {children}
    </View>
  );
}

/** `.muted` — 12px / 1.5. `.app-shell p{margin:0}` outranks `.section`, so `p.muted.section` gets no top margin. */
export function Muted({ children, style, numberOfLines }: { children: React.ReactNode; style?: TextStyle; numberOfLines?: number }) {
  const { colors } = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ color: colors.muted, fontSize: 12, lineHeight: 18 }, style]}>
      {children}
    </Text>
  );
}

/** `.greeting` — row, align flex-end, space-between, margin 4/0/16, gap 10. */
export function Greeting({ eyebrow, title, right }: { eyebrow: string; title: string; right?: React.ReactNode }) {
  return (
    <View style={s.greeting}>
      <View style={{ flexShrink: 1 }}>
        <ZEyebrow>{eyebrow}</ZEyebrow>
        <ZTitle>{title}</ZTitle>
      </View>
      {right}
    </View>
  );
}

/** `menuHeading(title)` — eyebrow "More", h1, and a Back button. */
export function MenuHeading({ title, onBack, eyebrow = "More", backLabel = "Back" }: { title: string; onBack: () => void; eyebrow?: string; backLabel?: string }) {
  return <Greeting eyebrow={eyebrow} title={title} right={<ZBtn label={backLabel} onPress={onBack} />} />;
}

/** `.section-head` with an arbitrary right element (chip, muted text). */
export function SectionHeadRow({ title, right, style }: { title: string; right?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[s.sectionHead, style]}>
      <H2>{title}</H2>
      {right}
    </View>
  );
}

export type ZBtnVariant = "default" | "primary" | "danger" | "primaryDanger" | "onHero" | "ghostHero" | "selected";

/**
 * `.btn` — 38px, 1px line, radius 12, panel, padding 0 14, 12px/700, nowrap.
 * `.btn > svg` 16px stroke 1.8. `full` = `.btn.full` (width 100%). `primary` + `full` = `.btn.primary.full`.
 */
export function ZBtn({
  label,
  onPress,
  variant = "default",
  icon,
  full = false,
  style,
  children,
}: {
  label?: string;
  onPress?: () => void;
  variant?: ZBtnVariant;
  icon?: IconName;
  full?: boolean;
  style?: ViewStyle;
  children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  const heroFull = full && variant === "primary";
  let bg = colors.panel;
  let border = colors.line;
  let fg = colors.ink;
  let borderWidth = 1;
  switch (variant) {
    case "primary":
      bg = colors.solid;
      border = colors.solid;
      fg = colors.onSolid;
      break;
    case "danger":
      fg = colors.rose;
      border = `${colors.rose}66`;
      break;
    case "primaryDanger":
      bg = colors.rose;
      border = colors.solid;
      fg = colors.onBrand;
      break;
    case "onHero":
      bg = colors.onHeroBg;
      fg = colors.onHeroInk;
      borderWidth = 0;
      break;
    case "ghostHero":
      bg = "rgba(255,255,255,0.14)";
      border = "rgba(255,255,255,0.28)";
      fg = colors.onBrand;
      break;
    case "selected":
      bg = colors.select;
      border = colors.select;
      fg = colors.onSelect;
      break;
  }
  if (heroFull) borderWidth = 0;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        heroFull ? s.btnFull : s.btn,
        { backgroundColor: heroFull ? "transparent" : bg, borderColor: border, borderWidth },
        full && { alignSelf: "stretch" },
        pressed && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {heroFull ? <HeroBackdrop role="teacher" privateTutor plain /> : null}
      {icon ? <Icon name={icon} size={16} color={fg} strokeWidth={1.8} /> : null}
      {label ? (
        <Text numberOfLines={1} style={[heroFull ? s.btnFullText : s.btnText, { color: fg }]}>
          {icon ? " " : ""}
          {label}
        </Text>
      ) : null}
      {children}
    </Pressable>
  );
}

/**
 * `.subject-tag` — 10px/700, subject colour on subject soft, pill, padding 4/8, margin-bottom 6.
 * It is inline-flex inside a 16px block, so the line box puts it 2.4px below the content top.
 */
export function SubjectTag({ name, labels }: { name: string; labels?: Partial<Record<Subject, string>> }) {
  const { colors } = useTheme();
  const k = subjectOf(name);
  const c = subjectColors(colors, k);
  return (
    <View style={[s.subjectTag, { backgroundColor: c.bg }]}>
      <Text style={{ fontSize: 10, fontWeight: "700", color: c.fg }}>{labels?.[k] ?? SUBJECT_LABEL[k]}</Text>
    </View>
  );
}

/** `.status-chip` with the zip's four tones (good default / amber / rose / blue). */
export function StatusChip({ children, tone = "good", style }: { children: React.ReactNode; tone?: "good" | "amber" | "rose" | "blue"; style?: ViewStyle }) {
  const { colors } = useTheme();
  const map =
    tone === "amber"
      ? { bg: colors.saffronSoft, fg: colors.saffronInk }
      : tone === "rose"
        ? { bg: colors.roseSoft, fg: colors.rose }
        : tone === "blue"
          ? { bg: colors.skySoft, fg: colors.sky }
          : { bg: colors.goodSoft, fg: colors.good };
  return (
    <View style={[s.chip, { backgroundColor: map.bg }, style]}>
      <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: "700", color: map.fg }}>
        {children}
      </Text>
    </View>
  );
}

/** `.list-icon` — 40px, radius 14, soft bg, 18px icon stroke 1.9. */
export function ListIcon({ icon, bg, fg }: { icon: IconName; bg?: string; fg?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[s.listIcon, { backgroundColor: bg ?? colors.brandSoft }]}>
      <Icon name={icon} size={18} color={fg ?? colors.brand} strokeWidth={1.9} />
    </View>
  );
}

/** `.menu-link` — row, gap 12, min-height 72, padding 14/0, 1px bottom line, list-icon + body + "›". */
export function MenuLink({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [s.menuLink, { borderBottomColor: colors.line }, pressed && { backgroundColor: colors.brandSoft }]}
    >
      <ListIcon icon={icon} />
      <View style={s.listBody}>
        <Text style={[s.listTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={[s.listSub, { color: colors.muted }]}>{subtitle}</Text>
      </View>
      <Text style={{ fontSize: 16, color: colors.ink, transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }}>›</Text>
    </Pressable>
  );
}

/** `cardList(...)` — a bare `.list-item` row (icon, bold title, small sub, optional right). */
export function ListRow({
  icon,
  iconBg,
  iconFg,
  title,
  subtitle,
  right,
  last = false,
}: {
  icon: IconName;
  iconBg?: string;
  iconFg?: string;
  title: string;
  subtitle: string;
  right?: React.ReactNode;
  last?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={[s.listItem, { borderBottomColor: colors.line, borderBottomWidth: last ? 0 : 1 }]}>
      <ListIcon icon={icon} bg={iconBg} fg={iconFg} />
      <View style={s.listBody}>
        <Text style={[s.listTitle, { color: colors.ink }]}>{title}</Text>
        <Text style={[s.listSub, { color: colors.muted }]}>{subtitle}</Text>
      </View>
      {right}
    </View>
  );
}

/** `.payout-row` — space-between, gap 12, padding 14/0, bottom line. Text inherits the 16px body size. */
export function PayoutRow({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={[s.payoutRow, { borderBottomColor: colors.line }]}>{children}</View>;
}

/** 16px body text (`b` / `span` with no class inherit the shell's 16px). */
export function BodyText({ children, bold, style, numberOfLines }: { children: React.ReactNode; bold?: boolean; style?: TextStyle; numberOfLines?: number }) {
  const { colors } = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontSize: 16, color: colors.ink, fontWeight: bold ? "700" : "400" }, style]}>
      {children}
    </Text>
  );
}

/** `small` inside `.payout-row` — 13.33px, muted, margin-top 4. */
export function SmallMuted({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 13.33, color: colors.muted, marginTop: 4 }}>{children}</Text>;
}

/** `.fee-notice` — 3px saffron start border, saffron-soft, saffron-ink, padding 10/12, radius 10, 13px/1.5. */
export function FeeNotice({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View style={[s.fee, { borderStartColor: colors.saffron, backgroundColor: colors.saffronSoft }, style]}>
      <Text style={{ color: colors.saffronInk, fontSize: 13, lineHeight: 19.5 }}>{children}</Text>
    </View>
  );
}

/** `.hero` with the private-tutor gradient: padding 20, radius 28, shadow 0 18 40 -16. */
export function TutorHero({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View
      style={[
        s.hero,
        { shadowColor: "#44234c", shadowOpacity: 0.6, shadowRadius: 20, shadowOffset: { width: 0, height: 18 }, elevation: 10 },
        style,
      ]}
    >
      <HeroBackdrop role="teacher" privateTutor />
      {children}
    </View>
  );
}

export function HeroMuted({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: "rgba(255,255,255,0.78)", fontSize: 12, lineHeight: 18 }}>{children}</Text>;
}

export function HeroTitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <H2 style={{ color: colors.onBrand }}>{children}</H2>;
}

/** `.session-actions` — wrap, gap 10, margin-top 12. */
export function SessionActions({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.sessionActions, style]}>{children}</View>;
}

/**
 * `.kpis` (grid 3 × 1fr, gap 10) of plain `.kpi` cells (b display 22px, span 10px/600).
 * CSS `1fr` never shrinks a track below its min-content, so wide values get wider columns: the
 * values are measured first and the fr algorithm is applied to the measured widths.
 */
export function KpiGrid({ items, style }: { items: { value: string; label: string }[]; style?: ViewStyle }) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  const [total, setTotal] = useState(0);
  const [mins, setMins] = useState<number[]>([]);
  const gap = 10;
  const n = items.length;
  let widths: number[] | null = null;
  if (total > 0 && mins.length === n && mins.every((m) => m > 0)) {
    const avail = total - gap * (n - 1);
    const fixed = new Set<number>();
    for (;;) {
      const free = items.map((_, i) => i).filter((i) => !fixed.has(i));
      const rest = avail - [...fixed].reduce((sum, i) => sum + mins[i]!, 0);
      const share = free.length ? rest / free.length : 0;
      const grow = free.filter((i) => mins[i]! > share);
      if (!grow.length) {
        widths = items.map((_, i) => (fixed.has(i) ? mins[i]! : share));
        break;
      }
      grow.forEach((i) => fixed.add(i));
    }
  }
  return (
    <View style={style} onLayout={(e) => setTotal(e.nativeEvent.layout.width)}>
      <View style={{ position: "absolute", opacity: 0, width: 2000, flexDirection: "row" }} pointerEvents="none">
        {items.map((k, i) => (
          <View key={i} style={{ alignSelf: "flex-start" }}>
            <Text
              style={s.kpiValue}
              onLayout={(e) => {
                const w = Math.ceil(e.nativeEvent.layout.width) + 28;
                setMins((m) => {
                  if (m[i] === w) return m;
                  const next = [...m];
                  next[i] = w;
                  return next;
                });
              }}
            >
              {k.value}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap }}>
        {items.map((k, i) => (
          <View
            key={i}
            style={[
              s.kpi,
              { backgroundColor: colors.panel, borderColor: colors.line },
              shadow,
              widths ? { width: widths[i] } : { flex: 1 },
            ]}
          >
            <Text style={[s.kpiValue, { color: colors.ink }]} numberOfLines={1}>
              {k.value}
            </Text>
            <Text style={[s.kpiLabel, { color: colors.muted }]}>{k.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Chevron({ color }: { color: string }) {
  return (
    <Svg width={10} height={6} viewBox="0 0 10 6">
      <Path d="M1 1l4 4 4-4" stroke={color} strokeWidth={1.5} fill="none" />
    </Svg>
  );
}

/** `.field` with a `<select>` — same box as the input (radius 14, padding 12/13, 13px), opens an option list. */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={s.field}>
      <Text style={[s.fieldLabel, { color: colors.muted }]}>{label}</Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={[s.select, { borderColor: open ? colors.brand : colors.line, backgroundColor: colors.panel }]}
      >
        {open ? <View pointerEvents="none" style={[s.focusRing, { borderColor: colors.brandSoft }]} /> : null}
        <Text style={{ flex: 1, fontSize: 13, color: colors.ink }}>{current?.label ?? ""}</Text>
        <Chevron color={colors.ink} />
      </Pressable>
      {open ? (
        <View style={[s.options, { backgroundColor: colors.panel, borderColor: colors.line }, shadow]}>
          {options.map((o) => {
            const on = o.value === value;
            return (
              <Pressable
                key={String(o.value)}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={[s.option, on && { backgroundColor: colors.brandSoft }]}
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

/** `.field` label + input, same metrics as the shared `Field` but with an `error`-free plain API. */
export function InputField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline,
  maxLength,
  editable = true,
  style,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "decimal-pad" | "email-address";
  multiline?: boolean;
  maxLength?: number;
  editable?: boolean;
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.field, style]}>
      <Text style={[s.fieldLabel, { color: colors.muted }]}>{label}</Text>
      <View>
        {focused ? <View pointerEvents="none" style={[s.focusRing, { borderColor: colors.brandSoft }]} /> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          keyboardType={keyboardType}
          multiline={multiline}
          maxLength={maxLength}
          editable={editable}
          autoComplete="off"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[
            s.input,
            { borderColor: focused ? colors.brand : colors.line, backgroundColor: colors.panel, color: colors.ink },
            multiline && { minHeight: 96, textAlignVertical: "top" },
          ]}
        />
      </View>
      {/* a <textarea> sits on the text baseline, so the line box adds ~3px below it */}
      {multiline ? <View style={{ height: 3.2 }} /> : null}
    </View>
  );
}

/** Boolean row with the project's `Switch` toggle (replaces the zip's checkbox label). */
export function ToggleRow({ label, value, onValueChange }: { label: string; value: boolean; onValueChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={s.toggleRow}>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: colors.brand, false: colors.line }}
        thumbColor={colors.panel}
        {...({ activeThumbColor: colors.panel } as object)}
      />
      <Text style={{ fontSize: 16, color: colors.ink }}>{label}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  greeting: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 4, marginBottom: 16, gap: 10 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  btn: {
    height: 38,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  btnText: { fontSize: 12, fontWeight: "700" },
  btnFull: {
    height: 48,
    borderRadius: 16,
    marginTop: 6,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  btnFullText: { fontSize: 14, fontWeight: "700" },
  subjectTag: { alignSelf: "flex-start", borderRadius: 999, paddingVertical: 4, paddingHorizontal: 8, marginTop: 2.4, marginBottom: 6 },
  chip: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 9, flexShrink: 0 },
  listIcon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  menuLink: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 14, borderBottomWidth: 1 },
  listItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700" },
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  payoutRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 14, borderBottomWidth: 1 },
  fee: { borderStartWidth: 3, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10 },
  hero: { borderRadius: 28, padding: 20, overflow: "hidden" },
  sessionActions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  kpi: { borderWidth: 1, borderRadius: 20, padding: 13, minWidth: 0 },
  kpiValue: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 22, lineHeight: 22, letterSpacing: -0.66 },
  kpiLabel: { fontSize: 10, fontWeight: "600", marginTop: 4 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: 11, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12, fontSize: 13 },
  focusRing: { position: "absolute", top: -3, left: -3, right: -3, bottom: -3, borderRadius: 17, borderWidth: 3 },
  // a native <select> renders 44px high with its text inset 4px more than an input's
  select: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 14, paddingStart: 17, paddingEnd: 12, height: 44, gap: 8 },
  options: { marginTop: 6, borderWidth: 1, borderRadius: 14, paddingVertical: 4, overflow: "hidden" },
  option: { paddingHorizontal: 13, paddingVertical: 10 },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 10 },
});
