import { Redirect } from "expo-router";

import { useAuth } from "../src/auth/AuthContext";
import { getOnboardingDoneCached } from "../src/onboarding/storage";

export default function Index() {
  const { user, ready } = useAuth();
  const onboardingDone = getOnboardingDoneCached();

  if (!ready || onboardingDone === null) return null;
  if (user) return <Redirect href="/(app)" />;
  return <Redirect href="/(guest)" />;
}
