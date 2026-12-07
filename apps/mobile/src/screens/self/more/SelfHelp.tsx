/** Self Study · Help & support — exact port of the zip's `selfHelp()`. */
import React from "react";
import { View } from "react-native";

import { SBtn, SCard, SHead, SListRow } from "./parts";

export type SelfHelpProps = {
  onBack: () => void;
  /** showToast('Support request sent (preview)') in the zip. */
  onContact: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Help",
  title: "Help & support",
  back: "Back",
  q1: "How do I resume a lesson?",
  a1: "Tap Continue learning on Home",
  q2: "Who confirms my memorisation?",
  a2: "A parent, from their account",
  q3: "My audio does not play",
  a3: "Check your volume and connection",
  contact: "Contact support",
};

export function SelfHelp(p: SelfHelpProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SCard>
        <SListRow icon="help" tone="blue" title={L.q1} subtitle={L.a1} />
        <SListRow icon="help" tone="blue" title={L.q2} subtitle={L.a2} />
        <SListRow icon="help" tone="blue" title={L.q3} subtitle={L.a3} last />
      </SCard>
      <SBtn label={L.contact} variant="primary" full onPress={p.onContact} />
    </View>
  );
}
