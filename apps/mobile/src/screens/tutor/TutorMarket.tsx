/**
 * Private tutor · Market — exact port of the zip's `tutorMarket()` (pages/tutorMarket.js):
 * how parents and students see the listed classes.
 */
import React from "react";
import { View } from "react-native";

import { DAYS, gbp, type TutorClass } from "./model";
import { BodyText, Greeting, H2, Muted, ZBtn, ZCard } from "./parts";

const defaultLabels = {
  eyebrow: "Marketplace",
  title: "Sell classes",
  list: "+ List",
  intro: "How parents and students see your listings.",
  rating: "⭐ 4.9",
  seatsLeft: "seats left",
  fullyBooked: "Fully booked",
  empty: "Nothing listed yet.",
};

export type TutorMarketProps = {
  classes: TutorClass[];
  onCreateClass: () => void;
  /** "4.9" in the zip (static demo rating). */
  rating?: string;
  days?: string[];
  labels?: Partial<typeof defaultLabels>;
};

export function TutorMarket(p: TutorMarketProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const days = p.days ?? DAYS;
  const listed = p.classes.filter((c) => c.listed);
  const rating = p.rating ? `⭐ ${p.rating}` : L.rating;
  return (
    <View>
      <Greeting eyebrow={L.eyebrow} title={L.title} right={<ZBtn variant="primary" label={L.list} onPress={p.onCreateClass} />} />
      <Muted>{L.intro}</Muted>
      {listed.length ? (
        listed.map((c) => {
          const left = c.seats - c.booked;
          return (
            <ZCard key={c.id} style={{ marginTop: 22 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flexShrink: 1 }}>
                  <H2>{c.name}</H2>
                  <Muted>{`${c.level} · ${c.mode} · ${days[c.day]} ${c.time}`}</Muted>
                </View>
                <BodyText bold style={{ fontSize: 20 }}>
                  {gbp(c.price)}
                </BodyText>
              </View>
              <Muted style={{ marginTop: 6 }}>{`${rating} · ${left > 0 ? `${left} ${L.seatsLeft}` : L.fullyBooked}`}</Muted>
            </ZCard>
          );
        })
      ) : (
        <Muted>{L.empty}</Muted>
      )}
    </View>
  );
}
