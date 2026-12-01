import Constants from "expo-constants";

/** Production API — no in-app custom server override in release builds. */
const PRODUCTION = "https://api.madrasti.online/api/v1";

function bakedDefault(): string {
  // Dev only: Metro / EAS env can point at a local API without shipping a UI override.
  if (__DEV__) {
    const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
    if (fromEnv) return fromEnv.replace(/\/+$/, "");
  }
  const extra = Constants.expoConfig?.extra?.apiUrl as string | undefined;
  if (extra) return extra.replace(/\/+$/, "");
  return PRODUCTION;
}

/** Sync read used by API client. */
export function getApiBaseUrl(): string {
  return bakedDefault();
}

/** Kept for app bootstrap; always resolves to the baked production (or __DEV__ env) URL. */
export async function loadApiBaseUrl(): Promise<string> {
  return getApiBaseUrl();
}
