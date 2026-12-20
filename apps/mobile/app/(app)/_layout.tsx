import { Redirect, Slot } from "expo-router";

import { useAuth } from "../../src/auth/AuthContext";
import { FocusModeProvider } from "../../src/screens/self/learning/focusMode";

export default function AppGroupLayout() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Redirect href="/(auth)/login" />;
  return (
    <FocusModeProvider>
      <Slot />
    </FocusModeProvider>
  );
}
