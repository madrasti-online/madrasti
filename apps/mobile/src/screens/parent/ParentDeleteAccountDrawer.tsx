/**
 * Parent · "Delete my account" drawer body — exact port of the zip's `staffDrawer('deleteAccount')`
 * + `confirmDelete()`: muted hint, Confirmation input, rose full-width "Delete account".
 * Only the exact text DELETE (trimmed) confirms; otherwise the zip toasts "Type DELETE to confirm".
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Muted, PButton, PField } from "./parts";

export const parentDeleteAccountDrawerHead = {
  title: "Delete my account",
  subtitle: "This removes your profile, classes and documents.",
};

export type ParentDeleteAccountDrawerProps = {
  /** Confirmed: the zip closes the drawer and toasts "Account deletion requested (preview)". */
  onConfirm: () => void;
  /** Wrong confirmation text: the zip toasts `labels.typeToConfirm`. */
  onInvalid: (message: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  hint: "Type DELETE to confirm.",
  confirmation: "Confirmation",
  deleteAccount: "Delete account",
  typeToConfirm: "Type DELETE to confirm",
};

export function ParentDeleteAccountDrawer(p: ParentDeleteAccountDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [value, setValue] = useState("");
  return (
    <View>
      <Muted>{L.hint}</Muted>
      <PField label={L.confirmation} value={value} onChangeText={setValue} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
      <PButton
        label={L.deleteAccount}
        variant="dangerFull"
        full
        onPress={() => (value.trim() === "DELETE" ? p.onConfirm() : p.onInvalid(L.typeToConfirm))}
      />
    </View>
  );
}
