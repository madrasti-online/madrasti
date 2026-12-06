import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";

const KEY = "madrasti_tutor_assessment_link";

/** Read ?tl=CODE from the URL, remember it (survives sign-in detours) and return the active code. */
export function captureTutorLink(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get("tl");
    if (fromUrl && /^[A-Za-z0-9-]{4,24}$/.test(fromUrl)) {
      window.localStorage.setItem(KEY, fromUrl.toUpperCase());
    }
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearTutorLink(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export type TutorLinkInfo = {
  valid: boolean;
  code?: string;
  tutor_name?: string | null;
  tutor_name_ar?: string | null;
  student_name?: string | null;
};

export async function fetchTutorLinkInfo(code: string): Promise<TutorLinkInfo> {
  const res = await fetch(`${API_BASE}/modules/tutor_tools/assessment-links/public/${encodeURIComponent(code)}`);
  if (!res.ok) return { valid: false };
  return (await res.json()) as TutorLinkInfo;
}

export async function attachTutorLink(code: string, sessionToken: string): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/tutor_tools/assessment-links/attach`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ code, session_token: sessionToken }),
  });
  if (!res.ok) throw new Error(`attach failed (${res.status})`);
}
