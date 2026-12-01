import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "madrasti_onboarding_done";

let cached: boolean | null = null;

/** Returns whether the user has finished (or skipped) onboarding. */
export async function loadOnboardingDone(): Promise<boolean> {
  if (cached !== null) return cached;
  const value = await AsyncStorage.getItem(KEY);
  cached = value === "1";
  return cached;
}

export function getOnboardingDoneCached(): boolean | null {
  return cached;
}

export async function completeOnboarding(): Promise<void> {
  cached = true;
  await AsyncStorage.setItem(KEY, "1");
}
