/**
 * Messages (staff) — exact port of the zip's `messagesPage()`: heading, `.btn.primary` "+ New message"
 * (opens the `message` drawer) and a `.section` with two `cardList` rows.
 */
import React from "react";
import { View } from "react-native";

import { CardList, MenuHeading } from "./menu";
import { Btn } from "./parts";

export type ConversationItem = { id: string; title: string; sub: string; tone?: "brand" | "blue" };

const defaultLabels = { title: "Messages", newMessage: "New message" };

/** Zip default rows. */
export const defaultConversations: ConversationItem[] = [
  { id: "office", title: "School office", sub: "School and registration enquiries" },
  { id: "class", title: "Class conversations", sub: "No new messages", tone: "blue" },
];

export function MessagesScreen({
  conversations = defaultConversations,
  onNewMessage,
  onOpen,
  onBack,
  labels,
}: {
  conversations?: ConversationItem[];
  onNewMessage: () => void;
  onOpen?: (id: string) => void;
  onBack: () => void;
  labels?: Partial<typeof defaultLabels> & { back?: string; eyebrow?: string };
}) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <MenuHeading title={L.title} onBack={onBack} backLabel={labels?.back} eyebrow={labels?.eyebrow} />
      <Btn variant="primary" icon="plus" label={L.newMessage} onPress={onNewMessage} />
      <View style={{ marginTop: 22 }}>
        {conversations.map((c, i) => (
          <CardList
            key={c.id}
            tone={c.tone ?? "brand"}
            icon="msg"
            title={c.title}
            sub={c.sub}
            last={i === conversations.length - 1}
            onPress={onOpen ? () => onOpen(c.id) : undefined}
          />
        ))}
      </View>
    </View>
  );
}
