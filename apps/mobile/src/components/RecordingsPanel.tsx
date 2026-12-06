import React from "react";
import { StyleSheet, Text, View } from "react-native";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import type { AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import { QuranTeacherMarkPanel } from "./quran/QuranTeacherMarkPanel";
import { Eyebrow, Title } from "./ui";

/** Real recordings surface: school teachers mark Quran submissions; students use Quran tab. */
export function RecordingsPanel({
  role,
  teacherKind,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const isSchoolTeacher = role === "teacher" && teacherKind !== "private";

  if (isSchoolTeacher) {
    return (
      <View>
        <Eyebrow>{t("more.recordings")}</Eyebrow>
        <Title>Quran recordings</Title>
        <Text style={[styles.hint, { color: colors.muted }]}>
          Student recitations submitted for marking appear below.
        </Text>
        <QuranTeacherMarkPanel />
      </View>
    );
  }

  if (role === "student") {
    return (
      <View>
        <Eyebrow>{t("more.recordings")}</Eyebrow>
        <Title>Your recordings</Title>
        <Text style={[styles.body, { color: colors.ink }]}>
          Record and send Quran from the Quran tab. Your teacher marks them there — nothing opens in a browser.
        </Text>
        <Text style={[styles.hint, { color: colors.muted }]}>
          Class lesson video recordings will appear here when your school publishes them.
        </Text>
      </View>
    );
  }

  return (
    <View>
      <Eyebrow>{t("more.recordings")}</Eyebrow>
      <Title>{t("more.recordings")}</Title>
      <Text style={[styles.hint, { color: colors.muted }]}>{t("more.no_recordings_body")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 12, lineHeight: 18, marginTop: 6, marginBottom: 10 },
  body: { fontSize: 15, lineHeight: 22, marginTop: 8 },
});
