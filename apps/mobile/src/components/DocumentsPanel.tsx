import * as DocumentPicker from "expo-document-picker";
import { FileText, Upload } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { TeacherKind } from "../api/auth";
import { userMessageFromError } from "../api/client";
import { opsApi, type DocumentRole } from "../api/ops";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { documentSlots, type DocumentItem } from "../lib/documentSlots";
import { type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import { Chip, Eyebrow, Title } from "./ui";

const TEMPLATES: Record<string, Pick<DocumentItem, "id" | "name" | "required">[]> = {
  parent: [{ id: "registration", name: "Registration documents", required: false }],
  student: [
    { id: "certificate", name: "Certificate", required: false },
    { id: "course", name: "Course documents", required: false },
  ],
  teacher: [
    { id: "dbs", name: "Enhanced DBS certificate", required: true },
    { id: "id", name: "Photo ID (passport or licence)", required: true },
    { id: "rtw", name: "Right to work in the UK", required: true },
    { id: "cert", name: "Teaching qualification", required: true },
    { id: "safe", name: "Safeguarding training", required: false },
  ],
  tutor: [
    { id: "dbs", name: "Enhanced DBS certificate", required: true },
    { id: "id", name: "Photo ID (passport or licence)", required: true },
    { id: "addr", name: "Proof of address", required: true },
    { id: "cert", name: "Ijazah / qualification", required: false },
  ],
};

function storageKey(userId: number, role: string) {
  return `madrasti_docs_${userId}_${role}`;
}

type Props = {
  role: AppRole;
  teacherKind?: TeacherKind | null;
};

export function DocumentsPanel(props: Props) {
  const { user } = useAuth();
  if (!user) return null;
  return <DocumentArea key={`${user.id}-${props.role}-${props.teacherKind}`} {...props} userId={user.id} />;
}

function DocumentArea({ role, teacherKind, userId }: Props & { userId: number }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const isPrivate = role === "teacher" && teacherKind === "private";
  const templateKey = isPrivate ? "tutor" : role;
  const [rows, setRows] = useState<DocumentItem[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const alive = useRef(false);
  const picking = useRef(false);
  const version = useRef(0);

  const load = useCallback(async () => {
    const request = ++version.current;
    setError("");
    try {
      const documentRole: DocumentRole = role === "parent" || role === "student" || role === "teacher" ? role : "teacher";
      const uploaded = isPrivate ? (await opsApi.tutorProfile()).cert_docs || [] : await opsApi.accountDocuments(documentRole);
      let legacy: unknown = [];
      if (!isPrivate) {
        try {
          const parsed = JSON.parse((await AsyncStorage.getItem(storageKey(userId, templateKey))) || "[]");
          if (Array.isArray(parsed)) legacy = parsed;
        } catch { /* local labels are optional and cannot establish an upload */ }
      }
      if (!alive.current || version.current !== request) return;
      setRows(documentSlots(TEMPLATES[templateKey], uploaded, legacy));
    } catch (e) {
      if (alive.current && version.current === request) setError(userMessageFromError(e, t("common.error")) || t("common.error"));
    }
  }, [isPrivate, role, t, templateKey, userId]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; version.current++; };
  }, [load]);

  const upload = async (doc: DocumentItem) => {
    if (picking.current) return;
    picking.current = true;
    setBusyId(doc.id);
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["application/pdf", "image/*"],
      });
      if (!alive.current || picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const fileName = asset.name || `${doc.id}.pdf`;
      let savedName = fileName;
      let savedStatus: DocumentItem["status"] = "uploaded";
      if (isPrivate) {
        await opsApi.tutorUploadDoc(asset.uri, fileName, asset.mimeType || undefined, doc.id);
      } else {
        const documentRole: DocumentRole = role === "parent" || role === "student" || role === "teacher" ? role : "teacher";
        const row = await opsApi.accountUploadDocument(documentRole, doc.id, asset.uri, fileName, asset.mimeType || undefined);
        savedName = row.name;
        savedStatus = row.status;
      }
      if (alive.current) {
        version.current++;
        setRows((prev) => prev?.map(row => row.id === doc.id ?
          { ...row, file: savedName, legacyName: null, status: savedStatus } : row) || null);
      }
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      picking.current = false;
      setBusyId(null);
    }
  };

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("more.documents")}</Title>
      {rows ? <Text style={styles.sub}>{rows.filter(r => r.status === "uploaded").length} of {rows.length} uploaded</Text> :
        !error && <Text style={styles.sub}>{t("common.loading")}</Text>}
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {error ? <Pressable onPress={() => void load()}><Text style={styles.uploadText}>Retry list</Text></Pressable> : null}
      <View style={{ marginTop: 10 }}>
        {rows?.map((doc) => {
          const missing = doc.status !== "uploaded";
          return (
            <View key={doc.id} style={styles.docRow}>
              <View
                style={[
                  styles.icon,
                  doc.status === "missing" && { backgroundColor: colors.roseSoft },
                ]}
              >
                <FileText size={16} color={missing ? colors.rose : colors.brand} strokeWidth={1.9} />
              </View>
              <View style={styles.body}>
                <Text style={styles.name}>{doc.name}</Text>
                <Text style={styles.meta}>
                  {doc.required ? "Required · " : ""}
                  {doc.file || (doc.legacyName ? `${doc.legacyName} · name only; select the file to upload` : missing ? "Not uploaded" : "Uploaded")}
                </Text>
                <Chip tone={missing ? "rose" : "blue"}>{doc.status === "unavailable" ? "File unavailable" : missing ? "Missing" : "Uploaded"}</Chip>
              </View>
              <Pressable
                onPress={() => void upload(doc)}
                style={styles.uploadBtn}
                disabled={busyId !== null}
                accessibilityRole="button"
              >
                <Upload size={14} color={colors.ink} strokeWidth={2} />
                <Text style={styles.uploadText}>{busyId === doc.id ? t("common.loading") : doc.status === "uploaded" ? "Update" : "Upload"}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    sub: { marginTop: 4, color: colors.muted, fontSize: 12 },
    err: { color: colors.rose, marginTop: 8, fontWeight: "600" },
    docRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    icon: {
      width: 40,
      height: 40,
      borderRadius: 14,
      backgroundColor: colors.brandSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { flex: 1, gap: 4, minWidth: 0 },
    name: { fontWeight: "700", color: colors.ink, fontSize: 13 },
    meta: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    uploadBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 8,
      backgroundColor: colors.panel,
    },
    uploadText: { fontWeight: "700", fontSize: 12, color: colors.ink },
  });
}
