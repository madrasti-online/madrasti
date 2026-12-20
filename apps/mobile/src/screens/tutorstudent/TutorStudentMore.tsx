/**
 * Private Tutor Student · More — exact port of the zip's `tutorStudentMore()`.
 * Profile, calendar, documents, preferences and appearance are pages owned by other screens; the
 * app routes them through `onOpen`.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../shared/usePreferencesLinkLabels";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import { useI18n } from "../../i18n";
import { MenuLink, SHead } from "../self/more/parts";

export type TutorStudentMorePage = "profile" | "calendar" | "messages" | "notifications" | "documents" | "preferences" | "appearance";

export type TutorStudentMoreProps = {
  name: string;
  /** "Ustadha Huda" (Messages row subtitle) */
  tutorName: string;
  onOpen: (page: TutorStudentMorePage) => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
};

const defaultLabels = {
  eyebrow: "More",
  profile: "My profile",
  profileSub: "Details and learning context",
  calendar: "Calendar",
  calendarSub: "Private tutor sessions",
  messages: "Messages",
  notifications: "Notifications",
  notificationsSub: "Tutor updates",
  documents: "My documents",
  documentsSub: "Course documents",
  appearance: "Appearance",
  appearanceSub: "Light, Dark or System",
};

export function TutorStudentMore(p: TutorStudentMoreProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    profile: t("self.more.profile"),
    profileSub: t("self.more.profile_sub"),
    calendar: t("nav.calendar"),
    calendarSub: t("tutor_student.more.calendar_sub"),
    messages: t("more.messages"),
    documents: t("more.documents"),
    documentsSub: t("tutor_student.more.documents_sub"),
    appearance: t("more.appearance"),
    appearanceSub: t("more.hint.appearance"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const rows: [IconName, string, string, TutorStudentMorePage][] = [
    ["user", L.profile, L.profileSub, "profile"],
    ["cal", L.calendar, L.calendarSub, "calendar"],
    ["msg", L.messages, p.tutorName, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["file", L.documents, L.documentsSub, "documents"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
  ];
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={p.name} study="tutor" />
      <View>
        {rows.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onOpen(page)} />
        ))}
      </View>
    </View>
  );
}
