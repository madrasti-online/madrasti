import { getApiBaseUrl } from "./config";

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

/** Backend guard / role-mismatch strings — never show these as red UI copy. */
const HIDDEN_ERROR_RE =
  /school teacher accounts cannot|private tutor tools|different email for private|already a school teacher|tutor profile not found|school staff only/i;

/**
 * Map thrown API/network errors to short UI text.
 * Returns "" when the failure should stay silent (wrong-role / guard noise).
 */
export function userMessageFromError(e: unknown, fallback: string): string {
  if (!(e instanceof Error)) return fallback;
  const detail = (e instanceof ApiError ? e.detail : e.message || "").trim();
  if (!detail) return fallback;
  if (HIDDEN_ERROR_RE.test(detail)) return "";
  // Prefer real API detail for play/open failures (homework lessons often 403 with a useful reason)
  if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
    if (detail && detail !== fallback && detail.length <= 180) return detail;
    return fallback;
  }
  if (detail.length > 180) return fallback;
  return detail;
}

type TokenGetter = () => string | null | Promise<string | null>;

let getAccessToken: TokenGetter = () => null;

export function setTokenGetter(fn: TokenGetter) {
  getAccessToken = fn;
}

/** Current bearer token (for authenticated media downloads). */
export async function getApiAuthToken(): Promise<string | null> {
  return getAccessToken();
}

/** RN/Hermes can make `body instanceof FormData` unreliable across realms. */
function isFormDataBody(body: unknown): boolean {
  if (body == null || typeof body !== "object") return false;
  if (typeof FormData !== "undefined" && body instanceof FormData) return true;
  if (Object.prototype.toString.call(body) === "[object FormData]") return true;
  // React Native FormData often exposes `_parts` instead of matching instanceof
  const parts = (body as { _parts?: unknown })._parts;
  return Array.isArray(parts);
}

function looksLikeUploadPath(path: string): boolean {
  return /avatar|media|upload|recording|homework\/\d+\/file|attachments?/i.test(path);
}

export async function api<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const h = new Headers(headers);
  const multipart = isFormDataBody(rest.body);
  const method = String(rest.method || "GET").toUpperCase();
  // Path hint covers RN cases where FormData detection fails but this is still an upload POST.
  const formUpload = multipart || (method === "POST" && looksLikeUploadPath(path) && rest.body != null);
  // Only force JSON for string bodies. Never set Content-Type on FormData —
  // Android fetch needs the runtime multipart boundary or the request dies
  // client-side as "Network request failed" (never reaches the API).
  if (!h.has("Content-Type") && typeof rest.body === "string") {
    h.set("Content-Type", "application/json");
  }
  if (multipart) {
    h.delete("Content-Type");
  }
  if (auth) {
    const token = await getAccessToken();
    if (token) h.set("Authorization", `Bearer ${token}`);
  }
  let res: Response;
  const controller = new AbortController();
  const timeoutMs = formUpload ? 120_000 : 20_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    res = await fetch(url, { ...rest, headers: h, signal: rest.signal ?? controller.signal });
  } catch (e) {
    const aborted = e instanceof Error && e.name === "AbortError";
    // Bad / unreadable image FormData usually fails client-side as "Network request failed"
    // — that is NOT an unreachable API. Never say "check your connection" for uploads.
    if (formUpload) {
      const raw = e instanceof Error ? e.message : "";
      throw new ApiError(
        0,
        aborted
          ? "Upload timed out. Try a smaller photo."
          : /network request failed/i.test(raw)
            ? "Could not read this photo after crop. Try another image."
            : "Could not upload this file. Try another photo or document.",
      );
    }
    throw new ApiError(
      0,
      aborted
        ? `Request timed out talking to ${getApiBaseUrl()}. Check your connection and try again.`
        : `Cannot reach API at ${getApiBaseUrl()}. Check your connection and try again.`,
    );
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }
  if (!res.ok) {
    let detail =
      typeof data === "object" && data && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : res.statusText || "Request failed";
    // Map common server upload rejections to clear size/format copy (not "connection")
    if (formUpload) {
      if (/413|too large|entity too large|max.*(size|mb)|file size/i.test(detail) || res.status === 413) {
        detail = "File is too large (max 25MB).";
      } else if (/415|unsupported|invalid.*(image|file|type|format)|not allowed|could not read/i.test(detail) || res.status === 415) {
        detail = "This file type is not supported. Use a photo, PDF, or Word document.";
      } else if (/^request failed$/i.test(detail) || !detail.trim()) {
        detail = "Could not upload this file. Try another photo or document.";
      }
    }
    throw new ApiError(res.status, detail);
  }
  return data as T;
}
