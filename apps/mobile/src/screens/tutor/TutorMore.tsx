/**
 * Private tutor · More — exact port of the zip's `staffMore()` for `state.role === 'tutor'`
 * (madrasti.js). Shared pages (documents, recordings, messages, notifications, preferences,
 * language, appearance) are only linked: `onNavigate(key)` opens them.
 */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import { Greeting, ListRow, MenuLink, ZBtn } from "./parts";

export type TutorMoreTarget =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "language"
  | "appearance"
  | "calendar"
  | "profit"
  | "cashout"
  | "bank"
  | "market"
  | "availability";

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
  profit: "Profit & sales",
  profitSub: "Earnings and sales history",
  cashout: "Cash out",
  cashoutSub: "Balance and request history",
  bank: "Bank details",
  bankSub: "Your payout account",
  market: "Market listings",
  marketSub: "Classes on sale",
  availability: "My availability",
  availabilitySub: "Meetings and sessions",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
  deleteAccount: "Delete my account",
};

export type TutorMoreProps = {
  name: string;
  /** Documents that are missing or expired (zip: "2 need action"). */
  docsToDo: number;
  onNavigate: (target: TutorMoreTarget) => void;
  onDeleteAccount: () => void;
  labels?: Partial<typeof defaultLabels>;
};

export function TutorMore(p: TutorMoreProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const links: [IconName, string, string, TutorMoreTarget][] = [
    ["file", L.documents, p.docsToDo ? `${p.docsToDo} ${L.needAction}` : L.documentsSub, "documents"],
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.language, L.languageSub, "language"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
    ["cal", L.calendar, L.calendarSub, "calendar"],
    ["chart", L.profit, L.profitSub, "profit"],
    ["money", L.cashout, L.cashoutSub, "cashout"],
    ["money", L.bank, L.bankSub, "bank"],
    ["money", L.market, L.marketSub, "market"],
    ["cal", L.availability, L.availabilitySub, "availability"],
  ];
  return (
    <View>
      <Greeting eyebrow={L.eyebrow} title={p.name} />
      <View>
        {links.map(([icon, title, sub, key], i) => (
          <MenuLink key={i} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(key)} />
        ))}
        <ListRow icon="shield" title={L.privacy} subtitle={L.privacySub} last />
      </View>
      <View style={{ marginTop: 22 }}>
        <ZBtn variant="danger" full label={L.deleteAccount} onPress={p.onDeleteAccount} />
      </View>
    </View>
  );
}
