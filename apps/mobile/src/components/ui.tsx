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
import { colors, heroColors, type AppRole } from "../theme/colors";
import { radius, space } from "../theme/spacing";

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Hero({
  role,
  eyebrow,
  title,
  subtitle,
  children,
}: {
  role: AppRole;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  const [a, b] = heroColors(role);
  return (
    <LinearGradient colors={[a, b]} style={styles.hero}>
      {eyebrow ? <Text style={styles.heroEyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.heroTitle}>{title}</Text>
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
  const iconBg = tone === "saffron" ? colors.saffronSoft : tone === "sky" ? colors.skySoft : colors.brandSoft;
  const iconFg = tone === "saffron" ? colors.saffronInk : tone === "sky" ? colors.sky : colors.brand;
  return (
    <View style={styles.kpi}>
      <View style={[styles.kpiIcon, { backgroundColor: iconBg }]}>
        {Icon ? (
          <Icon size={15} color={iconFg} strokeWidth={1.9} />
        ) : (
          <View style={[styles.kpiDot, { backgroundColor: iconFg }]} />
        )}
      </View>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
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
  const body = (
    <View style={styles.listItem}>
      <View style={styles.listBody}>
        <Text style={styles.listTitle}>{title}</Text>
        {subtitle ? <Text style={styles.listSub}>{subtitle}</Text> : null}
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

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "soft";
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        variant === "primary" && styles.btnPrimary,
        variant === "soft" && styles.btnSoft,
        (disabled || loading) && { opacity: 0.55 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? colors.onBrand : colors.ink} />
      ) : (
        <Text style={[styles.btnText, variant === "primary" && { color: colors.onBrand }]} numberOfLines={2}>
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
  const [visible, setVisible] = useState(false);
  const isPassword = Boolean(secureTextEntry);

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.inputWrap}>
        <TextInput
          placeholderTextColor={colors.muted}
          style={[styles.input, isPassword && styles.inputWithIcon, style]}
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
            {visible ? <EyeOff size={18} color={colors.muted} strokeWidth={1.9} /> : <Eye size={18} color={colors.muted} strokeWidth={1.9} />}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.muted}>{text}</Text>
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
  const bg =
    tone === "blue" ? colors.skySoft : tone === "violet" ? colors.plumSoft : tone === "dark" ? colors.ink : colors.brandSoft;
  const fg =
    tone === "blue" ? colors.sky : tone === "violet" ? colors.plum : tone === "dark" ? colors.onBrand : colors.brandDeep;
  const radius = Math.round(size * 0.36);
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: bg }}
      />
    );
  }
  return (
    <View style={[styles.avatar, { backgroundColor: bg, width: size, height: size, borderRadius: radius }]}>
      <Text style={[styles.avatarText, { color: fg, fontSize: Math.max(11, Math.round(size * 0.28)) }]}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.lg, paddingBottom: 110 },
  eyebrow: {
    fontSize: 11,
    color: colors.brand,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1.4,
  },
  title: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 28,
    lineHeight: 30,
    color: colors.ink,
    letterSpacing: -0.6,
    marginTop: 4,
  },
  muted: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  card: {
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
  hero: {
    borderRadius: radius.xxl,
    padding: 20,
    overflow: "hidden",
  },
  heroEyebrow: {
    color: colors.saffron,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  heroTitle: {
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 24,
    color: colors.onBrand,
    marginTop: 6,
  },
  heroSub: { color: "rgba(255,255,255,0.78)", marginTop: 6, fontSize: 13, lineHeight: 18 },
  kpi: {
    flex: 1,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: 13,
  },
  kpiIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  kpiDot: { width: 10, height: 10, borderRadius: 5 },
  kpiValue: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 22, color: colors.ink },
  kpiLabel: { fontSize: 10, color: colors.muted, fontWeight: "600", marginTop: 4 },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  listBody: { flex: 1, minWidth: 0 },
  listTitle: { fontSize: 13, fontWeight: "700", color: colors.ink, flexShrink: 1 },
  listSub: { fontSize: 11, color: colors.muted, marginTop: 2, lineHeight: 15, flexShrink: 1 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 5, flexShrink: 0 },
  chipText: { fontSize: 10, fontWeight: "700" },
  btn: {
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    marginTop: 6,
    paddingHorizontal: 14,
  },
  btnPrimary: { backgroundColor: colors.ink, borderColor: colors.ink },
  btnSoft: { backgroundColor: colors.brandSoft, borderColor: "transparent" },
  btnText: { fontSize: 14, fontWeight: "700", color: colors.ink, textAlign: "center" },
  field: { marginBottom: 12 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.muted,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  inputWrap: { position: "relative", justifyContent: "center" },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.ink,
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
    borderColor: colors.line,
    borderRadius: radius.lg,
    alignItems: "center",
    backgroundColor: colors.panel,
  },
  avatar: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 12, fontWeight: "800" },
});
