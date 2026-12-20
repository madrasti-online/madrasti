import { Redirect, router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { api, userMessageFromError } from "../../src/api/client";
import type { TokenResponse } from "../../src/api/auth";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

type Lookup = {
  email: string;
  student_name?: string | null;
  school?: { name?: string } | null;
  account_exists?: boolean;
};

/** Deep link: /(auth)/invite-student?code=XXXX or ?token=... */
export default function InviteStudentScreen() {
  const { t } = useI18n();
  const { applySession, user } = useAuth();
  const params = useLocalSearchParams<{ code?: string; token?: string }>();
  const code = typeof params.code === "string" ? params.code : undefined;
  const token = typeof params.token === "string" ? params.token : undefined;

  const [info, setInfo] = useState<Lookup | null>(null);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!code && !token) {
      setErr("Missing invite code");
      return;
    }
    const q = new URLSearchParams();
    if (code) q.set("code", code);
    if (token) q.set("token", token);
    void api<Lookup>(`/modules/academic/student-invites/lookup?${q}`, { auth: false })
      .then((data) => {
        setInfo(data);
        if (data.student_name) setFullName(String(data.student_name));
      })
      .catch((e) => setErr(userMessageFromError(e, t("common.error")) || "Invalid invite"));
  }, [code, token, t]);

  if (user) return <Redirect href="/(app)" />;

  const onAccept = async () => {
    setErr("");
    if (!fullName.trim()) {
      setErr("Enter your full name");
      return;
    }
    if (!info?.account_exists && password.trim().length < 8) {
      setErr("Password must be at least 8 characters");
      return;
    }
    setLoading(true);
    try {
      const body: Record<string, string> = { full_name: fullName.trim() };
      if (code) body.code = code;
      if (token) body.token = token;
      if (!info?.account_exists) body.password = password;
      const tokens = await api<TokenResponse>("/modules/academic/student-invites/accept", {
        method: "POST",
        auth: false,
        body: JSON.stringify(body),
      });
      await applySession(tokens);
      router.replace("/(app)");
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || "Accept failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BrandCornerBar safeTop />
      <View style={[styles.wrap, { paddingTop: 12 }]}>
      <Title>Student login invite</Title>
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!info && !err ? <Text style={styles.sub}>Loading invite…</Text> : null}
      {info ? (
        <>
          <Text style={styles.sub}>
            Join {info.school?.name || "your school"} as a student ({info.email}).
          </Text>
          <Field label={t("auth.full_name")} value={fullName} onChangeText={setFullName} />
          {!info.account_exists ? (
            <Field label={t("auth.password")} secureTextEntry value={password} onChangeText={setPassword} />
          ) : (
            <Text style={styles.sub}>This email already has an account. Accepting links it to this student.</Text>
          )}
          <Button
            label={info.account_exists ? "Link student login" : "Create student login"}
            onPress={() => void onAccept()}
            loading={loading}
          />
        </>
      ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 24, paddingTop: 72, backgroundColor: colors.bg, gap: 12 },
  sub: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  err: { color: colors.rose, fontSize: 14 },
});
