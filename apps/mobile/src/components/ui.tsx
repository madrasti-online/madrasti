import { Eye, EyeOff, type LucideIcon } from "lucide-react-native";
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

import { LinearGradient } from "./LinearGradient";
import { heroColors, type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import { radius, space } from "../theme/spacing";

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return <View style={[{ flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg, paddingBottom: 110 }, style]}>{children}</View>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text
      style={{
        fontSize: 11,
        color: colors.brand,
        fontWeight: "800",
        textTransform: "uppercase",
        letterSpacing: 1.4,
      }}
    >
      {children}
    </Text>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text
      style={{
        fontFamily: "BricolageGrotesque_700Bold",
        fontSize: 28,
        lineHeight: 30,
        color: colors.ink,
        letterSpacing: -0.6,
        marginTop: 4,
      }}
    >
      {children}
    </Text>
  );
}

export function Subtitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.panel,
          borderColor: colors.line,
          borderWidth: 1,
          borderRadius: radius.xl,
          padding: space.lg,
          shadowColor: colors.ink,
          shadowOpacity: 0.06,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Hero({
  role,
  eyebrow,
  title,
  subtitle,
  children,
  privateTutor = false,
}: {
  role: AppRole;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  privateTutor?: boolean;
}) {
  const { colors } = useTheme();
  const [a, b] = heroColors(role, privateTutor);
  return (
    <LinearGradient colors={[a, b]} style={styles.hero}>
      {eyebrow ? <Text style={[styles.heroEyebrow, { color: colors.saffron }]}>{eyebrow}</Text> : null}
      <Text style={[styles.heroTitle, { color: colors.onBrand }]}>{title}</Text>
      {subtitle ? <Text style={styles.heroSub}>{subtitle}</Text> : null}
      {children}
    </LinearGradient>
  );
}

export function Kpi({
  label,
  value,
  tone = "brand",
  Icon,
}: {
  label: string;
  value: string;
  tone?: "brand" | "saffron" | "sky";
  Icon?: LucideIcon;
}) {
  const { colors } = useTheme();
  const iconBg = tone === "saffron" ? colors.saffronSoft : tone === "sky" ? colors.skySoft : colors.brandSoft;
  const iconFg = tone === "saffron" ? colors.saffronInk : tone === "sky" ? colors.sky : colors.brand;
  return (
    <View style={[styles.kpi, { backgroundColor: colors.panel, borderColor: colors.line }]}>
      <View style={[styles.kpiIcon, { backgroundColor: iconBg }]}>
        {Icon ? (
          <Icon size={15} color={iconFg} strokeWidth={1.9} />
        ) : (
          <View style={[styles.kpiDot, { backgroundColor: iconFg }]} />
        )}
      </View>
      <Text style={[styles.kpiValue, { color: colors.ink }]}>{value}</Text>
      <Text style={[styles.kpiLabel, { color: colors.muted }]}>{label}</Text>
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const body = (
    <View style={[styles.listItem, { borderBottomColor: colors.line }]}>
      <View style={styles.listBody}>
        <Text style={[styles.listTitle, { color: colors.ink }]}>{title}</Text>
        {subtitle ? <Text style={[styles.listSub, { color: colors.muted }]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return body;
  return <Pressable onPress={onPress}>{body}</Pressable>;
}

export function Chip({
  children,
  tone = "good",
}: {
  children: React.ReactNode;
  tone?: "good" | "amber" | "rose" | "blue";
}) {
  const { colors } = useTheme();
  const map = {
    good: { bg: colors.goodSoft, fg: colors.good },
    amber: { bg: colors.saffronSoft, fg: colors.saffronInk },
    rose: { bg: colors.roseSoft, fg: colors.rose },
    blue: { bg: colors.skySoft, fg: colors.sky },
  }[tone];
  return (
    <View style={[styles.chip, { backgroundColor: map.bg }]}>
      <Text style={[styles.chipText, { color: map.fg }]}>{children}</Text>
    </View>
  );
}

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

export function QuickTile({
  title,
  subtitle,
  Icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  Icon?: LucideIcon;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quick,
        { borderColor: colors.line, backgroundColor: colors.panel },
        pressed && { opacity: 0.92 },
      ]}
    >
      {Icon ? <Icon size={18} color={colors.brand} strokeWidth={1.9} /> : null}
      <Text style={[styles.quickTitle, { color: colors.ink }]}>{title}</Text>
      <Text style={[styles.quickSub, { color: colors.muted }]} numberOfLines={2}>
        {subtitle}
      </Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft" | "onHero" | "ghostHero";
  disabled?: boolean;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  const isPrimary = variant === "primary";
  const isOnHero = variant === "onHero";
  const isGhostHero = variant === "ghostHero";
  const spinner =
    isPrimary || isOnHero ? (isOnHero ? colors.onHeroInk : colors.onSolid) : isGhostHero ? colors.onBrand : colors.ink;
  const labelColor = isPrimary
    ? colors.onSolid
    : isOnHero
      ? colors.onHeroInk
      : isGhostHero
        ? colors.onBrand
        : colors.ink;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        {
          borderColor: colors.line,
          backgroundColor: colors.panel,
        },
        isPrimary && { backgroundColor: colors.solid, borderColor: colors.solid },
        variant === "soft" && { backgroundColor: colors.brandSoft, borderColor: "transparent" },
        isOnHero && { backgroundColor: colors.onHeroBg, borderColor: "transparent" },
        isGhostHero && { backgroundColor: "transparent", borderColor: "rgba(255,255,255,0.45)" },
        (disabled || loading) && { opacity: 0.55 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={spinner} />
      ) : (
        <Text style={[styles.btnText, { color: labelColor }]} numberOfLines={2}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({
  label,
  secureTextEntry,
  style,
  ...props
}: { label: string } & TextInputProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.muted }]}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          placeholderTextColor={colors.muted}
          style={[
            styles.input,
            { borderColor: colors.line, backgroundColor: colors.panel, color: colors.ink },
            isPassword && styles.inputWithIcon,
            style,
          ]}
          secureTextEntry={isPassword ? !visible : false}
          {...props}
        />
        {isPassword ? (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            style={styles.eyeBtn}
            accessibilityRole="button"
            accessibilityLabel={visible ? "Hide password" : "Show password"}
            hitSlop={8}
          >
            {visible ? (
              <EyeOff size={18} color={colors.muted} strokeWidth={1.9} />
            ) : (
              <Eye size={18} color={colors.muted} strokeWidth={1.9} />
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.empty, { borderColor: colors.line, backgroundColor: colors.panel }]}>
      <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{text}</Text>
    </View>
  );
}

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
    tone === "blue" ? colors.skySoft : tone === "violet" ? colors.plumSoft : tone === "dark" ? colors.ink : colors.brandSoft;
  const fg =
    tone === "blue" ? colors.sky : tone === "violet" ? colors.plum : tone === "dark" ? colors.onBrand : colors.brandDeep;
  const r = Math.round(size * 0.36);
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: r, backgroundColor: bg }}
      />
    );
  }
  return (
    <View style={[styles.avatar, { backgroundColor: bg, width: size, height: size, borderRadius: r }]}>
      <Text style={[styles.avatarText, { color: fg, fontSize: Math.max(11, Math.round(size * 0.28)) }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: radius.xxl,
    padding: 20,
    overflow: "hidden",
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 24,
    marginTop: 6,
  },
  heroSub: { color: "rgba(255,255,255,0.78)", marginTop: 6, fontSize: 13, lineHeight: 18 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionHeadTitle: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 18,
    letterSpacing: -0.3,
  },
  quick: {
    flex: 1,
    minWidth: "46%",
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    gap: 6,
  },
  quickTitle: { fontSize: 13, fontWeight: "700" },
  quickSub: { fontSize: 10, lineHeight: 14 },
  kpi: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 20,
    padding: 13,
  },
  kpiIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  kpiDot: { width: 10, height: 10, borderRadius: 5 },
  kpiValue: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 22 },
  kpiLabel: { fontSize: 10, fontWeight: "600", marginTop: 4 },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  listSub: { fontSize: 11, marginTop: 2, lineHeight: 15, flexShrink: 1 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5, flexShrink: 0 },
  chipText: { fontSize: 10, fontWeight: "700" },
  btn: {
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginTop: 6,
    paddingHorizontal: 14,
  },
  btnText: { fontSize: 14, fontWeight: "700", textAlign: "center" },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  inputWrap: { position: "relative", justifyContent: "center" },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 14,
  },
  inputWithIcon: { paddingRight: 44 },
  eyeBtn: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  empty: {
    padding: 18,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: radius.lg,
    alignItems: "center",
  },
  avatar: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 12, fontWeight: "800" },
});
