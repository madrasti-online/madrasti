import Constants from "expo-constants";

/** Production API — never use the marketing host for API calls. */
const PRODUCTION = "https://api.madrasti.online/api/v1";

function normalizeApiUrl(raw: string): string {
  let url = raw.trim().replace(/\/+$/, "");
  // Guard against a wrong host that looks like the website.
  url = url.replace("://madrasti.online/", "://api.madrasti.online/");
  url = url.replace("://www.madrasti.online/", "://api.madrasti.online/");
  if (!/\/api\/v1$/i.test(url) && /madrasti\.online$/i.test(url)) {
    url = `${url}/api/v1`;
  }
  return url;
}

/** Hotspot / Wi‑Fi preview APKs bake a LAN IP that dies off that network. */
function isPrivateLanUrl(url: string): boolean {
  return /:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url);
}

function bakedDefault(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return normalizeApiUrl(fromEnv);
  const extra = Constants.expoConfig?.extra?.apiUrl as string | undefined;
  if (extra) return normalizeApiUrl(extra);
  return PRODUCTION;
}

/** Sync read used by API client. */
export function getApiBaseUrl(): string {
  const url = bakedDefault();
  // Outside Metro (__DEV__), never keep a private LAN API — uploads show as "Cannot reach API".
  if (typeof __DEV__ !== "undefined" && !__DEV__ && isPrivateLanUrl(url)) {
    return PRODUCTION;
  }
  return url;
}

/** Kept for app bootstrap; always resolves to the baked production (or env) URL. */
export async function loadApiBaseUrl(): Promise<string> {
  return getApiBaseUrl();
}
