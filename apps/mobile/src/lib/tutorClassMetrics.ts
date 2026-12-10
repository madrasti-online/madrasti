import type { TutorOffering } from "../api/ops";

type Offering = Pick<TutorOffering, "price_gbp" | "currency" | "confirmed" | "capacity">;

export function classMetrics(o: Offering, locale: string) {
  const code = o.currency?.trim().toUpperCase();
  const currency = code && /^[A-Z]{3}$/.test(code) ? code : undefined;
  const price = o.price_gbp != null && Number.isFinite(o.price_gbp) ? o.price_gbp : null;
  const confirmed = o.confirmed != null && Number.isSafeInteger(o.confirmed) && o.confirmed >= 0 ? o.confirmed : null;
  const amount = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const count = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const seats = confirmed === null ? "—" : count.format(confirmed)
    + (o.capacity != null && o.capacity > 0 ? `/${count.format(o.capacity)}` : "");
  const money = (n: number | null) => currency && n !== null ? amount.format(n) : "—";
  return [
    { key: "per_seat", currency, value: money(price) },
    { key: "booked", currency: undefined, value: seats },
    { key: "booked_value", currency, value: money(price === null || confirmed === null ? null : price * confirmed) },
  ] as const;
}

/** Reflow the cards, rather than truncating an amount or overriding Dynamic Type. */
export function metricColumns(width: number, fontScale: number, longestValue: number) {
  const min = 20 + Math.max(62, longestValue * 12) * fontScale;
  return Math.max(1, Math.min(3, Math.floor((width + 6) / (min + 6))));
}
