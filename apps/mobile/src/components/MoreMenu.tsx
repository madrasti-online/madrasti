import { router } from "expo-router";
import {
  BookMarked,
  Bell,
  Calendar,
  FileText,
  LogOut,
  MessageCircle,
  Shield,
  SlidersHorizontal,
  Users,
  Video,
  BookOpen,
  Wallet,
  ChevronRight,
  type LucideIcon,
} from "lucide-react-native";
import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";

import type { TeacherKind } from "../api/auth";
import { useI18n } from "../i18n";
import { type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import type { TabId } from "./BottomNav";
import { DocumentsPanel } from "./DocumentsPanel";
import { FreelancerClassesPanel } from "./FreelancerClassesPanel";
import { PreferencesPanel } from "./PreferencesPanel";
import { SelfStudyHomePanel } from "./SelfStudyHomePanel";
import { StudyLibraryPanel } from "./StudyLibraryPanel";
import { TutorCalendar } from "./TutorCalendar";
import { Eyebrow, Title } from "./ui";
import { Sparkles } from "lucide-react-native";

type IconTone = "brand" | "amber" | "blue" | "rose";

type ScreenId =
  | "documents"
  | "recordings"
  | "preferences"
  | "privacy"
  | "study"
  | "self_study"
  | "profit"
  | "cashout"
  | "bank"
  | "calendar";

type RowAction =
  | { kind: "tab"; id: TabId; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "screen"; id: ScreenId; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "notifications"; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "href"; href: string; label: string; hint: string; Icon: LucideIcon; tone?: IconTone; image?: ImageSourcePropType }
  | { kind: "logout"; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone };

const SHARED_ROWS: RowAction[] = [
  { kind: "screen", id: "documents", labelKey: "more.documents", hintKey: "more.hint.documents", Icon: FileText },
  { kind: "screen", id: "recordings", labelKey: "more.recordings", hintKey: "more.hint.recordings", Icon: Video, tone: "blue" },
  { kind: "tab", id: "messages", labelKey: "nav.messages", hintKey: "more.hint.messages_teacher", Icon: MessageCircle, tone: "blue" },
  { kind: "notifications", labelKey: "account.notifications", hintKey: "more.hint.announcements", Icon: Bell },
  { kind: "screen", id: "preferences", labelKey: "more.preferences", hintKey: "more.hint.preferences", Icon: SlidersHorizontal },
  { kind: "screen", id: "calendar", labelKey: "nav.calendar", hintKey: "more.hint.calendar", Icon: Calendar },
  { kind: "screen", id: "study", labelKey: "more.study", hintKey: "more.hint.study", Icon: BookOpen, tone: "amber" },
  { kind: "screen", id: "self_study", labelKey: "more.self_study", hintKey: "more.hint.self_study", Icon: Sparkles, tone: "brand" },
];

/** Quran (memorisation plan, homework, revision) for students and parents. */
const QURAN_ROW: RowAction = {
  kind: "href",
  href: "/quran",
  label: "Quran",
  hint: "Plan, homework & revision",
  Icon: BookMarked,
  tone: "amber",
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  image: require("../../assets/quran-icon.jpg") as ImageSourcePropType,
};

const TEACHER_EXTRA: RowAction[] = [
  { kind: "tab", id: "classes", labelKey: "more.assigned_students", hintKey: "more.hint.assigned_students", Icon: Users, tone: "amber" },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
];

const TUTOR_EXTRA: RowAction[] = [
  { kind: "screen", id: "profit", labelKey: "more.profit_sales", hintKey: "more.hint.profit_sales", Icon: Wallet, tone: "amber" },
  { kind: "screen", id: "cashout", labelKey: "more.cashout", hintKey: "more.hint.cashout", Icon: Wallet, tone: "amber" },
  { kind: "screen", id: "bank", labelKey: "more.bank", hintKey: "more.hint.bank", Icon: Wallet },
  { kind: "tab", id: "market", labelKey: "more.market_listings", hintKey: "more.hint.market", Icon: Wallet, tone: "amber" },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
];

const TAIL: RowAction[] = [
  { kind: "screen", id: "privacy", labelKey: "more.privacy", hintKey: "more.hint.privacy", Icon: Shield },
  { kind: "logout", labelKey: "auth.logout", hintKey: "more.hint.privacy", Icon: LogOut, tone: "rose" },
];

function useIconColors(tone: IconTone = "brand") {
  const { colors } = useTheme();
  if (tone === "amber") return { bg: colors.saffronSoft, fg: colors.saffronInk };
  if (tone === "blue") return { bg: colors.skySoft, fg: colors.sky };
  if (tone === "rose") return { bg: colors.roseSoft, fg: colors.rose };
  return { bg: colors.brandSoft, fg: colors.brand };
}

function MenuRow({
  label,
  hint,
  Icon,
  tone,
  image,
  onPress,
  last,
}: {
  label: string;
  hint: string;
  Icon: LucideIcon;
  tone?: IconTone;
  image?: ImageSourcePropType | undefined;
  onPress: () => void;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const c = useIconColors(tone);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.line },
        last && styles.rowLast,
        pressed && { backgroundColor: colors.brandSoft },
      ]}
    >
      {image ? (
        <Image source={image} style={styles.iconImage} accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.iconWrap, { backgroundColor: c.bg }]}>
          <Icon size={16} color={c.fg} strokeWidth={1.9} />
        </View>
      )}
      <View style={styles.rowBody}>
        <Text style={[styles.rowTitle, { color: tone === "rose" ? colors.rose : colors.ink }]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.rowHint, { color: colors.muted }]} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.muted} strokeWidth={2} />
    </Pressable>
  );
}

export function MoreMenu({
  role,
  teacherKind,
  displayName,
  onTab,
  onOpenNotifications,
  onLanguage: _onLanguage,
  onLogout,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  displayName?: string;
  onTab: (id: TabId) => void;
  onOpenNotifications: () => void;
  onLanguage: () => void;
  onLogout: () => void;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [screen, setScreen] = useState<ScreenId | null>(null);
  const isPrivate = role === "teacher" && teacherKind === "private";
  const rows = [
    ...(role === "student" || role === "parent" ? [QURAN_ROW] : []),
    ...SHARED_ROWS,
    ...(role === "teacher" && !isPrivate ? TEACHER_EXTRA : []),
    ...(isPrivate ? TUTOR_EXTRA : []),
    ...TAIL,
  ];

  if (screen) {
    return (
      <View>
        <Pressable onPress={() => setScreen(null)} accessibilityRole="button">
          <Text style={[styles.back, { color: colors.brand }]}>{t("onboarding.back")}</Text>
        </Pressable>
        {screen === "documents" ? <DocumentsPanel role={role} teacherKind={teacherKind} /> : null}
        {screen === "preferences" ? <PreferencesPanel /> : null}
        {screen === "calendar" ? <TutorCalendar /> : null}
        {screen === "profit" || screen === "cashout" || screen === "bank" ? (
          <FreelancerClassesPanel mode={screen === "profit" ? "profit" : screen === "cashout" ? "cashout" : "bank"} />
        ) : null}
        {screen === "study" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.study")}</Title>
            <StudyLibraryPanel />
          </View>
        ) : null}
        {screen === "self_study" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.self_study")}</Title>
            <SelfStudyHomePanel />
          </View>
        ) : null}
        {screen === "recordings" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.recordings")}</Title>
            <View style={styles.emptyBox}>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>{t("more.no_recordings")}</Text>
              <Text style={[styles.emptyBody, { color: colors.muted }]}>{t("more.no_recordings_body")}</Text>
            </View>
          </View>
        ) : null}
        {screen === "privacy" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.privacy")}</Title>
            <MenuRow
              label={t("auth.logout")}
              hint={t("more.hint.privacy")}
              Icon={LogOut}
              tone="rose"
              onPress={onLogout}
              last
            />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View>
      <Eyebrow>{role === "parent" ? t("nav.account") : t("nav.more")}</Eyebrow>
      <Title>{displayName || t("nav.more")}</Title>

      <View style={styles.menuList}>
        {rows.map((item, i) => {
          const onPress =
            item.kind === "tab"
              ? () => onTab(item.id)
              : item.kind === "screen"
                ? () => setScreen(item.id)
                : item.kind === "href"
                  ? () => router.push(item.href as "/quran")
                  : item.kind === "notifications"
                    ? onOpenNotifications
                    : onLogout;
          return (
            <MenuRow
              key={`${item.kind}-${"labelKey" in item ? item.labelKey : item.href}-${i}`}
              label={item.kind === "href" ? item.label : t(item.labelKey)}
              hint={item.kind === "href" ? item.hint : t(item.hintKey)}
              Icon={item.Icon}
              tone={item.tone}
              image={item.kind === "href" ? item.image : undefined}
              onPress={onPress}
              last={i === rows.length - 1}
            />
          );
        })}
      </View>
      <Pressable
        onPress={() => onTab("account")}
        style={[styles.deleteBtn, { borderColor: colors.rose }]}
        accessibilityRole="button"
      >
        <Text style={[styles.deleteText, { color: colors.rose }]}>{t("more.delete")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { fontWeight: "700", marginBottom: 8 },
  emptyBox: { marginTop: 16, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: "700" },
  emptyBody: { fontSize: 13, lineHeight: 20 },
  menuList: { marginTop: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 72,
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
  },
  rowLast: { borderBottomWidth: 0 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconImage: { width: 36, height: 36, borderRadius: 10 },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 14, fontWeight: "700" },
  rowHint: { marginTop: 2, fontSize: 11, lineHeight: 16 },
  deleteBtn: {
    marginTop: 16,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: "center",
  },
  deleteText: { fontWeight: "800" },
});
