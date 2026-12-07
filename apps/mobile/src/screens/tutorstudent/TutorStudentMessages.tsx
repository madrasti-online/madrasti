/**
 * Private Tutor Student · Messages — exact port of the zip's `tutorStudentMessages()` with
 * `selfSendTutorReply()`: empty reply → toast, otherwise the reply is shown as a "You" row.
 */
import React, { useState } from "react";
import { View } from "react-native";

import { Field } from "../../components/ui";
import { SBtn, SCard, SHead, SListRow } from "../self/more/parts";

export type TutorStudentMessagesProps = {
  tutorName: string;
  /** Latest message from the tutor. */
  tutorMessage: string;
  /** The reply just sent (`#tutorReplyResult` shows only the latest one as a "You" row). */
  lastReply?: string | null;
  onBack: () => void;
  /** Valid reply; the zip then shows toast 'Message added (preview)'. */
  onSend: (text: string) => void;
  /** showToast(message) */
  onToast: (message: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Messages",
  title: "Messages",
  back: "Back",
  reply: "Reply to your tutor",
  send: "Send message",
  you: "You",
  empty: "Write a message first",
};

export function TutorStudentMessages(p: TutorStudentMessagesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [text, setText] = useState("");
  const send = () => {
    const value = text.trim();
    if (!value) {
      p.onToast(L.empty);
      return;
    }
    setText("");
    p.onSend(value);
  };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} study="tutor" />
      <SCard study="tutor">
        <SListRow icon="msg" tone="blue" title={p.tutorName} subtitle={p.tutorMessage} />
        {/* .field.section — margin 22/0/12 */}
        <View style={{ marginTop: 22 }}>
          <Field
            label={L.reply}
            value={text}
            onChangeText={setText}
            maxLength={500}
            multiline
            style={{ minHeight: 96, textAlignVertical: "top" }}
          />
        </View>
        <SBtn label={L.send} variant="primary" full study="tutor" onPress={send} />
        {p.lastReply ? <SListRow icon="msg" title={L.you} subtitle={p.lastReply} last /> : null}
      </SCard>
    </View>
  );
}
