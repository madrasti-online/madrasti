import { router } from "expo-router";
import {
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  ChartColumn,
  CheckSquare,
  CreditCard,
  FileText,
  Languages,
  Link2,
  LogOut,
  MessageCircle,
  UserCircle,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { TeacherKind } from "../api/auth";
import type { Child } from "../api/learning";
import { useI18n } from "../i18n";
import { colors, type AppRole } from "../theme/colors";
import type { TabId } from "./BottomNav";
import { Avatar, Card, Empty, Eyebrow, Title } from "./ui";

type IconTone = "brand" | "amber" | "blue" | "rose";

type RowAction =
  | { kind: "tab"; id: TabId; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "href"; href: string; label: string; hint: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "connect"; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "language"; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone }
  | { kind: "logout"; labelKey: string; hintKey: string; Icon: LucideIcon; tone?: IconTone };

const PARENT_ROWS: RowAction[] = [
  { kind: "tab", id: "account", labelKey: "more.profile", hintKey: "more.hint.profile", Icon: UserCircle },
  { kind: "href", href: "/quran", label: "Quran", hint: "Children homework & progress", Icon: BookMarked, tone: "amber" },
  { kind: "tab", id: "payments", labelKey: "nav.payments", hintKey: "more.hint.payments", Icon: CreditCard, tone: "amber" },
  { kind: "tab", id: "announcements", labelKey: "nav.announcements", hintKey: "more.hint.announcements", Icon: Bell },
  { kind: "language", labelKey: "common.language", hintKey: "more.hint.language", Icon: Languages, tone: "blue" },
  { kind: "connect", labelKey: "account.connect_school", hintKey: "more.hint.connect", Icon: Link2 },
  { kind: "logout", labelKey: "auth.logout", hintKey: "more.hint.logout", Icon: LogOut, tone: "rose" },
];

/** School-invited teacher: assigned work + meetings; no Create Class / profit. */
const SCHOOL_TEACHER_ROWS: RowAction[] = [
  { kind: "tab", id: "account", labelKey: "more.profile", hintKey: "more.hint.profile", Icon: UserCircle },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
  { kind: "tab", id: "classes", labelKey: "more.assigned_students", hintKey: "more.hint.assigned_students", Icon: Users, tone: "amber" },
  { kind: "tab", id: "announcements", labelKey: "nav.announcements", hintKey: "more.hint.announcements_teacher", Icon: Bell },
  { kind: "tab", id: "messages", labelKey: "nav.messages", hintKey: "more.hint.messages_teacher", Icon: MessageCircle, tone: "blue" },
  { kind: "tab", id: "progress", labelKey: "nav.progress", hintKey: "more.hint.progress_teacher", Icon: ChartColumn, tone: "amber" },
  { kind: "connect", labelKey: "account.connect_school", hintKey: "more.hint.connect", Icon: Link2 },
  { kind: "language", labelKey: "common.language", hintKey: "more.hint.language", Icon: Languages },
  { kind: "logout", labelKey: "auth.logout", hintKey: "more.hint.logout", Icon: LogOut, tone: "rose" },
];

/** Private freelancer: profile, calendar, classes, profit + payout. */
const PRIVATE_TEACHER_ROWS: RowAction[] = [
  { kind: "tab", id: "account", labelKey: "more.profile", hintKey: "more.hint.profile", Icon: UserCircle },
  { kind: "tab", id: "availability", labelKey: "more.availability", hintKey: "more.hint.availability", Icon: Calendar },
  { kind: "tab", id: "classes", labelKey: "nav.classes", hintKey: "more.hint.create_class", Icon: BookOpen, tone: "amber" },
  { kind: "tab", id: "progress", labelKey: "more.profit", hintKey: "more.hint.profit", Icon: Wallet, tone: "amber" },
  { kind: "tab", id: "progress", labelKey: "more.request_payout", hintKey: "more.hint.request_payout", Icon: Wallet, tone: "amber" },
  { kind: "tab", id: "messages", labelKey: "nav.messages", hintKey: "more.hint.messages_teacher", Icon: MessageCircle, tone: "blue" },
  { kind: "language", labelKey: "common.language", hintKey: "more.hint.language", Icon: Languages },
  { kind: "logout", labelKey: "auth.logout", hintKey: "more.hint.logout", Icon: LogOut, tone: "rose" },
];

const STUDENT_ROWS: RowAction[] = [
  { kind: "tab", id: "account", labelKey: "more.profile", hintKey: "more.hint.profile", Icon: UserCircle },
  { kind: "href", href: "/quran", label: "Quran", hint: "Homework, plan & revision", Icon: BookMarked, tone: "amber" },
  { kind: "tab", id: "attendance", labelKey: "nav.attendance", hintKey: "more.hint.attendance_student", Icon: CheckSquare },
  { kind: "tab", id: "announcements", labelKey: "nav.announcements", hintKey: "more.hint.announcements", Icon: Bell },
  { kind: "tab", id: "messages", labelKey: "nav.messages", hintKey: "more.hint.messages_student", Icon: MessageCircle, tone: "blue" },
  { kind: "language", labelKey: "common.language", hintKey: "more.hint.language", Icon: Languages },
  { kind: "logout", labelKey: "auth.logout", hintKey: "more.hint.logout", Icon: LogOut, tone: "rose" },
];

function iconColors(tone: IconTone = "brand") {
  if (tone === "amber") return { bg: colors.saffronSoft, fg: colors.saffronInk };
  if (tone === "blue") return { bg: colors.skySoft, fg: colors.sky };
  if (tone === "rose") return { bg: colors.roseSoft, fg: colors.rose };
  return { bg: colors.brandSoft, fg: colors.brand };
}

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function Row({
  label,
  Icon,
  tone,
  onPress,
  last,
}: {
  label: string;
  hint: string;
  Icon: LucideIcon;
  tone?: IconTone;
  onPress: () => void;
  last?: boolean;
}) {
  const c = iconColors(tone);
  return (
    <Pressable onPress={onPress} style={[styles.row, last && styles.rowLast]}>
      <View style={[styles.iconWrap, { backgroundColor: c.bg }]}>
        <Icon size={14} color={c.fg} strokeWidth={2} />
      </View>
      <Text style={styles.rowTitle} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function RowCard({
  items,
  t,
  onTab,
  onConnect,
  onLanguage,
  onLogout,
  languageHint,
}: {
  items: RowAction[];
  t: (key: string) => string;
  onTab: (id: TabId) => void;
  onConnect: () => void;
  onLanguage: () => void;
  onLogout: () => void;
  languageHint: string;
}) {
  return (
    <Card style={styles.cardPad}>
      {items.map((item, i) => {
        const key =
          item.kind === "href"
            ? `href-${item.href}-${i}`
            : `${item.kind}-${"labelKey" in item ? item.labelKey : i}-${i}`;
        const onPress =
          item.kind === "tab"
            ? () => onTab(item.id)
            : item.kind === "href"
              ? () => router.push(item.href as "/quran")
              : item.kind === "connect"
                ? onConnect
                : item.kind === "language"
                  ? onLanguage
                  : onLogout;
        const hint =
          item.kind === "language"
            ? languageHint
            : item.kind === "href"
              ? item.hint
              : t(item.hintKey);
        const last = i === items.length - 1;
        const label =
          item.kind === "language"
            ? `${t(item.labelKey)} · ${languageHint}`
            : item.kind === "href"
              ? item.label
              : t(item.labelKey);
        return (
          <Row
            key={key}
            label={label}
            hint={hint}
            Icon={item.Icon}
            tone={item.tone}
            onPress={onPress}
            last={last}
          />
        );
      })}
    </Card>
  );
}

export function MoreMenu({
  role,
  teacherKind,
  childrenList,
  onTab,
  onChildAction,
  onConnect,
  onLanguage,
  onLogout,
}: {
  role: AppRole;
  teacherKind?: TeacherKind | null;
  childrenList?: Child[];
  onTab: (id: TabId) => void;
  onChildAction?: (childId: number, tab: "homework" | "attendance") => void;
  onConnect: () => void;
  onLanguage: () => void;
  onLogout: () => void;
}) {
  const { t, locale } = useI18n();
  const languageHint = locale === "ar" ? "AR / EN" : "EN / AR";
  const kids = childrenList || [];

  const parentRows = useMemo(() => PARENT_ROWS, []);
  const studentRows = useMemo(() => STUDENT_ROWS, []);
  const teacherRows = useMemo(() => {
    if (teacherKind === "private") return PRIVATE_TEACHER_ROWS;
    return SCHOOL_TEACHER_ROWS;
  }, [teacherKind]);

  return (
    <View>
      <Eyebrow>{t("more.eyebrow")}</Eyebrow>
      <Title>{t("nav.more")}</Title>

      {role === "parent" ? (
        <>
          {!kids.length ? <Empty text={t("common.empty")} /> : null}
          {kids.map((c, idx) => (
            <View key={c.id} style={styles.kidBlock}>
              <View style={styles.kidTop}>
                <Avatar initials={initials(c.full_name)} tone={idx % 2 ? "violet" : "brand"} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.kidName} numberOfLines={1}>
                    {c.full_name}
                  </Text>
                  <Text style={styles.kidMeta} numberOfLines={1}>
                    {[c.year_label || c.class_name, c.school_name].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              </View>
              <View style={styles.kidActions}>
                <Pressable
                  style={styles.kidAct}
                  onPress={() => onChildAction?.(c.id, "homework")}
                >
                  <View style={styles.kidActIcon}>
                    <FileText size={14} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={styles.kidActLabel}>{t("nav.homework")}</Text>
                </Pressable>
                <Pressable
                  style={styles.kidAct}
                  onPress={() => onChildAction?.(c.id, "attendance")}
                >
                  <View style={styles.kidActIcon}>
                    <CheckSquare size={14} color={colors.brand} strokeWidth={1.9} />
                  </View>
                  <Text style={styles.kidActLabel}>{t("nav.attendance")}</Text>
                </Pressable>
              </View>
            </View>
          ))}

          <RowCard
            items={parentRows}
            t={t}
            onTab={onTab}
            onConnect={onConnect}
            onLanguage={onLanguage}
            onLogout={onLogout}
            languageHint={languageHint}
          />
        </>
      ) : null}

      {role === "teacher" ? (
        <RowCard
          items={teacherRows}
          t={t}
          onTab={onTab}
          onConnect={onConnect}
          onLanguage={onLanguage}
          onLogout={onLogout}
          languageHint={languageHint}
        />
      ) : null}

      {role === "student" ? (
        <RowCard
          items={studentRows}
          t={t}
          onTab={onTab}
          onConnect={onConnect}
          onLanguage={onLanguage}
          onLogout={onLogout}
          languageHint={languageHint}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cardPad: { paddingVertical: 2, paddingHorizontal: 2, marginTop: 10 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowLast: { borderBottomWidth: 0 },
  iconWrap: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.ink },
  kidBlock: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    borderRadius: 16,
    padding: 10,
    marginTop: 10,
    marginBottom: 0,
  },
  kidTop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  kidName: { fontSize: 13, fontWeight: "700", color: colors.ink },
  kidMeta: { marginTop: 1, fontSize: 10, color: colors.muted },
  kidActions: { flexDirection: "row", gap: 6 },
  kidAct: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  kidActIcon: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: colors.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  kidActLabel: { fontSize: 11, fontWeight: "700", color: colors.ink },
});
