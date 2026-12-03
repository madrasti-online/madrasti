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
  if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return fallback;
  if (detail.length > 140) return fallback;
  return detail;
}

type TokenGetter = () => string | null | Promise<string | null>;

let getAccessToken: TokenGetter = () => null;

export function setTokenGetter(fn: TokenGetter) {
  getAccessToken = fn;
}

export async function api<T>(
  path: string,
  options: RequestInit & { auth?: boolean } = {},
): Promise<T> {
  const { auth = true, headers, ...rest } = options;
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const h = new Headers(headers);
  // Let the runtime set multipart boundary for FormData uploads
  if (!h.has("Content-Type") && rest.body && !(rest.body instanceof FormData)) {
    h.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = await getAccessToken();
    if (token) h.set("Authorization", `Bearer ${token}`);
  }
  let res: Response;
  const controller = new AbortController();
  const timeoutMs = rest.body instanceof FormData ? 60_000 : 12_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    res = await fetch(url, { ...rest, headers: h, signal: rest.signal ?? controller.signal });
  } catch {
    throw new ApiError(
      0,
      `Cannot reach API at ${getApiBaseUrl()}. Check your connection and try again.`,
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
        ? String((data as { detail: unknown }).detail)
        : res.statusText || "Request failed";
    throw new ApiError(res.status, detail);
  }
  return data as T;
}
