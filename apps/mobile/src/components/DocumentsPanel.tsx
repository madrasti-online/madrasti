import * as DocumentPicker from "expo-document-picker";
import { FileText, Upload } from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { TeacherKind } from "../api/auth";
import { userMessageFromError } from "../api/client";
import { opsApi } from "../api/ops";
import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import { Chip, Eyebrow, Title } from "./ui";

type DocStatus = "approved" | "pending" | "missing" | "expired" | "rejected";

type DocItem = {
  id: string;
  name: string;
  required: boolean;
  status: DocStatus;
  file?: string | null;
  exp?: string | null;
  kind?: string;
};

const TEMPLATES: Record<string, Omit<DocItem, "status" | "file" | "exp">[]> = {
  parent: [{ id: "registration", name: "Registration documents", required: false }],
  student: [
    { id: "certificate", name: "Quran Level 3 Certificate", required: false },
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

function statusLabel(s: DocStatus): { tone: "good" | "amber" | "rose" | "blue"; label: string } {
  if (s === "approved") return { tone: "good", label: "Approved" };
  if (s === "pending") return { tone: "blue", label: "Under review" };
  if (s === "expired") return { tone: "amber", label: "Expired" };
  if (s === "rejected") return { tone: "rose", label: "Rejected" };
  return { tone: "rose", label: "Missing" };
}

function storageKey(userId: number, role: string) {
  return `madrasti_docs_${userId}_${role}`;
}

export function DocumentsPanel({
  role,
  teacherKind,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const isPrivate = role === "teacher" && teacherKind === "private";
  const templateKey = isPrivate ? "tutor" : role;
  const [rows, setRows] = useState<DocItem[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const base = useMemo(
    () =>
      (TEMPLATES[templateKey] || TEMPLATES.parent).map((d) => ({
        ...d,
        status: "missing" as DocStatus,
        file: null,
        exp: null,
      })),
    [templateKey],
  );

  const load = useCallback(async () => {
    setError("");
    if (!user?.id) {
      setRows(base);
      return;
    }
    try {
      if (isPrivate) {
        const profile = await opsApi.tutorProfile();
        const uploaded = profile.cert_docs || [];
        setRows(
          base.map((slot) => {
            const hit =
              uploaded.find((d) => (d.kind || "").toLowerCase() === slot.id) ||
              uploaded.find((d) => (d.name || "").toLowerCase().includes(slot.id));
            if (!hit) return slot;
            const status = ((hit as { status?: string }).status as DocStatus) || "pending";
            return {
              ...slot,
              status: status === "approved" || status === "rejected" || status === "expired" ? status : "pending",
              file: hit.name || hit.url?.split("/").pop() || "Uploaded",
            };
          }),
        );
        return;
      }
      const raw = await AsyncStorage.getItem(storageKey(user.id, templateKey));
      if (!raw) {
        setRows(base);
        return;
      }
      const saved = JSON.parse(raw) as DocItem[];
      setRows(
        base.map((slot) => {
          const hit = saved.find((d) => d.id === slot.id);
          return hit ? { ...slot, ...hit } : slot;
        }),
      );
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
      setRows(base);
    }
  }, [base, isPrivate, t, templateKey, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const persistLocal = async (next: DocItem[]) => {
    if (!user?.id || isPrivate) return;
    await AsyncStorage.setItem(storageKey(user.id, templateKey), JSON.stringify(next));
  };

  const upload = async (doc: DocItem) => {
    setBusyId(doc.id);
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["application/pdf", "image/*"],
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const fileName = asset.name || `${doc.id}.pdf`;
      if (isPrivate) {
        await opsApi.tutorUploadDoc(asset.uri, fileName, asset.mimeType || undefined, doc.id);
        await load();
      } else {
        const next = rows.map((r) =>
          r.id === doc.id
            ? { ...r, file: fileName, status: "pending" as DocStatus, exp: null }
            : r,
        );
        setRows(next);
        await persistLocal(next);
      }
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusyId(null);
    }
  };

  const approved = rows.filter((r) => r.status === "approved").length;

  return (
    <View>
      <Eyebrow>{t("nav.more")}</Eyebrow>
      <Title>{t("more.documents")}</Title>
      <Text style={styles.sub}>
        {approved} of {rows.length} approved · new uploads go to review
      </Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <View style={{ marginTop: 10 }}>
        {rows.map((doc) => {
          const st = statusLabel(doc.status);
          const iconFg =
            doc.status === "missing" || doc.status === "rejected"
              ? colors.rose
              : doc.status === "pending"
                ? colors.sky
                : colors.brand;
          return (
            <View key={doc.id} style={styles.docRow}>
              <View
                style={[
                  styles.icon,
                  doc.status === "missing" && { backgroundColor: colors.roseSoft },
                  doc.status === "pending" && { backgroundColor: colors.skySoft },
                ]}
              >
                <FileText size={16} color={iconFg} strokeWidth={1.9} />
              </View>
              <View style={styles.body}>
                <Text style={styles.name}>{doc.name}</Text>
                <Text style={styles.meta}>
                  {doc.required ? "Required · " : ""}
                  {doc.file || "Not uploaded"}
                  {doc.exp ? ` · ${doc.exp}` : ""}
                </Text>
                <Chip tone={st.tone}>{st.label}</Chip>
              </View>
              <Pressable
                onPress={() => void upload(doc)}
                style={styles.uploadBtn}
                disabled={busyId === doc.id}
                accessibilityRole="button"
              >
                <Upload size={14} color={colors.ink} strokeWidth={2} />
                <Text style={styles.uploadText}>{doc.file ? "Update" : "Upload"}</Text>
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
