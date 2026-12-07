import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { TutorSessionCards } from "./TutorSessionCards";
import { DateSelector } from "../screens/wired/RoleCalendar";
import { shift, weekOf } from "../screens/wired/agendaDates";
import { Chip, Eyebrow, Title } from "./ui";

export function TutorCalendar({ refreshKey = 0 }: { refreshKey?: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [date, setDate] = useState(() => shift(new Date(),0));

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("nav.calendar")}</Title>

      <DateSelector date={date} select={setDate} next={weekOf(date)[0]! < weekOf(shift(new Date(),21))[0]!}/>

      <View style={styles.sectionHead}>
        <Text style={styles.dayTitle}>
          {date.toLocaleDateString(undefined,{dateStyle:"full"})}
        </Text>
        <Chip tone="blue">Day</Chip>
      </View>

      <TutorSessionCards date={date} refreshKey={refreshKey} showSectionHead={false} />
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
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
