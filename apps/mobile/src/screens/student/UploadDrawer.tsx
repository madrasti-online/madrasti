/** Drawer `upload` content — the zip's `uploadForm()` (opened from the student home "Open" button). */
import React from "react";
import { View } from "react-native";

import { Btn, Card, FileField, H3, Muted, TextField } from "./parts";

/** `openDrawer('upload')` head. */
export const uploadDrawerHead = { title: "Upload submission", subtitle: "Arabic Reading · due Friday" };

export type UploadDrawerProps = {
  /** "Arabic Reading · Pages 24–28" */
  homeworkTitle: string;
  fileName?: string | null;
  onPickFile: () => void;
  onDownload: () => void;
  comment: string;
  onComment: (v: string) => void;
  onSubmit: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  hint: "Download the worksheet, complete it, then upload your work.",
  download: "Download homework",
  file: "Your file",
  comment: "Comment",
  commentPlaceholder: "Optional note for your teacher",
  submit: "Submit homework",
};

export function UploadDrawer(p: UploadDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <Card pad="drawer">
        <H3>{p.homeworkTitle}</H3>
        <Muted style={{ marginTop: 4 }}>{L.hint}</Muted>
        <Btn variant="soft" label={L.download} onPress={p.onDownload} style={{ marginTop: 10 }} />
      </Card>
      <FileField label={L.file} fileName={p.fileName} onPick={p.onPickFile} style={{ marginTop: 12 }} />
      <TextField label={L.comment} multiline value={p.comment} onChangeText={p.onComment} placeholder={L.commentPlaceholder} />
      <Btn variant="primary" full label={L.submit} onPress={p.onSubmit} />
    </View>
  );
}
