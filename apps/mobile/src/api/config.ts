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

function bakedDefault(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return normalizeApiUrl(fromEnv);
  const extra = Constants.expoConfig?.extra?.apiUrl as string | undefined;
  if (extra) return normalizeApiUrl(extra);
  return PRODUCTION;
}

/** Sync read used by API client. */
export function getApiBaseUrl(): string {
  return bakedDefault();
}

/** Kept for app bootstrap; always resolves to the baked production (or env) URL. */
export async function loadApiBaseUrl(): Promise<string> {
  return getApiBaseUrl();
}
