/** Private Tutor Student · Notifications — exact port of the zip's `tutorStudentNotifications()`. */
import React from "react";
import { View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import type { Tone } from "../../components/ui";
import { SCard, SHead, SListRow } from "../self/more/parts";

export type TutorStudentNotice = { icon: IconName; tone: Tone; title: string; sub: string };

export type TutorStudentNotificationsProps = {
  items: TutorStudentNotice[];
  /** sGo('account') */
  onBack: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { eyebrow: "Notifications", title: "Notifications", back: "Back" };

export function TutorStudentNotifications(p: TutorStudentNotificationsProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} study="tutor" />
      <SCard study="tutor">
        {p.items.map((n, i) => (
          <SListRow key={n.title} icon={n.icon} tone={n.tone} title={n.title} subtitle={n.sub} last={i === p.items.length - 1} />
        ))}
      </SCard>
    </View>
  );
}
