/**
 * Generic drawer bodies — exact ports of the zip's `uploadForm()`, `appStatesForm()`, `classroomStateForm()`
 * (+ `liveTiming()`) and `messageForm()`. Titles/subtitles for the Drawer shell are exported next to each.
 */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button, Card, Chip } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, FileField, H2, H3, Muted, SelectField, TextAreaField } from "./parts";

/* ---------------- uploadForm ---------------- */

export const uploadFormLabels = {
  title: "Upload submission",
  sub: "Arabic Reading · due Friday",
  heading: "Arabic Reading · Pages 24–28",
  text: "Download the worksheet, complete it, then upload your work.",
  download: "Download homework",
  file: "Your file",
  comment: "Comment",
  commentPlaceholder: "Optional note for your teacher",
  submit: "Submit homework",
};

/** `.card.pad` (14/16 in drawers) with h3, muted, soft "Download homework"; file + comment fields; full submit. */
export function UploadForm({
  fileName,
  onPickFile,
  onDownload,
  onSubmit,
  labels,
}: {
  fileName?: string | null;
  onPickFile: () => void;
  onDownload: () => void;
  onSubmit: (comment: string) => void;
  labels?: Partial<typeof uploadFormLabels>;
}) {
  const L = { ...uploadFormLabels, ...(labels || {}) };
  const [comment, setComment] = useState("");
  return (
    <View>
      <Card>
        <H3>{L.heading}</H3>
        <Muted style={{ marginTop: 4 }}>{L.text}</Muted>
        <Btn variant="soft" label={L.download} onPress={onDownload} style={{ marginTop: 10 }} />
      </Card>
      <View style={{ marginTop: 12 }}>
        <FileField label={L.file} fileName={fileName} onPick={onPickFile} />
      </View>
      <TextAreaField label={L.comment} placeholder={L.commentPlaceholder} value={comment} onChangeText={setComment} />
      <Button label={L.submit} onPress={() => onSubmit(comment)} />
    </View>
  );
}

/* ---------------- appStatesForm ---------------- */

export const appStatesLabels = {
  title: "App states",
  sub: "Offline, empty, failed and permission states",
  offline: "Offline",
  offlineText: "You are offline. Previously downloaded homework and schedule remain available.",
  retry: "Retry",
  empty: "Empty state",
  emptyText: "No homework due. You are all caught up.",
  failed: "Upload failed",
  failedText: "Your file was not uploaded. Keep it queued and retry when the connection improves.",
  retryUpload: "Retry upload",
  denied: "Permission denied",
  deniedText: "This action is not available for your current role or course permissions.",
};

/** Four `.card.pad` blocks (h3 + muted, `.btn.full` retry buttons), `.section` spacing 22. */
export function AppStatesForm({
  onRetry,
  onRetryUpload,
  labels,
}: {
  onRetry: () => void;
  onRetryUpload: () => void;
  labels?: Partial<typeof appStatesLabels>;
}) {
  const L = { ...appStatesLabels, ...(labels || {}) };
  return (
    <View>
      <Card>
        <H3>{L.offline}</H3>
        <Muted>{L.offlineText}</Muted>
        <Btn full label={L.retry} onPress={onRetry} />
      </Card>
      <Card style={styles.section}>
        <H3>{L.empty}</H3>
        <Muted>{L.emptyText}</Muted>
      </Card>
      <Card style={styles.section}>
        <H3>{L.failed}</H3>
        <Muted>{L.failedText}</Muted>
        <Btn full label={L.retryUpload} onPress={onRetryUpload} />
      </Card>
      <Card style={styles.section}>
        <H3>{L.denied}</H3>
        <Muted>{L.deniedText}</Muted>
      </Card>
    </View>
  );
}

/* ---------------- classroomStateForm ---------------- */

export const classroomLabels = {
  title: "Online classroom",
  sub: "BigBlueButton class journey",
  notLive: "Class is not live",
  notLiveText: "Check your calendar for the next lesson.",
  live: "Live",
  elapsed: "Elapsed",
  remaining: "Remaining",
  preview: "Classroom preview — video connection is not available yet.",
};

/** Zip `timerText(seconds)` → "hh:mm:ss". */
export function timerText(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** `.live-timing` — wrap, gap 8/20, margin-top 12, 12px; strong min-width 8ch, margin-start 4, tabular, LTR. */
export function LiveTiming({ elapsed, remaining, labels }: { elapsed: number; remaining: number; labels?: Partial<typeof classroomLabels> }) {
  const L = { ...classroomLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const strong = [styles.timerStrong, { color: colors.ink }];
  return (
    <View style={styles.timing}>
      <Text style={[styles.timingText, { color: colors.ink }]}>
        {L.elapsed}
        <Text style={strong}> {timerText(elapsed)}</Text>
      </Text>
      <Text style={[styles.timingText, { color: colors.ink }]}>
        {L.remaining}
        <Text style={strong}> {timerText(remaining)}</Text>
      </Text>
    </View>
  );
}

/** Live class card (or the "not live" state) — the room itself is not part of this port. */
export function ClassroomStateForm({
  session,
  labels,
}: {
  /** `null` when the class is not live / cannot be joined. */
  session: { name: string; teacher: string; time: string; elapsed?: number; remaining?: number } | null;
  labels?: Partial<typeof classroomLabels>;
}) {
  const L = { ...classroomLabels, ...(labels || {}) };
  if (!session)
    return (
      <View>
        <H2>{L.notLive}</H2>
        <Muted>{L.notLiveText}</Muted>
      </View>
    );
  return (
    <View>
      <Card>
        <H2>{session.name}</H2>
        <Muted>
          {session.teacher} · {session.time}
        </Muted>
        <View style={{ alignSelf: "flex-start" }}>
          <Chip tone="good">{L.live}</Chip>
        </View>
        {session.elapsed != null && session.remaining != null ? (
          <LiveTiming elapsed={session.elapsed} remaining={session.remaining} labels={labels} />
        ) : null}
      </Card>
      <Muted style={styles.section}>{L.preview}</Muted>
    </View>
  );
}

/* ---------------- messageForm ---------------- */

export const messageFormLabels = {
  title: "New message",
  sub: "Send to school, teacher or guardian",
  to: "To",
  message: "Message",
  placeholder: "Write your message...",
  send: "Send message",
};

/** `messageForm()` — To select, Message textarea, full primary "Send message" (zip toasts "Message sent"). */
export function MessageForm({
  recipients = ["Al Noor Admin Office", "Ust. Mariam", "Mr Khalid"],
  onSend,
  labels,
}: {
  recipients?: string[];
  onSend: (to: string, body: string) => void;
  labels?: Partial<typeof messageFormLabels>;
}) {
  const L = { ...messageFormLabels, ...(labels || {}) };
  const [to, setTo] = useState(recipients[0] ?? "");
  const [body, setBody] = useState("");
  return (
    <View>
      <SelectField label={L.to} value={to} options={recipients.map((r) => ({ id: r, label: r }))} onChange={setTo} />
      <TextAreaField label={L.message} placeholder={L.placeholder} value={body} onChangeText={setBody} />
      <Button label={L.send} onPress={() => onSend(to, body)} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 22 },
  timing: { flexDirection: "row", flexWrap: "wrap", rowGap: 8, columnGap: 20, alignItems: "center", marginTop: 12 },
  timingText: { fontSize: 12 },
  timerStrong: { fontWeight: "700", fontVariant: ["tabular-nums"], writingDirection: "ltr" },
});
