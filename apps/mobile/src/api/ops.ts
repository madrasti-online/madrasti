import { api } from "./client";

export type ParentBooking = {
  id: number;
  student_name: string;
  parent_email: string;
  offering: string;
  requested_slot?: string | null;
  status: string;
  note?: string | null;
  created_at?: string | null;
};

export type ParentMeeting = {
  id: number;
  parent_email: string;
  child_name?: string | null;
  format: string;
  starts_at?: string | null;
  timezone?: string;
  online_url?: string | null;
  status: string;
};

export type TutorBankDetails = {
  account_name?: string | null;
  bank_name?: string | null;
  sort_code?: string | null;
  account_number?: string | null;
  iban?: string | null;
};

export type TutorDoc = { url: string; name?: string; kind?: string };

export type TutorPayoutRequest = {
  id: string;
  amount: number;
  currency: string;
  note?: string | null;
  status: string;
  created_at?: string;
};

export type TutorProfile = {
  id: number;
  display_name: string;
  display_name_ar?: string | null;
  slug: string;
  bio?: string | null;
  availability_note?: string | null;
  availability_slots?: { dow: number; start: string; end: string }[];
  timezone?: string;
  subjects?: string | null;
  city?: string | null;
  country_code?: string | null;
  currency?: string;
  rate_from_gbp?: number | null;
  rate_label?: string | null;
  is_listed?: boolean;
  is_verified?: boolean;
  photo_url?: string | null;
  cert_docs?: TutorDoc[];
  bank_details?: TutorBankDetails;
  payout_requests?: TutorPayoutRequest[];
};

export type TutorProfit = {
  currency: string;
  confirmed_bookings: number;
  pending_bookings: number;
  estimated_total: number;
  by_offering: { title: string; confirmed: number; amount: number }[];
};

export type TutorOffering = {
  id: number;
  title: string;
  level?: string | null;
  mode: string;
  price_gbp?: number | null;
  schedule?: string | null;
  status: string;
};

export type TutorStudent = {
  student_name: string;
  parent_email: string;
  offering: string;
  status: string;
};

export const opsApi = {
  parentBookings: () => api<ParentBooking[]>("/modules/ops/parent/bookings"),
  parentBookingPatch: (id: number, status: "Confirmed" | "Declined" | "Cancelled") =>
    api<{ ok: boolean; status: string }>(`/modules/ops/parent/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  parentMeetings: () => api<ParentMeeting[]>("/modules/ops/parent/meetings"),
  parentMeetingPatch: (id: number, status: "Confirmed" | "Declined" | "Cancelled") =>
    api<{ ok: boolean; status: string }>(`/modules/ops/parent/meetings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  accountPatch: (body: {
    full_name?: string;
    preferred_language?: string;
    phone?: string | null;
    country_code?: string | null;
  }) =>
    api<{ ok: boolean }>("/modules/ops/account", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  accountDelete: () =>
    api<{ ok: boolean }>("/modules/ops/account", {
      method: "DELETE",
    }),
  accountUploadAvatar: async (uri: string, name: string, mimeType?: string) => {
    const form = new FormData();
    form.append("file", { uri, name, type: mimeType || "image/jpeg" } as unknown as Blob);
    return api<{ ok: boolean; avatar_url: string; photo_url?: string }>("/modules/ops/account/avatar", {
      method: "POST",
      body: form,
    });
  },
  tutorUploadPhoto: async (uri: string, name: string, mimeType?: string) => {
    const form = new FormData();
    form.append("file", { uri, name, type: mimeType || "image/jpeg" } as unknown as Blob);
    return api<{ ok: boolean; url: string; photo_url?: string | null }>("/modules/ops/tutor/media?kind=photo", {
      method: "POST",
      body: form,
    });
  },
  tutorProfile: () => api<TutorProfile>("/modules/ops/tutor/profile"),
  tutorProfilePatch: (body: Record<string, unknown>) =>
    api<{ ok: boolean }>("/modules/ops/tutor/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  tutorProfit: () => api<TutorProfit>("/modules/ops/tutor/profit"),
  tutorOfferings: () => api<TutorOffering[]>("/modules/ops/tutor/offerings"),
  tutorStudents: () => api<TutorStudent[]>("/modules/ops/tutor/students"),
  tutorPayoutRequest: (body: { amount: number; note?: string }) =>
    api<{ ok: boolean; request: TutorPayoutRequest }>("/modules/ops/tutor/payout-request", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  tutorUploadDoc: async (uri: string, name: string, mimeType?: string, docKind = "cert") => {
    const form = new FormData();
    form.append("file", { uri, name, type: mimeType || "application/octet-stream" } as unknown as Blob);
    const qs = `?kind=doc&doc_kind=${encodeURIComponent(docKind)}&doc_name=${encodeURIComponent(name)}`;
    return api<{ ok: boolean; url: string }>(`/modules/ops/tutor/media${qs}`, {
      method: "POST",
      body: form,
    });
  },
  meetingsMine: () => api<ParentMeeting[]>("/modules/ops/meetings/mine"),
  meetingCreate: (body: {
    parent_email: string;
    child_name?: string | null;
    format: string;
    starts_at: string;
    timezone?: string;
    online_url?: string | null;
    note?: string | null;
  }) =>
    api<ParentMeeting>("/modules/ops/meetings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  liveSessions: () =>
    api<
      {
        id: number;
        title: string;
        status: string;
        room_name: string;
        host_name?: string | null;
        classroom_url?: string | null;
        delivery_mode?: string;
        tutor_profile_id?: number | null;
        scheduled_start?: string | null;
        started_at?: string | null;
      }[]
    >("/modules/classroom/sessions/live"),
  tutorLiveStart: (title: string) =>
    api<{
      id: number;
      token: string;
      url: string;
      classroom_url: string;
      room_name: string;
      title: string;
    }>("/modules/classroom/tutor/start", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  liveJoin: (sessionId: number, body?: { role?: string; use_free_demo?: boolean }) =>
    api<{
      token: string;
      url: string;
      classroom_url: string;
      access_via?: string;
      detail?: unknown;
    }>(`/modules/classroom/sessions/${sessionId}/join`, {
      method: "POST",
      body: JSON.stringify(body || { role: "student" }),
    }),
  liveAccess: (sessionId: number) =>
    api<{
      paid: boolean;
      demos_used: number;
      demos_max: number;
      demos_remaining: number;
      can_join: boolean;
    }>(`/modules/classroom/access/${sessionId}`),
};
