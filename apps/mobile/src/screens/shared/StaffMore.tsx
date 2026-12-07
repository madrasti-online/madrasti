/**
 * More / Account page — exact port of the zip's `staffMore()` (parentAccount / teacherAccount / studentAccount /
 * tutor "More"). Presentational: `onNavigate(page)` receives the zip page key (`documents`, `recordings`, ...).
 */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import { Eyebrow, Title } from "../../components/ui";
import { Greeting } from "../../components/parts";
import { CardList, MenuLink, MenuList } from "./menu";
import { Btn } from "./parts";

export type MoreLink = { icon: IconName; title: string; subtitle: string; page: string };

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
  availability: "My availability",
  availabilitySub: "Meetings and sessions",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
  deleteAccount: "Delete my account",
};

/** Zip extras per role (inserted after Calendar). */
export const moreExtras: Record<string, MoreLink[]> = {
  tutor: [
    { icon: "chart", title: "Profit & sales", subtitle: "Earnings and sales history", page: "profit" },
    { icon: "money", title: "Cash out", subtitle: "Balance and request history", page: "cashout" },
    { icon: "money", title: "Bank details", subtitle: "Your payout account", page: "bank" },
    { icon: "money", title: "Market listings", subtitle: "Classes on sale", page: "market" },
  ],
  teacher: [{ icon: "people", title: "Assigned students", subtitle: "Classes and student rosters", page: "classes" }],
};

export function StaffMore(p: {
  name: string;
  /** Documents with status missing/expired. */
  docsTodo: number;
  extra?: MoreLink[];
  /** Teacher / tutor: show "My availability". */
  showAvailability?: boolean;
  onNavigate: (page: string) => void;
  onPrivacy?: () => void;
  onDeleteAccount: () => void;
  labels?: Partial<typeof defaultLabels>;
}) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const go = p.onNavigate;
  return (
    <View>
      <Greeting>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{p.name}</Title>
      </Greeting>
      <MenuList>
        <MenuLink
          icon="file"
          title={L.documents}
          subtitle={p.docsTodo ? `${p.docsTodo} ${L.needAction}` : L.documentsSub}
          onPress={() => go("documents")}
        />
        <MenuLink icon="camera" title={L.recordings} subtitle={L.recordingsSub} onPress={() => go("recordings")} />
        <MenuLink icon="msg" title={L.messages} subtitle={L.messagesSub} onPress={() => go("messages")} />
        <MenuLink icon="bell" title={L.notifications} subtitle={L.notificationsSub} onPress={() => go("notifications")} />
        <MenuLink icon="settings" title={L.preferences} subtitle={L.preferencesSub} onPress={() => go("preferences")} />
        <MenuLink icon="settings" title={L.language} subtitle={L.languageSub} onPress={() => go("language")} />
        <MenuLink icon="settings" title={L.appearance} subtitle={L.appearanceSub} onPress={() => go("appearance")} />
        <MenuLink icon="cal" title={L.calendar} subtitle={L.calendarSub} onPress={() => go("calendar")} />
        {(p.extra || []).map((x) => (
          <MenuLink key={x.page + x.title} icon={x.icon} title={x.title} subtitle={x.subtitle} onPress={() => go(x.page)} />
        ))}
        {p.showAvailability ? (
          <MenuLink icon="cal" title={L.availability} subtitle={L.availabilitySub} onPress={() => go("calendar")} />
        ) : null}
        <CardList icon="shield" title={L.privacy} sub={L.privacySub} onPress={p.onPrivacy} last />
      </MenuList>
      <View style={{ marginTop: 22 }}>
        <Btn variant="danger" full label={L.deleteAccount} onPress={p.onDeleteAccount} />
      </View>
    </View>
  );
}
