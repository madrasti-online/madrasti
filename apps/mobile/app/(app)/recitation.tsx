import { Redirect } from "expo-router";
import React from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { router } from "expo-router";

import { useAuth } from "../../src/auth/AuthContext";
import { MuhaffizInboxScreen, StudentRecitationScreen } from "../../src/screens/quran/RecitationScreens";
import { colors } from "../../src/theme/colors";

export default function RecitationRoute() {
  const { user, role } = useAuth();
  if (!user) return <Redirect href="/(auth)/login" />;
  const inbox = Boolean(user.tutor_profile) && role === "teacher";
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 64, gap: 12 }}>
      <Pressable onPress={() => router.back()}>
        <Text style={{ color: colors.brand, fontWeight: "700" }}>Back</Text>
      </Pressable>
      {inbox ? <MuhaffizInboxScreen /> : <StudentRecitationScreen />}
    </ScrollView>
  );
}
