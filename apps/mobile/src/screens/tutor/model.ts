/**
 * Private tutor (freelancer) — data shapes and pure helpers ported from the zip's madrasti.js
 * (`tutorData`, `gbp`, `DAYS`, `subjectOf`, `payoutLabel`, `maskEmail`, `timerText`, `tutorWeekly`,
 * `tutorBalance`, `PAYOUT_FEE_NOTE`). Screens take these shapes through props.
 */

export type TutorMode = "Online" | "In person";

/** One recurring class (zip `tutorData.classes[]`, API `TutorOffering`). */
export type TutorClass = {
  id: string;
  name: string;
  level: string;
  mode: TutorMode | string;
  /** 0 = Sun … 6 = Sat */
  day: number;
  /** "18:00" */
  time: string;
  mins: number;
  price: number;
  seats: number;
  booked: number;
  listed: boolean;
};

export type TutorSessionStatus = "scheduled" | "live" | "ended" | "cancelled";

/** One dated occurrence of a class (zip `sessionList()` item, API `LiveSessionRow`). */
export type TutorSession = TutorClass & {
  /** epoch ms of the session start */
  startedAt: number;
  status: TutorSessionStatus;
  cancelMessage?: string;
};

export type TutorSale = { id: string; classId: string; name: string; date: string; seats: number; gross: number; fee: number };
export type TutorPayout = { id: string; amount: number; date: string };
export type PayoutMethod = "bank" | "paypal" | "western";

/** Masked payout account summary (zip `tutorData.bank`). */
export type TutorBank =
  | { method: "bank"; holder: string; bankName: string; last4: string; sortLast2: string }
  | { method: "paypal"; holder: string; email: string }
  | { method: "western"; holder: string; country: string; city: string };

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const PAYOUT_FEE_NOTE =
  "Transfer fees charged by the bank, PayPal or Western Union are deducted from your cash-out amount.";

/** `gbp(n)` — "£1,234.50". */
export function gbp(n: number): string {
  return "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export type Subject = "tajweed" | "quran" | "arabic" | "school" | "other";

export function subjectOf(name: string): Subject {
  const n = String(name).toLowerCase();
  return /tajweed/.test(n) ? "tajweed" : /quran|hifz/.test(n) ? "quran" : /arabic/.test(n) ? "arabic" : /school/.test(n) ? "school" : "other";
}

export const SUBJECT_LABEL: Record<Subject, string> = {
  quran: "Quran",
  arabic: "Arabic",
  tajweed: "Tajweed",
  school: "School",
  other: "Class",
};

export function payoutLabel(m: PayoutMethod): string {
  return m === "paypal" ? "PayPal" : m === "western" ? "Western Union" : "Bank transfer";
}

export function maskEmail(e: string): string {
  const [u = "", d = ""] = e.split("@");
  return u.slice(0, 1) + "•••@" + d;
}

export function timerText(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

export function tutorWeekly(classes: TutorClass[]): number {
  return classes.reduce((s, c) => s + c.price * c.booked, 0);
}

export function tutorBalance(sales: TutorSale[], payouts: TutorPayout[]): number {
  return Math.round((sales.reduce((sum, s) => sum + s.gross - s.fee, 0) - payouts.reduce((sum, p) => sum + p.amount, 0)) * 100) / 100;
}

/** `sessionCountdown` — seconds until start when a scheduled online session starts within 15 min. */
export function sessionCountdown(c: TutorSession, now = Date.now()): number | null {
  if (c.mode !== "Online" || c.status !== "scheduled") return null;
  const seconds = Math.ceil((c.startedAt - now) / 1000);
  return seconds > 0 && seconds <= 15 * 60 ? seconds : null;
}

/** `sessionTiming` — elapsed/remaining seconds of a live online session. */
export function sessionTiming(c: TutorSession, now = Date.now()): { elapsed: number; remaining: number } | null {
  if (c.status !== "live" || c.mode !== "Online") return null;
  const elapsed = Math.max(0, Math.floor((now - c.startedAt) / 1000));
  return { elapsed, remaining: Math.max(0, c.mins * 60 - elapsed) };
}

export function canJoinSession(c: TutorSession): boolean {
  if (c.mode !== "Online") return false;
  if (c.status === "live") return true;
  if (c.status !== "scheduled") return false;
  const delta = c.startedAt - Date.now();
  return delta <= 15 * 60_000 && delta > -2 * 60 * 60_000;
}

export function canCancelTutorSession(c: TutorSession | null | undefined): boolean {
  return Boolean(c && c.mode === "Online" && (c.status === "scheduled" || c.status === "live"));
}
