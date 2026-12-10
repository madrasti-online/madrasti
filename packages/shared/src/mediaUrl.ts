/** Resolve stored upload paths against the API, never the current web route.
 * Keep external URLs byte-for-byte (re-encoding a signed CDN query can invalidate it). */
export function resolveMediaUrl(value: string | null | undefined, apiBase: string): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (raw.startsWith("//")) return resolveMediaUrl(`https:${raw}`, apiBase);
  try {
    const base = new URL(apiBase);
    if (/^https?:\/\//i.test(raw)) {
      const url = new URL(raw);
      if (url.pathname.startsWith("/uploads/") && (
        (base.hostname === "api.madrasti.online" &&
          ["madrasti.online", "www.madrasti.online", "localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) ||
        (url.host === base.host && url.protocol === "http:" && base.protocol === "https:")
      )) return base.origin + url.pathname + url.search + url.hash;
      return raw;
    }
    if (raw.startsWith("/") || raw.startsWith("uploads/")) return new URL("/" + raw.replace(/^\/+/, ""), base).href;
  } catch { /* No absolute API origin in a same-origin dev build. */ }
  return raw;
}
