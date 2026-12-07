/**
 * Parent · Account — exact port of the zip's `parentAccount()` = `staffMore()` for the parent role
 * (pages/staffMore.js): greeting with the parent's name, the `.menu-list` of `menuLink`s, the
 * Privacy & security `.list-item`, and the "Delete my account" danger button.
 */
import React from "react";
import { View } from "react-native";

import { Greeting, Section } from "../../components/parts";
import { Eyebrow, ListItem, Title } from "../../components/ui";
import type { IconName } from "../../components/icons/Icon";
import { MenuLink, PButton } from "./parts";

/** Zip page ids the menu links go to (`go(page)`). */
export type ParentMenuPage =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "language"
  | "appearance"
  | "calendar";

export type ParentAccountProps = {
  /** "Omar Saleh" */
  name: string;
  /** Documents that are missing/expired (zip: "1 need action"); 0 → "Course files and certificates". */
  docsTodo: number;
  onNavigate: (page: ParentMenuPage) => void;
  onPrivacy?: () => void;
  /** Opens the "Delete my account" drawer. */
  onDeleteAccount: () => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  eyebrow: "More",
  documents: "My documents",
  needAction: "need action",
  documentsSub: "Course files and certificates",
  recordings: "Lesson recordings",
  recordingsSub: "Previous lessons",
  messages: "Messages",
  messagesSub: "School and class conversations",
  notifications: "Notifications",
  notificationsSub: "Updates and reminders",
  preferences: "Preferences",
  preferencesSub: "Language, notifications and accessibility",
  language: "Language / اللغة",
  languageSub: "English · العربية",
  appearance: "Appearance",
  appearanceSub: "Light, Dark or System",
  calendar: "Calendar",
  calendarSub: "Classes and live lessons",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
  deleteAccount: "Delete my account",
};

export function ParentAccount(p: ParentAccountProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const links: [IconName, string, string, ParentMenuPage][] = [
    ["file", L.documents, p.docsTodo ? `${p.docsTodo} ${L.needAction}` : L.documentsSub, "documents"],
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.language, L.languageSub, "language"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
    ["cal", L.calendar, L.calendarSub, "calendar"],
  ];
  return (
    <View>
      <Greeting>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{p.name}</Title>
      </Greeting>

      <View>
        {links.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(page)} />
        ))}
        <ListItem icon="shield" title={L.privacy} subtitle={L.privacySub} onPress={p.onPrivacy} last />
      </View>

      <Section>
        <PButton label={L.deleteAccount} variant="danger" full onPress={p.onDeleteAccount} />
      </Section>
    </View>
  );
}
