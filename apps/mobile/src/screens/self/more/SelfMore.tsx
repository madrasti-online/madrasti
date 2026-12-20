/**
 * Self Study · More (account menu) — exact port of the zip's `selfMore()`.
 * Profile / preferences / appearance rows open pages owned by the shared screens: the app handles
 * them through `onOpen`.
 */
import React from "react";
import { usePreferencesLinkLabels } from "../../shared/usePreferencesLinkLabels";
import { View } from "react-native";

import { Section } from "../../../components/parts";
import type { IconName } from "../../../components/icons/Icon";
import { useI18n } from "../../../i18n";
import { MenuLink, SBtn, SEyebrow, SH1 } from "./parts";

export type SelfMorePage =
  | "profile"
  | "plan"
  | "timetable"
  | "coach"
  | "placement"
  | "assessments"
  | "achievements"
  | "subscription"
  | "saved"
  | "notifications"
  | "preferences"
  | "appearance"
  | "help";

export type SelfSubStatus = "active" | "none" | "expired" | "loading";

export type SelfMoreProps = {
  /** "Yousef Saleh" */
  name: string;
  /** Current plan name, e.g. "Complete Learning". */
  planName: string;
  subStatus: SelfSubStatus;
  onOpen: (page: SelfMorePage) => void;
  onLogout: () => void;
  labels?: Partial<typeof defaultLabels & ReturnType<typeof usePreferencesLinkLabels>>;
};

const defaultLabels = {
  eyebrow: "More",
  profile: "My profile",
  profileSub: "Details and learning context",
  plan: "My learning plan",
  planSub: "Goals, days and session length",
  timetable: "My timetable",
  timetableSub: "This week’s study sessions",
  coach: "AI Learning Coach",
  coachSub: "What to learn today",
  placement: "Placement test",
  placementSub: "Find your starting level",
  assessments: "Assessments & results",
  assessmentsSub: "Monthly assessments",
  achievements: "My achievements",
  achievementsSub: "Stars and badges",
  subscription: "My subscription",
  active: "Active",
  expired: "Expired",
  none: "None",
  saved: "Saved content",
  savedSub: "Lessons you bookmarked",
  notifications: "Notifications",
  notificationsSub: "Updates and reminders",
  appearance: "Appearance",
  appearanceSub: "Light, Dark or System",
  help: "Help & support",
  helpSub: "Questions and contact",
  logout: "Logout",
};

export function SelfMore(p: SelfMoreProps) {
  const { t } = useI18n();
  const L = {
    ...defaultLabels,
    eyebrow: t("nav.more"),
    profile: t("self.more.profile"),
    profileSub: t("self.more.profile_sub"),
    plan: t("self.more.plan"),
    planSub: t("self.more.plan_sub"),
    timetable: t("self.more.timetable"),
    timetableSub: t("self.more.timetable_sub"),
    coach: t("self.more.coach"),
    coachSub: t("self.more.coach_sub"),
    placement: t("self.more.placement"),
    placementSub: t("self.more.placement_sub"),
    assessments: t("self.more.assessments"),
    assessmentsSub: t("self.more.assessments_sub"),
    achievements: t("self.more.achievements"),
    achievementsSub: t("self.more.achievements_sub"),
    subscription: t("self.more.subscription"),
    active: t("self.more.active"),
    expired: t("self.more.expired"),
    none: t("self.more.none"),
    saved: t("self.more.saved"),
    savedSub: t("self.more.saved_sub"),
    appearance: t("more.appearance"),
    appearanceSub: t("more.hint.appearance"),
    help: t("self.more.help"),
    helpSub: t("self.more.help_sub"),
    logout: t("auth.logout"),
    ...usePreferencesLinkLabels(),
    ...p.labels,
  };
  const status = p.subStatus === "active" ? L.active : p.subStatus === "expired" ? L.expired : L.none;
  const rows: [IconName, string, string, SelfMorePage][] = [
    ["user", L.profile, L.profileSub, "profile"],
    ["target", L.plan, L.planSub, "plan"],
    ["cal", L.timetable, L.timetableSub, "timetable"],
    ["spark", L.coach, L.coachSub, "coach"],
    ["letters", L.placement, L.placementSub, "placement"],
    ["chart", L.assessments, L.assessmentsSub, "assessments"],
    ["star", L.achievements, L.achievementsSub, "achievements"],
    ["crown", L.subscription, `${p.planName} · ${status}`, "subscription"],
    ["bookmark", L.saved, L.savedSub, "saved"],
    ["bell", L.notifications, L.notificationsSub, "notifications"],
    ["settings", L.preferences, L.preferencesSub, "preferences"],
    ["settings", L.appearance, L.appearanceSub, "appearance"],
    ["help", L.help, L.helpSub, "help"],
  ];
  return (
    <View>
      <View style={{ marginTop: 4, marginBottom: 16 }}>
        <SEyebrow>{L.eyebrow}</SEyebrow>
        <SH1>{p.name}</SH1>
      </View>
      <View>
        {rows.map(([icon, title, sub, page]) => (
          <MenuLink key={page} icon={icon} title={title} subtitle={sub} onPress={() => p.onOpen(page)} />
        ))}
      </View>
      <Section>
        <SBtn label={L.logout} icon="logout" full onPress={p.onLogout} />
      </Section>
    </View>
  );
}
