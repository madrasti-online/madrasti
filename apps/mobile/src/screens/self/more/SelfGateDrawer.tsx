/**
 * "Ask a parent" drawer body — exact port of the zip's `selfGateDrawer()` (openDrawer('selfGate')).
 * Render inside the shared `Drawer` with `selfGateDrawerHead` as title / subtitle.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../../components/parts";
import { SBtn, SCard, SH2, SMuted, SelfArt } from "./parts";

const defaultLabels = {
  title: "Ask a parent",
  sub: "Parent access required",
  fallback: "This action",
  text: "Purchases and curriculum changes need a parent or guardian. We'll send them a request to approve in their account.",
  send: "Send request to parent",
  notNow: "Not now",
};

export const selfGateDrawerHead = { title: defaultLabels.title, subtitle: defaultLabels.sub };

export type SelfGateDrawerProps = {
  /** state.selfGate — the gated action (max 80 chars), e.g. "Change the learning plan". */
  action?: string;
  /** closeDrawer(); showToast('Request sent to your parent (preview)') */
  onSend: () => void;
  onClose: () => void;
  labels?: Partial<typeof defaultLabels>;
};

export function SelfGateDrawer(p: SelfGateDrawerProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      {/* .card.pad.self-empty — `.card.pad` keeps its 16px padding over .self-empty's 28/20 */}
      <SCard style={{ alignItems: "center", gap: 14 }}>
        <SelfArt kind="family" />
        <SH2 style={{ textAlign: "center" }}>{p.action || L.fallback}</SH2>
        <SMuted style={{ textAlign: "center" }}>{L.text}</SMuted>
      </SCard>
      <SBtn label={L.send} variant="primary" full onPress={p.onSend} />
      <Section>
        <SBtn label={L.notNow} full onPress={p.onClose} />
      </Section>
    </View>
  );
}
