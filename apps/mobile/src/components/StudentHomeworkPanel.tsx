import * as DocumentPicker from "expo-document-picker";
import * as Linking from "expo-linking";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { useI18n } from "../i18n";
import { learningApi, type Homework } from "../api/learning";
import { studyLessonsApi } from "../api/studyLessons";
import {
  studySchoolApi,
  type InteractiveHomework,
  type InteractiveHomeworkItem,
} from "../api/studySchool";
import { useKidsTheme } from "../theme/KidsThemeContext";
import { useTheme } from "../theme/ThemeContext";
import { LiveLessonPlayer } from "../screens/self/learning/LiveLessonPlayer";
import { Button, Chip, Empty, Eyebrow, Title } from "./ui";

type Detail =
  | { kind: "classic"; hw: Homework }
  | { kind: "interactive"; hw: InteractiveHomework };

/** Full in-app student homework: open, read lessons, complete tasks, submit. */
export function StudentHomeworkPanel({
  homework,
  onChanged,
  subject,
  embedded = false,
  studentId,
}: {
  homework: Homework[];
  onChanged: () => void | Promise<void>;
  /** Kept for callers; Quran recording submit lives on the Quran homework screens. */
  quranSubscribed?: boolean;
  /** School shows class homework. Arabic shows interactive learning. */
  subject?: "school" | "arabic";
  embedded?: boolean;
  /** When a parent studies as a child on this phone, submit as that child. */
  studentId?: number | null;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const kids = useKidsTheme();
  const border = kids.enabled ? kids.theme.cardBorder : colors.line;
  const styles = useMemo(() => makeStyles(colors, border), [colors, border]);

  const [interactive, setInteractive] = useState<InteractiveHomework[]>([]);
  const [err, setErr] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [fileMeta, setFileMeta] = useState<{ name: string; url: string } | null>(null);
  const [doneKeys, setDoneKeys] = useState<Record<string, boolean>>({});
  const [lessonOpen, setLessonOpen] = useState<{
    lessonId: number;
    itemKey?: string;
    assignmentId?: number;
  } | null>(null);

  const loadInteractive = useCallback(async () => {
    try {
      const rows = await studySchoolApi.mine();
      setInteractive(rows || []);
    } catch {
      setInteractive([]);
    }
  }, []);

  useEffect(() => {
    void loadInteractive();
  }, [loadInteractive]);

  const openLessonOrDemo = async (
    lessonId: number,
    itemKey?: string,
    assignmentId?: number,
  ) => {
    setBusy(true);
    setErr("");
    try {
      await studyLessonsApi.get(lessonId);
      setLessonOpen({ lessonId, itemKey, assignmentId });
    } catch (e) {
      setErr(userMessageFromError(e, "This lesson is not available yet"));
    } finally {
      setBusy(false);
    }
  };

  const openClassic = (hw: Homework) => {
    setErr("");
    setComment(hw.my_submission?.comment || "");
    setFileMeta(
      hw.my_submission?.file_url
        ? { name: hw.my_submission.file_name || "Submission", url: hw.my_submission.file_url }
        : null,
    );
    const seeded: Record<string, boolean> = {};
    for (const it of hw.interactive_items || []) {
      const k = String(it.key || it.title || "");
      if (k) seeded[k] = false;
    }
    setDoneKeys(seeded);
    setDetail({ kind: "classic", hw });
  };

  const openInteractive = async (row: InteractiveHomework) => {
    setBusy(true);
    setErr("");
    try {
      const full = await studySchoolApi.get(row.id).catch(() => row);
      const seeded: Record<string, boolean> = {};
      for (const it of full.items || []) seeded[String(it.key)] = false;
      setDoneKeys(seeded);
      setDetail({ kind: "interactive", hw: { ...row, ...full, items: full.items || row.items } });
    } catch (e) {
      setErr(userMessageFromError(e, "Could not open this homework"));
    } finally {
      setBusy(false);
    }
  };

  const markItem = async (assignmentId: number, item: InteractiveHomeworkItem) => {
    setBusy(true);
    setErr("");
    try {
      await studySchoolApi.itemProgress(assignmentId, {
        item_key: item.key,
        status: "completed",
        score: 1,
        max_score: 1,
        result: { source: "mobile-homework" },
      });
      setDoneKeys((d) => ({ ...d, [item.key]: true }));
    } catch (e) {
      setErr(userMessageFromError(e, "Could not save progress"));
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (assignmentId: number) => {
    setBusy(true);
    setErr("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const uploaded = await learningApi.uploadHomeworkFile(
        assignmentId,
        asset.uri,
        asset.name || "homework.bin",
        asset.mimeType || undefined,
      );
      setFileMeta({ name: uploaded.file_name, url: uploaded.file_url });
    } catch (e) {
      setErr(userMessageFromError(e, "Upload failed"));
    } finally {
      setBusy(false);
    }
  };

  const submitClassic = async (hw: Homework) => {
    setBusy(true);
    setErr("");
    try {
      await learningApi.submitHomework(
        hw.id,
        {
          comment: comment.trim() || "Submitted from Madrasti app",
          file_name: fileMeta?.name,
          file_url: fileMeta?.url,
        },
        studentId,
      );
      await onChanged();
      setDetail(null);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not submit"));
    } finally {
      setBusy(false);
    }
  };

  if (lessonOpen) {
    return (
      <LiveLessonPlayer
        lessonId={lessonOpen.lessonId}
        onBack={() => setLessonOpen(null)}
        onComplete={async () => {
          if (lessonOpen.assignmentId && lessonOpen.itemKey) {
            await markItem(lessonOpen.assignmentId, {
              key: lessonOpen.itemKey,
              title: "Lesson",
            });
          } else if (lessonOpen.itemKey) {
            setDoneKeys((d) => ({ ...d, [lessonOpen.itemKey!]: true }));
          }
          setLessonOpen(null);
        }}
      />
    );
  }

  if (detail?.kind === "classic") {
    const hw = detail.hw;
    const items = hw.interactive_items || [];
    return (
      <View>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Homework</Eyebrow>
            <Title>{hw.title}</Title>
          </View>
          <Button label="Back" variant="secondary" onPress={() => setDetail(null)} />
        </View>
        <Text style={styles.meta}>
          {[hw.class_name, hw.due_on ? `Due ${hw.due_on}` : null].filter(Boolean).join(" · ")}
        </Text>
        {hw.instructions ? <Text style={styles.body}>{hw.instructions}</Text> : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {hw.study_lesson_id ? (
          <Button
            label="Open linked Arabic lesson"
            variant="soft"
            onPress={() => void openLessonOrDemo(Number(hw.study_lesson_id))}
          />
        ) : null}

        {(hw.attachments || []).length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Materials</Text>
            {(hw.attachments || []).map((a, i) => (
              <Pressable
                key={`${a.url}-${i}`}
                style={styles.attach}
                onPress={() => a.url && void Linking.openURL(a.url)}
              >
                <Text style={styles.attachName}>{a.name || a.url || "Attachment"}</Text>
                <Text style={styles.attachAction}>Open</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {items.length ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Tasks in this homework</Text>
            {items.map((it, idx) => {
              const key = String(it.key || it.title || idx);
              return (
                <View key={key} style={styles.itemCard}>
                  <View style={styles.itemHead}>
                    <Text style={styles.itemTitle}>{it.title || it.prompt || it.question || `Task ${idx + 1}`}</Text>
                    {doneKeys[key] ? <Chip tone="good">Done</Chip> : <Chip tone="amber">To do</Chip>}
                  </View>
                  {it.instructions ? <Text style={styles.hint}>{it.instructions}</Text> : null}
                  <View style={styles.rowBtns}>
                    {it.lesson_id ? (
                      <Button
                        label="Open lesson"
                        variant="soft"
                        onPress={() => void openLessonOrDemo(Number(it.lesson_id), key)}
                      />
                    ) : (
                      <Text style={styles.hint}>No linked lesson — use Your answer below to submit.</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your answer</Text>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Write your answer or notes…"
            placeholderTextColor={colors.muted}
            multiline
            style={styles.input}
          />
          {fileMeta ? (
            <Text style={styles.hint}>Attached: {fileMeta.name}</Text>
          ) : (
            <Text style={styles.hint}>Optional file if your teacher asked for one.</Text>
          )}
          <View style={styles.rowBtns}>
            <Button
              label={busy ? "…" : "Add file"}
              variant="secondary"
              disabled={busy}
              onPress={() => void pickFile(hw.id)}
            />
            <Button
              label={busy ? "Submitting…" : "Submit homework"}
              loading={busy}
              onPress={() => void submitClassic(hw)}
            />
          </View>
          {hw.my_submission?.feedback ? (
            <Text style={styles.feedback}>Teacher: {hw.my_submission.feedback}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  if (detail?.kind === "interactive") {
    const hw = detail.hw;
    const items = hw.items || [];
    const required = items.filter((i) => i.required !== false);
    const doneN = required.filter((i) => doneKeys[i.key]).length;
    return (
      <View>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Interactive</Eyebrow>
            <Title>{hw.title}</Title>
          </View>
          <Button
            label="Back"
            variant="secondary"
            onPress={() => {
              setDetail(null);
              void loadInteractive();
            }}
          />
        </View>
        {hw.description ? <Text style={styles.body}>{hw.description}</Text> : null}
        <Text style={styles.meta}>
          Progress {doneN}/{required.length || items.length}
          {hw.due_at ? ` · Due ${String(hw.due_at).slice(0, 10)}` : ""}
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {items.map((it) => (
          <View key={it.key} style={styles.itemCard}>
            <View style={styles.itemHead}>
              <Text style={styles.itemTitle}>{it.title || "Task"}</Text>
              {doneKeys[it.key] ? <Chip tone="good">Done</Chip> : <Chip tone="amber">{it.required === false ? "Optional" : "Required"}</Chip>}
            </View>
            {it.instructions ? <Text style={styles.hint}>{it.instructions}</Text> : null}
            {it.depends_on_lesson ? (
              <Text style={styles.hint}>Linked to a lesson — open it in the app, then mark complete.</Text>
            ) : null}
            <View style={styles.rowBtns}>
              {it.lesson_id ? (
                <Button
                  label="Open Arabic lesson"
                  variant="soft"
                  disabled={hw.read_only}
                  onPress={() => void openLessonOrDemo(Number(it.lesson_id), it.key, hw.id)}
                />
              ) : (
                <Text style={styles.hint}>No linked lesson for this task.</Text>
              )}
              <Button
                label={doneKeys[it.key] ? "Completed ✓" : busy ? "Saving…" : "Mark complete"}
                variant={doneKeys[it.key] ? "secondary" : "primary"}
                disabled={busy || doneKeys[it.key] || hw.read_only || !it.lesson_id}
                onPress={() => void markItem(hw.id, it)}
              />
            </View>
          </View>
        ))}
        {!items.length ? <Empty text="No tasks in this assignment." /> : null}
      </View>
    );
  }

  return (
    <View>
      {embedded ? null : (
        <>
          <Eyebrow>School</Eyebrow>
          <Title>{t("nav.tasks")}</Title>
          <Text style={styles.lead}>Homework from your school — open a real assignment to work on it.</Text>
        </>
      )}
      {err ? <Text style={styles.err}>{err}</Text> : null}

      {subject !== "arabic" && homework.length ? <Text style={styles.sectionTitle}>Class homework</Text> : null}
      {(subject === "arabic" ? [] : homework).map((h) => {
        const submitted = Boolean(h.my_submission?.status && h.my_submission.status !== "needs_revision");
        return (
          <View key={h.id} style={styles.cardWrap}>
            <View style={[styles.openTag, { backgroundColor: submitted ? colors.good : colors.saffron }]}>
              <Text style={styles.openTagText}>{submitted ? "Submitted" : "Open"}</Text>
            </View>
            <Pressable
              style={[styles.listCard, { borderColor: submitted ? colors.good : colors.saffron }]}
              onPress={() => openClassic(h)}
            >
              <Text style={styles.cardTitle}>{h.title}</Text>
              <Text style={styles.meta}>{[h.class_name, h.due_on].filter(Boolean).join(" · ")}</Text>
              {(h.interactive_items || []).length ? (
                <Text style={styles.hint}>{(h.interactive_items || []).length} in-app tasks</Text>
              ) : null}
              <Button label="Open" onPress={() => openClassic(h)} />
            </Pressable>
          </View>
        );
      })}
      {subject !== "arabic" && !homework.length ? <Empty text="No class homework yet." /> : null}
      {subject === "school" ? null : <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Interactive learning</Text>}
      {(subject === "school" ? [] : interactive).map((h) => (
        <View key={h.id} style={styles.cardWrap}>
          <View style={[styles.openTag, { backgroundColor: colors.saffron }]}>
            <Text style={styles.openTagText}>Open</Text>
          </View>
          <Pressable
            style={[styles.listCard, { borderColor: colors.saffron }]}
            onPress={() => void openInteractive(h)}
            disabled={busy}
          >
            <Text style={styles.cardTitle}>{h.title}</Text>
            <Text style={styles.meta}>
              {(h.items || []).length} tasks
              {h.due_at ? ` · ${String(h.due_at).slice(0, 10)}` : ""}
            </Text>
            <Button label="Open" disabled={busy} onPress={() => void openInteractive(h)} />
          </Pressable>
        </View>
      ))}
      {subject !== "school" && !interactive.length ? <Empty text="No interactive homework yet." /> : null}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"], border: string) {
  return StyleSheet.create({
    topRow: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 6 },
    lead: { color: colors.muted, fontSize: 13, marginTop: 6, lineHeight: 18 },
    body: { color: colors.ink, fontSize: 15, lineHeight: 22, marginTop: 10 },
    meta: { color: colors.muted, fontSize: 12, marginTop: 4 },
    err: { color: colors.rose, marginTop: 8, fontSize: 13 },
    feedback: { color: colors.brand, marginTop: 10, fontSize: 13, fontWeight: "600" },
    section: { marginTop: 16, gap: 10 },
    sectionTitle: {
      fontFamily: "BricolageGrotesque_700Bold",
      fontSize: 17,
      color: colors.ink,
      marginTop: 14,
      marginBottom: 6,
    },
    cardWrap: { marginTop: 18, position: "relative" },
    openTag: {
      position: "absolute",
      top: -10,
      start: 14,
      zIndex: 1,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    openTagText: { color: "#fff", fontSize: 11, fontWeight: "800" },
    listCard: {
      borderWidth: 2,
      backgroundColor: "rgba(255,255,255,0.94)",
      borderRadius: 20,
      padding: 14,
      paddingTop: 18,
      gap: 6,
    },
    cardTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
    openHint: { color: colors.brand, fontSize: 12, fontWeight: "700", marginTop: 4 },
    itemCard: {
      borderWidth: 1.5,
      borderColor: border,
      borderRadius: 18,
      padding: 14,
      marginTop: 10,
      gap: 8,
      backgroundColor: "rgba(255,255,255,0.96)",
    },
    itemHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    itemTitle: { flex: 1, fontSize: 15, fontWeight: "800", color: colors.ink },
    hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
    attach: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: border,
    },
    attachName: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: "600" },
    attachAction: { color: colors.brand, fontWeight: "700", fontSize: 13 },
    input: {
      minHeight: 100,
      borderWidth: 1.5,
      borderColor: border,
      borderRadius: 16,
      padding: 12,
      color: colors.ink,
      textAlignVertical: "top",
      fontSize: 15,
      backgroundColor: "rgba(255,255,255,0.96)",
    },
    rowBtns: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  });
}

