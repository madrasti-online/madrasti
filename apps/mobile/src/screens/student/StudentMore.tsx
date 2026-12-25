/**
 * Student · More — one menu for school, self study, and tutor students.
 * Kids skip documents, appearance, privacy, and safeguarding.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../shared/usePreferencesLinkLabels";
import { View } from "react-native";

import { useI18n } from "../../i18n";

import type { IconName } from "../../components/icons/Icon";
import { Greeting, ListItem, MenuLink, StudentPage } from "./parts";

export type StudentMorePage =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "appearance"
  | "calendar"
  | "quran"
  | "recitation";

export type StudentMoreProps = {
  name: string;
  documentsTodo: number;
  /** Child account or child mode: hide adult account rows. */
  kid?: boolean;
  onNavigate: (page: StudentMorePage) => void;
  onPrivacy?: () => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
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
  appearance: "Appearance",
  appearanceSub: "Light, Dark or System",
  calendar: "Calendar",
  calendarSub: "Classes and live lessons",
  quran: "Quran",
  quranSub: "Plan, homework and revision",
  recitation: "Recitation",
  recitationSub: "Send a recitation for review",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
};

export function StudentMore(p: StudentMoreProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    documents: t("more.documents"),
    documentsNeedAction: `{n} ${t("more.need_action")}`,
    documentsSub: t("more.documents_sub"),
    recordings: t("more.recordings"),
    recordingsSub: t("more.hint.recordings"),
    messages: t("more.messages"),
    messagesSub: t("more.hint.messages"),
    appearance: t("more.appearance"),
    appearanceSub: t("more.hint.appearance"),
    calendar: t("nav.calendar"),
    calendarSub: t("more.hint.calendar"),
    quran: t("more.quran"),
    quranSub: t("more.hint.quran"),
    recitation: t("more.recitation"),
    recitationSub: t("more.recitation_sub"),
    privacy: t("more.privacy"),
    privacySub: t("more.hint.privacy"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const links: [IconName, string, string, StudentMorePage][] = [
    ...(p.kid ? [] : ([["file", L.documents, p.documentsTodo ? L.documentsNeedAction.replace("{n}", String(p.documentsTodo)) : L.documentsSub, "documents"]] as [IconName, string, string, StudentMorePage][])),
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ...(p.kid ? [] : ([["settings", L.appearance, L.appearanceSub, "appearance"]] as [IconName, string, string, StudentMorePage][])),
    ["cal", L.calendar, L.calendarSub, "calendar"],
    ["book", L.quran, L.quranSub, "quran"],
    ["mic", L.recitation, L.recitationSub, "recitation"],
  ];
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={p.name} />
      <View>
        {links.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(page)} />
        ))}
        {p.kid ? null : <ListItem icon="shield" title={L.privacy} subtitle={L.privacySub} last onPress={p.onPrivacy} />}
      </View>
    </StudentPage>
  );
}
