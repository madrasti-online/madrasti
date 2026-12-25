import { Image } from "expo-image";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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
import { ParentHeaderTools, type HeaderKid, type LearningMode } from "./ParentHeaderTools";

const LOGO = require("../../assets/madrasti-logo.png");
const LOGO_WHITE = require("../../assets/madrasti-logo-white.png");
/** madrasti-logo.png is 1024x517: the design shows it 34px high, width auto. */
const LOGO_H = 34;
const LOGO_W = Math.round((LOGO_H * 1024) / 517);

const roleLabelKey: Record<AppRole, string> = {
  parent: "role.parent",
  teacher: "role.teacher",
  student: "role.student",
  staff: "role.teacher",
};

/** Design `.header`: logo · role pill · bell, padding 8/16/12, gap 10. */
export function AppHeader({
  onOpenNotifications,
  onOpenProfile,
  unreadCount = 0,
  teacherKind,
  learningModes = [],
  learningMode = null,
  onLearningMode,
  kids = [],
  onKidPin,
  onSetKidPin,
}: {
  onOpenNotifications: () => void;
  onOpenProfile?: () => void;
  unreadCount?: number;
  teacherKind?: TeacherKind | null;
  learningModes?: LearningMode[];
  learningMode?: LearningMode | null;
  onLearningMode?: (mode: LearningMode) => void;
  kids?: HeaderKid[];
  onKidPin?: (kid: HeaderKid, pin: string) => Promise<void>;
  onSetKidPin?: (kid: HeaderKid, pin: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { role, user, childMode, childModeChild, exitChildMode } = useAuth();
  const { t, isRtl } = useI18n();
  const { colors, resolved } = useTheme();
  const surfaceBg = useSurfaceBg();
  const { isTablet, pagePad, contentMax } = useTabletLayout();
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  const pillLabel = role === "parent" && user?.full_name?.trim()
    ? user.full_name.trim()
    : isPrivateTutor
      ? t("profile.kind_private")
      : t(roleLabelKey[role]);
  const initial = (user?.full_name || pillLabel).trim().charAt(0).toUpperCase() || "?";
  const avatarUri = mediaUrl(user?.avatar_url);
  const avatarKey = `${user?.id}:${avatarUri}`;
  const profile = (
    <Pressable
      onPress={onOpenProfile}
      style={[styles.pill, { borderColor: colors.line, backgroundColor: colors.panel }]}
      accessibilityRole="button"
      accessibilityLabel={`${t("more.profile")}, ${pillLabel}`}
    >
      <View style={styles.dot}>
        <HeroBackdrop role={role} privateTutor={isPrivateTutor} plain />
        <Text style={[styles.dotText, { color: colors.onBrand }]}>{initial}</Text>
        {avatarUri ? <Image key={avatarKey} recyclingKey={avatarKey} source={avatarUri}
          cachePolicy="memory-disk" contentFit="cover" style={styles.dotImg} /> : null}
      </View>
      <Text numberOfLines={1} style={[styles.pillLabel, { color: colors.ink }]}>{pillLabel}</Text>
    </Pressable>
  );
  const signedInLearner = user?.account_kind === "child" || user?.account_kind === "adult_learner";
  const tools =
    (role === "parent" || childMode || signedInLearner) && onLearningMode && onKidPin ? (
      <ParentHeaderTools
        modes={learningModes}
        mode={learningMode}
        onMode={onLearningMode}
        kids={signedInLearner && !childMode ? [] : kids}
        onKidPin={onKidPin}
        onSetKidPin={onSetKidPin}
        parentName={user?.full_name?.trim() || t("role.parent")}
        childMode={childMode}
        activeKidId={childModeChild?.familyChildId ?? null}
        onParentPin={exitChildMode}
      />
    ) : null;
  const bell = (
    <Pressable
      onPress={onOpenNotifications}
      style={[styles.iconBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
      accessibilityRole="button"
      accessibilityLabel={`${t("notifications.title")}, ${unreadCount} ${t("notifications.new")}`}
    >
      <Icon name="bell" size={18} color={colors.ink} strokeWidth={1.9} />
      {unreadCount > 0 ? <View style={[styles.dotBadge, { backgroundColor: colors.rose }]}>
        <Text style={styles.badgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
      </View> : null}
    </Pressable>
  );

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
        <Image
          source={resolved === "dark" ? LOGO_WHITE : LOGO}
          style={[styles.logo, isRtl ? styles.logoRight : styles.logoLeft]}
          contentFit="contain"
          accessibilityLabel="Madrasti"
        />
        <View style={[styles.actions, isRtl ? styles.actionsRtl : styles.actionsLtr]}>
          {isRtl ? bell : profile}
          {tools}
          {isRtl ? profile : bell}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: 12 },
  inner: { minHeight: 40, justifyContent: "center" },
  logo: { position: "absolute", top: 3, height: LOGO_H, width: LOGO_W },
  logoLeft: { left: 0 },
  logoRight: { right: 0 },
  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  actionsLtr: { justifyContent: "flex-end", paddingLeft: LOGO_W + 10 },
  actionsRtl: { justifyContent: "flex-start", paddingRight: LOGO_W + 10 },
  pill: {
    minHeight: 40,
    maxWidth: "55%",
    flexShrink: 1,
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
  dotImg: { position: "absolute", width: 30, height: 30, borderRadius: 10 },
  dotText: { fontSize: 11, fontWeight: "800" },
  pillLabel: { fontSize: 12, fontWeight: "700", flexShrink: 1 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  dotBadge: {
    position: "absolute",
    top: -4,
    end: -4,
    minWidth: 18,
    minHeight: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderRadius: 10,
  },
});
