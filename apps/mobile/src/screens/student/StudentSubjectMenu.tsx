/** Subject submenu for student My learning and Tasks: School (if enrolled), Arabic, Quran. */
import React from "react";

import { useI18n } from "../../i18n";
import { Segment } from "./parts";

export type StudentSubject = "school" | "arabic" | "quran";

export function StudentSubjectMenu({
  enrolled,
  value,
  onChange,
}: {
  enrolled: boolean;
  value: StudentSubject;
  onChange: (id: StudentSubject) => void;
}) {
  const { t } = useI18n();
  const options = [
    ...(enrolled ? [{ id: "school" as const, label: t("student.school") }] : []),
    { id: "arabic" as const, label: t("student.arabic") },
    { id: "quran" as const, label: t("student.quran") },
  ];
  const current = options.some((o) => o.id === value) ? value : options[0]!.id;
  return <Segment style={{ marginTop: 16 }} value={current} onChange={onChange} options={options} />;
}
