/**
 * Parent · Payments — exact port of the zip's `parentPayments()` (pages/parentPayments.js):
 * greeting, outstanding-balance `.hero` with an on-hero "Pay now", then the Invoices card
 * (`.hero + .card.pad` → padding 14/16).
 */
import React from "react";
import { Text, View } from "react-native";

import { Greeting, Section } from "../../components/parts";
import { Card, Chip, Eyebrow, ListItem, SectionHead, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { HeroBox, Muted, PButton } from "./parts";

export type ParentInvoice = {
  id: string;
  title: string;
  sub: string;
  /** Chip text: the amount ("£45") when due, "Paid" when settled. */
  chip: string;
  paid: boolean;
  /** List icon tone (zip: amber / blue / default). */
  tone?: "brand" | "amber" | "blue";
};

export type ParentPaymentsProps = {
  /** "£95.00" */
  balance: string;
  /** "Across Yousef and Layla · 2 items due" */
  balanceSub: string;
  onPayNow?: () => void;
  invoices: ParentInvoice[];
  onOpenInvoice?: (id: string) => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  eyebrow: "Family finance",
  title: "Payments",
  outstanding: "Outstanding balance",
  payNow: "Pay now",
  invoices: "Invoices",
};

export function ParentPayments(p: ParentPaymentsProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  return (
    <View>
      <Greeting>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{L.title}</Title>
      </Greeting>

      <HeroBox>
        <Muted style={{ color: "rgba(255,255,255,0.78)" }}>{L.outstanding}</Muted>
        <Text style={{ fontSize: 30, lineHeight: 37.6, fontWeight: "900", marginVertical: 3, color: colors.onBrand }}>{p.balance}</Text>
        <Muted style={{ color: "rgba(255,255,255,0.78)" }}>{p.balanceSub}</Muted>
        {p.onPayNow ? <PButton label={L.payNow} variant="onHero" onPress={p.onPayNow} style={{ marginTop: 12 }} /> : null}
      </HeroBox>

      <Section>
        <Card>
          <SectionHead title={L.invoices} />
          {p.invoices.map((inv, i) => (
            <ListItem
              key={inv.id}
              icon={inv.paid ? "file" : "money"}
              tone={inv.tone || "brand"}
              title={inv.title}
              subtitle={inv.sub}
              right={<Chip tone={inv.paid ? "good" : "amber"}>{inv.chip}</Chip>}
              onPress={p.onOpenInvoice ? () => p.onOpenInvoice!(inv.id) : undefined}
              last={i === p.invoices.length - 1}
            />
          ))}
        </Card>
      </Section>
    </View>
  );
}
