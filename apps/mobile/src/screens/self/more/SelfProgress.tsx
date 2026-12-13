/**
 * Self Study · Progress — exact port of the zip's `selfProgressPage()`.
 * Presentational: totals, minutes, skills, assessment and Quran marks come in through props.
 */
import React from "react";
import { Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { Chip } from "../../../components/ui";
import type { IconName } from "../../../components/icons/Icon";
import { useTheme } from "../../../theme/ThemeContext";
import { fmt, SBadge, SBadgeGrid, SCard, SHead, SKpi, SMuted, SProgress, SRing, SSectionHead, SStreak, SListRow } from "./parts";

export type SelfAccess = { arabic: boolean; quran: boolean };
export type SelfBadgeItem = { icon: IconName; name: string; earned: boolean };
export type SelfSkill = { key: string; label: string; pct: number };

export type SelfProgressProps = {
  access: SelfAccess;
  /** Completed lessons (Arabic) or practised verses (Quran only). */
  done: number;
  total: number;
  /** Minutes per weekday, Monday first (7 values). */
  minutes: number[];
  /** When false, the week chart is replaced with a one-line note. Measured minutes are not invented. */
  minutesMeasured?: boolean;
  streakDays: number;
  /** Practice skills without Quran revision, in display order. */
  skills: SelfSkill[];
  /** Labels of the two weakest skills. */
  weakSkills: string[];
  /** Monthly assessment taken (`m1` done). */
  monthlyDone: boolean;
  quran: { practised: number; selfReported: number; parentConfirmed: number; surah: string; targetVerses: number; recent: string };
  stars: number;
  badges: SelfBadgeItem[];
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Progress",
  title: "My progress",
  overall: "overall",
  completed: "{done} of {total} completed",
  studied: "{mins} min studied this week",
  streakDays: "{n}-day",
  streak: "streak",
  weekly: "Weekly activity",
  minutes: "minutes",
  minutesUnknown: "Minutes are not measured yet.",
  dayLetters: "MTWTFSS",
  skillPractice: "Skill practice",
  participation: "Participation",
  needsImprovement: "Needs improvement: {skills}",
  noPractice: "No practice recorded yet.",
  assessmentResults: "Assessment results",
  sample: "Sample",
  placementTest: "Placement test",
  placementSub: "Recommended start: Level A1 · Oct 2026",
  placementLevel: "A1",
  monthly: "Monthly assessment · Unit 3",
  monthlyDone: "Completed",
  monthlyNotTaken: "Not taken yet",
  upcoming: "Upcoming",
  quranTitle: "Quran memorisation",
  notVerified: "Not verified",
  practised: "Practised",
  selfReported: "Self-reported",
  parentConfirmed: "Parent-confirmed",
  quranNote: "{surah} · of {total} target verses. Revision: {recent}.",
  starsBadges: "Stars & badges",
  demo: "Sample progress for design preview.",
};

export function SelfProgress(p: SelfProgressProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const overall = p.total > 0 ? Math.round((p.done / p.total) * 100) : 0;
  const mins = p.minutes.reduce((a, b) => a + b, 0);
  const max = Math.max(...p.minutes, 1);
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} />

      <SCard style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <SRing pct={overall} label={L.overall} big />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{fmt(L.completed, { done: p.done, total: p.total })}</Text>
          <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>{fmt(L.studied, { mins })}</Text>
          <SStreak days={fmt(L.streakDays, { n: p.streakDays })} streak={L.streak} />
        </View>
      </SCard>

      <Section>
        <SCard>
          <SSectionHead title={L.weekly} right={<SMuted>{L.minutes}</SMuted>} />
          {/* .self-chart — 128px, gap 16, margin 20/0/36 (20 collapses with the head's 10) */}
          {p.minutesMeasured === false ? (
            <SMuted>{L.minutesUnknown}</SMuted>
          ) : (
          <View style={{ height: 128, flexDirection: "row", gap: 16, marginTop: 10, marginBottom: 36, alignItems: "flex-end" }}>
            {p.minutes.map((m, i) => (
              <View key={i} style={{ flex: 1, height: "100%", justifyContent: "flex-end" }}>
                <View
                  style={{
                    height: `${Math.round((m / max) * 100)}%`,
                    minHeight: 3,
                    borderTopLeftRadius: 6,
                    borderTopRightRadius: 6,
                    backgroundColor: i === 4 ? colors.saffron : colors.brand,
                  }}
                />
                <Text style={{ position: "absolute", bottom: -24, start: 0, end: 0, fontSize: 10, textAlign: "center", color: colors.muted }}>
                  {L.dayLetters[i]}
                </Text>
              </View>
            ))}
          </View>
          )}
        </SCard>
      </Section>

      {p.access.arabic && p.skills.length ? (
        <Section>
          <SCard>
            <SSectionHead title={L.skillPractice} right={<Chip tone="blue">{L.participation}</Chip>} />
            <View style={{ marginTop: 4, marginBottom: 14, gap: 14 }}>
              {p.skills.map((k) => (
                <View key={k.key} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Text style={{ width: 110, fontSize: 10, color: colors.ink }}>{k.label}</Text>
                  <SProgress pct={k.pct} style={{ flex: 1 }} />
                  <Text style={{ width: 35, fontSize: 10, fontWeight: "700", textAlign: "right", color: colors.ink }}>{k.pct}%</Text>
                </View>
              ))}
            </View>
            {p.weakSkills.length ? <SMuted>{fmt(L.needsImprovement, { skills: p.weakSkills.join(", ") })}</SMuted> : null}
          </SCard>
        </Section>
      ) : p.access.arabic ? (
        <Section>
          <SCard>
            <SSectionHead title={L.skillPractice} right={<Chip tone="blue">{L.participation}</Chip>} />
            <SMuted>{L.noPractice}</SMuted>
          </SCard>
        </Section>
      ) : null}

      <Section>
        <SCard>
          <SSectionHead title={L.assessmentResults} right={L.sample ? <Chip tone="blue">{L.sample}</Chip> : undefined} />
          <SListRow icon="target" title={L.placementTest} subtitle={L.placementSub} right={<Chip>{L.placementLevel}</Chip>} />
          {p.monthlyDone ? (
            <SListRow icon="target" tone="blue" title={L.monthly} subtitle={L.monthlyDone} last />
          ) : (
            <SListRow icon="target" tone="amber" title={L.monthly} subtitle={L.monthlyNotTaken} right={<Chip tone="amber">{L.upcoming}</Chip>} last />
          )}
        </SCard>
      </Section>

      {p.access.quran ? (
        <Section>
          <SCard>
            <SSectionHead title={L.quranTitle} right={<Chip tone="amber">{L.notVerified}</Chip>} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <SKpi value={String(p.quran.practised)} label={L.practised} />
              <SKpi value={String(p.quran.selfReported)} label={L.selfReported} />
              <SKpi value={String(p.quran.parentConfirmed)} label={L.parentConfirmed} />
            </View>
            <SMuted>{fmt(L.quranNote, { surah: p.quran.surah, total: p.quran.targetVerses, recent: p.quran.recent })}</SMuted>
          </SCard>
        </Section>
      ) : null}

      <Section>
        <SSectionHead title={L.starsBadges} right={<Text style={{ fontSize: 16, fontWeight: "700", color: colors.ink }}>{p.stars} ⭐</Text>} />
        <SBadgeGrid>
          {p.badges.map((b) => (
            <SBadge key={b.name} icon={b.icon} name={b.name} earned={b.earned} />
          ))}
        </SBadgeGrid>
      </Section>
      {L.demo ? <SMuted demo>{L.demo}</SMuted> : null}
    </View>
  );
}
