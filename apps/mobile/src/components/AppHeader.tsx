import { Bell } from "lucide-react-native";
import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { TeacherKind } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { useTabletLayout } from "../layout/useTabletLayout";
import { BrandWordmark } from "./BrandWordmark";
import { useI18n } from "../i18n";
import { mediaUrl } from "../lib/mediaUrl";
import { type AppRole } from "../theme/colors";
import { useSurfaceBg } from "../theme/useSurfaceBg";
import { useTheme } from "../theme/ThemeContext";

const roleLabelKey: Record<AppRole, string> = {
  parent: "role.parent",
  teacher: "role.teacher",
  student: "role.student",
};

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
  const { colors } = useTheme();
  const surfaceBg = useSurfaceBg();
  const { isTablet, pagePad, contentMax } = useTabletLayout();
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  // Avatar + role on one pill: Freelancer | Teacher | Student | Parent
  const pillLabel = isPrivateTutor ? "Freelancer" : t(roleLabelKey[role]);
  const initial = (user?.full_name || pillLabel).trim().charAt(0).toUpperCase() || "?";
  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);
  const avatarUri = mediaUrl(user?.avatar_url);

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
        <BrandWordmark compact={!isTablet} />
      </View>
      <Pressable
        onPress={onOpenProfile}
        style={[styles.pill, { borderColor: colors.line, backgroundColor: colors.panel }]}
        accessibilityRole="button"
        accessibilityLabel={t("more.profile")}
      >
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={[styles.dotImg, { backgroundColor: colors.brandSoft }]} />
        ) : (
          <View style={[styles.dot, { backgroundColor: isPrivateTutor ? colors.plum : colors.brandDeep }]}>
            <Text style={[styles.dotText, { color: colors.onBrand }]}>{isPrivateTutor ? "F" : initial}</Text>
          </View>
        )}
        <Text style={[styles.pillLabel, { color: colors.ink }]}>{pillLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onOpenNotifications}
        style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
        accessibilityLabel={t("notifications.title")}
      >
        <Bell size={18} color={colors.ink} strokeWidth={1.9} />
        <View
          style={[
            styles.dotBadge,
            { backgroundColor: colors.rose, borderColor: colors.panel },
            unreadCount <= 0 && styles.dotBadgeEmpty,
          ]}
        />
        {unreadCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.select, borderColor: colors.panel }]}>
            <Text style={[styles.badgeText, { color: colors.onSelect }]}>{badgeLabel}</Text>
          </View>
        ) : null}
      </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: 12,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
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
  dotBadge: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 2,
  },
  dotBadgeEmpty: { opacity: 0.35 },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 9, fontWeight: "800" },
});
