import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { TutorSessionCards } from "./TutorSessionCards";
import { TutorAction } from "./TutorSessionOverlays";
import { tutorLocale } from "../screens/tutor/sessionLocale";
import { dateKey, shift, weekOf } from "../screens/wired/agendaDates";
import { Eyebrow, Title } from "./ui";

export function TutorCalendar({ refreshKey = 0 }: { refreshKey?: number }) {
  const { t, locale, isRtl } = useI18n();
  const { colors } = useTheme();
  const L = tutorLocale(locale);
  const [today, setToday] = useState(() => shift(new Date(), 0));
  const [picked, setPicked] = useState<Date | null>(null);
  const date = picked ?? today;
  const onToday = useCallback((d: Date) => setToday(old => dateKey(d) === dateKey(old) ? old : d), []);
  const days = weekOf(date);

  return (
    <View style={{ direction: isRtl ? "rtl" : "ltr", gap: 12 }}>
      <Eyebrow>{L.eyebrow}</Eyebrow>
      <Title>{t("nav.calendar")}</Title>
      <View style={styles.controls}>
        <TutorAction label={L.previousWeek} onPress={() => setPicked(shift(date, -7))} />
        <TutorAction label={L.today} onPress={() => setPicked(null)} />
        <TutorAction label={L.nextWeek} onPress={() => setPicked(shift(date, 7))} />
      </View>
      <View style={styles.days}>
        {days.map(day => {
          const selected = dateKey(date) === dateKey(day);
          const color = selected ? colors.onSelect : colors.ink;
          return (
            <Pressable key={dateKey(day)} onPress={() => setPicked(day)}
              accessibilityRole="button" accessibilityLabel={L.fullDate.format(day)}
              accessibilityState={{ selected }} style={({ pressed }) => [styles.day, {
                backgroundColor: selected ? colors.select : colors.panel,
                borderColor: dateKey(today) === dateKey(day) ? colors.brand : colors.line,
                opacity: pressed ? 0.8 : 1,
              }]}>
              <Text style={{ color, fontSize: 13 }}>{L.shortDay.format(day)}</Text>
              <Text style={{ color, fontSize: 16, fontWeight: "700" }}>{L.dayNumber.format(day)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.dayTitle, { color: colors.ink }]}>
        {L.fullDate.format(date)}
      </Text>
      <TutorSessionCards date={date} refreshKey={refreshKey} showSectionHead={false} onToday={onToday} />
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 6 },
  days: { flexDirection: "row", gap: 3 },
  day: { flex: 1, minHeight: 52, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dayTitle: { marginTop: 8, fontWeight: "700", fontSize: 18 },
});
