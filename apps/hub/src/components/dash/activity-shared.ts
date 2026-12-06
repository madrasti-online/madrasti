import { tx } from "@/lib/i18n";

export const CATEGORIES = ["club", "activity", "sport", "trip", "other"] as const;

export function categoryLabel(c: string): string {
  return (
    {
      club: tx("Club", "نادٍ"),
      activity: tx("Activity", "نشاط"),
      sport: tx("Sport", "رياضة"),
      trip: tx("Trip", "رحلة"),
      other: tx("Other", "أخرى"),
    } as Record<string, string>
  )[c] || c;
}

export function statusLabel(s: string): string {
  return (
    {
      Pending: tx("Awaiting school approval", "بانتظار موافقة المدرسة"),
      Confirmed: tx("Confirmed", "مؤكد"),
      Waitlist: tx("Waiting list", "قائمة الانتظار"),
      Declined: tx("Declined", "مرفوض"),
      Cancelled: tx("Cancelled", "ملغى"),
    } as Record<string, string>
  )[s] || s;
}

export function statusTone(s: string): string {
  return (
    {
      Pending: "bg-amber-100 text-amber-900",
      Confirmed: "bg-emerald-100 text-emerald-900",
      Waitlist: "bg-sky-100 text-sky-900",
      Declined: "bg-red-100 text-red-900",
      Cancelled: "bg-muted text-muted-foreground",
    } as Record<string, string>
  )[s] || "bg-muted text-muted-foreground";
}

export type Activity = {
  id: number;
  organisation_id: number;
  school_name?: string | null;
  school_name_ar?: string | null;
  title: string;
  title_ar?: string | null;
  description?: string | null;
  description_ar?: string | null;
  category: string;
  schedule?: string | null;
  location?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  deadline?: string | null;
  price?: number | null;
  capacity?: number | null;
  min_age?: number | null;
  max_age?: number | null;
  status: string;
  spots_left?: number | null;
  full?: boolean;
  registration_open?: boolean;
  counts?: { confirmed: number; pending: number; waitlist: number } | null;
  my_registrations?: { id: number; student_profile_id?: number | null; student_name: string; status: string; response_note?: string | null }[];
};
