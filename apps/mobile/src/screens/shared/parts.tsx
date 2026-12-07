/**
 * Local building blocks for the shared screens (zip classes not covered by ui.tsx, or covered
 * with different numbers). Values copied from madrasti.css; selectors noted per block.
 */
import React, { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";

import { Icon, type IconName } from "../../components/icons/Icon";
import { useShadow } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";

/** `.app-shell h2` — display 18px, -.02em. */
export function H2({ children, style }: { children: React.ReactNode; style?: object }) {
  const { colors } = useTheme();
  return <Text style={[s.h2, { color: colors.ink }, style]}>{children}</Text>;
}

/** `.app-shell h3` — 14px / 700. */
export function H3({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[s.h3, { color: colors.ink }]}>{children}</Text>;
}

/** `.muted` — 12px, line-height 1.5. */
export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  const { colors } = useTheme();
  return <Text style={[s.muted, { color: colors.muted }, style]}>{children}</Text>;
}

/** `.field label` — 11px / 700 / uppercase / .06em, margin-bottom 6. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={[s.fieldLabel, { color: colors.muted }]}>{children}</Text>;
}

export type BtnVariant = "default" | "primary" | "soft" | "danger" | "primaryDanger";

/**
 * `.btn` — 38px, radius 12, 1px line, panel, 12px/700, padding 0 14; `:active` scale .96.
 * `.primary` solid; `.soft` brand-soft/brand-deep; `.danger-btn` rose text + rose/40% border;
 * `.btn.primary.danger-btn.full` = 48px / radius 16 / 14px / margin-top 6, rose fill.
 * `icon` = `.btn > svg` (16px, stroke 1.8, followed by a space ≈ 4px) unless `gap` is given
 * (`.doc-upload` 6, `.photo-control` 8).
 */
export function Btn({
  label,
  onPress,
  variant = "default",
  icon,
  gap,
  full = false,
  align = "center",
  style,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  gap?: number;
  full?: boolean;
  align?: "center" | "flex-start";
  style?: ViewStyle;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const big = variant === "primaryDanger";
  const fg =
    variant === "primary"
      ? colors.onSolid
      : variant === "soft"
        ? colors.brandDeep
        : variant === "danger"
          ? colors.rose
          : variant === "primaryDanger"
            ? colors.onBrand
            : colors.ink;
  const bg =
    variant === "primary" ? colors.solid : variant === "soft" ? colors.brandSoft : variant === "primaryDanger" ? colors.rose : colors.panel;
  const border =
    variant === "primary" ? colors.solid : variant === "soft" || big ? "transparent" : variant === "danger" ? `${colors.rose}66` : colors.line;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        big ? s.btnBig : s.btn,
        { backgroundColor: bg, borderColor: border, justifyContent: align },
        big && { borderWidth: 0 },
        full ? { alignSelf: "stretch" } : { alignSelf: "flex-start" },
        disabled && { opacity: 0.55 },
        pressed && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={fg} strokeWidth={1.8} style={{ marginEnd: gap ?? 4 }} /> : null}
      <Text style={[big ? s.btnTextBig : s.btnText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** `.segment` — bg-deep track, padding 4, radius 14, gap 4; buttons 32px r10 11px/700; active = yellow + shadow-sm. */
export function SegmentControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <View style={[s.segment, { backgroundColor: colors.bgDeep }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.id)}
            style={[s.segBtn, on && [{ backgroundColor: colors.select }, shadow]]}
          >
            <Text style={[s.segText, { color: on ? colors.onSelect : colors.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** `.field select` — input box (radius 14, padding 12/13, 13px) with the native chevron; opens an option list. */
export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string }[];
  onChange: (id: string) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.id === value) ?? options[0];
  return (
    <View style={s.field}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        style={[s.input, s.select, { borderColor: open ? colors.brand : colors.line, backgroundColor: colors.panel }]}
      >
        <Text style={[s.inputText, { color: colors.ink }]}>{current?.label}</Text>
        <Icon name="next" size={14} color={colors.ink} strokeWidth={2} style={{ transform: [{ rotate: "90deg" }] }} />
      </Pressable>
      {open ? (
        <View style={[s.options, { borderColor: colors.line, backgroundColor: colors.panel }]}>
          {options.map((o) => (
            <Pressable
              key={o.id}
              onPress={() => {
                onChange(o.id);
                setOpen(false);
              }}
              style={({ pressed }) => [s.option, (pressed || o.id === value) && { backgroundColor: colors.brandSoft }]}
            >
              <Text style={[s.inputText, { color: colors.ink }]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** `.field input[type=file]` — the input box with the browser's "Choose File | No file chosen" control. */
export function FileField({
  label,
  fileName,
  onPick,
  chooseLabel = "Choose File",
  emptyLabel = "No file chosen",
}: {
  label: string;
  fileName?: string | null;
  onPick: () => void;
  chooseLabel?: string;
  emptyLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={s.field}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable onPress={onPick} style={[s.input, s.fileRow, { borderColor: colors.line, backgroundColor: colors.panel }]}>
        <View style={[s.fileBtn, { borderColor: colors.line, backgroundColor: colors.bgDeep }]}>
          <Text style={[s.fileBtnText, { color: colors.ink }]}>{chooseLabel}</Text>
        </View>
        <Text style={[s.inputText, { color: colors.ink, flexShrink: 1 }]} numberOfLines={1}>
          {fileName || emptyLabel}
        </Text>
      </Pressable>
    </View>
  );
}

/** `.field textarea` / `input` — same box as ui `Field`, textarea min-height 96. */
export function TextAreaField({ label, ...props }: { label: string } & TextInputProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        multiline
        textAlignVertical="top"
        placeholderTextColor={colors.muted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        {...props}
        style={[
          s.input,
          s.inputText,
          { minHeight: 96, color: colors.ink, backgroundColor: colors.panel, borderColor: focused ? colors.brand : colors.line },
        ]}
      />
    </View>
  );
}

/** `.preference-row` — label + toggle, min-height 56, 1px bottom line, gap 16 (zip checkbox → Switch, project rule). */
export function PreferenceRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={[s.prefRow, { borderBottomColor: colors.line }]}>
      <Text style={[s.prefText, { color: colors.ink }]}>{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.brand, false: colors.line }}
        thumbColor={colors.panel}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** Zip `selfArt(kind)` drawings used by the shared screens (`letters` is not defined there and falls back to `school`). */
const ART: Record<string, string> = {
  school:
    '<path class="blue" d="M12 16h40v40H12z"/><path d="M32 16v40M18 25h8M38 25h8M18 35h8M38 35h8"/><path class="gold" d="m48 6 6 3-16 36-7-3z"/>',
};

/** `.self-art` — svg with stroke brand-deep / fill brand-soft (panel in Clean style), `.blue` sky, `.gold` saffron. */
export function SelfArt({ kind = "school", size = 60, fill }: { kind?: string; size?: number; fill?: string }) {
  const { colors } = useTheme();
  const body = (ART[kind] ?? ART.school!)
    .replace(/class="blue"/g, `fill="${colors.skySoft}" stroke="${colors.sky}"`)
    .replace(/class="gold"/g, `fill="${colors.saffron}" stroke="${colors.saffronInk}"`);
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" fill="${
    fill ?? colors.brandSoft
  }" stroke="${colors.brandDeep}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}

/** `.list-body` with `<small>` above `<b>` (profile rows). */
export function KeyValueRow({ k, v, last }: { k: string; v: string; last?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[s.kvRow, { borderBottomColor: colors.line, borderBottomWidth: last ? 0 : 1 }]}>
      <Text style={[s.kvKey, { color: colors.muted }]}>{k}</Text>
      <Text style={[s.kvVal, { color: colors.ink }]}>{v}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  h2: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, letterSpacing: -0.36 },
  h3: { fontSize: 14, fontWeight: "700" },
  muted: { fontSize: 12, lineHeight: 18 },
  fieldLabel: { fontSize: 11, fontWeight: "700", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 },
  btn: {
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  btnText: { fontSize: 12, fontWeight: "700" },
  btnBig: { height: 48, borderRadius: 16, marginTop: 6, paddingHorizontal: 14, flexDirection: "row", alignItems: "center" },
  btnTextBig: { fontSize: 14, fontWeight: "700" },
  segment: { flexDirection: "row", padding: 4, borderRadius: 14, gap: 4 },
  segBtn: { flex: 1, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segText: { fontSize: 11, fontWeight: "700" },
  field: { marginBottom: 12 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 12 },
  inputText: { fontSize: 13 },
  select: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  options: { marginTop: 4, borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  option: { paddingHorizontal: 13, paddingVertical: 12 },
  fileRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  fileBtn: { borderWidth: 1, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  fileBtnText: { fontSize: 13 },
  prefRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    minHeight: 56,
    borderBottomWidth: 1,
  },
  prefText: { fontSize: 16, flexShrink: 1 },
  kvRow: { paddingVertical: 12 },
  kvKey: { fontSize: 11, marginTop: 2, lineHeight: 15.4 },
  kvVal: { fontSize: 13, fontWeight: "700" },
});
