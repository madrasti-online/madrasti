import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { Homework } from "../../api/learning";
import { selfStudyApi, type SelfStudyToday } from "../../api/selfStudy";
import { SelfStudyHomePanel } from "../../components/SelfStudyHomePanel";
import { Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";
import type { ChildModeChild } from "../../auth/AuthContext";

export function ParentChildStudy({
  child,
  homework = [],
  mode,
}: {
  child: ChildModeChild;
  homework?: Homework[];
  mode?: "school" | "self_study" | "tutor" | null;
}) {
  const { colors } = useTheme();
  const { t, isRtl } = useI18n();
  const align = isRtl ? ("right" as const) : ("left" as const);
  const [today, setToday] = useState<SelfStudyToday | null>(null);
  const childHomework = homework.filter(
    (row) => !row.student_ids || !child.studentId || row.student_ids.includes(child.studentId),
  );

  useEffect(() => {
    if (!child.learnerId) {
      setToday(null);
      return;
    }
    void selfStudyApi.today(child.learnerId).then(setToday).catch(() => setToday(null));
  }, [child.learnerId]);

  const showSelf =
    mode === "self_study" ||
    (!mode && child.learnerId && (child.self === "arabic" || child.self === "quran" || child.self === "both"));
  if (showSelf && child.learnerId) {
    return <SelfStudyHomePanel learnerId={child.learnerId} childName={child.name} />;
  }
  if (mode === "self_study") {
    return (
      <View style={{ gap: 10 }}>
        <Eyebrow>{t("parent.mode_self")}</Eyebrow>
        <Title>{t("parent.hello").replace("{name}", child.name.split(" ")[0] || child.name)}</Title>
        <Card>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, textAlign: align }}>{t("parent.start_self")}</Text>
        </Card>
      </View>
    );
  }
  if (mode === "tutor") {
    return (
      <View style={{ gap: 10 }}>
        <Eyebrow>{t("parent.child_mode")}</Eyebrow>
        <Title>{t("parent.hello").replace("{name}", child.name.split(" ")[0] || child.name)}</Title>
        <Card>
          <Eyebrow>{t("parent.mode_tutor")}</Eyebrow>
          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4, textAlign: align }}>{t("parent.tutor_today")}</Text>
        </Card>
      </View>
    );
  }

  const title = child.school
    ? t("parent.school_today")
    : child.self === "quran"
      ? t("parent.quran_today")
      : child.self === "arabic"
        ? t("parent.arabic_today")
        : t("parent.lesson_today");

  return (
    <View style={{ gap: 10 }}>
      <Eyebrow>{t("parent.child_mode")}</Eyebrow>
      <Title>{t("parent.hello").replace("{name}", child.name.split(" ")[0] || child.name)}</Title>
      <Card>
        <Eyebrow>{child.school ? t("parent.mode_school") : t("parent.mode_self")}</Eyebrow>
        <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4, textAlign: align }}>{title}</Text>
        <Text style={{ color: colors.muted, marginTop: 6, textAlign: align }}>
          {today?.primary?.why ||
            (child.username
              ? t("parent.signed_in_as").replace("{name}", child.username)
              : t("parent.need_login"))}
        </Text>
      </Card>
      {child.school ? (
        childHomework.length ? (
          childHomework.slice(0, 4).map((row) => (
            <Card key={row.id}>
              <Text style={{ fontWeight: "800", color: colors.ink, textAlign: align }}>{row.title}</Text>
              <Text style={{ color: colors.muted, marginTop: 4, textAlign: align }}>
                {[row.class_name, row.due_on].filter(Boolean).join(" · ")}
              </Text>
            </Card>
          ))
        ) : (
          <Card>
            <Text style={{ color: colors.muted, textAlign: align }}>{t("parent.no_homework")}</Text>
          </Card>
        )
      ) : (
        <Card>
          <Text style={{ color: colors.muted, textAlign: align }}>{t("parent.need_self")}</Text>
        </Card>
      )}
    </View>
  );
}
