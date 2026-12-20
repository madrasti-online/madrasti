/**
 * Student · My learning — Classes layout with a School / Arabic / Quran submenu.
 * School keeps the zip `studentClasses()` cards. Arabic and Quran open below the menu.
 */
import React, { useState } from "react";
import { View } from "react-native";

import { useI18n } from "../../i18n";
import { useFocusMode } from "../self/learning/focusMode";
import { LiveLearn } from "../self/learning/LiveLearn";
import { LiveQuran } from "../self/learning/LiveQuran";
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
  const { t } = useI18n();
  const [subject, setSubject] = useState<StudentSubject>(enrolled ? "school" : "arabic");
  const active: StudentSubject = enrolled || subject !== "school" ? subject : "arabic";
  const focus = useFocusMode();

  return (
    <StudentPage>
      {focus ? null : (
        <>
          <Greeting eyebrow={t("student.learn")} title={t("student.my_learning")} right={<Btn label={t("nav.calendar")} onPress={onCalendar} />} />
          <StudentSubjectMenu enrolled={enrolled} value={active} onChange={setSubject} />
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
