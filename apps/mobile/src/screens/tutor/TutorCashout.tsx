/**
 * Private tutor · Cash out — exact port of the zip's `tutorCashout()` + `tutorRequestCashout()`
 * validation (pages/tutorCashout.js, pages/tutorRequestCashout.js).
 */
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { PAYOUT_FEE_NOTE, gbp, payoutLabel, type TutorBank, type TutorPayout } from "./model";
import {
  BodyText,
  FeeNotice,
  HeroMuted,
  HeroTitle,
  InputField,
  MenuHeading,
  MenuLink,
  Muted,
  PayoutRow,
  SectionHeadRow,
  SmallMuted,
  StatusChip,
  TutorHero,
  ZBtn,
} from "./parts";

const defaultLabels = {
  title: "Cash out",
  back: "Back",
  availableBalance: "Available balance · demo",
  demoNote: "Demo requests only — no money is transferred. Requests reset on reload.",
  bankDetails: "Bank details",
  addPayoutAccount: "Add a payout account",
  amount: "Amount (£)",
  feeNote: PAYOUT_FEE_NOTE,
  requestCashOut: "Request cash out",
  requestHistory: "Request history",
  demoRequested: "Demo requested",
  noRequests: "No requests yet.",
  invalidAmount: "Enter an amount within your available balance",
};

export type TutorCashoutProps = {
  balance: number;
  bank: TutorBank | null;
  payouts: TutorPayout[];
  onBack: () => void;
  onBankDetails: () => void;
  /** Called with a valid amount (> 0, ≤ balance, at most 2 decimals). */
  onRequest: (amount: number) => void;
  /** Toast for an invalid amount (zip `showToast`). */
  onInvalid: (message: string) => void;
  /** Payout status chip text; the zip only has demo requests. */
  statusLabel?: (p: TutorPayout) => string;
  labels?: Partial<typeof defaultLabels>;
};

export function TutorCashout(p: TutorCashoutProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [amount, setAmount] = useState(p.balance.toFixed(2));
  useEffect(() => setAmount(p.balance.toFixed(2)), [p.balance]);

  const request = () => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0 || Math.abs(Math.round(a * 100) - a * 100) > 0.000001 || a > p.balance) {
      p.onInvalid(L.invalidAmount);
      return;
    }
    p.onRequest(a);
  };

  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} backLabel={L.back} />
      <TutorHero>
        <HeroMuted>{L.availableBalance}</HeroMuted>
        <HeroTitle>{gbp(p.balance)}</HeroTitle>
      </TutorHero>
      <Muted>{L.demoNote}</Muted>
      <MenuLink icon="money" title={L.bankDetails} subtitle={p.bank ? payoutLabel(p.bank.method) : L.addPayoutAccount} onPress={p.onBankDetails} />
      <InputField label={L.amount} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <FeeNotice>{L.feeNote}</FeeNotice>
      <ZBtn variant="primary" full icon="money" label={L.requestCashOut} onPress={request} />
      <SectionHeadRow title={L.requestHistory} style={{ marginTop: 22 }} />
      {p.payouts.length ? (
        p.payouts.map((x) => (
          <PayoutRow key={x.id}>
            <View style={{ flexShrink: 1 }}>
              <BodyText bold>{gbp(x.amount)}</BodyText>
              <SmallMuted>{`${x.date} · ${x.id}`}</SmallMuted>
            </View>
            <StatusChip tone="blue">{p.statusLabel ? p.statusLabel(x) : L.demoRequested}</StatusChip>
          </PayoutRow>
        ))
      ) : (
        <Muted>{L.noRequests}</Muted>
      )}
    </View>
  );
}
