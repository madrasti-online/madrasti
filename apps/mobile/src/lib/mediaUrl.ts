import { getApiBaseUrl } from "../api/config";
import { resolveMediaUrl } from "../../../../packages/shared/src/mediaUrl";

/** Turn relative /uploads/... paths into absolute API host URLs for <Image>. */
export function mediaUrl(url: string | null | undefined, cacheBust?: string | number): string | null {
  let out = resolveMediaUrl(url, getApiBaseUrl());
  if (!out) return null;
  if (cacheBust != null && cacheBust !== "") {
    out = `${out}${out.includes("?") ? "&" : "?"}t=${encodeURIComponent(String(cacheBust))}`;
  }
  return out;
}
