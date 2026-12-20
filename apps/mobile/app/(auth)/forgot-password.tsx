import { Link } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { forgotPassword } from "../../src/api/auth";
import { userMessageFromError } from "../../src/api/client";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

export default function ForgotPasswordScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setErr("");
    setMsg("");
    setLoading(true);
    try {
      await forgotPassword(email);
      setMsg(t("auth.forgot_hint"));
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BrandCornerBar safeTop />
      <View style={[styles.wrap, { paddingTop: 12 }]}>
      <Title>{t("auth.forgot_title")}</Title>
      <Text style={styles.sub}>{t("auth.forgot_hint")}</Text>
      <Field label={t("auth.email")} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {msg ? <Text style={styles.ok}>{msg}</Text> : null}
      <Button label={t("auth.send_reset")} onPress={onSubmit} loading={loading} />
      <Link href="/(auth)/login" style={styles.link}>
        {t("auth.login")}
      </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bg, padding: 24, paddingTop: 72 },
  sub: { color: colors.muted, marginBottom: 20, marginTop: 6 },
  err: { color: colors.rose, marginBottom: 6 },
  ok: { color: colors.good, marginBottom: 6 },
  link: { marginTop: 18, textAlign: "center", color: colors.brand, fontWeight: "700" },
});
