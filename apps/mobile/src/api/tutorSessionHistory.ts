import { api } from "./client";

export type TutorOccurrence = {
  id: number;
  title: string;
  status: string;
  delivery_mode: string;
  scheduled_start: string | null;
  started_at: string | null;
  ended_at: string | null;
  scheduled_end: string | null;
  join_opens_at: string | null;
  can_join: boolean;
  can_cancel: boolean;
  is_past: boolean;
  duration_minutes: number | null;
  duration_source: "actual" | "scheduled" | "recorded_end" | "offering" | "default" | "unknown";
  cancellation_reason: string | null;
};
type TutorCalendarWindow = {
  timezone: string;
  server_now: string;
  sessions: TutorOccurrence[];
};

/** Date-only bounds are interpreted in the tutor's timezone, inclusive start/exclusive end. */
export async function fetchTutorWindow(start: string, end: string): Promise<TutorCalendarWindow> {
  const data = await api<TutorCalendarWindow>(
    `/modules/classroom/tutor/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
  );
  if (!data?.timezone || !Number.isFinite(Date.parse(data.server_now)) || !Array.isArray(data.sessions) || data.sessions.some(s =>
    !s || !Number.isInteger(s.id) || typeof s.can_join !== "boolean" || typeof s.can_cancel !== "boolean" || typeof s.is_past !== "boolean")) {
    // Older servers ignore the range, omit historical rows and have no occurrence gates.
    // Treat that as an unavailable calendar, not as evidence of an empty/historical day.
    throw new Error("Invalid tutor calendar window");
  }
  return data;
}

/** Occurrence-level evidence. A missing mark is never inferred to mean "absent". */
export type TutorSessionHistory = {
  session_id: number;
  status: string;
  attendance_known: boolean;
  attendance_basis?: string;
  attendees: { name: string; status: "present" | "absent" | "unknown" }[];
};

export async function fetchTutorSessionHistory(id: number): Promise<TutorSessionHistory> {
  const data = await api<TutorSessionHistory>(`/modules/classroom/sessions/${id}/attendance-history`);
  if (data?.session_id !== id || typeof data.attendance_known !== "boolean" ||
      typeof data.status !== "string" || !Array.isArray(data.attendees) ||
      !data.attendees.every(a => a && typeof a.name === "string" && ["present", "absent", "unknown"].includes(a.status))) {
    throw new Error("Invalid attendance history");
  }
  return data;
}
