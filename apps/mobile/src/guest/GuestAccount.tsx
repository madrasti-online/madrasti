import { BookOpenCheck, QrCode, School, Sparkles, UserRound } from "lucide-react-native";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";

import { useI18n } from "../i18n";
import { lightTokens } from "../theme/designTokens";

export function GuestAccount() {
  const { t, isRtl } = useI18n();
  const arText = isRtl ? styles.arText : null;
  const lines = [
    { icon: BookOpenCheck, label: t("guest.save_progress") },
    { icon: UserRound, label: t("guest.book_tutor") },
    { icon: School, label: t("guest.join_school") },
  ];

  return (
    <View style={styles.wrap}>
      <View style={styles.hero}>
        <View style={styles.avatar}>
          <UserRound size={28} color="#fff" />
        </View>
        <View style={styles.pill}>
          <Sparkles size={12} color={lightTokens.saffron} />
          <Text style={styles.pillText}>{t("guest.browsing")}</Text>
        </View>
        <Text style={styles.title}>{t("guest.keep")}</Text>
        <Text style={styles.sub}>{t("guest.keep_sub")}</Text>
      </View>
      <View style={styles.benefits}>
        {lines.map(({ icon: Icon, label }) => (
          <View key={label} style={[styles.line, isRtl && styles.rowRtl]}>
            <View style={styles.lineIcon}>
              <Icon size={16} color={lightTokens.brand} />
            </View>
            <Text style={[styles.lineText, arText]} numberOfLines={1}>{label}</Text>
          </View>
        ))}
      </View>
      <Pressable onPress={() => router.push("/(auth)/register")} style={styles.primary}>
        <Text style={styles.primaryText}>{t("guest.create")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/(auth)/login")} style={styles.secondary}>
        <Text style={styles.secondaryText}>{t("guest.have_one")}</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/(auth)/login?next=school")} style={[styles.invite, isRtl && styles.rowRtl]}>
        <View style={styles.qr}>
          <QrCode size={26} color={lightTokens.onSelect} />
        </View>
        <View style={styles.inviteCopy}>
          <Text style={[styles.inviteTitle, arText]} numberOfLines={1}>{t("guest.invite_title")}</Text>
          <Text style={[styles.inviteSub, arText]}>{t("guest.invite_sub")}</Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  arText: { textAlign: "right", writingDirection: "rtl" },
  rowRtl: { flexDirection: "row-reverse" },
  hero: { borderRadius: 28, backgroundColor: lightTokens.brand, padding: 20, alignItems: "center", gap: 8 },
  avatar: { width: 64, height: 64, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  title: { color: "#fff", fontSize: 24, fontWeight: "700", textAlign: "center" },
  sub: { color: "rgba(255,255,255,0.8)", fontSize: 13, textAlign: "center", lineHeight: 18 },
  benefits: { borderRadius: 20, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, padding: 12, gap: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  lineIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: lightTokens.brandSoft, alignItems: "center", justifyContent: "center" },
  lineText: { flex: 1, fontSize: 14, fontWeight: "700", color: lightTokens.ink },
  primary: { backgroundColor: lightTokens.brand, borderRadius: 18, paddingVertical: 14, alignItems: "center" },
  primaryText: { color: "#fff", fontWeight: "800", textAlign: "center" },
  secondary: { borderRadius: 18, borderWidth: 1, borderColor: lightTokens.line, backgroundColor: lightTokens.panel, paddingVertical: 14, alignItems: "center" },
  secondaryText: { color: lightTokens.brand, fontWeight: "800", textAlign: "center" },
  invite: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 22, borderWidth: 1, borderColor: "#f3d7a2", backgroundColor: lightTokens.saffronSoft, padding: 14 },
  qr: { width: 52, height: 52, borderRadius: 16, backgroundColor: lightTokens.saffron, alignItems: "center", justifyContent: "center" },
  inviteCopy: { flex: 1, gap: 4 },
  inviteTitle: { fontSize: 16, fontWeight: "700", color: lightTokens.ink },
  inviteSub: { fontSize: 12, lineHeight: 17, color: lightTokens.saffronInk },
});
