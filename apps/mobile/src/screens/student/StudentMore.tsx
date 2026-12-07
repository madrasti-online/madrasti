/**
 * Student (school) · More — the zip's `studentAccount()` = `staffMore()` for `state.role==='student'`
 * (no tutor/teacher extras): `.menu-list` of `menuLink()` rows, Privacy row, Delete my account.
 */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import { Btn, Greeting, ListItem, MenuLink, Section, StudentPage } from "./parts";

export type StudentMorePage =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "language"
  | "appearance"
  | "calendar";

export type StudentMoreProps = {
  /** `staffProfiles.student.name` */
  name: string;
  /** Documents with status missing/expired (`todo` in the zip). */
  documentsTodo: number;
  onNavigate: (page: StudentMorePage) => void;
  onPrivacy?: () => void;
  onDeleteAccount: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "More",
  documents: "My documents",
  documentsNeedAction: "{n} need action",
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

export function StudentMore(p: StudentMoreProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const links: [IconName, string, string, StudentMorePage][] = [
    ["file", L.documents, p.documentsTodo ? L.documentsNeedAction.replace("{n}", String(p.documentsTodo)) : L.documentsSub, "documents"],
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.language, L.languageSub, "language"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
    ["cal", L.calendar, L.calendarSub, "calendar"],
  ];
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={p.name} />
      <View>
        {links.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(page)} />
        ))}
        <ListItem icon="shield" title={L.privacy} subtitle={L.privacySub} last onPress={p.onPrivacy} />
      </View>
      <Section>
        <Btn variant="danger" full label={L.deleteAccount} onPress={p.onDeleteAccount} />
      </Section>
    </StudentPage>
  );
}
