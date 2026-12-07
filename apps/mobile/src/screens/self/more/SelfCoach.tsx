/**
 * Self Study · AI Learning Coach — exact port of the zip's `selfCoach()`.
 * The cards are `.card.pad.self-link`: `.self-link` removes the card border and background,
 * only the "Tip for you" card keeps the card look.
 */
import React from "react";
import { Pressable, Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { Icon, type IconName } from "../../../components/icons/Icon";
import { useTheme } from "../../../theme/ThemeContext";
import { fmt, SBtn, SCard, SEyebrow, SH2, SHead, SHero, SMuted, SelfArt } from "./parts";
import type { SelfAccess } from "./SelfProgress";

export type SelfCoachProps = {
  access: SelfAccess;
  /** Current lesson (selfCurrentLesson()), if any. */
  current?: { id: string; title: string; mins: number } | null;
  /** Labels of the two weakest skills (Arabic access only). */
  weakSkills: string[];
  /** selfQuran.recent, e.g. "Surah Al-Fatiha". */
  recentRevision: string;
  onBack: () => void;
  onStartLesson: (id: string) => void;
  /** openPractice(weak[0] || 'quran') */
  onPractise: () => void;
  /** selfStartQuran('revision') */
  onRevise: () => void;
  onViewPlan: () => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "AI Learning Coach",
  title: "Your study guide",
  back: "Back",
  question: "What should I learn today?",
  finish: "Finish “{title}”",
  thenRevise: ", then revise Ayah 2",
  reviseOnly: "Revise Ayah 2 of Al-Mulk",
  nextLesson: "Recommended next lesson",
  lessonSub: "{title} · {mins} min",
  start: "Start",
  skills: "Skills to practise",
  quranRevision: "Quran revision",
  practise: "Practise",
  upcomingRevision: "Upcoming revision",
  revisionSub: "{recent} · Friday",
  revise: "Revise",
  monthlyGoals: "Monthly goals",
  goalArabic: "Finish Unit 3",
  goalQuran: "Memorise Al-Mulk 1–4",
  viewPlan: "View plan",
  tip: "Tip for you",
  tipText: "Short daily sessions work better than one long one. Try 15 minutes after school.",
  demo: "Guided suggestions only — no open chat.",
};

function CoachCard({
  icon,
  title,
  sub,
  onPress,
  children,
  card = false,
}: {
  icon: IconName;
  title: string;
  sub: string;
  onPress?: () => void;
  children?: React.ReactNode;
  card?: boolean;
}) {
  const { colors } = useTheme();
  const body = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Icon name={icon} size={20} color={colors.brand} strokeWidth={1.9} />
        <Text style={{ fontSize: 14, fontWeight: "700", color: colors.ink, flexShrink: 1 }}>{title}</Text>
      </View>
      <Text style={{ fontSize: 12, color: colors.muted }}>{sub}</Text>
      {children}
    </>
  );
  if (card) return <SCard style={{ alignItems: "flex-start", gap: 12 }}>{body}</SCard>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ padding: 16, alignItems: "flex-start", gap: 12, borderRadius: 16 }}>
      {body}
    </Pressable>
  );
}

export function SelfCoach(p: SelfCoachProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const cur = p.current;
  const weak = p.access.arabic ? p.weakSkills : [];
  const headline = cur ? fmt(L.finish, { title: cur.title }) + (p.access.quran ? L.thenRevise : "") : L.reviseOnly;
  const goals =
    (p.access.arabic ? L.goalArabic : "") + (p.access.arabic && p.access.quran ? " · " : "") + (p.access.quran ? L.goalQuran : "");
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />

      <SHero>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <SelfArt icon="spark" big />
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            <SEyebrow color={colors.saffron}>{L.question}</SEyebrow>
            <SH2 color={colors.onBrand}>{headline}</SH2>
          </View>
        </View>
      </SHero>

      <Section style={{ gap: 10 }}>
        {cur ? (
          <CoachCard icon="book" title={L.nextLesson} sub={fmt(L.lessonSub, { title: cur.title, mins: cur.mins })} onPress={() => p.onStartLesson(cur.id)}>
            <SBtn label={L.start} variant="primary" style={{ alignSelf: "stretch" }} />
          </CoachCard>
        ) : null}
        <CoachCard icon="target" title={L.skills} sub={weak.length ? weak.join(" · ") : L.quranRevision} onPress={p.onPractise}>
          <SBtn label={L.practise} style={{ alignSelf: "stretch" }} />
        </CoachCard>
        {p.access.quran ? (
          <CoachCard icon="repeat" title={L.upcomingRevision} sub={fmt(L.revisionSub, { recent: p.recentRevision })} onPress={p.onRevise}>
            <SBtn label={L.revise} style={{ alignSelf: "stretch" }} />
          </CoachCard>
        ) : null}
        <CoachCard icon="cal" title={L.monthlyGoals} sub={goals} onPress={p.onViewPlan}>
          <SBtn label={L.viewPlan} style={{ alignSelf: "stretch" }} />
        </CoachCard>
        <CoachCard icon="spark" title={L.tip} sub={L.tipText} card />
      </Section>
      <SMuted demo>{L.demo}</SMuted>
    </View>
  );
}
