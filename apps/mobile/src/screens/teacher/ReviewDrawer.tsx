/**
 * Drawer body "Review submission" — exact port of the zip's `reviewForm()` (pages/reviewForm.js).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button, Card } from "../../components/ui";
import { Btn, H3, InputField, Muted, SelectField } from "./parts";

export type ReviewDrawerProps = {
  fileName: string;
  fileMeta: string;
  onDownload: () => void;
  onSubmit: (v: { grade: string; feedback: string }) => void;
  defaultFeedback?: string;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  download: "Download",
  grade: "Grade",
  excellent: "Excellent",
  good: "Good",
  needsWork: "Needs work",
  feedback: "Teacher feedback",
  submit: "Return feedback",
};

export function ReviewDrawer(p: ReviewDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [grade, setGrade] = useState(L.excellent);
  const [feedback, setFeedback] = useState(p.defaultFeedback ?? "Great reading. Please work on the highlighted pronunciation.");
  return (
    <View>
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <H3>{p.fileName}</H3>
            <Muted>{p.fileMeta}</Muted>
          </View>
          <Btn label={L.download} onPress={p.onDownload} />
        </View>
      </Card>
      <SelectField
        label={L.grade}
        value={grade}
        options={[L.excellent, L.good, L.needsWork].map((v) => ({ value: v, label: v }))}
        onChange={setGrade}
        style={{ marginTop: 12 }}
      />
      <InputField label={L.feedback} value={feedback} onChangeText={setFeedback} multiline />
      <Button label={L.submit} onPress={() => p.onSubmit({ grade, feedback })} />
    </View>
  );
}
