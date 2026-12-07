/**
 * Private tutor · Profit & sales — exact port of the zip's `tutorProfit()` (pages/tutorProfit.js):
 * cash-out card, net-earnings hero, weekly bar chart, per-class bars and sales history.
 */
import React from "react";
import { Text, View } from "react-native";

import { HeroBackdrop } from "../../components/HeroBackdrop";
import { useShadow } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { gbp, subjectOf, tutorBalance, type TutorClass, type TutorPayout, type TutorSale } from "./model";
import {
  BodyText,
  CARD_RADIUS,
  HeroMuted,
  HeroTitle,
  MenuHeading,
  Muted,
  PayoutRow,
  SectionHeadRow,
  SmallMuted,
  StatusChip,
  TutorHero,
  ZBtn,
  subjectColors,
} from "./parts";

const defaultLabels = {
  title: "Profit & sales",
  back: "Back",
  availableToCashOut: "Available to cash out",
  cashOut: "Cash out",
  netThisWeek: "Net earnings this week · demo",
  sales: "sales",
  sampleFees: "sample fees",
  seatsSold: "seats sold",
  earningsByWeek: "Earnings by week",
  demoData: "Demo data",
  thisWeek: "This week",
  byClass: "By class",
  salesHistory: "Sales history",
  seats: "seats",
  sampleFee: "Sample fee:",
  footNote: "Sample fees and sales only. No real bookings or payments.",
};

export type TutorProfitProps = {
  classes: TutorClass[];
  sales: TutorSale[];
  payouts: TutorPayout[];
  /** Previous weeks' net earnings: [label, amount] (zip `tutorData.weekly`). */
  weekly: [string, number][];
  onBack: () => void;
  onCashout: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const CHART_H = 140;

export function TutorProfit(p: TutorProfitProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  const gross = p.sales.reduce((sum, x) => sum + x.gross, 0);
  const fees = p.sales.reduce((sum, x) => sum + x.fee, 0);
  const net = gross - fees;
  const weeks: [string, number][] = [...p.weekly, [L.thisWeek, Math.round(net * 100) / 100]];
  const max = Math.max(...weeks.map((w) => w[1]), 1);
  const byClass = p.classes.map((c) => ({
    c,
    net: p.sales.filter((x) => x.classId === c.id).reduce((sum, x) => sum + x.gross - x.fee, 0),
  }));
  const top = Math.max(...byClass.map((x) => x.net), 1);
  const seatsSold = p.sales.reduce((sum, x) => sum + x.seats, 0);
  const card = [{ backgroundColor: colors.panel, borderColor: colors.line, borderWidth: 1, borderRadius: CARD_RADIUS, paddingHorizontal: 16 }, shadow];

  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} backLabel={L.back} />

      {/* `.card.pad.cashout-card` */}
      <View style={[card, { paddingVertical: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }]}>
        <View style={{ flexShrink: 1 }}>
          {/* inline span in a 16px line box: the line is 20.8px high */}
          <Muted style={{ lineHeight: 20.8 }}>{L.availableToCashOut}</Muted>
          <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 24, lineHeight: 28.8, color: colors.ink, fontVariant: ["tabular-nums"] }}>
            {gbp(tutorBalance(p.sales, p.payouts))}
          </Text>
        </View>
        <ZBtn variant="primary" icon="money" label={L.cashOut} onPress={p.onCashout} />
      </View>

      <TutorHero style={{ marginTop: 22 }}>
        <HeroMuted>{L.netThisWeek}</HeroMuted>
        <HeroTitle>{gbp(net)}</HeroTitle>
        <HeroMuted>{`${gbp(gross)} ${L.sales} − ${gbp(fees)} ${L.sampleFees} · ${seatsSold} ${L.seatsSold}`}</HeroMuted>
      </TutorHero>

      {/* `.hero + .card.pad` → padding 14/16 */}
      <View style={[card, { paddingVertical: 14, marginTop: 22 }]}>
        <SectionHeadRow title={L.earningsByWeek} right={<StatusChip tone="blue">{L.demoData}</StatusChip>} />
        {/* `.bar-chart` margin-top 12 collapses with the section-head's 10px margin-bottom */}
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", height: CHART_H, marginTop: 2 }} accessibilityRole="image" accessibilityLabel="Weekly net earnings">
          {weeks.map((w, i) => {
            const current = i === weeks.length - 1;
            return (
              <View key={i} style={{ flex: 1, minWidth: 0, height: "100%", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                <Text style={{ fontSize: 10, fontWeight: "700", color: colors.ink, fontVariant: ["tabular-nums"] }}>{`£${Math.round(w[1])}`}</Text>
                <View
                  style={{
                    width: "100%",
                    height: (Math.max(4, Math.round((w[1] / max) * 100)) / 100) * CHART_H,
                    minHeight: 4,
                    flexShrink: 1,
                    borderTopLeftRadius: 8,
                    borderTopRightRadius: 8,
                    borderBottomLeftRadius: 4,
                    borderBottomRightRadius: 4,
                    overflow: "hidden",
                    backgroundColor: current ? "transparent" : colors.plum,
                  }}
                >
                  {current ? <HeroBackdrop role="teacher" privateTutor plain /> : null}
                </View>
                <Text style={{ fontSize: 10, color: colors.muted, textAlign: "center" }}>{w[0]}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={[card, { paddingVertical: 6, marginTop: 22 }]}>
        <SectionHeadRow title={L.byClass} />
        {byClass.map(({ c, net: n }, i) => {
          const subj = subjectColors(colors, subjectOf(c.name));
          return (
            // `.class-bar` margin 12/0 collapses with its siblings and the section-head's 10px
            <View key={c.id} style={{ marginTop: i === 0 ? 2 : 0, marginBottom: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <BodyText bold style={{ flexShrink: 1 }}>
                  {c.name}
                </BodyText>
                <BodyText bold>{gbp(n)}</BodyText>
              </View>
              <View style={{ height: 10, borderRadius: 10, backgroundColor: colors.line, marginTop: 6, overflow: "hidden" }}>
                <View style={{ width: `${Math.round((n / top) * 100)}%`, height: "100%", borderRadius: 10, backgroundColor: subj.fg }} />
              </View>
            </View>
          );
        })}
      </View>

      <SectionHeadRow title={L.salesHistory} style={{ marginTop: 22 }} />
      {p.sales.map((x) => (
        <PayoutRow key={x.id}>
          <View style={{ flexShrink: 1 }}>
            <BodyText bold>{x.name}</BodyText>
            <SmallMuted>{`${x.date} · ${x.seats} ${L.seats} · ${gbp(x.gross)} ${L.sales}`}</SmallMuted>
            <SmallMuted>{`${L.sampleFee} ${gbp(x.fee)}`}</SmallMuted>
          </View>
          <BodyText bold>{gbp(x.gross - x.fee)}</BodyText>
        </PayoutRow>
      ))}
      <Muted>{L.footNote}</Muted>
    </View>
  );
}