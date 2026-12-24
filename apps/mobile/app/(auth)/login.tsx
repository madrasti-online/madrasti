import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, Redirect, router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "../../src/lib/secureStorage";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { SocialAuthButtons } from "../../src/components/SocialAuthButtons";
import { Button, Field } from "../../src/components/ui";
import { LinearGradient } from "../../src/components/LinearGradient";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

const SAVED_EMAIL_KEY = "madrasti_saved_email";
const SAVED_PASSWORD_KEY = "madrasti_saved_password";

export default function LoginScreen() {
  const { login, user } = useAuth();
  const params = useLocalSearchParams<{ next?: string | string[]; tutor?: string | string[] }>();
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const tutor = Array.isArray(params.tutor) ? params.tutor[0] : params.tutor;
  const afterLogin =
    next === "school"
      ? "/(auth)/connect-school"
      : next === "message"
        ? "/(app)"
        : "/(app)";
  const { t, isRtl } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [savedEmail, savedPassword] = await Promise.all([
          SecureStore.getItemAsync(SAVED_EMAIL_KEY),
          SecureStore.getItemAsync(SAVED_PASSWORD_KEY),
        ]);
        if (savedEmail) setEmail(savedEmail);
        if (savedPassword) setPassword(savedPassword);
      } catch {
        /* ignore missing secure store */
      }
    })();
  }, []);

  if (user) return <Redirect href={afterLogin} />;

  const onSubmit = async () => {
    setErr("");
    setLoading(true);
    try {
      if (next === "message" && tutor) {
        await AsyncStorage.setItem("madrasti_pending_tutor_message", tutor);
      }
      await login(email, password);
      await SecureStore.setItemAsync(SAVED_EMAIL_KEY, email.trim());
      await SecureStore.setItemAsync(SAVED_PASSWORD_KEY, password);
      // Replace so (app) does not restore a previous account's mounted screen state.
      router.replace(afterLogin);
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
          <Text style={styles.h1}>{t("auth.welcome_back")}</Text>
          <Text style={styles.sub}>{t("auth.welcome_sub")}</Text>
        </LinearGradient>

        <View style={styles.form}>
          <Field label={t("auth.email_or_username")} autoCapitalize="none" keyboardType="default" value={email} onChangeText={setEmail} />
          <Field label={t("auth.password")} secureTextEntry value={password} onChangeText={setPassword} />

          {err ? <Text style={styles.err}>{err}</Text> : null}
          <Button label={t("auth.login")} onPress={onSubmit} loading={loading} />
          <SocialAuthButtons mode="login" />

          <Link href="/(auth)/forgot-password" style={styles.link}>
            {t("auth.forgot")}
          </Link>
          <Link href="/(auth)/kids" style={styles.link}>
            {t("kids.title")}
          </Link>
          <Text style={[styles.footer, isRtl && styles.rtl]}>
            {t("auth.no_account")}{" "}
            <Link href="/(auth)/register" style={styles.linkInline}>
              {t("auth.register")}
            </Link>
          </Text>
          <Link href="/(guest)" style={[styles.link, isRtl && styles.rtl]}>
            {t("auth.explore")}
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
    fontFamily: "BricolageGrotesque_700Bold",
    fontSize: 30,
    color: colors.onBrand,
    textAlign: "center",
  },
  sub: { marginTop: 6, paddingHorizontal: 24, color: "rgba(255,255,255,0.8)", textAlign: "center", fontSize: 13 },
  form: { padding: 24, gap: 4 },
  err: { color: colors.rose, fontSize: 13, marginBottom: 6 },
  link: { marginTop: 14, textAlign: "center", color: colors.brand, fontWeight: "700", fontSize: 13 },
  footer: { marginTop: 18, textAlign: "center", color: colors.muted, fontSize: 13 },
  linkInline: { color: colors.brand, fontWeight: "700" },
  rtl: { textAlign: "right" },
});
