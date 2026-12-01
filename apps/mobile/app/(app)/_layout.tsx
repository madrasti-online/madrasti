import { Redirect, Slot } from "expo-router";

import { useAuth } from "../../src/auth/AuthContext";

export default function AppGroupLayout() {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) return <Redirect href="/(auth)/login" />;
  return <Slot />;
}
