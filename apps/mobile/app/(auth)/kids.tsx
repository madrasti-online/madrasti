import { Link, Redirect, router } from "expo-router";
import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import { kidsLogin, kidsLoginStatus } from "../../src/api/auth";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { Button, Field } from "../../src/components/ui";
import { LinearGradient } from "../../src/components/LinearGradient";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

export default function KidsLoginScreen() {
  const { user, applySession } = useAuth();
  const { t, isRtl } = useI18n();
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState<{ requestId: number; pollToken: string; childName: string } | null>(null);
  const [status, setStatus] = useState("pending");

  useEffect(() => {
    if (!waiting) return;
    let stop = false;
    const tick = async () => {
      try {
        const row = await kidsLoginStatus(waiting.requestId, waiting.pollToken);
        if (stop) return;
        setStatus(row.status);
        if (row.status === "approved" && row.access_token && row.refresh_token) {
          await applySession({ access_token: row.access_token, refresh_token: row.refresh_token });
          router.replace("/(app)");
        }
      } catch (e) {
        if (!stop) setErr(userMessageFromError(e, t("common.error")));
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [waiting, applySession, t]);

  if (user) return <Redirect href="/(app)" />;

  const onSubmit = async () => {
    setErr("");
    setLoading(true);
    try {
      const row = await kidsLogin(email.trim(), pin, Platform.OS === "web" ? "Browser" : "Phone");
      setWaiting({ requestId: row.request_id, pollToken: row.poll_token, childName: row.child_name });
      setStatus(row.status);
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={[colors.brandDeep, colors.brand]} style={styles.hero}>
          <BrandCornerBar tone="dark" safeTop />
          <Text style={styles.h1}>{t("kids.title")}</Text>
          <Text style={styles.sub}>{t("kids.sub")}</Text>
        </LinearGradient>
        <View style={styles.form}>
          {waiting ? (
            <>
              <Text style={[styles.wait, isRtl && styles.rtl]}>{waiting.childName}</Text>
              <Text style={[styles.note, isRtl && styles.rtl]}>
                {status === "denied" ? t("kids.denied") : status === "expired" ? t("kids.expired") : t("kids.waiting")}
              </Text>
              {status !== "pending" ? (
                <Button
                  label={t("kids.try_again")}
                  variant="secondary"
                  onPress={() => {
                    setWaiting(null);
                    setStatus("pending");
                    setPin("");
                  }}
                />
              ) : null}
            </>
          ) : (
            <>
              <Field label={t("kids.parent_email")} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <Field
                label={t("parent.kid_pin")}
                value={pin}
                onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                secureTextEntry
                keyboardType="number-pad"
              />
              {err ? <Text style={styles.err}>{err}</Text> : null}
              <Button label={t("kids.ask")} onPress={() => void onSubmit()} loading={loading} disabled={pin.length !== 4 || !email.trim()} />
            </>
          )}
          {err && waiting ? <Text style={styles.err}>{err}</Text> : null}
          <Link href="/(auth)/login" style={styles.link}>
            {t("auth.login")}
          </Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  hero: {
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    paddingHorizontal: 0,
    paddingTop: 8,
    paddingBottom: 36,
    alignItems: "stretch",
  },
  h1: {
    marginTop: 18,
    paddingHorizontal: 24,
    fontSize: 30,
    color: colors.onBrand,
    textAlign: "center",
    fontWeight: "700",
  },
  sub: { marginTop: 6, paddingHorizontal: 24, color: "rgba(255,255,255,0.8)", textAlign: "center", fontSize: 13 },
  form: { padding: 24, gap: 4 },
  err: { color: colors.rose, fontSize: 13, marginBottom: 6 },
  link: { marginTop: 14, textAlign: "center", color: colors.brand, fontWeight: "700", fontSize: 13 },
  wait: { fontSize: 20, fontWeight: "800", color: colors.ink, textAlign: "center" },
  note: { marginTop: 8, marginBottom: 12, color: colors.muted, textAlign: "center", fontSize: 14, lineHeight: 20 },
  rtl: { textAlign: "right" },
});
