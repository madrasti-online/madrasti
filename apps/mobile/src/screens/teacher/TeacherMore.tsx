/**
 * Teacher · More — exact port of the zip's `staffMore()` for the teacher role
 * (pages/staffMore.js, menuLink.js, menuHeading.js). Pages it links to belong to the shared
 * screens; this menu only reports the target through `onNavigate`.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../shared/usePreferencesLinkLabels";
import { Pressable, Text, View } from "react-native";

import { useI18n, useRtlFlip } from "../../i18n";

import { Icon, type IconName } from "../../components/icons/Icon";
import { Eyebrow, ListItem, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { Btn, GreetingRow, ListBody } from "./parts";

export type TeacherMoreTarget =
  | "documents"
  | "recordings"
  | "messages"
  | "notifications"
  | "preferences"
  | "appearance"
  | "calendar"
  | "classes"
  | "availability"
  | "privacy";

/** `menuLink(icon, title, subtitle, page)` — `.menu-link`: min-height 72, padding 14/0, gap 12, 1px line. */
export function MenuLink({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle: string; onPress: () => void }) {
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const rtlFlip = useRtlFlip();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: rtlFlip ? "row-reverse" : "row",
        alignItems: "center",
        gap: 12,
        minHeight: 72,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
        backgroundColor: pressed ? colors.brandSoft : "transparent",
      })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: colors.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon name={icon} size={18} color={colors.brand} strokeWidth={1.9} />
      </View>
      <ListBody title={title} subtitle={subtitle} />
      <Text style={[{ fontSize: 16, color: colors.ink }, isRtl && { transform: [{ scaleX: -1 }] }]} accessibilityElementsHidden>
        ›
      </Text>
    </Pressable>
  );
}

/** `menuHeading(title)` — eyebrow "More", h1 and a Back button. */
export function MenuHeading({ title, onBack, eyebrow = "More", backLabel = "Back" }: { title: string; onBack: () => void; eyebrow?: string; backLabel?: string }) {
  return (
    <GreetingRow right={<Btn label={backLabel} onPress={onBack} />}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <Title>{title}</Title>
    </GreetingRow>
  );
}

export type TeacherMoreProps = {
  name: string;
  /** documents with status missing/expired */
  docsTodo: number;
  onNavigate: (target: TeacherMoreTarget) => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
};

const defaultLabels = {
  eyebrow: "More",
  documents: "My documents",
  needAction: "need action",
  documentsSub: "Course files and certificates",
  recordings: "Lesson recordings",
  recordingsSub: "Previous lessons",
  messages: "Messages",
  messagesSub: "School and class conversations",
  notifications: "Notifications",
  notificationsSub: "Updates and reminders",
  appearance: "Appearance",
  appearanceSub: "Light, Dark or System",
  calendar: "Calendar",
  calendarSub: "Classes and live lessons",
  assigned: "Assigned students",
  assignedSub: "Classes and student rosters",
  availability: "My availability",
  availabilitySub: "Meetings and sessions",
  privacy: "Privacy & security",
  privacySub: "Password, devices and data",
};

export function TeacherMore(p: TeacherMoreProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    documents: t("more.documents"),
    needAction: t("more.need_action"),
    documentsSub: t("more.documents_sub"),
    recordings: t("more.recordings"),
    recordingsSub: t("more.hint.recordings"),
    messages: t("more.messages"),
    messagesSub: t("more.hint.messages"),
    appearance: t("more.appearance"),
    appearanceSub: t("more.hint.appearance"),
    calendar: t("nav.calendar"),
    calendarSub: t("more.hint.calendar"),
    assigned: t("more.assigned_students"),
    assignedSub: t("more.hint.assigned_students"),
    availability: t("more.availability"),
    availabilitySub: t("more.hint.availability"),
    privacy: t("more.privacy"),
    privacySub: t("more.hint.privacy"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const go = (t: TeacherMoreTarget) => () => p.onNavigate(t);
  return (
    <View>
      <GreetingRow>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{p.name}</Title>
      </GreetingRow>
      <View>
        <MenuLink icon="file" title={L.documents} subtitle={p.docsTodo ? `${p.docsTodo} ${L.needAction}` : L.documentsSub} onPress={go("documents")} />
        <MenuLink icon="camera" title={L.recordings} subtitle={L.recordingsSub} onPress={go("recordings")} />
        <MenuLink icon="msg" title={L.messages} subtitle={L.messagesSub} onPress={go("messages")} />
        <MenuLink icon="bell" title={L.notifications} subtitle={L.notificationsSub} onPress={go("notifications")} />
        <MenuLink icon="settings" title={L.preferences} subtitle={L.preferencesSub} onPress={go("preferences")} />
        <MenuLink icon="settings" title={L.appearance} subtitle={L.appearanceSub} onPress={go("appearance")} />
        <MenuLink icon="cal" title={L.calendar} subtitle={L.calendarSub} onPress={go("calendar")} />
        <MenuLink icon="people" title={L.assigned} subtitle={L.assignedSub} onPress={go("classes")} />
        <MenuLink icon="cal" title={L.availability} subtitle={L.availabilitySub} onPress={go("availability")} />
        <ListItem icon="shield" title={L.privacy} subtitle={L.privacySub} last onPress={go("privacy")} />
      </View>
    </View>
  );
}
