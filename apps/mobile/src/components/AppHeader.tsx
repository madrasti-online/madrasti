import { Image } from "expo-image";
import React from "react";
import { Image as RNImage, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { useTabletLayout } from "../layout/useTabletLayout";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
import { type AppRole } from "../theme/colors";
import { useSurfaceBg } from "../theme/useSurfaceBg";
import { useTheme } from "../theme/ThemeContext";
import { HeroBackdrop } from "./HeroBackdrop";
import { Icon } from "./icons/Icon";

const LOGO = require("../../assets/madrasti-logo.png");
const LOGO_WHITE = require("../../assets/madrasti-logo-white.png");
/** madrasti-logo.png is 1024x517: the design shows it 34px high, width auto. */
const LOGO_H = 34;
const LOGO_W = Math.round((LOGO_H * 1024) / 517);

const roleLabelKey: Record<AppRole, string> = {
  parent: "role.parent",
  teacher: "role.teacher",
  student: "role.student",
};

/** Design `.header`: logo · role pill · bell, padding 8/16/12, gap 10. */
export function AppHeader({
  onOpenNotifications,
  onOpenProfile,
  unreadCount = 0,
  teacherKind,
}: {
  onOpenNotifications: () => void;
  onOpenProfile?: () => void;
  unreadCount?: number;
  teacherKind?: TeacherKind | null;
}) {
  const insets = useSafeAreaInsets();
  const { role, user } = useAuth();
  const { t } = useI18n();
  const { colors, resolved } = useTheme();
  const surfaceBg = useSurfaceBg();
  const { isTablet, pagePad, contentMax } = useTabletLayout();
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  const pillLabel = isPrivateTutor ? "Freelancer" : t(roleLabelKey[role]);
  const initial = (user?.full_name || pillLabel).trim().charAt(0).toUpperCase() || "?";
  const avatarUri = mediaUrl(user?.avatar_url);
  void unreadCount;

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, 8),
          backgroundColor: surfaceBg,
          paddingHorizontal: isTablet ? pagePad : 16,
        },
      ]}
    >
      <View style={[styles.inner, isTablet && { maxWidth: contentMax, alignSelf: "center", width: "100%" }]}>
        <View style={styles.brand}>
          <Image
            source={resolved === "dark" ? LOGO_WHITE : LOGO}
            style={{ height: LOGO_H, width: LOGO_W }}
            contentFit="contain"
            accessibilityLabel="Madrasti"
          />
        </View>
        <Pressable
          onPress={onOpenProfile}
          style={[styles.pill, { borderColor: colors.line, backgroundColor: colors.panel }]}
          accessibilityRole="button"
          accessibilityLabel={t("more.profile")}
        >
          <View style={styles.dot}>
            {avatarUri ? (
              <RNImage source={{ uri: avatarUri }} style={styles.dotImg} />
            ) : (
              <>
                <HeroBackdrop role={role} privateTutor={isPrivateTutor} plain />
                <Text style={[styles.dotText, { color: colors.onBrand }]}>{isPrivateTutor ? "F" : initial}</Text>
              </>
            )}
          </View>
          <Text style={[styles.pillLabel, { color: colors.ink }]}>{pillLabel}</Text>
        </Pressable>
        <Pressable
          onPress={onOpenNotifications}
          style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
          accessibilityLabel={t("notifications.title")}
        >
          <Icon name="bell" size={18} color={colors.ink} strokeWidth={1.9} />
          <View style={[styles.dotBadge, { backgroundColor: colors.rose, borderColor: colors.panel }]} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: 12 },
  inner: { flexDirection: "row", alignItems: "center", gap: 10 },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", minWidth: 0 },
  pill: {
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    paddingLeft: 5,
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  dotImg: { width: 30, height: 30, borderRadius: 10 },
  dotText: { fontSize: 11, fontWeight: "800" },
  pillLabel: { fontSize: 12, fontWeight: "700" },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  // .header .icon-btn:after — 7px rose dot, top 9 / right 10, 2px panel ring
  dotBadge: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    margin: -2,
  },
});
