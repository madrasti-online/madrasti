import { Link, Redirect, router, type Href } from "expo-router";
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { SocialAuthButtons } from "../../src/components/SocialAuthButtons";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

const CONNECT_SCHOOL = "/(auth)/connect-school" as Href;

export default function RegisterScreen() {
  const { register, user } = useAuth();
  const { t } = useI18n();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [goConnect, setGoConnect] = useState(false);
  const afterRegister = useRef(false);

  if (goConnect || afterRegister.current) return <Redirect href={CONNECT_SCHOOL} />;
  if (user) return <Redirect href="/(app)" />;

  const onSubmit = async () => {
    setErr("");
    if (!terms) {
      setErr(t("auth.terms"));
      return;
    }
    setLoading(true);
    try {
      await register(fullName, email, password);
      afterRegister.current = true;
      setGoConnect(true);
      router.replace(CONNECT_SCHOOL);
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Title>{t("auth.register")}</Title>
        <Text style={styles.sub}>{t("app.tagline")}</Text>
        <Field label={t("auth.full_name")} value={fullName} onChangeText={setFullName} />
        <Field label={t("auth.email")} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
        <Field label={t("auth.password")} secureTextEntry value={password} onChangeText={setPassword} />
        <Pressable onPress={() => setTerms((v) => !v)} style={styles.termsRow}>
          <View style={[styles.check, terms && styles.checkOn]}>{terms ? <Text style={styles.checkMark}>✓</Text> : null}</View>
          <Text style={styles.termsText}>{t("auth.terms")}</Text>
        </Pressable>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        <Button label={t("auth.register")} onPress={onSubmit} loading={loading} />
        <SocialAuthButtons mode="register" />
        <Text style={styles.footer}>
          {t("auth.have_account")}{" "}
          <Link href="/(auth)/login" style={styles.link}>
            {t("auth.login")}
          </Link>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 24, paddingTop: 72 },
  sub: { color: colors.muted, marginBottom: 20, marginTop: 6 },
  termsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 8 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: colors.brandDeep, borderColor: colors.brandDeep },
  checkMark: { color: colors.onBrand, fontWeight: "800", fontSize: 12 },
  termsText: { flex: 1, fontSize: 13, color: colors.ink },
  err: { color: colors.rose, marginBottom: 6 },
  footer: { marginTop: 18, textAlign: "center", color: colors.muted },
  link: { color: colors.brand, fontWeight: "700" },
});
