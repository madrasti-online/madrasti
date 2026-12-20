/**
 * Private tutor · More — exact port of the zip's `staffMore()` for `state.role === 'tutor'`
 * (madrasti.js). Shared pages (documents, recordings, messages, notifications, preferences,
 * appearance) are only linked: `onNavigate(key)` opens them.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../shared/usePreferencesLinkLabels";
import { View } from "react-native";

import { useI18n } from "../../i18n";

import type { IconName } from "../../components/icons/Icon";
import { Greeting, MenuLink } from "./parts";

export type TutorMoreTarget =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "appearance"
  | "calendar"
  | "profit"
  | "cashout"
  | "bank"
  | "market"
  | "availability"
  | "privacy";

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
};

export type TutorMoreProps = {
  name: string;
  /** Documents that are missing or expired (zip: "2 need action"). */
  docsToDo: number;
  onNavigate: (target: TutorMoreTarget) => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
};

export function TutorMore(p: TutorMoreProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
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
    profit: t("more.profit_sales"),
    profitSub: t("more.hint.profit_sales"),
    cashout: t("more.cashout"),
    cashoutSub: t("more.hint.cashout"),
    bank: t("more.bank"),
    bankSub: t("more.hint.bank"),
    market: t("more.market_listings"),
    marketSub: t("more.hint.market"),
    availability: t("more.availability"),
    availabilitySub: t("more.hint.availability"),
    privacy: t("more.privacy"),
    privacySub: t("more.hint.privacy"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const links: [IconName, string, string, TutorMoreTarget][] = [
    ["file", L.documents, p.docsToDo ? `${p.docsToDo} ${L.needAction}` : L.documentsSub, "documents"],
    ["camera", L.recordings, L.recordingsSub, "recordings"],
    ["msg", L.messages, L.messagesSub, "messages"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
    ["cal", L.calendar, L.calendarSub, "calendar"],
    ["chart", L.profit, L.profitSub, "profit"],
    ["money", L.cashout, L.cashoutSub, "cashout"],
    ["money", L.bank, L.bankSub, "bank"],
    ["money", L.market, L.marketSub, "market"],
    ["cal", L.availability, L.availabilitySub, "availability"],
    ["shield", L.privacy, L.privacySub, "privacy"],
  ];
  return (
    <View>
      <Greeting eyebrow={L.eyebrow} title={p.name} />
      <View>
        {links.map(([icon, title, sub, key]) => (
          <MenuLink key={key} icon={icon} title={title} subtitle={sub} onPress={() => p.onNavigate(key)} />
        ))}
      </View>
    </View>
  );
}
