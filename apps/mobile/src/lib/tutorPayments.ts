import type { TutorPaymentDetails } from "../api/ops";

export const paymentBankFields = ["account_name", "bank_name", "sort_code", "account_number", "iban"] as const;
export type PaymentDraft = Partial<Record<keyof TutorPaymentDetails, string>>;

export function paymentChanges(saved: TutorPaymentDetails, draft: PaymentDraft) {
  const changes: Partial<TutorPaymentDetails> = {};
  for (const key of [...paymentBankFields, "paypal_email"] as const) {
    if (draft[key] === undefined) continue;
    const value = draft[key].trim() || null;
    if (value !== (saved[key] || null)) changes[key] = value;
  }
  return changes;
}
