/**
 * Student · My learning — Classes layout with a School / Arabic / Quran submenu.
 * School keeps the zip `studentClasses()` cards. Arabic and Quran open below the menu.
 */
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { quranApi } from "../../api/quran";
import { selfStudyApi } from "../../api/selfStudy";
import { useI18n } from "../../i18n";
import { useFocusMode } from "../self/learning/focusMode";
import { LiveLearn } from "../self/learning/LiveLearn";
import { LiveQuran } from "../self/learning/LiveQuran";
import { useTheme } from "../../theme/ThemeContext";
import { Greeting, Muted, Section, StudentPage, Btn } from "./parts";
import { StudentClasses, type StudentClassRow } from "./StudentClasses";
import { StudentSubjectMenu, type StudentSubject } from "./StudentSubjectMenu";

export function StudentMyLearning({
  enrolled,
  classes,
  onCalendar,
  onOpenClass,
  onJoinTutor,
  onTestClassroom,
  onSendAbsence,
  onHomework,
}: {
  enrolled: boolean;
  classes: StudentClassRow[];
  onCalendar: () => void;
  onOpenClass?: (id: string) => void;
  onJoinTutor: () => void;
  onTestClassroom?: () => void;
  onSendAbsence?: (row: { id: string; name: string }, reason: string) => Promise<void> | void;
  onHomework: () => void;
}) {
  const { t, isRtl } = useI18n();
  const { colors } = useTheme();
  const [subject, setSubject] = useState<StudentSubject>(enrolled ? "school" : "arabic");
  const [picked, setPicked] = useState(false);
  const active: StudentSubject = enrolled || subject !== "school" ? subject : "arabic";
  const focus = useFocusMode();

  useEffect(() => {
    if (picked) return;
    if (enrolled) {
      setSubject("school");
      return;
    }
    let alive = true;
    void Promise.all([selfStudyApi.me().catch(() => null), quranApi.meToday().catch(() => null)]).then(([me, today]) => {
      if (!alive || picked) return;
      const arabic = Boolean(me?.entitlements?.arabic_access);
      const quran = Boolean(me?.entitlements?.quran_access || today);
      setSubject(!arabic && quran ? "quran" : "arabic");
    });
    return () => {
      alive = false;
    };
  }, [enrolled, picked]);

  return (
    <StudentPage>
      {focus ? null : (
        <>
          <Greeting eyebrow={t("student.learn")} title={t("student.my_learning")} right={<Btn label={t("nav.calendar")} onPress={onCalendar} />} />
          {active === "quran" ? (
            <Pressable
              onPress={() => {
                setPicked(true);
                setSubject(enrolled ? "school" : "arabic");
              }}
              accessibilityRole="button"
              style={{ marginTop: 12, alignSelf: isRtl ? "flex-end" : "flex-start" }}
            >
              <Text style={{ color: colors.brand, fontWeight: "800", textAlign: isRtl ? "right" : "left" }}>{t("onboarding.back")}</Text>
            </Pressable>
          ) : (
          <StudentSubjectMenu
            enrolled={enrolled}
            value={active}
            onChange={(next) => {
              setPicked(true);
              setSubject(next);
            }}
          />
          )}
        </>
      )}
      <Section>
        {active === "school" ? (
          <View>
            <StudentClasses
              hideHeader
              labels={{ join: t("student.join"), absence: t("student.absence"), calendar: t("nav.calendar") }}
              classes={classes}
              onCalendar={onCalendar}
              onOpenClass={onOpenClass}
              onTestClassroom={onTestClassroom}
              onSendAbsence={onSendAbsence}
            />
            {!classes.length ? <Muted>{t("student.no_school_classes")}</Muted> : null}
          </View>
        ) : null}
        {active === "arabic" ? <LiveLearn initialTab="arabic" lockTab /> : null}
        {active === "quran" ? <LiveQuran /> : null}
      </Section>
    </StudentPage>
  );
}
