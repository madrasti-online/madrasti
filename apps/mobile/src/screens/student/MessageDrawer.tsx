/** Drawer `message` content — the zip's `messageForm()` (student home "Teacher message" tile). */
import React from "react";
import { View } from "react-native";

import { Btn, SelectField, TextField } from "./parts";

/** `openDrawer('message')` head. */
export const messageDrawerHead = { title: "New message", subtitle: "Send to school, teacher or guardian" };

export type MessageDrawerProps = {
  /** Recipients, e.g. Al Noor Admin Office / Ust. Mariam / Mr Khalid. */
  recipients: string[];
  to: string;
  onTo: (v: string) => void;
  message: string;
  onMessage: (v: string) => void;
  onSend: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { to: "To", message: "Message", placeholder: "Write your message...", send: "Send message" };

export function MessageDrawer(p: MessageDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SelectField label={L.to} options={p.recipients} value={p.to} onChange={p.onTo} />
      <TextField label={L.message} multiline value={p.message} onChangeText={p.onMessage} placeholder={L.placeholder} />
      <Btn variant="primary" full label={L.send} onPress={p.onSend} />
    </View>
  );
}
