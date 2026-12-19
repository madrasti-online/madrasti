import { Redirect, router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, Text } from "react-native";

import { useAuth } from "../../src/auth/AuthContext";
import { TutorPacksScreen } from "../../src/screens/quran/RecitationScreens";
import { colors } from "../../src/theme/colors";

export default function PacksRoute() {
  const { user, role, childMode } = useAuth();
  if (!user) return <Redirect href="/(auth)/login" />;
  if (childMode || user.account_kind === "child" || role === "student") return <Redirect href="/(app)" />;
  const canPublish = Boolean(user.tutor_profile) && role === "teacher";
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 64, gap: 12 }}>
      <Pressable onPress={() => router.back()}>
        <Text style={{ color: colors.brand, fontWeight: "700" }}>Back</Text>
      </Pressable>
      <TutorPacksScreen canBuy={role === "parent"} canPublish={canPublish} />
    </ScrollView>
  );
}
