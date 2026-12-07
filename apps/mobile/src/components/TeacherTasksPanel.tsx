import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { userMessageFromError } from "../api/client";
import { roleDashboard } from "../api/roleDashboard";
import { learningApi, type ClassRow, type Homework } from "../api/learning";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { Button, Card, Chip, Empty, Field, ListItem, Title } from "./ui";

type RosterStudent = { student_id: number; full_name: string };
type Mode = "menu" | "publish" | "submissions" | null;

type Props = {
  initialMode?: Mode;
  classes: ClassRow[];
  homework: Homework[];
  onChanged: () => Promise<void>;
};

export function TeacherTasksPanel({ classes, homework, onChanged, initialMode = "menu" }: Props) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [classId, setClassId] = useState<number | null>(classes[0]?.id ?? null);
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [allClass, setAllClass] = useState(true);
  const [selected, setSelected] = useState<number[]>([]);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<{ uri: string; name: string; mimeType?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [subs, setSubs] = useState<
    { id: number; student_name?: string | null; status: string; file_url?: string | null; file_name?: string | null }[]
  >([]);
  const [activeHw, setActiveHw] = useState<Homework | null>(null);

  useEffect(() => {
    if (!classId && classes[0]) setClassId(classes[0].id);
  }, [classes, classId]);

  useEffect(() => {
    if (!classId || mode !== "publish") return;
    let active = true;
    setRoster([]);setSelected([]);
    void roleDashboard.roster(classId).then(r => {if(active)setRoster(r);}).catch(e => {if(active)setErr(userMessageFromError(e,"Could not load roster."));});
    return () => {active=false;};
  }, [classId, mode]);

  const toggleStudent = (id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const pickDocs = async () => {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.length) return;
    setFiles((prev) => [
      ...prev,
      ...res.assets.map((a) => ({ uri: a.uri, name: a.name || "file", mimeType: a.mimeType || undefined })),
    ]);
  };

  const pickImages = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErr("Photo library permission is required");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: true,
      quality: 0.65,
      mediaTypes: ["images"],
      exif: false,
    });
    if (res.canceled || !res.assets?.length) return;
    const tooBig = res.assets.find((a) => a.fileSize != null && a.fileSize > 8 * 1024 * 1024);
    if (tooBig) {
      setErr("One image is too large (max 25MB).");
      return;
    }
    setFiles((prev) => [
      ...prev,
      ...res.assets.map((a, i) => ({
        uri: a.uri,
        name: a.fileName || `image-${i + 1}.jpg`,
        mimeType: a.mimeType || "image/jpeg",
      })),
    ]);
  };

  const publish = async () => {
    if (!classId || !title.trim()) {
      setErr("Choose a class and enter a title");
      return;
    }
    if (!allClass && !selected.length) {
      setErr("Select at least one student, or send to whole class");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const created = await learningApi.createHomework({
        class_group_id: classId,
        title: title.trim(),
        instructions: instructions.trim() || undefined,
        link: link.trim() || undefined,
        student_ids: allClass ? undefined : selected,
      });
      for (const f of files) {
        await learningApi.uploadHomeworkFile(created.id, f.uri, f.name, f.mimeType, true);
      }
      setTitle("");
      setInstructions("");
      setLink("");
      setFiles([]);
      setSelected([]);
      setAllClass(true);
      setMode("menu");
      await onChanged();
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const openSubs = async (h: Homework) => {
    setActiveHw(h);
    setMode("submissions");
    setErr("");
    try {
      setSubs(await learningApi.homeworkSubmissions(h.id));
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")));
      setSubs([]);
    }
  };

  return (
    <View>
      <View style={styles.cards}>
        <Pressable style={styles.actionCard} onPress={() => setMode("publish")}>
          <Text style={styles.actionTitle}>{t("tasks.publish")}</Text>
          <Text style={styles.actionSub}>{t("tasks.publish_hint")}</Text>
        </Pressable>
        <Pressable
          style={styles.actionCard}
          onPress={() => {
            setMode("submissions");
            setActiveHw(null);
            setSubs([]);
          }}
        >
          <Text style={styles.actionTitle}>{t("tasks.view_submissions")}</Text>
          <Text style={styles.actionSub}>{t("tasks.view_hint")}</Text>
        </Pressable>
      </View>

      <Card style={{ marginTop: 14 }}>
        {homework.map((h) => (
          <View key={h.id} style={styles.hwBlock}>
            <Text style={styles.hwTitle} numberOfLines={2}>
              {h.title}
            </Text>
            <Text style={styles.hwSub} numberOfLines={2}>
              {[h.class_name, h.due_on, h.student_ids?.length ? `${h.student_ids.length} students` : "Whole class"]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <View style={styles.hwMeta}>
              <Chip>{h.submission_count ?? 0}</Chip>
              <Button label={t("tasks.view_submissions")} variant="soft" onPress={() => void openSubs(h)} />
            </View>
          </View>
        ))}
        {!homework.length ? <Empty text={t("common.empty")} /> : null}
      </Card>

      <Modal visible={mode === "publish"} animationType="slide" onRequestClose={() => setMode("menu")}>
        <View style={styles.modal}>
          <Title>{t("tasks.publish")}</Title>
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>{t("nav.classes")}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
              {classes.map((c) => (
                <Pressable key={c.id} onPress={() => setClassId(c.id)} style={[styles.pill, classId === c.id && styles.pillOn]}>
                  <Text style={[styles.pillText, classId === c.id && styles.pillTextOn]}>{c.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Field label={t("tasks.title")} value={title} onChangeText={setTitle} />
            <Field label={t("tasks.instructions")} value={instructions} onChangeText={setInstructions} multiline />
            <Field label={t("tasks.link")} value={link} onChangeText={setLink} autoCapitalize="none" placeholder="https://…" />

            <View style={styles.rowBetween}>
              <Text style={styles.label}>{t("tasks.whole_class")}</Text>
              <Switch
                value={allClass}
                onValueChange={(v) => {
                  setAllClass(v);
                  if (v) setSelected([]);
                }}
                trackColor={{ true: colors.brand, false: colors.line }}
              />
            </View>

            {!allClass ? (
              <Card>
                {roster.map((s) => {
                  const on = selected.includes(s.student_id);
                  return (
                    <Pressable key={s.student_id} onPress={() => toggleStudent(s.student_id)} style={styles.studentRow}>
                      <View style={[styles.check, on && styles.checkOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
                      <Text style={styles.studentName}>{s.full_name}</Text>
                    </Pressable>
                  );
                })}
                {!roster.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            ) : null}

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
              <Button label={t("tasks.add_files")} variant="soft" onPress={() => void pickDocs()} />
              <Button label={t("tasks.add_images")} variant="soft" onPress={() => void pickImages()} />
            </View>
            {files.map((f) => (
              <Text key={f.uri} style={styles.fileName}>
                · {f.name}
              </Text>
            ))}

            {err ? <Text style={styles.err}>{err}</Text> : null}
            <Button label={busy ? t("common.loading") : t("tasks.send")} onPress={() => void publish()} loading={busy} />
            <Button label={t("common.cancel")} variant="secondary" onPress={() => setMode("menu")} />
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={mode === "submissions"} animationType="slide" onRequestClose={() => setMode("menu")}>
        <View style={styles.modal}>
          <Title>{t("tasks.view_submissions")}</Title>
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            {!activeHw ? (
              <Card>
                {homework.map((h) => (
                  <Pressable key={h.id} onPress={() => void openSubs(h)} style={styles.hwBlock}>
                    <Text style={styles.hwTitle}>{h.title}</Text>
                    <Text style={styles.hwSub}>{h.class_name}</Text>
                  </Pressable>
                ))}
                {!homework.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            ) : (
              <Card>
                <Text style={styles.hwTitle}>{activeHw.title}</Text>
                {subs.map((s) => (
                  <ListItem
                    key={s.id}
                    title={s.student_name || "Student"}
                    subtitle={[s.status, s.file_name].filter(Boolean).join(" · ")}
                    right={
                      s.file_url ? (
                        <Pressable onPress={() => void Linking.openURL(s.file_url!)} style={styles.linkBtn}>
                          <Text style={styles.linkBtnText}>{t("homework.open_file")}</Text>
                        </Pressable>
                      ) : (
                        <Chip tone="amber">{s.status}</Chip>
                      )
                    }
                  />
                ))}
                {!subs.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            )}
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <Button label={t("common.cancel")} variant="secondary" onPress={() => setMode("menu")} />
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    cards: { flexDirection: "row", gap: 10, marginTop: 14 },
    actionCard: {
      flex: 1,
      backgroundColor: colors.panel,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 18,
      padding: 14,
      minHeight: 100,
    },
    actionTitle: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 16, color: colors.ink },
    actionSub: { marginTop: 6, fontSize: 11, color: colors.muted, lineHeight: 15 },
    hwBlock: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 6 },
    hwTitle: { fontSize: 14, fontWeight: "700", color: colors.ink, paddingRight: 8 },
    hwSub: { fontSize: 11, color: colors.muted },
    hwMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" },
    modal: { flex: 1, backgroundColor: colors.bg, padding: 20, paddingTop: 56 },
    label: { fontSize: 12, fontWeight: "700", color: colors.muted, marginBottom: 6 },
    pill: {
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    pillOn: { backgroundColor: colors.ink, borderColor: colors.ink },
    pillText: { fontWeight: "700", fontSize: 12, color: colors.ink },
    pillTextOn: { color: colors.onBrand },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: 10 },
    studentRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
    check: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.line,
      alignItems: "center",
      justifyContent: "center",
    },
    checkOn: { backgroundColor: colors.brandDeep, borderColor: colors.brandDeep },
    checkMark: { color: colors.onBrand, fontWeight: "800", fontSize: 12 },
    studentName: { fontSize: 14, color: colors.ink, fontWeight: "600" },
    fileName: { fontSize: 12, color: colors.muted, marginTop: 4 },
    err: { color: colors.rose, marginVertical: 8 },
    linkBtn: {
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: colors.brandSoft,
      maxWidth: 110,
    },
    linkBtnText: { fontSize: 11, fontWeight: "700", color: colors.brandDeep },
  });
}
