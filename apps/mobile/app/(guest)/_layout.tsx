import { Stack } from "expo-router";

import { lightTokens } from "../../src/theme/designTokens";

export default function GuestLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: lightTokens.bg } }} />
  );
}
