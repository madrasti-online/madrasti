// Isolated native test entry; not reachable from expo-router or a release APK.
import { registerRootComponent } from "expo";
import React from "react";
import { Button, Text } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { getApiBaseUrl } from "../../src/api/config";
import { AuthProvider, useAuth } from "../../src/auth/AuthContext";
import { AppHeader } from "../../src/components/AppHeader";
import { I18nProvider } from "../../src/i18n";

function Fixture() {
  const { login, ready, role, setRole, teacherKind, user } = useAuth();
  if (!ready) return null;
  return <SafeAreaView edges={user ? [] : ["top"]}>
    {user && <AppHeader key={`${user.id}:${role}:${teacherKind}`} teacherKind={teacherKind} onOpenNotifications={() => {}} />}
    {["parent", "student", "school", "private", "no-photo"].map(name =>
      <Button key={name} title={`Use ${name}`} accessibilityLabel={`Use ${name}`}
        onPress={() => login(`${name}@example.org`, "fixture-only")} />)}
    <Button title="Switch membership" accessibilityLabel="Switch membership"
      onPress={() => setRole(role === "parent" ? "student" : "parent")} />
    <Text>{`Test account: ${user?.id ?? "none"}`}</Text>
  </SafeAreaView>;
}

function App() {
  if (getApiBaseUrl() !== "http://127.0.0.1:8196/api/v1") throw Error("Test-only loopback API required");
  return <SafeAreaProvider><I18nProvider><AuthProvider><Fixture /></AuthProvider></I18nProvider></SafeAreaProvider>;
}
registerRootComponent(App);
