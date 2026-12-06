import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { TutorSessionCards } from "./TutorSessionCards";
import { Chip, Eyebrow, Title } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function weekDates(anchor = new Date()) {
  const start = new Date(anchor);
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

export function TutorCalendar({ refreshKey = 0 }: { refreshKey?: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const dates = useMemo(() => weekDates(new Date()), []);
  const [day, setDay] = useState(new Date().getDay());

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("nav.calendar")}</Title>

      <View style={styles.week}>
        {dates.map((d, i) => (
          <Pressable
            key={d.toISOString()}
            onPress={() => setDay(i)}
            style={[styles.dayBtn, day === i && styles.dayOn]}
            accessibilityRole="button"
            accessibilityState={{ selected: day === i }}
          >
            <Text style={[styles.dayLabel, day === i && styles.dayLabelOn]}>{DAYS[i]}</Text>
            <Text style={[styles.dayNum, day === i && styles.dayLabelOn]}>{d.getDate()}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionHead}>
        <Text style={styles.dayTitle}>
          {DAYS[day]} {dates[day]?.getDate()}
        </Text>
        <Chip tone="blue">Day</Chip>
      </View>

      <TutorSessionCards filterDay={day} refreshKey={refreshKey} showSectionHead={false} />
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    week: { flexDirection: "row", gap: 4, marginTop: 14 },
    dayBtn: {
      flex: 1,
      minHeight: 58,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 6,
    },
    dayOn: { backgroundColor: colors.select, borderColor: colors.select },
    dayLabel: { fontSize: 11, fontWeight: "700", color: colors.ink },
    dayNum: { fontSize: 14, fontWeight: "800", color: colors.ink, marginTop: 4 },
    dayLabelOn: { color: colors.onSelect },
    sectionHead: {
      marginTop: 18,
      marginBottom: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    dayTitle: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink },
  });
}
