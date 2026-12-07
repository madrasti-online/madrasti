/**
 * Drawer body "New message" — exact port of the zip's `messageForm()` (pages/messageForm.js).
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Button } from "../../components/ui";
import { InputField, SelectField } from "./parts";

export type MessageDrawerProps = {
  recipients: { value: string; label: string }[];
  onSend: (v: { to: string; message: string }) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  to: "To",
  message: "Message",
  placeholder: "Write your message...",
  send: "Send message",
};

export function MessageDrawer(p: MessageDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [to, setTo] = useState(p.recipients[0]?.value ?? "");
  const [message, setMessage] = useState("");
  return (
    <View>
      <SelectField label={L.to} value={to} options={p.recipients} onChange={setTo} />
      <InputField label={L.message} value={message} onChangeText={setMessage} placeholder={L.placeholder} multiline />
      <Button label={L.send} onPress={() => p.onSend({ to, message })} />
    </View>
  );
}
