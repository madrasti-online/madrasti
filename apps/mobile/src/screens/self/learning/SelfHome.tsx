/**
 * Self Study · Home — exact port of the zip's `selfHome()` (+ `ring`, `selfArt`, `selfWeekStrip`,
 * `selfBadges`). Presentational: data and handlers come in through props.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../../components/icons/Icon";
import { Chip } from "../../../components/ui";
import { useI18n, useRtlFlip } from "../../../i18n";
import { useTheme } from "../../../theme/ThemeContext";
import {
  SCard,
  SEyebrow,
  SH2,
  SListItem,
  SProgress,
  SSection,
  SSectionHead,
  SelfArt,
  SelfDemo,
  SelfHero,
  SelfRing,
  pageDir,
  useSelfShadowSm,
} from "./parts";
import type { SelfAccess, SelfArtKind, SelfBadge, SelfWeekDay } from "./types";

export type SelfHomeCurrentLesson = {
  id: string;
  title: string;
  ar: string;
  art: SelfArtKind;
  mins: number;
  /** Progress through the lesson (zip: 40). */
  pct: number;
  minsLeft: number;
};

export type SelfHomeProps = {
  /** "YS" */
  avatar: string;
  /** "Self Study · Level A1" */
  eyebrow: string;
  /** "Assalamu alaikum, Yousef". Empty hides the greeting row. */
  title: string;
  access: SelfAccess;
  goalMinutes: number;
  goalTarget: number;
  /** "4-day" */
  streak: string;
  /** Current Arabic lesson (`selfCurrentLesson()`), if any. */
  current?: SelfHomeCurrentLesson | null;
  quran: { surah: string; surahAr: string; target: string; recent: string };
  /** Unfinished Quran session. Shown as well as the Arabic bar when both are unfinished. */
  quranBar?: { pct: number; line: string } | null;
  /** "Unit 2 · My family" + progress of the Arabic / Quran subject cards. */
  arabicUnit: string;
  arabicPct: number;
  quranPct: number;
  week: SelfWeekDay[];
  badges: SelfBadge[];
  onOpenLesson: (id: string) => void;
  onStartQuran: (kind: "new" | "revision" | "older") => void;
  onOpenLearn: (tab: "arabic" | "quran") => void;
  onTimetable: () => void;
  onAssessments: () => void;
  onAchievements: () => void;
  /** Preview-only sample line. Real data hides it. */
  showDemo?: boolean;
  /** Daily goal ring. Live home hides it because the lesson is already below. */
  showGoal?: boolean;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  goal: "goal",
  dailyGoal: "Daily goal",
  min: "min",
  todayBoth: "Today: Arabic lesson + 2 Quran verses",
  todayArabic: "Today: Arabic lesson",
  todayQuran: "Today: 2 Quran verses",
  streakSuffix: "streak this week",
  continueLearning: "Continue learning",
  about: "about",
  minLeft: "min left",
  resume: "Resume",
  continueMemorisation: "Continue memorisation",
  memorisationLine: "Today's new verses · Ayah 3–4 · 15 min",
  continue: "Continue",
  arabicLearning: "Arabic Learning",
  quranMemorisation: "Quran Memorisation",
  todaysSession: "Today's session",
  timetable: "Timetable",
  arabic: "Arabic",
  review: "Review",
  today: "Today",
  quranSession: "Quran · Ayah 3–4",
  quranSessionSub: "17:20 · 15 min",
  arabicTime: "17:00",
  comingUp: "Coming up",
  monthlyAssessment: "Monthly assessment",
  monthlyQuranReview: "Monthly Quran review",
  assessmentSubArabic: "Unlocks after Unit 3 · Sat 27 Dec",
  assessmentSubQuran: "Revision checkpoint · Sat 27 Dec",
  upcoming: "Upcoming",
  revision: "Revision",
  revisionSub: "Friday · 10 min",
  thisWeek: "This week",
  open: "Open",
  recentAchievements: "Recent achievements",
  all: "All",
  demo: "Sample learning content for design preview · not real results.",
};

export function SelfHome(p: SelfHomeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const { isRtl } = useI18n();
  const shadow = useSelfShadowSm();
  const pct = Math.min(100, Math.round((p.goalMinutes / p.goalTarget) * 100));
  const cur = p.current;
  const { arabic, quran } = p.access;
  const align = isRtl ? ("right" as const) : ("left" as const);

  const subCard = (kind: "arabic" | "quran") => (
    <Pressable
      key={kind}
      onPress={() => p.onOpenLearn(kind)}
      style={({ pressed }) => [
        {
          flex: 1,
          minWidth: 0,
          minHeight: 150,
          borderWidth: 1,
          borderColor: pressed ? colors.brand : colors.line,
          borderRadius: 20,
          padding: 14,
          gap: 5,
          alignItems: isRtl ? "flex-end" : "flex-start",
          backgroundColor: kind === "arabic" ? colors.skySoft : colors.goodSoft,
        },
        shadow,
        pressed && { transform: [{ translateY: -2 }] },
      ]}
    >
      <Icon name={kind === "arabic" ? "letters" : "book"} size={20} color={colors.brand} strokeWidth={1.8} style={{ marginBottom: 10 }} />
      <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.ink, textAlign: align }}>{kind === "arabic" ? L.arabicLearning : L.quranMemorisation}</Text>
      <Text style={{ fontSize: 10, lineHeight: 14, color: colors.muted, textAlign: align }}>
        {kind === "arabic" ? p.arabicUnit : `${p.quran.surah} · ${p.quran.target}`}
      </Text>
      <SProgress value={kind === "arabic" ? p.arabicPct : p.quranPct} style={{ width: "100%", marginTop: "auto" }} />
    </Pressable>
  );

  return (
    <View>
      {/* .self-greet */}
      {p.title ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 4, marginBottom: 20 }}>
          <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.plumSoft, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 12, fontWeight: "800", color: colors.plum }}>{p.avatar}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <SEyebrow>{p.eyebrow}</SEyebrow>
            <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 24, lineHeight: 27.6, marginTop: 4, color: colors.ink }}>{p.title}</Text>
          </View>
        </View>
      ) : null}

      {/* .self-goal */}
      {p.showGoal === false ? null : (
        <SCard pad={false} style={{ flexDirection: "row", alignItems: "center", gap: 16, padding: 16 }}>
          <SelfRing pct={pct} label={L.goal} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.ink }}>
              {`${L.dailyGoal} · ${p.goalMinutes}/${p.goalTarget} ${L.min}`}
            </Text>
            <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>
              {arabic && quran ? L.todayBoth : arabic ? L.todayArabic : L.todayQuran}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
              <Icon name="flame" size={18} color={colors.saffronInk} strokeWidth={1.9} />
              <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", flexShrink: 1 }}>
                <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.saffronInk }}>{p.streak}</Text>
                <Text style={{ fontSize: 11, color: colors.saffronInk }}>{` ${L.streakSuffix}`}</Text>
              </View>
            </View>
          </View>
        </SCard>
      )}

      {cur && arabic ? (
        <SSection>
          <SelfHero onPress={() => p.onOpenLesson(cur.id)}>
            <SEyebrow onHero>{L.continueLearning}</SEyebrow>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexShrink: 1 }}>
                <SH2 style={{ fontSize: 24, lineHeight: 29, color: colors.onBrand }}>{cur.title}</SH2>
                <Text style={[{ fontSize: 21, lineHeight: 31.5, color: "rgba(255,255,255,0.78)" }, pageDir()]}>{cur.ar}</Text>
              </View>
              <SelfArt kind={cur.art} />
            </View>
            <SProgress value={cur.pct} onHero style={{ marginTop: 18, marginBottom: 12 }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ fontSize: 11, color: colors.onBrand, flexShrink: 1 }}>
                {`${cur.pct}% · ${L.about} ${cur.minsLeft} ${L.minLeft}`}
              </Text>
              <HeroPill icon="play" label={L.resume} />
            </View>
          </SelfHero>
        </SSection>
      ) : null}

      {p.quranBar ? (
        <SSection>
          <SelfHero onPress={() => p.onStartQuran("new")}>
            <SEyebrow onHero>{L.continueMemorisation}</SEyebrow>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexShrink: 1 }}>
                <SH2 style={{ fontSize: 24, lineHeight: 29, color: colors.onBrand }}>{p.quran.surah}</SH2>
                <Text style={[{ fontSize: 21, lineHeight: 31.5, color: "rgba(255,255,255,0.78)" }, pageDir()]}>{p.quran.surahAr}</Text>
              </View>
              <SelfArt kind="school" />
            </View>
            <SProgress value={p.quranBar.pct} onHero style={{ marginTop: 18, marginBottom: 12 }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ fontSize: 11, color: colors.onBrand, flexShrink: 1 }}>
                {`${p.quranBar.pct}% · ${p.quranBar.line}`}
              </Text>
              <HeroPill icon="play" label={L.continue} />
            </View>
          </SelfHero>
        </SSection>
      ) : p.quranBar === undefined && !arabic && quran ? (
        <SSection>
          <SelfHero onPress={() => p.onStartQuran("new")}>
            <SEyebrow onHero>{L.continueMemorisation}</SEyebrow>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <View style={{ flexShrink: 1 }}>
                <SH2 style={{ fontSize: 24, lineHeight: 29, color: colors.onBrand }}>{p.quran.surah}</SH2>
                <Text style={[{ fontSize: 21, lineHeight: 31.5, color: "rgba(255,255,255,0.78)" }, pageDir()]}>{p.quran.surahAr}</Text>
              </View>
              <SelfArt kind="school" />
            </View>
            <SProgress value={35} onHero style={{ marginTop: 18, marginBottom: 12 }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ fontSize: 11, color: colors.onBrand, flexShrink: 1 }}>{L.memorisationLine}</Text>
              <HeroPill icon="play" label={L.continue} />
            </View>
          </SelfHero>
        </SSection>
      ) : null}

      {arabic || quran ? (
        <SSection style={{ flexDirection: isRtl ? "row-reverse" : "row", gap: 10 }}>
          {arabic ? subCard("arabic") : null}
          {quran ? subCard("quran") : null}
        </SSection>
      ) : null}

      <SSection>
        <SCard>
          <SSectionHead title={L.todaysSession} actionLabel={L.timetable} onAction={p.onTimetable} />
          {arabic ? (
            <SListItem
              icon="letters"
              tone="blue"
              title={`${L.arabic} · ${cur ? cur.title : L.review}`}
              sub={`${L.arabicTime} · ${cur ? cur.mins : 10} ${L.min}`}
              right={<Chip tone="blue">{L.today}</Chip>}
              onPress={() => p.onOpenLesson(cur ? cur.id : "l1")}
            />
          ) : null}
          {quran ? (
            <SListItem
              icon="headphones"
              title={L.quranSession}
              sub={L.quranSessionSub}
              right={<Chip>{L.today}</Chip>}
              onPress={() => p.onStartQuran("new")}
            />
          ) : null}
        </SCard>
      </SSection>

      <SSection>
        <SCard>
          <SSectionHead title={L.comingUp} />
          <SListItem
            icon="target"
            tone="amber"
            title={arabic ? L.monthlyAssessment : L.monthlyQuranReview}
            sub={arabic ? L.assessmentSubArabic : L.assessmentSubQuran}
            right={<Chip tone="amber">{L.upcoming}</Chip>}
            onPress={p.onAssessments}
          />
          <SListItem
            icon="repeat"
            tone="violet"
            title={`${L.revision} · ${p.quran.recent}`}
            sub={L.revisionSub}
            onPress={() => p.onStartQuran("revision")}
          />
        </SCard>
      </SSection>

      <SSection>
        <SSectionHead title={L.thisWeek} actionLabel={L.open} onAction={p.onTimetable} />
        <WeekStrip days={p.week} />
      </SSection>

      <SSection>
        <SSectionHead title={L.recentAchievements} actionLabel={L.all} onAction={p.onAchievements} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          {p.badges.slice(0, 3).map((b) => (
            <Badge key={b.name} badge={b} />
          ))}
        </View>
      </SSection>

      {p.showDemo === false ? null : <SelfDemo>{L.demo}</SelfDemo>}
    </View>
  );
}

/** `.btn.on-hero` inside the continue hero (a `<span>`, not a separate tap target). */
function HeroPill({ icon, label }: { icon: "play"; label: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        minHeight: 48,
        borderRadius: 12,
        backgroundColor: colors.onHeroBg,
        paddingVertical: 10,
        paddingHorizontal: 14,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
      }}
    >
      <Icon name={icon} size={18} color={colors.onHeroInk} strokeWidth={1.9} />
      <Text style={{ fontSize: 12, lineHeight: 16.8, fontWeight: "700", color: colors.onHeroInk }}>{label}</Text>
    </View>
  );
}

/** `selfWeekStrip()` — 7 columns, gap 6; day label + 34px square. */
export function WeekStrip({ days }: { days: SelfWeekDay[] }) {
  const { colors } = useTheme();
  const rtlFlip = useRtlFlip();
  return (
    <View style={{ flexDirection: rtlFlip ? "row-reverse" : "row", gap: 6 }}>
      {days.map((d) => {
        const done = d.state === "done";
        const today = d.state === "today";
        const fg = done ? colors.brand : today ? colors.onSelect : colors.muted;
        return (
          <View key={`${d.day}-${d.date ?? ""}`} style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 7 }}>
            <Text style={{ fontSize: 9.17, color: colors.muted }}>{d.day}</Text>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: done ? colors.brandSoft : today ? colors.select : colors.panel,
                borderWidth: today ? 0 : 1,
                borderColor: done ? "transparent" : colors.line,
              }}
            >
              {d.date != null ? (
                <Text style={{ fontSize: 13, fontWeight: "800", color: fg }}>{d.date}</Text>
              ) : done ? (
                <Icon name="check" size={15} color={fg} strokeWidth={1.9} />
              ) : today ? (
                <Icon name="star" size={15} color={fg} strokeWidth={1.9} />
              ) : (
                <Text style={{ fontSize: 11, color: fg }}>·</Text>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** `.self-badge` — saffron-soft tile, 28px icon, 10px name; `.off` = dashed panel at 60%. */
export function Badge({ badge }: { badge: SelfBadge }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        {
          flex: 1,
          minWidth: 0,
          alignItems: "center",
          paddingVertical: 12,
          paddingHorizontal: 6,
          borderRadius: 20,
          backgroundColor: colors.saffronSoft,
          gap: 8,
        },
        !badge.earned && { backgroundColor: colors.panel, borderWidth: 1, borderStyle: "dashed", borderColor: colors.line, opacity: 0.6 },
      ]}
    >
      <Icon name={badge.icon} size={28} color={colors.saffronInk} strokeWidth={1.9} />
      <Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "700", textAlign: "center", color: colors.ink }}>{badge.name}</Text>
    </View>
  );
}