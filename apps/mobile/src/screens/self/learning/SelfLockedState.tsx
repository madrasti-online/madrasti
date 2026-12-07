/** Self Study · locked subject — port of the zip's `selfLockedState(kind)`. */
import React from "react";

import { SBtn, SEmptyCard, SH2, SMuted, SSection, SelfArt } from "./parts";

export type SelfLockedStateProps = {
  /** "Arabic Learning" / "Quran Learning" */
  kind: string;
  expired: boolean;
  onSeePlans: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  isLocked: "is locked",
  expired: "Your subscription has expired. Ask a parent to renew it.",
  notInPlan: "This content is not in your current plan.",
  seePlans: "See plans",
};

export function SelfLockedState(p: SelfLockedStateProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <SSection>
      <SEmptyCard>
        <SelfArt icon="lock" />
        <SH2 style={{ textAlign: "center" }}>{`${p.kind} ${L.isLocked}`}</SH2>
        <SMuted style={{ textAlign: "center" }}>{p.expired ? L.expired : L.notInPlan}</SMuted>
        <SBtn variant="primary" full label={L.seePlans} onPress={p.onSeePlans} />
      </SEmptyCard>
    </SSection>
  );
}
