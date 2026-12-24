import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { Homework } from "../../api/learning";
import { selfStudyApi, type SelfStudyToday } from "../../api/selfStudy";
import { SelfStudyHomePanel } from "../../components/SelfStudyHomePanel";
import { Card, Eyebrow, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";
import type { ChildModeChild } from "../../auth/AuthContext";

export function ParentChildStudy({ child, homework = [] }: { child: ChildModeChild; homework?: Homework[] }) {
  const { colors } = useTheme();
  const { t } = useI18n();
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

  if (child.learnerId && (child.self === "arabic" || child.self === "quran" || child.self === "both")) {
    return <SelfStudyHomePanel learnerId={child.learnerId} childName={child.name} />;
  }

  const title = child.school
    ? "Today’s school work"
    : child.self === "quran"
      ? "Today’s Quran practice"
      : child.self === "arabic"
        ? "Today’s Arabic lesson"
        : "Today’s lesson";

  return (
    <View style={{ gap: 10 }}>
      <Eyebrow>{t("parent.child_mode")}</Eyebrow>
      <Title>{t("parent.hello").replace("{name}", child.name.split(" ")[0] || child.name)}</Title>
      <Card>
        <Eyebrow>{child.school ? "School" : "Self study"}</Eyebrow>
        <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 18, marginTop: 4 }}>{title}</Text>
        <Text style={{ color: colors.muted, marginTop: 6 }}>
          {today?.primary?.why || (child.username ? `Signed in as ${child.username}` : "This child needs a login to study.")}
        </Text>
      </Card>
      {child.school ? (
        childHomework.length ? (
          childHomework.slice(0, 4).map((row) => (
            <Card key={row.id}>
              <Text style={{ fontWeight: "800", color: colors.ink }}>{row.title}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {[row.class_name, row.due_on].filter(Boolean).join(" · ")}
              </Text>
            </Card>
          ))
        ) : (
          <Card>
            <Text style={{ color: colors.muted }}>{t("parent.no_homework")}</Text>
          </Card>
        )
      ) : (
        <Card>
          <Text style={{ color: colors.muted }}>{t("parent.need_self")}</Text>
        </Card>
      )}
    </View>
  );
}
