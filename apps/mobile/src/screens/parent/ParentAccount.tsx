/**
 * Parent · More — account actions plus Find a school and Find a tutor.
 */
import React from "react";
import { View } from "react-native";

import { useI18n } from "../../i18n";
import { Greeting } from "../../components/parts";
import { Eyebrow, Title } from "../../components/ui";
import type { IconName } from "../../components/icons/Icon";
import { MenuLink } from "./parts";

export type ParentMenuPage =
  | "find_school"
  | "find_tutor"
  | "children"
  | "kids_pins"
  | "settings"
  | "notifications"
  | "safety"
  | "account"
  | "logout";

export type ParentAccountProps = {
  name: string;
  docsTodo?: number;
  onNavigate: (page: ParentMenuPage | string) => void;
  onPrivacy?: () => void;
  onConnectSchool?: () => void;
  onLogout?: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "More",
  findSchool: "Find a school",
  findSchoolSub: "Search schools, then join with a code",
  findTutor: "Find a tutor",
  findTutorSub: "For the selected child",
  children: "Children",
  childrenSub: "Manage logins and learning paths",
  kidsPins: "Kids PINs",
  kidsPinsSub: "A PIN for each child on this phone",
  settings: "Settings",
  settingsSub: "Language and display",
  notifications: "Notifications",
  notificationsSub: "Updates and reminders",
  safety: "Report a safety concern",
  safetySub: "Private parent action",
  account: "Account",
  accountSub: "Parent profile",
  logout: "Logout",
};

export function ParentAccount(p: ParentAccountProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    findSchool: t("parent.find_school"),
    findSchoolSub: t("parent.find_school_sub"),
    findTutor: t("parent.find_tutor"),
    findTutorSub: t("parent.find_tutor_sub"),
    children: t("parent.children"),
    childrenSub: t("parent.children_sub"),
    kidsPins: t("parent.kids_pins"),
    kidsPinsSub: t("parent.kids_pins_sub"),
    settings: t("parent.settings"),
    settingsSub: t("parent.settings_sub"),
    notifications: t("parent.notifications"),
    notificationsSub: t("parent.notifications_sub"),
    safety: t("parent.safety"),
    safetySub: t("parent.safety_sub"),
    account: t("parent.account"),
    accountSub: t("parent.account_sub"),
    logout: t("auth.logout"),
    ...p.labels,
  };
  const links: [IconName, string, string, ParentMenuPage][] = [
    ["book", L.findSchool, L.findSchoolSub, "find_school"],
    ["spark", L.findTutor, L.findTutorSub, "find_tutor"],
    ["people", L.children, L.childrenSub, "children"],
    ["lock", L.kidsPins, L.kidsPinsSub, "kids_pins"],
    ["settings", L.settings, L.settingsSub, "settings"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["shield", L.safety, L.safetySub, "safety"],
    ["user", L.account, L.accountSub, "account"],
  ];
  return (
    <View>
      <Greeting>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{p.name}</Title>
      </Greeting>

      <View>
        {links.map(([icon, title, sub, page], i) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(page)} />
        ))}
        {p.onLogout ? <MenuLink icon="logout" title={L.logout} subtitle="" onPress={p.onLogout} /> : null}
      </View>
    </View>
  );
}
