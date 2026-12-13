import { Banknote, Users, Wallet } from "lucide-react-native";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { TutorOffering } from "../api/ops";
import { useI18n } from "../i18n";
import { classMetrics } from "../lib/tutorClassMetrics";
import { useTheme } from "../theme/ThemeContext";
import { toneColors } from "./ui";

const icons = [Banknote, Users, Wallet] as const;
const tones = ["brand", "amber", "blue"] as const;

export function TutorClassMetrics({ offering }: { offering: TutorOffering }) {
  const { locale, t } = useI18n();
  const { colors } = useTheme();
  const metrics = classMetrics(offering, locale);
  return (
    <View style={styles.grid}>
      {metrics.map((metric, i) => {
        const Icon = icons[i]!;
        const { bg, fg } = toneColors(colors, tones[i]!);
        const label = t(`classes.${metric.key}`);
        const spoken = metric.value === "—" ? t("classes.unavailable") : metric.key === "booked"
          ? metric.value.replace("/", ` ${t("classes.out_of")} `) : `${metric.value} ${metric.currency}`;
        return (
          <View key={metric.key} accessible accessibilityRole="text"
            accessibilityLabel={`${label}: ${spoken}`}
            style={[styles.card, { borderColor: colors.line, backgroundColor: colors.panel }]}>
            <View style={styles.top}>
              <View style={[styles.icon, { backgroundColor: bg }]}><Icon size={16} color={fg} /></View>
              {metric.currency ? <Text style={{ color: colors.ink, fontWeight: "700" }}>{metric.currency}</Text> : null}
            </View>
            <Text selectable numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: colors.ink }]}>{metric.value}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "nowrap", gap: 6 },
  card: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 16, paddingHorizontal: 6, paddingVertical: 8, gap: 4 },
  top: { flexDirection: "row", alignItems: "center", gap: 5 },
  icon: { width: 23, height: 23, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  value: { fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"], writingDirection: "ltr" },
});
