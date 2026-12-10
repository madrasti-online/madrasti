import { Banknote, Users, Wallet } from "lucide-react-native";
import React, { useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { TutorOffering } from "../api/ops";
import { useI18n } from "../i18n";
import { classMetrics, metricColumns } from "../lib/tutorClassMetrics";
import { useTheme } from "../theme/ThemeContext";
import { toneColors } from "./ui";

const icons = [Banknote, Users, Wallet] as const;
const tones = ["brand", "amber", "blue"] as const;

export function TutorClassMetrics({ offering }: { offering: TutorOffering }) {
  const { locale, t } = useI18n();
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const metrics = classMetrics(offering, locale);
  const columns = metricColumns(width, fontScale, Math.max(...metrics.map(m => m.value.length)));
  const basis = width ? Math.floor((width - 6 * (columns - 1)) / columns) : "100%";
  return (
    <View style={styles.grid} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      {metrics.map((metric, i) => {
        const Icon = icons[i]!;
        const { bg, fg } = toneColors(colors, tones[i]!);
        const label = t(`classes.${metric.key}`);
        const spoken = metric.value === "—" ? t("classes.unavailable") : metric.key === "booked"
          ? metric.value.replace("/", ` ${t("classes.out_of")} `) : `${metric.value} ${metric.currency}`;
        return (
          <View key={metric.key} accessible accessibilityRole="text"
            accessibilityLabel={`${label}: ${spoken}`}
            style={[styles.card, { flexBasis: basis, borderColor: colors.line, backgroundColor: colors.panel }]}>
            <View style={styles.top}>
              <View style={[styles.icon, { backgroundColor: bg }]}><Icon size={16} color={fg} /></View>
              {metric.currency ? <Text style={{ color: colors.ink, fontWeight: "700" }}>{metric.currency}</Text> : null}
            </View>
            <Text selectable style={[styles.value, { color: colors.ink }]}>{metric.value}</Text>
            <Text style={{ fontSize: 12, color: colors.muted }}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  card: { minWidth: 0, flexGrow: 1, borderWidth: 1, borderRadius: 16, padding: 9, gap: 5 },
  top: { flexDirection: "row", alignItems: "center", gap: 5 },
  icon: { width: 23, height: 23, borderRadius: 8, justifyContent: "center", alignItems: "center" },
  value: { fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"], writingDirection: "ltr" },
});
