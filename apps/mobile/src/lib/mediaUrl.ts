import { getApiBaseUrl } from "../api/config";

/** Turn relative /uploads/... paths into absolute API host URLs for <Image>. */
export function mediaUrl(url: string | null | undefined, cacheBust?: string | number): string | null {
  if (!url || !String(url).trim()) return null;
  let out = String(url).trim();
  if (out.startsWith("/")) {
    const base = getApiBaseUrl().replace(/\/api\/v1\/?$/i, "");
    out = `${base}${out}`;
  }
  if (cacheBust != null && cacheBust !== "") {
    out = `${out}${out.includes("?") ? "&" : "?"}t=${encodeURIComponent(String(cacheBust))}`;
  }
  return out;
}
