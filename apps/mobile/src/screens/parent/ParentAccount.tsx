/**
 * Parent · Account — exact port of the zip's `parentAccount()` = `staffMore()` for the parent role
 * (pages/staffMore.js): greeting with the parent's name, the `.menu-list` of `menuLink`s, the
 * Privacy & security `.list-item`.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../shared/usePreferencesLinkLabels";
import { View } from "react-native";

import { useI18n } from "../../i18n";

import { Greeting } from "../../components/parts";
import { Eyebrow, ListItem, Title } from "../../components/ui";
import type { IconName } from "../../components/icons/Icon";
import { MenuLink } from "./parts";

/** Zip page ids the menu links go to (`go(page)`). */
export type ParentMenuPage =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "appearance"
  | "calendar"
  | "school_extras";

export type ParentAccountProps = {
  /** "Omar Saleh" */
  name: string;
  /** Documents that are missing/expired (zip: "1 need action"); 0 → "Course files and certificates". */
  docsTodo: number;
  onNavigate: (page: ParentMenuPage) => void;
  onPrivacy?: () => void;
  onConnectSchool?: () => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
};

const defaultLabels = {
  eyebrow: "More",
  connectSchool: "Connect a school",
  connectSchoolSub: "Scan QR or enter the school code",
  documents: "My documents",
  needAction: "need action",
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
  schoolExtras: "Clubs & grades",
  schoolExtrasSub: "Activities and report cards",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
};

export function ParentAccount(p: ParentAccountProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    connectSchool: t("more.connect_school"),
    connectSchoolSub: t("more.connect_school_sub"),
    documents: t("more.documents"),
    needAction: t("more.need_action"),
    documentsSub: t("more.documents_sub"),
    recordings: t("more.recordings"),
    recordingsSub: t("more.hint.recordings"),
    messages: t("more.messages"),
    messagesSub: t("more.hint.messages"),
    appearance: t("more.appearance"),
    appearanceSub: t("more.hint.appearance"),
    calendar: t("nav.calendar"),
    calendarSub: t("more.hint.calendar"),
    schoolExtras: t("more.clubs"),
    schoolExtrasSub: t("more.clubs_sub"),
    privacy: t("more.privacy"),
    privacySub: t("more.hint.privacy"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const links: [IconName, string, string, ParentMenuPage][] = [
    ["file", L.documents, p.docsTodo ? `${p.docsTodo} ${L.needAction}` : L.documentsSub, "documents"],
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["star", L.schoolExtras, L.schoolExtrasSub, "school_extras"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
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
        {p.onConnectSchool ? (
          <MenuLink icon="people" title={L.connectSchool} subtitle={L.connectSchoolSub} onPress={p.onConnectSchool} />
        ) : null}
        {links.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(page)} />
        ))}
        <ListItem icon="shield" title={L.privacy} subtitle={L.privacySub} onPress={p.onPrivacy} last />
      </View>

    </View>
  );
}
