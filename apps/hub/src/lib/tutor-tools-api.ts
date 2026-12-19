import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

/** Fetch helper for /modules/tutor_tools (tutor assessment links, inbox, roster, Arabic profile). */
export async function tt<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/tutor_tools${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (!res.ok) {
    const d = data.detail;
    const msg =
      typeof d === "string" ? d : (d as { message?: string } | undefined)?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

/** Fetch helper for /modules/family_tools (my schools, activities). */
export async function ft<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/family_tools${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (!res.ok) {
    const d = data.detail;
    const msg =
      typeof d === "string" ? d : (d as { message?: string } | undefined)?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

/**
 * Same as the ops messages endpoint used by the school/parent screens (works for tutors too).
 * With `requireConfirmation` the recipient gets a "Confirm" button and the sender sees when it is confirmed.
 */
export async function sendDirectMessage(
  body: {
    recipient_email: string;
    subject: string;
    body: string;
    related_child?: string | null;
  },
  opts: { requireConfirmation?: boolean } = {},
): Promise<{ id?: number; emailed?: boolean; pushed?: boolean }> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/ops/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ send_email: true, send_push: true, ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    detail?: unknown;
    id?: number;
    emailed?: boolean;
    pushed?: boolean;
  };
  if (!res.ok) {
    const d = data.detail;
    throw new Error(typeof d === "string" ? d : "Send failed");
  }
  if (opts.requireConfirmation && data.id) {
    await tt(`/messages/${data.id}/request-confirmation`, { method: "POST" }).catch(() => undefined);
  }
  return data;
}

/** Fetch helper for any /modules/<code> API (JSON in, JSON out, readable error messages). */
export async function mod<T = Record<string, unknown>>(code: string, path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/${code}${path}`, {
    ...init,
    headers: {
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  if (res.status === 204) return {} as T;
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (!res.ok) {
    const d = data.detail;
    const msg = Array.isArray(d)
      ? d.map((x) => (x as { msg?: string }).msg).filter(Boolean).join(", ") || `Request failed (${res.status})`
      : typeof d === "string"
        ? d
        : (d as { message?: string } | undefined)?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

/** Fetch helper for /modules/school_tools (school home, linking, fees, inbox, timetable, grades). */
export function st<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  return mod<T>("school_tools", path, init);
}

/** Fetch helper for /modules/ops (tutor endpoints that already exist). */
export async function ops<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/ops${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...((init.headers as Record<string, string> | undefined) ?? {}),
    },
  });
  if (res.status === 204) return {} as T;
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown };
  if (!res.ok) {
    const d = data.detail;
    const msg =
      typeof d === "string" ? d : (d as { message?: string } | undefined)?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}
