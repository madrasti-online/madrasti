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

type BootListener = () => void;
const bootListeners = new Set<BootListener>();

/** First launch shows onboarding, then the splash. The root layout listens for this. */
export function subscribeBootAfterOnboarding(listener: BootListener): () => void {
  bootListeners.add(listener);
  return () => {
    bootListeners.delete(listener);
  };
}

export function requestBootAfterOnboarding(): void {
  bootListeners.forEach((listener) => listener());
}
