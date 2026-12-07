/** Drawer `deleteAccount` content — the zip's `staffDrawer('deleteAccount')` + `confirmDelete()`. */
import React from "react";
import { View } from "react-native";

import { Btn, Muted, TextField } from "./parts";

/** `openDrawer('deleteAccount')` head. */
export const deleteAccountDrawerHead = { title: "Delete my account", subtitle: "This removes your profile, classes and documents." };

export type DeleteAccountDrawerProps = {
  value: string;
  onChange: (v: string) => void;
  /** `confirmDelete()` — the app checks for "DELETE" and toasts. */
  onConfirm: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { hint: "Type DELETE to confirm.", confirmation: "Confirmation", delete: "Delete account" };

export function DeleteAccountDrawer(p: DeleteAccountDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <Muted>{L.hint}</Muted>
      <TextField label={L.confirmation} value={p.value} onChangeText={p.onChange} autoComplete="off" autoCorrect={false} />
      <Btn variant="dangerPrimary" full label={L.delete} onPress={p.onConfirm} />
    </View>
  );
}
