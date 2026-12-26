import { ApiError, api, getApiAuthToken } from "./client";
import { getApiBaseUrl } from "./config";

export type ParentBooking = {
  id: number;
  student_name: string;
  parent_email: string;
  offering: string;
  requested_slot?: string | null;
  status: string;
  note?: string | null;
  created_at?: string | null;
  price_gbp?: number | null;
  pay_url?: string | null;
  payment?: {
    status?: string;
    amount_gbp?: number;
    payment_reference?: string;
    pay_url?: string;
  } | null;
};

export type ParentMeeting = {
  id: number;
  parent_email: string;
  child_name?: string | null;
  format: string;
  starts_at?: string | null;
  ends_at?: string | null;
  timezone?: string;
  teacher_name?: string | null;
  online_url?: string | null;
  note?: string | null;
  status: string;
  can_join?: boolean;
};

export type TutorBankDetails = {
  account_name?: string | null;
  bank_name?: string | null;
  sort_code?: string | null;
  account_number?: string | null;
  iban?: string | null;
};

export type TutorPaymentDetails = Required<TutorBankDetails> & { paypal_email: string | null };
export type SavedTutorPaymentDetails = TutorPaymentDetails & { bank_from_registration: boolean };
export type TutorPaymentPatch = Partial<TutorPaymentDetails> & { confirm_registration_bank?: boolean };

export type TutorDoc = { url: string; name?: string; kind?: string };
export type AccountDocument = { kind: string; name: string; status: "uploaded" | "unavailable" };
export type DocumentRole = "parent" | "student" | "teacher";

// Pin the current user before materializing picker files; a later account switch
// must never cause a pending upload to use someone else's bearer.
async function uploadHeaders() {
  const token = await getApiAuthToken();
  if (!token) throw new ApiError(401, "Please sign in again.");
  return { Authorization: `Bearer ${token}` };
}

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
  payout_requests?: TutorPayoutRequest[];
  available_balance: number;
  net_total: number;
  pending_payout_total: number;
  paid_out_total: number;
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
  currency?: string;
  price_gbp?: number | null;
  capacity?: number | null;
  schedule?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  days_of_week?: string | null;
  status: string;
  students?: number;
  confirmed?: number;
  pending?: number;
};

export type LiveSessionRow = {
  id: number;
  title: string;
  status: string;
  room_name: string;
  host_name?: string | null;
  classroom_url?: string | null;
  delivery_mode?: string;
  tutor_profile_id?: number | null;
  offering_id?: number | null;
  class_id?: number | null;
  scheduled_start?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  join_count?: number;
};

export type TutorStudent = {
  confirmed?: number;
  bookings?: { id: number; offering: string; status: string }[];
  student_name: string;
  parent_email: string;
  offering: string;
  status: string;
};

export const opsApi = {
  parentBookings: () => api<ParentBooking[]>("/modules/ops/parent/bookings"),
  parentCreateBooking: (body: { offering_id: number; family_child_id: number; requested_slot?: string; note?: string }) =>
    api<{ id: number; status: string }>("/modules/ops/parent/bookings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  parentBookingPatch: (id: number, status: "Declined" | "Cancelled") =>
    api<{ ok: boolean; status: string }>(`/modules/ops/parent/bookings/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  parentMeetings: () => api<ParentMeeting[]>("/modules/ops/parent/meetings"),
  meetingJoin: (id: number) =>
    api<{ classroom_url: string }>(`/modules/ops/meetings/${id}/join`, {
      method: "POST",
    }),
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
    sync_tutor_country?: boolean;
  }) =>
    api<{ ok: boolean }>("/modules/ops/account", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  accountDelete: () =>
    api<{ ok: boolean }>("/modules/ops/account", {
      method: "DELETE",
    }),
  accountDocuments: (role: DocumentRole) =>
    api<AccountDocument[]>(`/modules/ops/account/documents/${role}`),
  accountUploadDocument: async (role: DocumentRole, kind: string, uri: string, name: string, mime?: string) => {
    const headers = await uploadHeaders();
    const { prepareUploadFile, appendUploadFile } = await import("./upload");
    const file = await prepareUploadFile(uri, name, mime || "application/octet-stream");
    const form = new FormData();
    appendUploadFile(form, "file", { ...file, name });
    return api<AccountDocument>(`/modules/ops/account/documents/${role}/${encodeURIComponent(kind)}`, {
      method: "POST", auth: false, headers, body: form,
    });
  },
  accountUploadAvatar: async (uri: string, name: string, mimeType?: string) => {
    const headers = await uploadHeaders();
    const { prepareUploadFile, uploadMultipartNative } = await import("./upload");
    const file = await prepareUploadFile(uri, name, mimeType || "image/jpeg");
    const url = `${getApiBaseUrl()}/modules/ops/account/avatar`;
    let result: { status: number; body: string };
    try {
      result = await uploadMultipartNative(url, file, headers);
    } catch {
      throw new ApiError(0, "Photo upload did not complete. Check your connection or select the image again.");
    }
    let data: { ok?: boolean; avatar_url?: string; photo_url?: string; detail?: string } = {};
    try {
      data = result.body ? JSON.parse(result.body) : {};
    } catch {
      data = { detail: result.body || "Request failed" };
    }
    if (result.status < 200 || result.status >= 300) {
      throw new ApiError(result.status, data.detail || "Could not upload the photo.");
    }
    return {
      ok: true as const,
      avatar_url: String(data.avatar_url || ""),
      photo_url: data.photo_url,
    };
  },
  tutorUploadPhoto: async (uri: string, name: string, mimeType?: string) => {
    const headers = await uploadHeaders();
    const { prepareUploadFile, uploadMultipartNative } = await import("./upload");
    const file = await prepareUploadFile(uri, name, mimeType || "image/jpeg");
    const url = `${getApiBaseUrl()}/modules/ops/tutor/media?kind=photo`;
    let result: { status: number; body: string };
    try {
      result = await uploadMultipartNative(url, file, headers);
    } catch {
      throw new ApiError(0, "Could not read this photo after crop. Try another image.");
    }
    let data: { ok?: boolean; url?: string; photo_url?: string | null; detail?: string } = {};
    try {
      data = result.body ? JSON.parse(result.body) : {};
    } catch {
      data = { detail: result.body || "Request failed" };
    }
    if (result.status < 200 || result.status >= 300) {
      throw new ApiError(result.status, data.detail || "Could not upload the photo.");
    }
    return {
      ok: true as const,
      url: String(data.url || data.photo_url || ""),
      photo_url: data.photo_url ?? null,
    };
  },
  tutorProfile: () => api<TutorProfile>("/modules/ops/tutor/profile"),
  tutorPaymentDetails: () => api<SavedTutorPaymentDetails>("/modules/ops/tutor/payment-details"),
  patchTutorPaymentDetails: (changes: TutorPaymentPatch) =>
    api<SavedTutorPaymentDetails>("/modules/ops/tutor/payment-details", {
      method: "PATCH", body: JSON.stringify(changes),
    }),
  tutorProfilePatch: (body: Record<string, unknown>) =>
    api<{ ok: boolean }>("/modules/ops/tutor/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  tutorProfit: (fullHistory = false) => api<TutorProfit>(`/modules/ops/tutor/profit${fullHistory ? "?history_limit=50" : ""}`),
  tutorOfferings: () => api<TutorOffering[]>("/modules/ops/tutor/offerings"),
  tutorOfferingCreate: (body: {
    title: string;
    level?: string | null;
    mode?: string;
    price_gbp?: number | null;
    capacity?: number | null;
    schedule?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    days_of_week?: string | null;
    status?: string;
  }) =>
    api<TutorOffering>("/modules/ops/tutor/offerings", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  tutorOfferingPatch: (id: number, body: Record<string, unknown>) =>
    api<TutorOffering>(`/modules/ops/tutor/offerings/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  tutorOfferingCancel: (id: number, reason: string) =>
    api<{ ok: boolean }>(`/modules/ops/tutor/offerings/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  tutorStudents: () => api<TutorStudent[]>("/modules/ops/tutor/students"),
  tutorPayoutRequest: (body: { amount: number; note?: string }) =>
    api<{ ok: boolean; request: TutorPayoutRequest }>("/modules/ops/tutor/payout-request", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  tutorUploadDoc: async (uri: string, name: string, mimeType?: string, docKind = "cert") => {
    const headers = await uploadHeaders();
    const { prepareUploadFile, appendUploadFile } = await import("./upload");
    const file = await prepareUploadFile(uri, name, mimeType || "application/octet-stream");
    const form = new FormData();
    appendUploadFile(form, "file", file);
    const qs = `?kind=doc&doc_kind=${encodeURIComponent(docKind)}&doc_name=${encodeURIComponent(name)}`;
    return api<{ ok: boolean; url: string }>(`/modules/ops/tutor/media${qs}`, {
      method: "POST",
      auth: false, headers,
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
  liveSessions: () => api<LiveSessionRow[]>("/modules/classroom/sessions/live"),
  tutorCalendar: (weeks = 2) =>
    api<{
      live: LiveSessionRow[];
      scheduled: LiveSessionRow[];
      sessions: LiveSessionRow[];
      offerings: {
        id: number;
        class_id: number;
        title: string;
        days_of_week?: string | null;
        start_time?: string | null;
        end_time?: string | null;
        status: string;
      }[];
    }>(`/modules/classroom/tutor/calendar?weeks=${weeks}`),
  tutorLiveStart: (title: string, offeringId?: number) =>
    api<{
      id: number;
      token: string;
      url: string;
      classroom_url: string;
      room_name: string;
      title: string;
    }>("/modules/classroom/tutor/start", {
      method: "POST",
      body: JSON.stringify({ title, offering_id: offeringId ?? null }),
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
  liveSessionEnd: (sessionId: number, reason?: string) =>
    api<{ ok?: boolean }>(`/modules/classroom/sessions/${sessionId}/end`, {
      method: "POST",
      body: JSON.stringify({ reason: reason || null, emergency: false }),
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
