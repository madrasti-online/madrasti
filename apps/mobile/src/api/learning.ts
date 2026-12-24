import { api, getApiAuthToken } from "./client";
import { createInbox, type InboxPage, type NotificationItem } from "../../../../packages/shared/src/notificationInbox";

export type Child = {
  id: number;
  full_name: string;
  year_label?: string | null;
  status: string;
  school_name: string;
  school_id: number;
  class_name?: string | null;
  class_names?: string[] | null;
  teacher_name?: string | null;
  attendance_rate: string;
  user_id?: number | null;
  has_login?: boolean;
  family_child_id?: number | null;
};

export type ClassRow = {
  id: number;
  name: string;
  year_label?: string | null;
  teacher_name?: string | null;
  room?: string | null;
  student_count: number;
  status: string;
};

export type HomeworkInteractiveItem = {
  key?: string;
  kind?: string;
  title?: string;
  instructions?: string;
  lesson_id?: number | null;
  activity_id?: number | null;
  required?: boolean;
  prompt?: string;
  question?: string;
  type?: string;
};

export type Homework = {
  id: number;
  title: string;
  instructions?: string | null;
  due_on?: string | null;
  class_name?: string | null;
  class_group_id: number;
  submission_count?: number;
  student_ids?: number[] | null;
  attachments?: { type?: string; url?: string; name?: string }[];
  interactive_items?: HomeworkInteractiveItem[];
  study_lesson_id?: number | null;
  submission_type?: string | null;
  my_submission?: {
    id: number;
    status: string;
    grade?: string | null;
    feedback?: string | null;
    file_name?: string | null;
    file_url?: string | null;
    comment?: string | null;
  } | null;
};

export type ProgressRow = {
  id: number;
  student_id?: number;
  title: string;
  summary?: string | null;
  score_label?: string | null;
  percent?: number | null;
  student_name?: string | null;
  class_name?: string | null;
};

export type NotificationRow = NotificationItem;

/** A delayed swipe/button from a previous view must never use the next account's bearer. */
export function accountInbox(token: string | null) {
  async function request<T>(path: string, method = "GET") {
    if (!token || token !== await getApiAuthToken()) throw new Error("Session changed");
    return api<T>(`/modules/learning/notifications/${path}`, {
      method, auth: false, headers: { Authorization: `Bearer ${token}` },
    });
  }
  return createInbox(() => request<InboxPage>("inbox"), change => {
    if (change.kind === "all") return request("read-all", "POST");
    if (change.kind === "read") return request(`${change.id}/read`, "POST");
    return request(String(change.id), "DELETE");
  });
}

export type Invoice = {
  id: number;
  invoice_no: string;
  description: string;
  amount_gbp: number;
  net_amount?: number;
  currency?: string;
  amount_label?: string;
  status: string;
  due_on?: string | null;
  school_name?: string | null;
  student_name?: string | null;
};

export type Message = {
  id: number;
  subject?: string | null;
  body: string;
  from_name?: string | null;
  created_at?: string | null;
};

export type AttendanceMark = {
  date: string;
  child: string;
  student_id: number;
  session: string;
  status: string;
};

export const learningApi = {
  children: () => api<Child[]>("/modules/academic/parent/children"),
  parentAttendance: () => api<AttendanceMark[]>("/modules/academic/parent/attendance"),
  classes: () => api<ClassRow[]>("/modules/academic/classes"),
  roster: (classId: number) =>
    api<{ student_id: number; full_name: string; year_label?: string | null }[]>(
      `/modules/academic/classes/${classId}/roster`,
    ),
  takeAttendance: (body: {
    class_group_id: number;
    session_date?: string;
    marks: { student_id: number; status: "present" | "absent" | "late" }[];
  }) => api("/modules/academic/attendance/take", { method: "POST", body: JSON.stringify(body) }),
  homeworkStaff: () => api<Homework[]>("/modules/learning/homework"),
  homeworkMine: (studentId?: number | null) =>
    api<Homework[]>(
      studentId ? `/modules/learning/homework/mine?student_id=${studentId}` : "/modules/learning/homework/mine",
    ),
  createHomework: (body: {
    class_group_id: number;
    title: string;
    instructions?: string;
    due_on?: string;
    student_ids?: number[];
    link?: string;
  }) => api<Homework>("/modules/learning/homework", { method: "POST", body: JSON.stringify(body) }),
  submitHomework: (
    id: number,
    body: { comment?: string; file_name?: string; file_url?: string },
    studentId?: number | null,
  ) =>
    api(`/modules/learning/homework/${id}/submit${studentId ? `?student_id=${studentId}` : ""}`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  uploadHomeworkFile: async (
    id: number,
    uri: string,
    name: string,
    mimeType?: string,
    asMaterial = false,
  ) => {
    const { prepareUploadFile, appendUploadFile } = await import("./upload");
    const file = await prepareUploadFile(uri, name, mimeType || "application/octet-stream");
    const form = new FormData();
    appendUploadFile(form, "file", file);
    const qs = asMaterial ? "?as_material=true" : "";
    return api<{ file_name: string; file_url: string; size: number }>(
      `/modules/learning/homework/${id}/upload${qs}`,
      { method: "POST", body: form },
    );
  },
  homeworkSubmissions: (id: number) =>
    api<
      {
        id: number;
        student_name?: string | null;
        status: string;
        file_name?: string | null;
        file_url?: string | null;
        grade?: string | null;
      }[]
    >(`/modules/learning/homework/${id}/submissions`),
  progressMine: () => api<ProgressRow[]>("/modules/learning/progress/mine"),
  progressStaff: () => api<ProgressRow[]>("/modules/learning/progress"),
  notifications: () => api<NotificationRow[]>("/modules/learning/notifications"),
  markRead: (id: number) => api(`/modules/learning/notifications/${id}/read`, { method: "POST" }),
  deleteNotification: (id: number) => api(`/modules/learning/notifications/${id}`, { method: "DELETE" }),
  invoicesMine: () => api<Invoice[]>("/modules/fees/mine"),
  messages: () => api<Message[]>("/modules/ops/messages"),
  absenceNote: (body: { class_group_id?: number | null; offering_id?: number | null; session_title: string; reason: string }) =>
    api<{ ok: boolean }>("/modules/learning/absence-note", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  sendMessage: (body: {
    organisation_id?: number | null;
    recipient_email: string;
    subject: string;
    body: string;
    related_child?: string | null;
    send_push?: boolean;
    send_email?: boolean;
  }) =>
    api("/modules/ops/messages", {
      method: "POST",
      body: JSON.stringify({ send_push: true, send_email: true, ...body }),
    }),
  announcementsMine: () => api<{ id: number; title: string; body: string; school_name?: string }[]>("/modules/announcements/mine?channel=mobile"),
};
