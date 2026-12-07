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
  const L = { ...defaultLabels, ...usePreferencesLinkLabels(), ...p.labels };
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
