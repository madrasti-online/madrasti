import { Linking, Platform } from "react-native";
import { api, getApiAuthToken } from "./client";
import { getApiBaseUrl } from "./config";
import type { ClassRow } from "./learning";
import { confirmedTutorRooms } from "../components/live/admission.js";

export type AgendaRole = "parent" | "student" | "teacher" | "tutor";
export type AgendaSession = {
  id: number;
  offering_id?: number | null;
  organisation_id?: number | null;
  class_group_id?: number | null;
  title: string;
  host_name?: string | null;
  scheduled_start?: string | null;
  started_at?: string | null;
  scheduled_end?: string | null;
  ended_at?: string | null;
  is_past?: boolean;
  room_listed?: boolean;
  delivery_mode: string;
  status: string;
};
export type Slot = {
  id: number;
  class_id: number;
  class_name: string;
  weekday: number;
  start_time: string;
  end_time: string;
  subject: string;
  room?: string | null;
  teacher_name?: string | null;
};
export type Agenda = {
  booking_offerings?: Record<string, number>;
  attendance_percent?: number | null;
  classes: {
    id: number;
    name: string;
    room?: string | null;
    teacher_name?: string | null;
    year_label?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    breaks?: [string, string][];
    status: string;
  }[];
  sessions: AgendaSession[];
  slots: Slot[];
};
export type RosterStudent = {
  student_id: number;
  full_name: string;
  year_label?: string | null;
  guardian_email?: string | null;
  guardian_name?: string | null;
  status: string;
  attendance_mark?: "present" | "late" | "absent" | null;
};
export type StudentDetails = {
  attendance: Record<string, number>;
  submissions: { title: string; status: string }[];
  notes: {
    id: number;
    title: string;
    summary?: string;
    published: boolean;
    created_at?: string;
  }[];
};
export type DirectMessage = {
  id: number;
  mine: boolean;
  subject: string;
  body: string;
  peer_name: string;
  peer_email: string;
  created_at?: string | null;
};
export type TutorWork = {
  id: number;
  title: string;
  kind_label: string;
  instructions?: string | null;
  due_on?: string | null;
  link_url?: string | null;
  class_title: string;
  student_name: string;
  status?: string;
  submission_text?: string | null;
  grade?: string | null;
  feedback?: string | null;
};

const root = "/modules/learning/mobile";
export const roleDashboard = {
  agenda: async (role: AgendaRole, start: Date, end: Date, childId?: number | null) => {
    const agenda = await api<Agenda>(
      `${root}/agenda?role=${role}&start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}${childId ? `&child_id=${childId}` : ""}`,
    );
    if (role !== "parent" && role !== "student") return agenda;
    const listed = await confirmedTutorRooms(agenda.sessions, Date.now(), offeringId =>
      api<AgendaSession[]>(`/modules/classroom/sessions/live?limit=100${offeringId ? `&class_id=${offeringId}` : ""}`)
        .catch(() => []), // The dated agenda remains usable if live discovery is temporarily offline.
    );
    return listed.size ? { ...agenda, sessions: agenda.sessions.map(s => listed.has(s.id) ? { ...s, room_listed: true } : s) } : agenda;
  },
  roster: (classId: number, on?: string) =>
    api<RosterStudent[]>(
      `${root}/roster/${classId}${on ? `?on=${encodeURIComponent(on)}` : ""}`,
    ),
  studentDetails: (classId: number, studentId: number) =>
    api<StudentDetails>(`${root}/roster/${classId}/${studentId}`),
  staffClasses: () =>
    api<ClassRow[]>("/modules/academic/classes").then((rows) =>
      rows.filter((c) => c.status === "Active"),
    ),
  observation: (
    classId: number,
    studentId: number,
    data: {
      kind: "note" | "safeguarding";
      title: string;
      details: string;
      share?: boolean;
    },
  ) =>
    api(`${root}/roster/${classId}/${studentId}/observations`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  recordings: (role: AgendaRole) =>
    api<(AgendaSession & { recording_url: string })[]>(
      `${root}/recordings?role=${role}`,
    ),
  messages: () => api<DirectMessage[]>(`${root}/messages`),
  tutorWork: (staff: boolean) =>
    api<TutorWork[]>(
      `/modules/tutor_tools/tutor-assignments${staff ? "" : "/inbox"}`,
    ),
  sendTutorWork: (body: {
    booking_id: number;
    title: string;
    instructions: string;
    kind: "homework" | "quran" | "test";
  }) =>
    api<TutorWork>("/modules/tutor_tools/tutor-assignments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  submitTutorWork: (id: number, submission_text: string) =>
    api<TutorWork>(`/modules/tutor_tools/tutor-assignments/${id}/submit`, {
      method: "POST",
      body: JSON.stringify({ submission_text }),
    }),
  reviewTutorWork: (
    id: number,
    body: { status: "returned" | "acknowledged"; grade?: string; feedback?: string },
  ) =>
    api<TutorWork>(`/modules/tutor_tools/tutor-assignments/${id}/review`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  paymentMethods: () =>
    api<{ providers: { id: string; label: string; configured: boolean }[] }>(
      "/modules/marketplace/payments/methods",
    ),
  checkout: (invoice: number, provider: "stripe" | "paypal" | "bank_wire") =>
    api<{
      pay_url: string;
      payment_ref?: string | null;
      bank?: {
        ready?: boolean;
        account_name?: string;
        bank_name?: string;
        sort_code?: string;
        account_number?: string;
        iban?: string;
        bic?: string;
        instructions?: string;
        reference?: string;
        amount_gbp?: string;
        currency?: string;
      };
    }>(`/modules/fees/invoices/${invoice}/pay`, {
      method: "POST",
      body: JSON.stringify({ provider }),
    }),
};

export async function openWebLink(url: string | null | undefined) {
  if (!url || !/^https?:\/\//i.test(url))
    throw new Error("No web link is available.");
  await Linking.openURL(url);
}

/** Reauthorize at download time; neither a bearer token in a URL nor a public report file. */
export async function saveProgressReport(id: number) {
  const token = await getApiAuthToken();
  if (!token) throw new Error("Sign in to download this report.");
  const res = await fetch(`${getApiBaseUrl()}${root}/reports/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Could not download report (${res.status}).`);
  const text = await res.text();
  const name = `progress-${id}.txt`;
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const { Directory } = await import("expo-file-system");
  const directory = await Directory.pickDirectoryAsync();
  const file = directory.createFile(name, "text/plain");
  file.write(text);
}
