/**
 * Delete my account — exact port of the zip's `staffDrawer('deleteAccount')` body + `confirmDelete()`.
 * Drawer title "Delete my account", subtitle "This removes your profile, classes and documents."
 * Typing anything but DELETE toasts "Type DELETE to confirm"; otherwise `onConfirm` (zip closes the drawer
 * and toasts "Account deletion requested (preview)").
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Field } from "../../components/ui";
import { Btn, Muted } from "./parts";

export const deleteAccountLabels = {
  title: "Delete my account",
  sub: "This removes your profile, classes and documents.",
  prompt: "Type DELETE to confirm.",
  confirmation: "Confirmation",
  button: "Delete account",
  invalid: "Type DELETE to confirm",
  word: "DELETE",
};

export function DeleteAccountDrawer({
  onConfirm,
  onToast,
  labels,
}: {
  onConfirm: () => void;
  onToast: (msg: string) => void;
  labels?: Partial<typeof deleteAccountLabels>;
}) {
  const L = { ...deleteAccountLabels, ...(labels || {}) };
  const [text, setText] = useState("");
  return (
    <View>
      <Muted>{L.prompt}</Muted>
      <Field label={L.confirmation} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} autoComplete="off" />
      <Btn
        variant="primaryDanger"
        full
        label={L.button}
        onPress={() => (text.trim() !== L.word ? onToast(L.invalid) : onConfirm())}
      />
    </View>
  );
}
