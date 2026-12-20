/** Student progress sections filled from school reports plus self-study and Quran APIs. */
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { quranApi } from "../../api/quran";
import { selfStudyApi, type SelfStudyHomeProgress } from "../../api/selfStudy";
import type { ProgressRow } from "../../api/learning";
import { useI18n } from "../../i18n";
import { StudentProgress, type StudentProgressSection } from "./StudentProgress";

export function StudentLiveProgress({
  reports,
  schoolReports,
  onDownload,
  reportStatus,
}: {
  reports: ProgressRow[];
  schoolReports: StudentProgressSection["reports"];
  onDownload: (id: string) => void;
  reportStatus: string;
}) {
  const { t } = useI18n();
  const [home, setHome] = useState<SelfStudyHomeProgress | null>(null);
  const [quranLine, setQuranLine] = useState("");

  useEffect(() => {
    let alive = true;
    void (async () => {
      const me = await selfStudyApi.me().catch(() => null);
      if (me?.learner?.id) {
        const hp = await selfStudyApi.homeProgress(me.learner.id).catch(() => null);
        if (alive) setHome(hp);
      }
      const prog = await quranApi.meProgress().catch(() => null);
      if (!alive || !prog) return;
      const mastered = Number(prog.by_status && typeof prog.by_status === "object" ? (prog.by_status as Record<string, number>).mastered || 0 : 0);
      const total = Number(prog.total_cards || 0);
      setQuranLine(total ? `${mastered} / ${total}` : "");
    })();
    return () => {
      alive = false;
    };
  }, []);

  const top = reports[0];
  const arabicPct = home && home.total > 0 ? Math.round((home.done / home.total) * 100) : undefined;
  const quranTarget = home?.quran?.target_verses || 0;
  const quranPct = quranTarget > 0 ? Math.round(((home?.quran?.practised || 0) / quranTarget) * 100) : undefined;

  const sections: StudentProgressSection[] = [
    {
      title: t("student.progress_school"),
      course: {
        subject: top?.class_name || "school",
        subjectLabel: t("student.school"),
        title: top?.title || t("student.progress_school"),
        summary: top?.summary || top?.score_label || t("student.school"),
        percent: top?.percent,
      },
      reports: schoolReports,
    },
    {
      title: t("student.progress_arabic"),
      course: {
        subject: "arabic",
        subjectLabel: t("student.arabic"),
        title: home?.placement_level || t("student.arabic_plan"),
        summary: home ? `${home.done} / ${home.total}` : t("student.arabic_today"),
        percent: arabicPct,
      },
    },
    {
      title: t("student.progress_quran"),
      course: {
        subject: "quran",
        subjectLabel: t("student.quran"),
        title: home?.quran?.surah || t("student.quran"),
        summary: home?.quran?.recent || quranLine || t("student.quran_homework"),
        percent: quranPct,
      },
    },
  ];

  return (
    <View>
      <StudentProgress
        labels={{ eyebrow: t("student.learn"), title: t("nav.progress") }}
        sections={sections}
        onDownload={onDownload}
      />
      {reportStatus ? <Text>{reportStatus}</Text> : null}
    </View>
  );
}
