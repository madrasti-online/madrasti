import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, Redirect, router, useLocalSearchParams, usePathname } from "expo-router";
import * as SecureStore from "../../src/lib/secureStorage";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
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
import { uiTextAlign } from "../../src/i18n/arabicLayout";
import { colors } from "../../src/theme/colors";

const SAVED_EMAIL_KEY = "madrasti_saved_email";
const SAVED_PASSWORD_KEY = "madrasti_saved_password";

export default function LoginScreen() {
  const { login, user } = useAuth();
  const pathname = usePathname();
  const preview = pathname.includes("design-preview");
  const [who, setWho] = useState<"parent" | "student">("parent");
  const [pin, setPin] = useState("");
  const [waiting, setWaiting] = useState<{ requestId: number; pollToken: string } | null>(null);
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
  const { applySession } = useAuth();

  useEffect(() => {
    if (!waiting || preview) return;
    let stop = false;
    const tick = async () => {
      try {
        const { kidsLoginStatus } = await import("../../src/api/auth");
        const row = await kidsLoginStatus(waiting.requestId, waiting.pollToken);
        if (stop) return;
        if (row.status === "approved" && row.access_token && row.refresh_token) {
          await applySession({ access_token: row.access_token, refresh_token: row.refresh_token });
          router.replace("/(app)");
        } else if (row.status === "denied" || row.status === "expired") {
          setErr(row.status === "denied" ? t("kids.denied") : t("kids.expired"));
          setWaiting(null);
        }
      } catch (e) {
        if (!stop) setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [waiting, preview, applySession, t]);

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

  if (user && !preview) return <Redirect href={afterLogin} />;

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
          <View style={[styles.who, isRtl && styles.whoRtl]}>
            <Pressable
              onPress={() => setWho("parent")}
              style={[styles.whoBtn, who === "parent" && styles.whoOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: who === "parent" }}
            >
              <Text style={[styles.whoText, who === "parent" && styles.whoTextOn]}>{t("auth.as_parent")}</Text>
            </Pressable>
            <Pressable
              onPress={() => setWho("student")}
              style={[styles.whoBtn, who === "student" && styles.whoOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: who === "student" }}
            >
              <Text style={[styles.whoText, who === "student" && styles.whoTextOn]}>{t("auth.as_student")}</Text>
            </Pressable>
          </View>
          {who === "parent" ? (
            <>
              <Field label={t("auth.email")} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <Field label={t("auth.password")} secureTextEntry value={password} onChangeText={setPassword} />
              {err ? <Text style={styles.err}>{err}</Text> : null}
              <Button label={t("auth.login")} onPress={onSubmit} loading={loading} />
              <SocialAuthButtons mode="login" />
              <Link href="/(auth)/forgot-password" style={styles.link}>
                {t("auth.forgot")}
              </Link>
            </>
          ) : (
            <>
              <Text style={[styles.studentHint, uiTextAlign(isRtl)]}>{t("kids.sub")}</Text>
              <Field label={t("kids.parent_email")} autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
              <Field
                label={t("parent.kid_pin")}
                value={pin}
                onChangeText={(value) => setPin(value.replace(/\D/g, "").slice(0, 4))}
                secureTextEntry
                keyboardType="number-pad"
              />
              {waiting ? <Text style={[styles.studentHint, uiTextAlign(isRtl)]}>{t("kids.waiting")}</Text> : null}
              {err ? <Text style={styles.err}>{err}</Text> : null}
              <Button
                label={t("kids.ask")}
                loading={loading}
                disabled={pin.length !== 4 || !email.trim()}
                onPress={() => {
                  void (async () => {
                    setErr("");
                    setLoading(true);
                    try {
                      if (preview) {
                        setWaiting({ requestId: 1, pollToken: "preview" });
                        return;
                      }
                      const { kidsLogin } = await import("../../src/api/auth");
                      const row = await kidsLogin(email.trim(), pin, Platform.OS === "web" ? "Browser" : "Phone");
                      setWaiting({ requestId: row.request_id, pollToken: row.poll_token });
                    } catch (e) {
                      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
                    } finally {
                      setLoading(false);
                    }
                  })();
                }}
              />
            </>
          )}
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
  who: { flexDirection: "row", gap: 8, marginBottom: 12 },
  whoRtl: { flexDirection: "row-reverse" },
  whoBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.panel,
  },
  whoOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  whoText: { fontWeight: "800", color: colors.ink },
  whoTextOn: { color: colors.onBrand },
  studentHint: { color: colors.muted, fontSize: 13, lineHeight: 18, marginBottom: 8 },
});
