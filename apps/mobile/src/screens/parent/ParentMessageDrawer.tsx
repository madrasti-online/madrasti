/**
 * Parent · "New message" drawer body — exact port of the zip's `messageForm()` (pages/messageForm.js).
 * Drawer head (zip `openDrawer('message')`): title "New message", sub "Send to school, teacher or guardian".
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import { PField, PSelect } from "./parts";

export const parentMessageDrawerHead = {
  title: "New message",
  subtitle: "Send to school, teacher or guardian",
};

export type ParentMessageDrawerProps = {
  /** Recipients for the "To" select (zip: Al Noor Admin Office, Ust. Mariam, Mr Khalid). */
  recipients: string[];
  /** Called with the chosen recipient and text; the zip then closes the drawer and toasts "Message sent". */
  onSend: (to: string, message: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  to: "To",
  message: "Message",
  placeholder: "Write your message...",
  send: "Send message",
};

export function ParentMessageDrawer(p: ParentMessageDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [to, setTo] = useState(p.recipients[0] || "");
  const [text, setText] = useState("");
  return (
    <View>
      <PSelect label={L.to} options={p.recipients} value={to} onChange={setTo} />
      <PField label={L.message} multiline placeholder={L.placeholder} value={text} onChangeText={setText} />
      <Button label={L.send} onPress={() => p.onSend(to, text)} />
    </View>
  );
}
