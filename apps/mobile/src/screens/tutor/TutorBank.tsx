/**
 * Private tutor · Bank details — exact port of the zip's `tutorBankPage()` (masked summary),
 * `tutorBankForm()` (bank / PayPal / Western Union form), `setPayoutMethod(m)` and the
 * `saveTutorBank()` validation (pages/tutorBankPage.js, tutorBankForm.js, saveTutorBank.js).
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useShadow } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { PAYOUT_FEE_NOTE, maskEmail, payoutLabel, type PayoutMethod, type TutorBank } from "./model";
import { BodyText, FeeNotice, H2, InputField, ListRow, MenuHeading, Muted, PayoutRow, SectionHeadRow, StatusChip, ZBtn, ltr } from "./parts";

const defaultLabels = {
  title: "Bank details",
  back: "Back",
  payoutAccount: "Payout account",
  demoData: "Demo data",
  paypalEmail: "PayPal email",
  receiverCountry: "Receiver country",
  city: "City",
  accountNumber: "Account number",
  sortCode: "Sort code",
  feeNote: PAYOUT_FEE_NOTE,
  updateBankDetails: "Update bank details",
  pageNote: "Demo only. Only a masked summary is kept until reload; nothing is connected.",
  updatePayoutAccount: "Update payout account",
  addPayoutAccount: "Add payout account",
  receiverFullName: "Receiver full name",
  accountHolderName: "Account holder name",
  bankName: "Bank name",
  sortPlaceholder: "00-00-00",
  numberPlaceholder: "8 digits",
  emailPlaceholder: "name@example.com",
  keepMasked: "Leave both number fields empty to keep the existing masked account.",
  saveBankDetails: "Save bank details",
  formNote: "Use sample details only; this is not connected to payouts.",
  errHolder: "Enter the account holder name.",
  errEmail: "Enter a valid PayPal email.",
  errWestern: "Enter the receiver country and city.",
  errBank: "Enter an account holder, bank name, 6-digit sort code and 8-digit account number.",
  methodBank: "Bank transfer",
  methodPaypal: "PayPal",
  methodWestern: "Western Union",
};

type Labels = typeof defaultLabels;

function methodLabel(L: Labels, m: PayoutMethod) {
  return m === "paypal" ? L.methodPaypal : m === "western" ? L.methodWestern : L.methodBank;
}

export type TutorBankPageProps = {
  bank: TutorBank;
  onBack: () => void;
  /** `go('bankedit')` */
  onEdit: () => void;
  labels?: Partial<Labels>;
};

/** `tutorBankPage()` with a saved account (without one the zip shows `TutorBankForm`). */
export function TutorBankPage(p: TutorBankPageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const b = p.bank;
  const rows: [string, string][] =
    b.method === "paypal"
      ? [[L.paypalEmail, b.email]]
      : b.method === "western"
        ? [
            [L.receiverCountry, b.country],
            [L.city, b.city],
          ]
        : [
            [L.accountNumber, `•••• ${b.last4}`],
            [L.sortCode, `••-••-${b.sortLast2}`],
          ];
  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} backLabel={L.back} />
      <SectionHeadRow title={L.payoutAccount} right={<StatusChip tone="blue">{L.demoData}</StatusChip>} />
      <ListRow icon="money" title={methodLabel(L, b.method) + (b.method === "bank" && b.bankName ? " · " + b.bankName : "")} subtitle={b.holder} />
      {rows.map(([k, v]) => (
        <PayoutRow key={k}>
          <BodyText>{k}</BodyText>
          <BodyText bold>{ltr(v)}</BodyText>
        </PayoutRow>
      ))}
      <FeeNotice style={{ marginTop: 22 }}>{L.feeNote}</FeeNotice>
      <ZBtn variant="primary" full icon="file" label={L.updateBankDetails} onPress={p.onEdit} />
      <Muted>{L.pageNote}</Muted>
    </View>
  );
}

/** Raw values typed in the form (the real API needs them; the zip only keeps the masked summary). */
export type TutorBankRaw = { holder: string; bankName: string; sort: string; number: string; email: string; country: string; city: string };

export type TutorBankFormProps = {
  /** Existing masked account, or null for "Add payout account". */
  bank: TutorBank | null;
  /** Default holder name / Western Union country & city (zip `staffProfiles.tutor`). */
  profile: { name: string; country: string; city: string };
  /** Initially selected method (zip `state.payoutMethod`). */
  initialMethod?: PayoutMethod;
  onBack: () => void;
  onSave: (next: TutorBank, raw: TutorBankRaw) => void;
  labels?: Partial<Labels>;
};

/** `.segment` — bg-deep track, radius 14, padding 4, gap 4; active button = select + shadow-sm. */
function MethodSegment({ value, onChange, L }: { value: PayoutMethod; onChange: (m: PayoutMethod) => void; L: Labels }) {
  const { colors } = useTheme();
  const shadow = useShadow("sm");
  return (
    <View style={{ flexDirection: "row", backgroundColor: colors.bgDeep, padding: 4, borderRadius: 14, gap: 4, marginTop: 22 }} accessibilityRole="radiogroup">
      {(["bank", "paypal", "western"] as const).map((k) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityState={{ selected: on }}
            style={[
              { flex: 1, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
              on && [{ backgroundColor: colors.select }, shadow],
            ]}
          >
            <Text style={{ fontSize: 11, fontWeight: "700", color: on ? colors.onSelect : colors.muted }}>{methodLabel(L, k)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function TutorBankForm(p: TutorBankFormProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const [m, setM] = useState<PayoutMethod>(p.initialMethod || p.bank?.method || "bank");
  return (
    <View>
      <MenuHeading title={L.title} onBack={p.onBack} backLabel={L.back} />
      <H2>{p.bank ? L.updatePayoutAccount : L.addPayoutAccount}</H2>
      <MethodSegment value={m} onChange={setM} L={L} />
      <FeeNotice style={{ marginTop: 22 }}>{L.feeNote}</FeeNotice>
      {/* Re-mount on method change: the zip re-renders the form with fresh values. */}
      <BankFields key={m} m={m} bank={p.bank} profile={p.profile} onSave={p.onSave} L={L} />
      <Muted>{L.formNote}</Muted>
    </View>
  );
}

function BankFields({
  m,
  bank,
  profile,
  onSave,
  L,
}: {
  m: PayoutMethod;
  bank: TutorBank | null;
  profile: TutorBankFormProps["profile"];
  onSave: TutorBankFormProps["onSave"];
  L: Labels;
}) {
  const same = bank && bank.method === m ? bank : null;
  const [holder, setHolder] = useState(bank?.holder || profile.name);
  const [bankName, setBankName] = useState(same?.method === "bank" ? same.bankName : "");
  const [sort, setSort] = useState("");
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState(same?.method === "western" ? same.country : profile.country);
  const [city, setCity] = useState(same?.method === "western" ? same.city : profile.city);
  const [error, setError] = useState("");

  const save = () => {
    const h = holder.trim();
    if (!h || h.length > 100) return setError(L.errHolder);
    let next: TutorBank;
    if (m === "paypal") {
      const e = email.trim();
      if (!e && !same) return setError(L.errEmail);
      if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return setError(L.errEmail);
      next = { method: "paypal", holder: h, email: e ? maskEmail(e) : (same as Extract<TutorBank, { method: "paypal" }>).email };
    } else if (m === "western") {
      const co = country.trim();
      const ci = city.trim();
      if (!co || !ci) return setError(L.errWestern);
      next = { method: "western", holder: h, country: co, city: ci };
    } else {
      const bn = bankName.trim();
      const so = sort.trim().replace(/[ -]/g, "");
      const nu = number.trim();
      if (!bn || bn.length > 100 || ((!same || so || nu) && (!/^\d{6}$/.test(so) || !/^\d{8}$/.test(nu)))) return setError(L.errBank);
      const prev = same as Extract<TutorBank, { method: "bank" }> | null;
      next = { method: "bank", holder: h, bankName: bn, last4: nu ? nu.slice(-4) : prev!.last4, sortLast2: so ? so.slice(-2) : prev!.sortLast2 };
    }
    setError("");
    onSave(next, { holder: h, bankName: bankName.trim(), sort: sort.trim(), number: number.trim(), email: email.trim(), country: country.trim(), city: city.trim() });
  };

  return (
    <View style={{ marginTop: 22 }}>
      <InputField label={m === "western" ? L.receiverFullName : L.accountHolderName} value={holder} onChangeText={setHolder} maxLength={100} />
      {m === "paypal" ? (
        <InputField
          label={L.paypalEmail}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          maxLength={160}
          placeholder={same?.method === "paypal" ? same.email : L.emailPlaceholder}
        />
      ) : m === "western" ? (
        <>
          <InputField label={L.receiverCountry} value={country} onChangeText={setCountry} maxLength={80} />
          <InputField label={L.city} value={city} onChangeText={setCity} maxLength={80} />
        </>
      ) : (
        <>
          <InputField label={L.bankName} value={bankName} onChangeText={setBankName} maxLength={100} />
          <InputField label={L.sortCode} value={sort} onChangeText={setSort} keyboardType="numeric" maxLength={8} placeholder={L.sortPlaceholder} />
          <InputField label={L.accountNumber} value={number} onChangeText={setNumber} keyboardType="numeric" maxLength={8} placeholder={L.numberPlaceholder} />
          {same ? <Muted>{L.keepMasked}</Muted> : null}
        </>
      )}
      {error ? <Muted>{error}</Muted> : null}
      <ZBtn variant="primary" full icon="check" label={L.saveBankDetails} onPress={save} />
    </View>
  );
}
