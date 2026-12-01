export type ClassroomRole = "teacher" | "student" | "admin";

export type ClassSessionStatus = "scheduled" | "live" | "ended" | "cancelled";

export interface ClassSessionSummary {
  id: string;
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  status: ClassSessionStatus;
}
