import { getApiBaseUrl } from "./config";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, detail: unknown, fallback = "Request failed") {
    super(errorText(detail) || fallback);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function errorText(detail: unknown): string {
  if (typeof detail === "string") return detail.trim();
  if (Array.isArray(detail)) return detail.map(errorText).filter(Boolean).join("; ");
  if (detail && typeof detail === "object") {
    for (const key of ["message", "msg", "reason"]) {
      const value = (detail as Record<string, unknown>)[key];
      if (typeof value === "string") return value;
    }
  }
  return "";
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
  const detail = (e.message || "").trim();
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
    if (formUpload) {
      throw new ApiError(
        0,
        aborted ? "Upload timed out. Check your connection and try again." :
          "Upload did not complete. Check your connection or select the file again.",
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
    const detail =
      typeof data === "object" && data && "detail" in data
        ? (data as { detail: unknown }).detail
        : res.statusText || "Request failed";
    throw new ApiError(res.status, detail, res.statusText || "Request failed");
  }
  return data as T;
}
