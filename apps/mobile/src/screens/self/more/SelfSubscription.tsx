/**
 * Self Study · Subscription — exact port of the zip's `selfSubscription(asHome)` and the
 * `selfLoading()` state it falls back to. The "Preview state" card is the zip's demo control
 * (selfSetPlan / selfSetStatus); it renders only when `onSetPlan` and `onSetStatus` are given.
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { Icon, type IconName } from "../../../components/icons/Icon";
import { Chip, Segment } from "../../../components/ui";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SCard, SGreet, SH2, SHead, SMuted, SSectionHead, SSkeleton } from "./parts";
import type { SelfSubStatus } from "./SelfMore";

export type SelfPlanId = "arabic" | "quran" | "complete";
export type SelfPlanInfo = { name: string; arabic: boolean; quran: boolean; features: string[] };

export type SelfSubscriptionProps = {
  plans: Record<SelfPlanId, SelfPlanInfo>;
  plan: SelfPlanId;
  status: SelfSubStatus;
  /** Rendered as the Self Study home when the plan is not active (`selfSubscription(true)`). */
  asHome?: boolean;
  avatar?: string;
  onBack?: () => void;
  /** selfParentGate('<Renew|Subscribe to> <plan>') */
  onParentGate: (action: string) => void;
  /** sGo('placement', { placeStep: 0 }) */
  onPlacement: () => void;
  onSetPlan?: (plan: SelfPlanId) => void;
  onSetStatus?: (status: SelfSubStatus) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  homeEyebrow: "Self Study",
  homeExpired: "Your plan has expired",
  homeStart: "Start learning Arabic & Quran",
  eyebrow: "Subscription",
  title: "My subscription",
  back: "Back",
  expiredTitle: "Subscription expired",
  expiredText: "Your progress is saved. Lessons are locked until a parent renews.",
  noneTitle: "Choose a plan to unlock lessons",
  noneText: "Free: placement test and your result.",
  activeTitle: "{plan} · Active",
  activeText: "Annual plan · renewal managed by your parent",
  mostComplete: "Most complete",
  arabic: "Arabic",
  quran: "Quran",
  billed: "Billed annually · price shown at checkout",
  manage: "Manage with a parent",
  askRenew: "Ask a parent to renew",
  askSubscribe: "Ask a parent to subscribe",
  gateRenew: "Renew",
  gateSubscribe: "Subscribe to",
  freePlacement: "Free placement test",
  previewState: "Preview state",
  demo: "Demo",
  sampleSub: "Sample subscription",
  active: "Active",
  noPlan: "No plan",
  expired: "Expired",
  loading: "Loading",
  loadingEyebrow: "Learn",
  loadingTitle: "Preparing your learning plan",
  retry: "Retry",
};

type Labels = typeof defaultLabels;

/** selfLoading() — skeleton cards and a Retry button (selfSetStatus('active')). */
export function SelfLoading({ onRetry, labels }: { onRetry: () => void; labels?: Partial<Labels> }) {
  const L = { ...defaultLabels, ...(labels || {}) };
  return (
    <View>
      <SHead eyebrow={L.loadingEyebrow} title={L.loadingTitle} />
      <View style={{ gap: 16, marginTop: 6 }} accessibilityRole="progressbar" accessibilityLabel={L.loading}>
        <SSkeleton />
        <SSkeleton />
        <SSkeleton />
      </View>
      <Section>
        <SBtn label={L.retry} full onPress={onRetry} />
      </Section>
    </View>
  );
}

function Alert({ tone, icon, title, text }: { tone: "rose" | "good" | "brand"; icon: IconName; title: string; text: string }) {
  const { colors } = useTheme();
  const bg = tone === "rose" ? colors.roseSoft : tone === "good" ? colors.goodSoft : colors.brandSoft;
  return (
    <SCard style={{ backgroundColor: bg, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Icon name={icon} size={24} color={colors.ink} strokeWidth={1.9} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{title}</Text>
        <Text style={{ fontSize: 11, marginTop: 5, color: colors.muted }}>{text}</Text>
      </View>
    </SCard>
  );
}

/** `.field select` — native select look: bordered 13px value + caret, options open below. */
function PlanSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: SelfPlanId;
  options: [SelfPlanId, string][];
  onChange: (v: SelfPlanId) => void;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find(([k]) => k === value)?.[1] ?? "";
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.muted, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.66 }}>
        {label}
      </Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          borderWidth: 1,
          borderColor: open ? colors.brand : colors.line,
          backgroundColor: colors.panel,
          borderRadius: 14,
          paddingVertical: 12,
          paddingHorizontal: 13,
        }}
      >
        <Text style={{ flex: 1, fontSize: 13, color: colors.ink }}>{current}</Text>
        <Icon name="next" size={14} color={colors.ink} strokeWidth={2} style={{ transform: [{ rotate: "90deg" }] }} />
      </Pressable>
      {open ? (
        <View style={{ marginTop: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, borderRadius: 14, overflow: "hidden" }}>
          {options.map(([k, name]) => (
            <Pressable
              key={k}
              onPress={() => {
                setOpen(false);
                onChange(k);
              }}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: k === value }}
              style={({ pressed }) => ({
                paddingVertical: 10,
                paddingHorizontal: 13,
                backgroundColor: k === value || pressed ? colors.brandSoft : colors.panel,
              })}
            >
              <Text style={{ fontSize: 13, color: colors.ink }}>{name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function SelfSubscription(p: SelfSubscriptionProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const st = p.status;
  if (st === "loading") return <SelfLoading onRetry={() => p.onSetStatus?.("active")} labels={p.labels} />;
  const entries = Object.entries(p.plans) as [SelfPlanId, SelfPlanInfo][];
  return (
    <View>
      {p.asHome ? (
        <SGreet avatar={p.avatar ?? "YS"} tone="violet" eyebrow={L.homeEyebrow} title={st === "expired" ? L.homeExpired : L.homeStart} />
      ) : (
        <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />
      )}

      {st === "expired" ? (
        <Alert tone="rose" icon="lock" title={L.expiredTitle} text={L.expiredText} />
      ) : st === "none" ? (
        <Alert tone="brand" icon="spark" title={L.noneTitle} text={L.noneText} />
      ) : (
        <Alert tone="good" icon="check" title={L.activeTitle.replace("{plan}", p.plans[p.plan].name)} text={L.activeText} />
      )}

      <Section style={{ gap: 10 }}>
        {entries.map(([k, plan]) => {
          const mine = p.plan === k;
          const current = mine && st === "active";
          const btnLabel = current ? L.manage : mine && st === "expired" ? L.askRenew : L.askSubscribe;
          const action = `${mine && st === "expired" ? L.gateRenew : L.gateSubscribe} ${plan.name}`;
          return (
            <SCard key={k} style={current ? { borderWidth: 2, borderColor: colors.brand } : undefined}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <SH2 style={{ flexShrink: 1 }}>{plan.name}</SH2>
                {k === "complete" ? <Chip tone="amber">{L.mostComplete}</Chip> : null}
              </View>
              <View style={{ flexDirection: "row", gap: 16, marginTop: 16 }}>
                {(
                  [
                    [plan.arabic, L.arabic],
                    [plan.quran, L.quran],
                  ] as const
                ).map(([on, tag]) => (
                  <View key={tag} style={{ flexDirection: "row", gap: 5, opacity: on ? 1 : 0.4 }}>
                    <Icon name={on ? "check" : "lock"} size={16} color={on ? colors.brand : colors.ink} strokeWidth={1.9} />
                    <Text style={{ fontSize: 11, color: on ? colors.brand : colors.ink }}>{tag}</Text>
                  </View>
                ))}
              </View>
              <View style={{ gap: 14, marginVertical: 20 }}>
                {plan.features.map((f) => (
                  <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Icon name="check" size={16} color={colors.brand} strokeWidth={1.9} />
                    <Text style={{ fontSize: 12, color: colors.ink, flexShrink: 1 }}>{f}</Text>
                  </View>
                ))}
              </View>
              <SMuted>{L.billed}</SMuted>
              <SBtn
                label={btnLabel}
                variant={current ? "default" : "primary"}
                full
                style={current ? { marginTop: 14 } : undefined}
                onPress={() => p.onParentGate(action)}
              />
            </SCard>
          );
        })}
      </Section>

      <Section>
        <SBtn label={L.freePlacement} icon="letters" full onPress={p.onPlacement} />
      </Section>

      {p.onSetPlan && p.onSetStatus ? (
        <Section>
          <SCard>
            <SSectionHead title={L.previewState} right={<Chip tone="blue">{L.demo}</Chip>} />
            <PlanSelect label={L.sampleSub} value={p.plan} options={entries.map(([k, v]) => [k, v.name])} onChange={p.onSetPlan} />
            <Segment
              options={[
                { id: "active" as const, label: L.active },
                { id: "none" as const, label: L.noPlan },
                { id: "expired" as const, label: L.expired },
                { id: "loading" as const, label: L.loading },
              ]}
              value={st}
              onChange={p.onSetStatus}
            />
          </SCard>
        </Section>
      ) : null}
    </View>
  );
}
