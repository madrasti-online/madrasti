import { router } from "expo-router";
import {
  BookMarked,
  Bell,
  Calendar,
  ChartColumn,
  FileText,
  LogOut,
  MessageCircle,
  Shield,
  SlidersHorizontal,
  Users,
  Video,
  Wallet,
  ChevronRight,
  Sparkles,
  type LucideIcon,
} from "lucide-react-native";
import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";

import type { TeacherKind } from "../api/auth";
import { useI18n, useRtlFlip } from "../i18n";
import { uiAlignSelf, uiTextAlign } from "../i18n/arabicLayout";
import { type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";
import type { TabId } from "./BottomNav";
import { DocumentsPanel } from "./DocumentsPanel";
import { FreelancerClassesPanel } from "./FreelancerClassesPanel";
import { PreferencesPanel } from "./PreferencesPanel";
import { RecordingsPanel } from "./RecordingsPanel";
import { SelfStudyHomePanel } from "./SelfStudyHomePanel";
import { TutorCalendar } from "./TutorCalendar";
import { Eyebrow, Title } from "./ui";

type IconTone = "brand" | "amber" | "blue" | "rose";

type ScreenId =
  | "documents"
  | "recordings"
  | "preferences"
  | "privacy"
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
  { kind: "screen", id: "self_study", labelKey: "more.self_study", hintKey: "more.hint.self_study", Icon: Sparkles, tone: "brand" },
];

/** Quran (memorisation plan, homework, revision) for students and parents. */
const QURAN_ROW: RowAction = {
  kind: "href",
  href: "/quran",
  label: "more.quran",
  hint: "more.hint.quran",
  Icon: BookMarked,
  tone: "amber",
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  image: require("../../assets/quran-icon.jpg") as ImageSourcePropType,
};

const STUDENT_EXTRA: RowAction[] = [
  { kind: "tab", id: "progress", labelKey: "nav.progress", hintKey: "more.hint.progress_student", Icon: ChartColumn, tone: "blue" },
  { kind: "tab", id: "homework", labelKey: "nav.tasks", hintKey: "more.hint.homework_student", Icon: FileText, tone: "amber" },
];

const TEACHER_EXTRA: RowAction[] = [
  { kind: "tab", id: "classes", labelKey: "more.assigned_students", hintKey: "more.hint.assigned_students", Icon: Users, tone: "amber" },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
];

const TUTOR_EXTRA: RowAction[] = [
  { kind: "screen", id: "profit", labelKey: "more.profit_sales", hintKey: "more.hint.profit_sales", Icon: Wallet, tone: "amber" },
  { kind: "screen", id: "cashout", labelKey: "more.cashout", hintKey: "more.hint.cashout", Icon: Wallet, tone: "amber" },
  { kind: "screen", id: "bank", labelKey: "payout.payment_details", hintKey: "payout.bank_and_paypal", Icon: Wallet },
  { kind: "tab", id: "market", labelKey: "more.market_listings", hintKey: "more.hint.market", Icon: Wallet, tone: "amber" },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
];

const TAIL: RowAction[] = [
  { kind: "screen", id: "privacy", labelKey: "more.privacy", hintKey: "more.hint.privacy", Icon: Shield },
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
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  const c = useIconColors(tone);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        rtlFlip && styles.rowRtl,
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
        <Text style={[styles.rowTitle, { color: tone === "rose" ? colors.rose : colors.ink }, uiTextAlign(isRtl)]} numberOfLines={1}>
          {label}
        </Text>
        <Text style={[styles.rowHint, { color: colors.muted }, uiTextAlign(isRtl)]} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.muted} strokeWidth={2} style={isRtl ? { transform: [{ scaleX: -1 }] } : undefined} />
    </Pressable>
  );
}

export function MoreMenu({
  role,
  teacherKind,
  displayName,
  onTab,
  onOpenNotifications,
  onLogout,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  displayName?: string;
  onTab: (id: TabId) => void;
  onOpenNotifications: () => void;
  onLogout: () => void;
}) {
  const { t, isRtl } = useI18n();
  const { colors } = useTheme();
  const [screen, setScreen] = useState<ScreenId | null>(null);
  const isPrivate = role === "teacher" && teacherKind === "private";
  const rows = [
    ...(role === "student" || role === "parent" ? [QURAN_ROW] : []),
    ...(role === "student" ? STUDENT_EXTRA : []),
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
          <FreelancerClassesPanel key={screen} mode={screen} onNavigate={setScreen} />
        ) : null}
        {screen === "self_study" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.self_study")}</Title>
            <SelfStudyHomePanel />
          </View>
        ) : null}
        {screen === "recordings" ? <RecordingsPanel role={role} teacherKind={teacherKind} /> : null}
        {screen === "privacy" ? (
          <View>
            <Eyebrow>{t("nav.more")}</Eyebrow>
            <Title>{t("more.privacy")}</Title>
            <Text style={[styles.emptyBody, { color: colors.muted, marginTop: 10 }]}>
              {t("more.hint.privacy")}
            </Text>
            <Text style={[styles.emptyBody, { color: colors.muted, marginTop: 8 }]}>
              {t("more.privacy_delete_hint")}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View>
      <View style={isRtl ? { alignItems: uiAlignSelf(true).alignSelf === "flex-start" ? "flex-start" : "flex-end" } : undefined}>
        <Eyebrow>{role === "parent" ? t("nav.account") : t("nav.more")}</Eyebrow>
        <Title>{displayName || t("nav.more")}</Title>
      </View>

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
              label={item.kind === "href" ? t(item.label) : t(item.labelKey)}
              hint={item.kind === "href" ? t(item.hint) : t(item.hintKey)}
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
        onPress={onLogout}
        style={[styles.logoutBtn, { borderColor: colors.line, backgroundColor: colors.panel }]}
        accessibilityRole="button"
        accessibilityLabel={t("auth.logout")}
      >
        <LogOut size={18} color={colors.rose} strokeWidth={2} />
        <Text style={[styles.logoutText, { color: colors.rose }]}>{t("auth.logout")}</Text>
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
  rowRtl: { flexDirection: "row-reverse" },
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
  logoutBtn: {
    marginTop: 22,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  logoutText: { fontWeight: "800", fontSize: 15 },
});
