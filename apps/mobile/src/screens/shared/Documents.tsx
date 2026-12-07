/**
 * My documents — exact ports of the zip's `documentsPage()`, `docRow()` and the `docs` drawer body
 * (`staffDrawer('docs')`). Uploading is the caller's job (`onUpload(id)`); the zip then sets the file name,
 * status "pending", drops the expiry and toasts "Document added for review in this preview".
 */
import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { Chip, toneColors } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { MenuHeading } from "./menu";
import { Btn } from "./parts";

export type DocStatus = "approved" | "pending" | "missing" | "expired";
export type StaffDoc = { id: string; name: string; req: boolean; status: DocStatus; file?: string; exp?: string };

/** Zip `DOC_ST`: status → [tone, label]. */
const DOC_ST: Record<DocStatus, ["brand" | "blue" | "rose" | "amber", string]> = {
  approved: ["brand", "Approved"],
  pending: ["blue", "Under review"],
  missing: ["rose", "Missing"],
  expired: ["amber", "Expired"],
};

const defaultLabels = {
  title: "My documents",
  required: "Required",
  notUploaded: "Not uploaded",
  upload: "Upload",
  update: "Update",
  approved: "Approved",
  pending: "Under review",
  missing: "Missing",
  expired: "Expired",
};
export type DocLabels = Partial<typeof defaultLabels>;

/**
 * `.doc-row` — grid auto/1fr/auto, gap 12, padding 12 0, bottom line ink/8%; `.list-icon` toned by status;
 * `.doc-body` column gap 4: b 16px/700, small 13.33px muted at 75% opacity, `.status-chip`;
 * `.btn.doc-upload` with the 16px upload icon (gap 6).
 */
export function DocRow({ doc, onUpload, labels }: { doc: StaffDoc; onUpload: (id: string) => void; labels?: DocLabels }) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const [tone] = DOC_ST[doc.status];
  const { bg, fg } = toneColors(colors, tone);
  const chipTone = tone === "brand" ? "good" : tone;
  const meta = `${doc.req ? `${L.required} · ` : ""}${doc.file ? doc.file : L.notUploaded}${doc.exp ? ` · ${doc.exp}` : ""}`;
  return (
    <View style={[styles.row, { borderBottomColor: `${colors.ink}14` }]}>
      <View style={[styles.icon, { backgroundColor: bg }]}>
        <Icon name="file" size={18} color={fg} strokeWidth={1.9} />
      </View>
      <View style={styles.body}>
        <Text style={[styles.name, { color: colors.ink }]}>{doc.name}</Text>
        <Text style={[styles.meta, { color: colors.muted }]}>{meta}</Text>
        <Chip tone={chipTone}>{L[doc.status]}</Chip>
      </View>
      <Btn icon="upload" gap={6} label={doc.file ? L.update : L.upload} onPress={() => onUpload(doc.id)} style={{ alignSelf: "center" }} />
    </View>
  );
}

/** The rows only (used by the page and by the `docs` drawer). */
export function DocumentsList({ docs, onUpload, labels }: { docs: StaffDoc[]; onUpload: (id: string) => void; labels?: DocLabels }) {
  return (
    <View>
      {docs.map((d) => (
        <DocRow key={d.id} doc={d} onUpload={onUpload} labels={labels} />
      ))}
    </View>
  );
}

/** `docs` drawer subtitle: "n of m approved · new uploads go to review". */
export function docsDrawerSubtitle(docs: StaffDoc[], tail = "approved · new uploads go to review", of = "of") {
  return `${docs.filter((x) => x.status === "approved").length} ${of} ${docs.length} ${tail}`;
}

export function DocumentsScreen({
  docs,
  onUpload,
  onBack,
  labels,
}: {
  docs: StaffDoc[];
  onUpload: (id: string) => void;
  onBack: () => void;
  labels?: DocLabels & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <DocumentsList docs={docs} onUpload={onUpload} labels={labels} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1 },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0, gap: 4, alignItems: "flex-start" },
  name: { fontSize: 16, fontWeight: "700" },
  meta: { fontSize: 13.33, opacity: 0.75 },
});
