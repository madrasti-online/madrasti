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

/** Same as the ops messages endpoint used by the school/parent screens (works for tutors too). */
export async function sendDirectMessage(body: {
  recipient_email: string;
  subject: string;
  body: string;
  related_child?: string | null;
}): Promise<{ emailed?: boolean; pushed?: boolean }> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/ops/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ send_email: true, send_push: true, ...body }),
  });
  const data = (await res.json().catch(() => ({}))) as { detail?: unknown; emailed?: boolean; pushed?: boolean };
  if (!res.ok) {
    const d = data.detail;
    throw new Error(typeof d === "string" ? d : "Send failed");
  }
  return data;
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
