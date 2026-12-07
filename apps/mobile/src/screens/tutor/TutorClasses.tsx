/**
 * Private tutor · My classes — exact port of the zip's `tutorClasses()` + `tutorClassCard(c)`
 * (pages/tutorClasses.js, pages/tutorClassCard.js). `onToggleListing` = `tutorToggleListing(id)`.
 */
import React from "react";
import { View, type ViewStyle } from "react-native";

import { useShadow } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { DAYS, gbp, subjectOf, type TutorClass } from "./model";
import { CARD_RADIUS, Greeting, H2, KpiGrid, Muted, StatusChip, SubjectTag, ZBtn, subjectColors } from "./parts";

const defaultLabels = {
  eyebrow: "Teaching",
  title: "My classes",
  newClass: "+ New",
  min: "min",
  inMarket: "In market",
  private: "Private",
  perSeat: "per seat",
  booked: "booked",
  perSession: "per session",
  removeFromMarket: "Remove from market",
  sellInMarket: "Sell in market",
};

type Labels = typeof defaultLabels;

export type TutorClassCardProps = {
  cls: TutorClass;
  onToggleListing: (id: string) => void;
  /** Day names indexed 0 = Sun (zip `DAYS`). */
  days?: string[];
  labels?: Partial<Labels>;
  style?: ViewStyle;
};

/** `.card.pad.section[data-subject]` — 4px subject start border, padding 6/16 (start 12), radius 16. */
export function TutorClassCard({ cls: c, onToggleListing, days = DAYS, labels, style }: TutorClassCardProps) {
  const L = { ...defaultLabels, ...(labels || {}) };
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  const subj = subjectColors(colors, subjectOf(c.name));
  return (
    <View
      style={[
        {
          marginTop: 22,
          backgroundColor: colors.panel,
          borderColor: colors.line,
          borderWidth: 1,
          borderStartWidth: 4,
          borderStartColor: subj.fg,
          borderRadius: CARD_RADIUS,
          paddingVertical: 6,
          paddingEnd: 16,
          paddingStart: 12,
        },
        shadow,
        style,
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <View style={{ flexShrink: 1 }}>
          <SubjectTag name={c.name} />
          <H2>{c.name}</H2>
          <Muted>{`${days[c.day]} · ${c.time} · ${c.mins} ${L.min} · ${c.mode} · ${c.level}`}</Muted>
        </View>
        <StatusChip tone={c.listed ? "good" : "amber"}>{c.listed ? L.inMarket : L.private}</StatusChip>
      </View>
      <KpiGrid
        style={{ marginTop: 10 }}
        items={[
          { value: gbp(c.price), label: L.perSeat },
          { value: `${c.booked}/${c.seats}`, label: L.booked },
          { value: gbp(c.price * c.booked), label: L.perSession },
        ]}
      />
      <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
        <ZBtn
          variant={c.listed ? "default" : "primary"}
          label={c.listed ? L.removeFromMarket : L.sellInMarket}
          onPress={() => onToggleListing(c.id)}
        />
      </View>
    </View>
  );
}

export type TutorClassesProps = {
  classes: TutorClass[];
  onCreateClass: () => void;
  onToggleListing: (id: string) => void;
  days?: string[];
  labels?: Partial<Labels>;
};

export function TutorClasses(p: TutorClassesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <Greeting eyebrow={L.eyebrow} title={L.title} right={<ZBtn variant="primary" label={L.newClass} onPress={p.onCreateClass} />} />
      {p.classes.map((c, i) => (
        <TutorClassCard
          key={c.id}
          cls={c}
          onToggleListing={p.onToggleListing}
          days={p.days}
          labels={p.labels}
          style={i === 0 ? { marginTop: 22 - 16 } : undefined}
        />
      ))}
    </View>
  );
}
