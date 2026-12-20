import AsyncStorage from "@react-native-async-storage/async-storage";
import { Link, Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { BookOpen, Check, School, Sparkles } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";

import { saveOnboarding } from "../../src/api/auth";
import { userMessageFromError } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { BrandCornerBar } from "../../src/components/BrandCornerBar";
import { SocialAuthButtons } from "../../src/components/SocialAuthButtons";
import { Button, Field, Title } from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";
import { lightTokens } from "../../src/theme/designTokens";

const CONNECT_SCHOOL = "/(auth)/connect-school" as Href;
const SETUP_ARABIC = "/(auth)/setup-arabic" as Href;
const SETUP_QURAN = "/(auth)/setup-quran" as Href;
const ROLE_KEY = "madrasti_learn_role";
const TUTOR_MESSAGE_KEY = "madrasti_pending_tutor_message";

type Role = "school" | "independent" | "quran";

export default function RegisterScreen() {
  const { register, user, refreshUser } = useAuth();
  const { t } = useI18n();
  const params = useLocalSearchParams<{ next?: string | string[]; tutor?: string | string[] }>();
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  const tutor = Array.isArray(params.tutor) ? params.tutor[0] : params.tutor;

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isParent, setIsParent] = useState(true);
  const [terms, setTerms] = useState(false);
  const [role, setRole] = useState<Role>("school");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [goHref, setGoHref] = useState<Href | null>(null);
  const afterRegister = useRef(false);

  useEffect(() => {
    if (next === "message" && tutor) {
      void AsyncStorage.setItem(TUTOR_MESSAGE_KEY, tutor);
    }
  }, [next, tutor]);

  if (goHref || afterRegister.current) return <Redirect href={goHref || CONNECT_SCHOOL} />;
  if (user) return <Redirect href="/(app)" />;

  const roles: { id: Role; title: string; body: string; price: string; Icon: typeof School }[] = [
    { id: "school", title: t("auth.role_school"), body: t("auth.role_school_body"), price: t("auth.role_school_price"), Icon: School },
    { id: "independent", title: t("auth.role_independent"), body: t("auth.role_independent_body"), price: t("auth.role_independent_price"), Icon: BookOpen },
    { id: "quran", title: t("auth.role_quran"), body: t("auth.role_quran_body"), price: t("auth.role_quran_price"), Icon: Sparkles },
  ];

  const onContinueAccount = () => {
    setErr("");
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      setErr(t("common.error"));
      return;
    }
    if (!terms) {
      setErr(t("auth.terms"));
      return;
    }
    setStep(2);
  };

  const onSubmit = async () => {
    setErr("");
    setLoading(true);
    try {
      await register(fullName, email, password);
      const journey = role === "school" ? "school" : role === "independent" ? "self_study" : "quran";
      await saveOnboarding(isParent ? "parent" : "adult_learner", journey);
      await refreshUser();
      await AsyncStorage.setItem(ROLE_KEY, role);
      afterRegister.current = true;
      const href = role === "school" ? CONNECT_SCHOOL : role === "independent" ? SETUP_ARABIC : SETUP_QURAN;
      setGoHref(href);
      router.replace(href);
    } catch (e) {
      setErr(userMessageFromError(e, t("common.error")) || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <BrandCornerBar safeTop />
      <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: 12 }]} keyboardShouldPersistTaps="handled">
        <Title>{t("auth.register")}</Title>
        <Text style={styles.stepNote}>{t("auth.wizard_step").replace("{n}", String(step)).replace("{total}", "2")}</Text>

        {step === 1 ? (
          <>
            <Field label={t("auth.learner_name")} value={fullName} onChangeText={setFullName} placeholder={t("auth.learner_name_ph")} />
            <Field
              label={t("auth.parent_email")}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
              placeholder="parent@example.com"
            />
            <Field label={t("auth.password")} secureTextEntry value={password} onChangeText={setPassword} />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>{t("auth.i_am_parent")}</Text>
              <Switch
                value={isParent}
                onValueChange={setIsParent}
                trackColor={{ false: lightTokens.line, true: lightTokens.brand }}
                thumbColor="#fff"
              />
            </View>
            <Pressable onPress={() => setTerms((v) => !v)} style={styles.termsRow}>
              <View style={[styles.check, terms && styles.checkOn]}>{terms ? <Text style={styles.checkMark}>✓</Text> : null}</View>
              <Text style={styles.termsText}>{t("auth.terms")}</Text>
            </Pressable>
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <Button label={t("auth.continue")} onPress={onContinueAccount} />
            <SocialAuthButtons mode="register" />
          </>
        ) : (
          <>
            <Text style={styles.section}>{t("auth.choose_how")}</Text>
            <Text style={styles.changeLater}>{t("auth.change_later")}</Text>
            {roles.map((item) => {
              const on = role === item.id;
              const Icon = item.Icon;
              return (
                <Pressable key={item.id} onPress={() => setRole(item.id)} style={[styles.roleCard, on && styles.roleCardOn]}>
                  <View style={styles.roleIcon}>
                    <Icon size={18} color={lightTokens.brand} />
                  </View>
                  <View style={styles.roleCopy}>
                    <Text style={styles.roleTitle}>{item.title}</Text>
                    <Text style={styles.roleBody}>{item.body}</Text>
                    <Text style={styles.rolePrice}>{item.price}</Text>
                  </View>
                  {on ? (
                    <View style={styles.roleCheck}>
                      <Check size={14} color={lightTokens.onSelect} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
            {err ? <Text style={styles.err}>{err}</Text> : null}
            <Button label={t("auth.continue")} onPress={() => void onSubmit()} loading={loading} />
            <Pressable onPress={() => setStep(1)} style={styles.backLink}>
              <Text style={styles.backLinkText}>{t("guest.previous")}</Text>
            </Pressable>
          </>
        )}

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
  wrap: { padding: 24, paddingTop: 72, gap: 10 },
  stepNote: { color: colors.muted, marginBottom: 8 },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 4 },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.ink },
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
  section: { fontSize: 13, fontWeight: "800", color: lightTokens.brandDeep, letterSpacing: 0.4, textTransform: "uppercase" },
  changeLater: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  roleCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: lightTokens.line,
    backgroundColor: lightTokens.panel,
    padding: 14,
  },
  roleCardOn: { borderColor: lightTokens.select, backgroundColor: lightTokens.saffronSoft },
  roleIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: lightTokens.brandSoft, alignItems: "center", justifyContent: "center" },
  roleCopy: { flex: 1, gap: 2 },
  roleTitle: { fontSize: 15, fontWeight: "800", color: lightTokens.ink },
  roleBody: { fontSize: 12, lineHeight: 17, color: lightTokens.muted },
  rolePrice: { fontSize: 12, fontWeight: "800", color: lightTokens.saffronInk, marginTop: 2 },
  roleCheck: { width: 28, height: 28, borderRadius: 14, backgroundColor: lightTokens.select, alignItems: "center", justifyContent: "center" },
  err: { color: colors.rose, marginBottom: 6 },
  footer: { marginTop: 18, textAlign: "center", color: colors.muted },
  link: { color: colors.brand, fontWeight: "700" },
  backLink: { alignItems: "center", paddingVertical: 8 },
  backLinkText: { color: lightTokens.brandDeep, fontWeight: "700" },
});
