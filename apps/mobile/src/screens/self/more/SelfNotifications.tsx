/**
 * Self Study · Notifications — exact port of the zip's `selfNotifications()`.
 * The zip renders the same markup as a page and inside the notifications drawer
 * (title "Notifications", sub "Swipe right to mark read · swipe left to delete").
 */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../../components/icons/Icon";
import type { Tone } from "../../../components/ui";
import { SCard, SHead, SListRow } from "./parts";

export type SelfNotice = { icon: IconName; tone: Tone; title: string; sub: string };

export type SelfNotificationsProps = {
  items: SelfNotice[];
  onBack: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Notifications",
  title: "Notifications",
  back: "Back",
  drawerTitle: "Notifications",
  drawerSub: "Swipe right to mark read · swipe left to delete",
};

export const selfNotificationsDrawer = { title: defaultLabels.drawerTitle, subtitle: defaultLabels.drawerSub };

export function SelfNotifications(p: SelfNotificationsProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SCard>
        {p.items.map((n, i) => (
          <SListRow key={n.title} icon={n.icon} tone={n.tone} title={n.title} subtitle={n.sub} last={i === p.items.length - 1} />
        ))}
      </SCard>
    </View>
  );
}
