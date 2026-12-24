/** Student · Tasks — same School / Arabic / Quran submenu as My learning. */
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { quranApi } from "../../api/quran";
import type { Homework } from "../../api/learning";
import { StudentHomeworkPanel } from "../../components/StudentHomeworkPanel";
import { useI18n } from "../../i18n";
import { useFocusMode } from "../self/learning/focusMode";
import { LiveQuran } from "../self/learning/LiveQuran";
import { TutorWorkPanel } from "../wired/TutorWorkPanel";
import { Card, Greeting, ListItem, Muted, Section, StudentPage } from "./parts";
import { StudentSubjectMenu, type StudentSubject } from "./StudentSubjectMenu";

export function StudentTasks({
  enrolled,
  homework,
  onChanged,
  refresh,
  studentId,
}: {
  enrolled: boolean;
  homework: Homework[];
  onChanged: () => void | Promise<void>;
  refresh: number;
  studentId?: number | null;
}) {
  const { t } = useI18n();
  const [subject, setSubject] = useState<StudentSubject>(enrolled ? "school" : "arabic");
  const active: StudentSubject = enrolled || subject !== "school" ? subject : "arabic";
  const [quran, setQuran] = useState<Array<Record<string, unknown>>>([]);
  const [openHw, setOpenHw] = useState<number | null>(null);
  const focus = useFocusMode();

  useEffect(() => {
    let alive = true;
    void quranApi
      .studentHomework()
      .then((res) => {
        if (alive) setQuran(res.assignments || []);
      })
      .catch(() => {
        if (alive) setQuran([]);
      });
    return () => {
      alive = false;
    };
  }, [refresh]);

  if (openHw) {
    return <LiveQuran homeworkId={openHw} onClosePlayer={() => setOpenHw(null)} />;
  }

  return (
    <StudentPage>
      {focus ? null : (
        <>
          <Greeting eyebrow={t("nav.tasks")} title={t("student.my_tasks")} />
          <StudentSubjectMenu enrolled={enrolled} value={active} onChange={setSubject} />
        </>
      )}
      <Section>
        {active === "school" ? <StudentHomeworkPanel homework={homework} onChanged={onChanged} subject="school" embedded studentId={studentId} /> : null}
        {active === "arabic" ? (
          <View>
            <StudentHomeworkPanel homework={homework} onChanged={onChanged} subject="arabic" embedded studentId={studentId} />
            <TutorWorkPanel refresh={refresh} />
          </View>
        ) : null}
        {active === "quran" ? (
          <Card>
            {quran.map((row, i) => (
              <ListItem
                key={String(row.id ?? i)}
                icon="mic"
                tone="good"
                title={String(row.title || row.surah || t("student.quran_homework"))}
                subtitle={[row.ayahs, row.due_on || row.due].filter(Boolean).map(String).join(" · ") || t("student.quran_homework")}
                last={i === quran.length - 1}
                onPress={() => {
                  const id = Number(row.id);
                  if (id) setOpenHw(id);
                }}
              />
            ))}
            {!quran.length ? <Muted>{t("student.quran_homework")}</Muted> : null}
          </Card>
        ) : null}
      </Section>
    </StudentPage>
  );
}
