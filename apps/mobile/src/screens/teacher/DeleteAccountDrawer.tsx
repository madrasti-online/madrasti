/**
 * Drawer body "Delete my account" (opened from the teacher More menu) — exact port of the zip's
 * `staffDrawer('deleteAccount')` + `confirmDelete()` (pages/staffDrawer.js, confirmDelete.js).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { DangerButton, InputField, Muted } from "./parts";

export type DeleteAccountDrawerProps = {
  onConfirm: () => void;
  onToast: (msg: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  hint: "Type DELETE to confirm.",
  confirmation: "Confirmation",
  submit: "Delete account",
  mismatch: "Type DELETE to confirm",
  word: "DELETE",
};

export function DeleteAccountDrawer(p: DeleteAccountDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [v, setV] = useState("");
  return (
    <View>
      <Muted>{L.hint}</Muted>
      <InputField label={L.confirmation} value={v} onChangeText={setV} />
      <DangerButton solid label={L.submit} onPress={() => (v.trim() === L.word ? p.onConfirm() : p.onToast(L.mismatch))} />
    </View>
  );
}
