/**
 * Parent · Messages — exact port of the zip's `parentMessages()` (pages/parentMessages.js):
 * `menuHeading('Messages')` (eyebrow "More" + Back), a primary "New message" button that opens
 * the message drawer, then the conversation rows as `.list-item`s.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { Chip, ListItem } from "../../components/ui";
import { GreetingRow, PButton } from "./parts";

export type ParentThread = {
  id: string;
  from: string;
  preview: string;
  /** Optional time chip ("2m"). */
  time?: string;
  tone?: "brand" | "blue" | "amber";
};

export type ParentMessagesProps = {
  threads: ParentThread[];
  onBack: () => void;
  /** Opens the "New message" drawer. */
  onNewMessage: () => void;
  onOpenThread?: (id: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  eyebrow: "More",
  title: "Messages",
  back: "Back",
  newMessage: "New message",
};

export function ParentMessages(p: ParentMessagesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <GreetingRow eyebrow={L.eyebrow} title={L.title} right={<PButton label={L.back} onPress={p.onBack} style={{ alignSelf: "flex-end" }} />} />
      <PButton label={L.newMessage} variant="primary" onPress={p.onNewMessage} />
      <Section>
        {p.threads.map((t, i) => (
          <ListItem
            key={t.id}
            icon="msg"
            tone={t.tone || "brand"}
            title={t.from}
            subtitle={t.preview}
            right={t.time ? <Chip tone="good">{t.time}</Chip> : undefined}
            onPress={p.onOpenThread ? () => p.onOpenThread!(t.id) : undefined}
            last={i === p.threads.length - 1}
          />
        ))}
      </Section>
    </View>
  );
}
