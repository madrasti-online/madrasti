import { Bell } from "lucide-react-native";
import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../auth/AuthContext";
import { useI18n } from "../i18n";
import { colors, type AppRole } from "../theme/colors";

const roleLabelKey: Record<AppRole, string> = {
  parent: "role.parent",
  teacher: "role.teacher",
  student: "role.student",
};

const workspaceKey: Record<AppRole, string> = {
  parent: "app.family_workspace",
  teacher: "app.teaching_workspace",
  student: "app.learning_workspace",
};

export function AppHeader({
  onOpenNotifications,
  unreadCount = 0,
}: {
  onOpenNotifications: () => void;
  unreadCount?: number;
}) {
  const insets = useSafeAreaInsets();
  const { role, user } = useAuth();
  const { t } = useI18n();
  const initial = (user?.full_name || t(roleLabelKey[role])).trim().charAt(0).toUpperCase() || "?";
  const badgeLabel = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <View style={[styles.wrap, { paddingTop: Math.max(insets.top, 10) }]}>
      <View style={styles.brand}>
        <Image source={require("../../assets/madrasti-logo.png")} style={styles.logo} resizeMode="contain" />
        <View style={styles.brandText}>
          <Text style={styles.sub}>{t(workspaceKey[role])}</Text>
        </View>
      </View>
      <View style={styles.pill}>
        {user?.avatar_url ? (
          <Image source={{ uri: user.avatar_url }} style={styles.dotImg} />
        ) : (
          <View style={styles.dot}>
            <Text style={styles.dotText}>{initial}</Text>
          </View>
        )}
        <Text style={styles.pillLabel}>{t(roleLabelKey[role])}</Text>
      </View>
      <Pressable onPress={onOpenNotifications} style={styles.iconBtn} accessibilityLabel={t("notifications.title")}>
        <Bell size={18} color={colors.ink} strokeWidth={1.9} />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badgeLabel}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.bg,
  },
  brand: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minWidth: 0 },
  logo: { height: 36, width: 72 },
  brandText: { borderLeftWidth: 1, borderLeftColor: colors.line, paddingLeft: 10 },
  sub: { fontSize: 10, color: colors.muted, fontWeight: "600" },
  pill: {
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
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
    backgroundColor: colors.brandDeep,
    alignItems: "center",
    justifyContent: "center",
  },
  dotImg: { width: 30, height: 30, borderRadius: 10, backgroundColor: colors.brandSoft },
  dotText: { color: colors.onBrand, fontSize: 11, fontWeight: "800" },
  pillLabel: { fontSize: 12, fontWeight: "700", color: colors.ink },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: colors.saffron,
    borderWidth: 1.5,
    borderColor: colors.panel,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.ink, fontSize: 9, fontWeight: "800" },
});
