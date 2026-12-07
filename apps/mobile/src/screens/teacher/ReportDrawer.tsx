/**
 * Drawer body "Student report" — exact port of the zip's `extraDrawer('report')` + `saveReport()`
 * (pages/extraDrawer.js, saveReport.js). "Share with parent" is a toggle (project rule).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import { InputField, SelectField, ToggleRow } from "./parts";

export type ReportValues = { type: string; rating: string; text: string; shared: boolean };

export type ReportDrawerProps = {
  onSave: (v: ReportValues) => void;
  onToast: (msg: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  type: "Report type",
  progress: "Progress report",
  behaviour: "Behaviour report",
  attendance: "Attendance concern",
  positive: "Positive recognition",
  rating: "Rating",
  excellent: "Excellent",
  good: "Good",
  improve: "Needs improvement",
  report: "Report",
  placeholder: "Strengths, areas to improve, next steps...",
  share: "Share with parent",
  save: "Save report",
  empty: "Write the report first",
};

export function ReportDrawer(p: ReportDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [type, setType] = useState(L.progress);
  const [rating, setRating] = useState(L.excellent);
  const [text, setText] = useState("");
  const [shared, setShared] = useState(true);
  return (
    <View>
      <SelectField
        label={L.type}
        value={type}
        options={[L.progress, L.behaviour, L.attendance, L.positive].map((v) => ({ value: v, label: v }))}
        onChange={setType}
      />
      <SelectField label={L.rating} value={rating} options={[L.excellent, L.good, L.improve].map((v) => ({ value: v, label: v }))} onChange={setRating} />
      <InputField label={L.report} value={text} onChangeText={setText} placeholder={L.placeholder} multiline />
      <ToggleRow label={L.share} value={shared} onValueChange={setShared} />
      <Button
        label={L.save}
        onPress={() => {
          const t = text.trim();
          if (!t) return p.onToast(L.empty);
          p.onSave({ type, rating, text: t, shared });
        }}
      />
    </View>
  );
}
