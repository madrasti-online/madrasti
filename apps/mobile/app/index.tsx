import { Redirect, type Href } from "expo-router";

import { useAuth } from "../src/auth/AuthContext";
import { getOnboardingDoneCached } from "../src/onboarding/storage";

const ONBOARDING_HREF = "/(auth)/onboarding" as Href;

export default function Index() {
  const { user, ready } = useAuth();
  const onboardingDone = getOnboardingDoneCached();

  if (!ready || onboardingDone === null) return null;
  if (user) return <Redirect href="/(app)" />;
  if (!onboardingDone) return <Redirect href={ONBOARDING_HREF} />;
  return <Redirect href="/(auth)/login" />;
}
