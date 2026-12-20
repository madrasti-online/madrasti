/**
 * Mock-data preview pages for Self Study "progress / account" screens (keys prefixed `m-`).
 * Merged into the "self" registry by preview/self.tsx. Data copied verbatim from the zip's
 * madrasti.js (selfSub, SELF_PLANS, selfUnits, selfProgress, selfQuran, PRACTICE_CATS, PLACE_*).
 */
import React, { useState } from "react";
import { Text, View } from "react-native";

import { Drawer } from "../../components/Drawer";
import type { IconName } from "../../components/icons/Icon";
import { SelfAchievements } from "../../screens/self/more/SelfAchievements";
import { SelfAssessments } from "../../screens/self/more/SelfAssessments";
import { SelfCoach } from "../../screens/self/more/SelfCoach";
import { SelfGateDrawer, selfGateDrawerHead } from "../../screens/self/more/SelfGateDrawer";
import { SelfMore, type SelfSubStatus } from "../../screens/self/more/SelfMore";
import { usePreviewGo, usePreviewNav } from "../previewNav";

function usePreviewBack() {
  const nav = usePreviewNav();
  return () => nav?.back();
}
import { SelfNotifications, selfNotificationsDrawer } from "../../screens/self/more/SelfNotifications";
import { SelfPlacement, type PlaceQuestion, type PlaceTestItem } from "../../screens/self/more/SelfPlacement";
import { SelfPlan } from "../../screens/self/more/SelfPlan";
import { SelfProgress } from "../../screens/self/more/SelfProgress";
import { SelfRegistration } from "../../screens/self/more/SelfRegistration";
import { SelfSaved, type SelfSavedItem } from "../../screens/self/more/SelfSaved";
import { SelfHelp } from "../../screens/self/more/SelfHelp";
import { SelfSubscription, type SelfPlanId, type SelfPlanInfo } from "../../screens/self/more/SelfSubscription";
import { SelfTimetable, type SelfDay } from "../../screens/self/more/SelfTimetable";
import { selfParentGate } from "../../screens/self/more/selfNav";
import { selfStudyBg } from "../../theme/designTokens";
import { useTheme } from "../../theme/ThemeContext";
import type { PreviewPage } from "./types";

const noop = () => undefined;
const toast = (msg: string) => console.info(`[toast] ${msg}`);

function SelfMorePreview() {
  const go = usePreviewGo();
  const nav = usePreviewNav();
  return (
    <SelfMore
      name="Yousef Saleh"
      planName={SELF_PLANS[selfSub.plan].name}
      subStatus={selfSub.status}
      onOpen={go}
      onLogout={() => nav?.logout()}
    />
  );
}

function SelfTimetablePreview() {
  return <SelfTimetable access={access} days={timetable} onBack={usePreviewBack()} onOpenSlot={noop} />;
}

function SelfAchievementsPreview() {
  return <SelfAchievements stars={selfProgress.stars} badges={badges} onBack={usePreviewBack()} />;
}

function SelfSavedPreview({ items = false }: { items?: boolean }) {
  return <SelfSaved items={items ? savedSample : []} onBack={usePreviewBack()} onOpen={noop} onExplore={noop} />;
}

function SelfHelpPreview() {
  return <SelfHelp onBack={usePreviewBack()} onContact={() => toast("Support request sent (preview)")} />;
}

function SelfNotificationsPreview() {
  return <SelfNotifications items={notifications} onBack={usePreviewBack()} />;
}

function SelfAssessmentsPreview() {
  return (
    <SelfAssessments
      monthly={{ id: "m1", title: "Monthly assessment", status: lessonStatus("m1") }}
      onBack={usePreviewBack()}
      onOpenLesson={noop}
      onRetakePlacement={noop}
    />
  );
}

function SelfCoachPreview() {
  return (
    <SelfCoach
      access={access}
      current={currentLesson ? { id: currentLesson.id, title: currentLesson.title, mins: currentLesson.mins } : null}
      weakSkills={weak.map(catName)}
      recentRevision={selfQuran.recent}
      onBack={usePreviewBack()}
      onStartLesson={noop}
      onPractise={noop}
      onRevise={noop}
      onViewPlan={noop}
    />
  );
}

const selfSub = { status: "active" as SelfSubStatus, plan: "complete" as SelfPlanId };
const SELF_PLANS: Record<SelfPlanId, SelfPlanInfo> = {
  arabic: {
    name: "Arabic Self Study",
    arabic: true,
    quran: false,
    features: ["Full Arabic learning journey", "Interactive lessons & games", "Monthly Arabic assessments", "AI Learning Coach"],
  },
  quran: {
    name: "Quran Self Study",
    arabic: false,
    quran: true,
    features: ["Personal memorisation plan", "Reciter audio & repetition", "Revision schedule", "Parent confirmation"],
  },
  complete: {
    name: "Complete Learning",
    arabic: true,
    quran: true,
    features: ["Everything in Arabic Self Study", "Everything in Quran Self Study", "Combined timetable", "Priority coach recommendations"],
  },
};
const selfAccess = (kind: "arabic" | "quran", sub = selfSub) => sub.status === "active" && Boolean(SELF_PLANS[sub.plan]?.[kind]);
const access = { arabic: selfAccess("arabic"), quran: selfAccess("quran") };

const selfUnits = [
  {
    id: "u1",
    lessons: [
      { id: "l1", title: "Saying hello", mins: 8 },
      { id: "l2", title: "What is your name?", mins: 10 },
      { id: "c1", title: "Revision checkpoint", mins: 6 },
    ],
  },
  {
    id: "u2",
    lessons: [
      { id: "l3", title: "My family", mins: 12 },
      { id: "l4", title: "Brother and sister", mins: 10 },
      { id: "c2", title: "Revision checkpoint", mins: 6 },
    ],
  },
  {
    id: "u3",
    lessons: [
      { id: "l5", title: "In the classroom", mins: 12 },
      { id: "l6", title: "My school bag", mins: 10 },
      { id: "m1", title: "Monthly assessment", mins: 20 },
    ],
  },
];
const selfProgress = {
  done: ["l1", "l2", "c1"],
  stars: 46,
  saved: [] as string[],
  practice: { letters: 80, vocab: 60, reading: 45, listening: 70, writing: 20, grammar: 25, games: 50, quran: 65 } as Record<string, number>,
  minutes: [20, 15, 0, 25, 10, 0, 0],
};
const selfQuran = {
  surah: "Surah Al-Mulk",
  recent: "Surah Al-Fatiha",
  marks: [
    { practised: true, self: true, parent: true },
    { practised: true, self: false, parent: false },
    { practised: false, self: false, parent: false },
    { practised: false, self: false, parent: false },
  ],
};
const PRACTICE_CATS: [string, string][] = [
  ["letters", "Letters and sounds"],
  ["vocab", "Vocabulary"],
  ["reading", "Reading"],
  ["listening", "Listening"],
  ["writing", "Writing"],
  ["grammar", "Grammar"],
  ["games", "Interactive games"],
  ["mistakes", "Review previous mistakes"],
  ["quran", "Quran revision"],
];
const catName = (k: string) => PRACTICE_CATS.find((c) => c[0] === k)![1];

const allLessons = selfUnits.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u.id })));
function lessonStatus(id: string) {
  const i = allLessons.findIndex((l) => l.id === id);
  if (i < 0) return null;
  if (!access.arabic) return "locked" as const;
  if (selfProgress.done.includes(id)) return "done" as const;
  const cur = allLessons.findIndex((l) => !selfProgress.done.includes(l.id));
  if (i === cur) return "current" as const;
  return allLessons[i]!.unit === allLessons[cur]?.unit ? ("upcoming" as const) : ("locked" as const);
}
const currentLesson = allLessons.find((l) => lessonStatus(l.id) === "current");
const weak = Object.entries(selfProgress.practice)
  .filter(([k]) => k !== "quran")
  .sort((a, b) => a[1] - b[1])
  .slice(0, 2)
  .map(([k]) => k);
const badges: { icon: IconName; name: string; earned: boolean }[] = [
  { icon: "star", name: "First lesson", earned: true },
  { icon: "flame", name: "4-day streak", earned: true },
  { icon: "book", name: "Al-Fatiha revised", earned: true },
  { icon: "crown", name: "Unit 2 complete", earned: selfProgress.done.includes("c2") },
  { icon: "target", name: "Monthly assessment", earned: selfProgress.done.includes("m1") },
  { icon: "book", name: "Juz progress", earned: false },
];

const timetable: SelfDay[] = [
  { name: "Mon", items: [{ kind: "arabic", title: "Arabic · Saying hello", status: "done", target: "l1" }, { kind: "quran", title: "Quran · Ayah 1", status: "done", target: "q" }] },
  { name: "Tue", items: [{ kind: "practice", title: "Vocabulary practice", status: "done", target: "p" }, { kind: "revision", title: "Revision · Al-Fatiha", status: "done", target: "r" }] },
  { name: "Wed", items: [{ kind: "rest", title: "Rest day", status: "rest", target: "" }] },
  { name: "Thu", items: [{ kind: "arabic", title: "Arabic · What is your name?", status: "done", target: "l2" }, { kind: "quran", title: "Quran · Ayah 2", status: "missed", target: "q" }] },
  { name: "Fri", items: [{ kind: "arabic", title: "Arabic · My family", status: "today", target: "l3" }, { kind: "quran", title: "Quran · Ayah 3–4", status: "today", target: "q" }] },
  { name: "Sat", items: [{ kind: "practice", title: "Writing practice", status: "next", target: "p" }, { kind: "assessment", title: "Monthly assessment", status: "next", target: "a" }] },
  { name: "Sun", items: [{ kind: "rest", title: "Rest day", status: "rest", target: "" }] },
];

const PLACE_Q: PlaceQuestion[] = (
  [
    ["Learn", "What would you like to learn?", ["Arabic", "Quran", "Both"]],
    ["Age", "How old is the learner?", ["5–7", "8–10", "11–13", "14+"]],
    ["Home language", "What language is spoken at home?", ["English", "Turkish", "Urdu", "Other"]],
    ["Parents", "Do parents speak Arabic?", ["Yes", "A little", "No"]],
    ["Experience", "Previous Arabic learning?", ["None", "Some", "A lot"]],
    ["Reading", "Can you read Arabic letters?", ["Not yet", "Some letters", "Words", "Sentences"]],
    ["Writing", "Can you write Arabic?", ["Not yet", "Letters", "Words", "Sentences"]],
    ["Help", "Is an adult available to help?", ["Every day", "Sometimes", "Rarely"]],
    ["Goals", "Main learning goal?", ["Read Quran", "Speak Arabic", "School support"]],
    ["Schedule", "Study days and session length", ["3 days · 15 min", "5 days · 15 min", "5 days · 30 min"]],
  ] as [string, string, string[]][]
).map(([key, q, options]) => ({ key, q, options }));
const PLACE_TEST: PlaceTestItem[] = [
  { q: "Which letter is “b”?", c: ["ب", "ت", "ث"], a: 0 },
  { q: "Read: كِتاب — what does it mean?", c: ["Book", "Pen", "House"], a: 0 },
  { q: "Which word means “mother”?", c: ["أُمّ", "أَب", "أَخ"], a: 0 },
];
const PLACE_QURAN_TEST: PlaceTestItem[] = [
  { q: "Which Surah begins بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ followed by الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ?", c: ["Al-Fatiha", "Al-Ikhlas", "An-Nas"], a: 0 },
  { q: "How many verses are in Surah Al-Fatiha?", c: ["7", "4", "6"], a: 0 },
  { q: "Which Surah begins قُلْ هُوَ اللَّهُ أَحَدٌ?", c: ["Al-Ikhlas", "Al-Mulk", "Al-Falaq"], a: 0 },
];

const savedSample: SelfSavedItem[] = [
  { key: "lesson:l1", kind: "lesson", title: "Saying hello" },
  { key: "quran:1", kind: "quran", title: "Surah Al-Mulk · Ayah 2" },
];

/** Opens the "Ask a parent" drawer like selfParentGate() → openDrawer('selfGate'). */
function useGate() {
  const [gate, setGate] = useState<string | null>(null);
  const open = (action: string) => selfParentGate(action, false, setGate);
  const drawer = (
    <Drawer open={gate !== null} title={selfGateDrawerHead.title} subtitle={selfGateDrawerHead.subtitle} onClose={() => setGate(null)}>
      <SelfGateDrawer
        action={gate ?? undefined}
        onSend={() => {
          setGate(null);
          toast("Request sent to your parent (preview)");
        }}
        onClose={() => setGate(null)}
      />
    </Drawer>
  );
  return { open, drawer };
}

function SubscriptionPreview({ status = selfSub.status, asHome = false }: { status?: SelfSubStatus; asHome?: boolean }) {
  const [plan, setPlan] = useState<SelfPlanId>(selfSub.plan);
  const [st, setSt] = useState<SelfSubStatus>(status);
  const gate = useGate();
  return (
    <>
      <SelfSubscription
        plans={SELF_PLANS}
        plan={plan}
        status={st}
        asHome={asHome}
        avatar="YS"
        onBack={usePreviewBack()}
        onParentGate={gate.open}
        onPlacement={noop}
        onSetPlan={setPlan}
        onSetStatus={setSt}
      />
      {gate.drawer}
    </>
  );
}

function PlanPreview() {
  const gate = useGate();
  return (
    <>
      <SelfPlan
        access={access}
        dailyGoal="20 minutes"
        studyDays="Mon, Tue, Thu, Fri, Sat"
        quranTarget="2 new verses a day"
        arabicLevel="A1 · Beginner"
        onBack={usePreviewBack()}
        onChangePlan={gate.open}
      />
      {gate.drawer}
    </>
  );
}

/** Drawer body rendered inline (bordered, `--m-bg`, `.drawer-body` padding) for review. */
function InlineDrawer({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 32, backgroundColor: colors.bg, overflow: "hidden" }}>
      <View style={{ paddingTop: 22, paddingHorizontal: 18, paddingBottom: 14 }}>
        <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink }}>{title}</Text>
        <Text style={{ fontSize: 12, lineHeight: 18, marginTop: 3, color: colors.muted }}>{sub}</Text>
      </View>
      <View style={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 28 }}>{children}</View>
    </View>
  );
}

const notifications = [
  { icon: "star" as const, tone: "amber" as const, title: "4-day streak reached", sub: "Keep learning tomorrow" },
  { icon: "book" as const, tone: "brand" as const, title: "Arabic lesson ready", sub: "My family · Unit 2" },
  { icon: "repeat" as const, tone: "blue" as const, title: "Revision reminder", sub: "Surah Al-Fatiha · Friday" },
];

const placementProps = {
  profile: PLACE_Q,
  arabicTest: PLACE_TEST,
  quranTest: PLACE_QURAN_TEST,
  onClose: noop,
  onListen: () => toast("Audio plays here in the full version"),
  onRegister: noop,
  onSeePlans: noop,
};

/** Student "clean" style page background (`--m-bg: oklch(0.985 0.009 206)`), edge to edge. */
export function StudyBg({ children }: { children: React.ReactNode }) {
  const { resolved } = useTheme();
  return (
    <View
      style={{
        backgroundColor: selfStudyBg[resolved],
        marginHorizontal: -16,
        marginTop: -8,
        marginBottom: -110,
        paddingHorizontal: 16,
        paddingTop: 6,
        paddingBottom: 110,
        minHeight: 844,
      }}
    >
      {children}
    </View>
  );
}

export function withStudyBg(map: Record<string, PreviewPage>): Record<string, PreviewPage> {
  return Object.fromEntries(
    Object.entries(map).map(([k, v]) => [k, { tab: v.tab, render: () => <StudyBg>{v.render()}</StudyBg> }]),
  );
}

export const pages: Record<string, PreviewPage> = withStudyBg({
  "m-progress": {
    tab: "progress",
    render: () => (
      <SelfProgress
        access={access}
        done={access.arabic ? selfProgress.done.length : selfQuran.marks.filter((m) => m.practised).length}
        total={access.arabic ? allLessons.length : selfQuran.marks.length}
        minutes={selfProgress.minutes}
        streakDays={4}
        skills={Object.entries(selfProgress.practice)
          .filter(([k]) => k !== "quran")
          .map(([k, v]) => ({ key: k, label: catName(k), pct: v }))}
        weakSkills={weak.map(catName)}
        monthlyDone={selfProgress.done.includes("m1")}
        quran={{
          practised: selfQuran.marks.filter((m) => m.practised).length,
          selfReported: selfQuran.marks.filter((m) => m.self).length,
          parentConfirmed: selfQuran.marks.filter((m) => m.parent).length,
          surah: selfQuran.surah,
          targetVerses: selfQuran.marks.length,
          recent: selfQuran.recent,
        }}
        stars={selfProgress.stars}
        badges={badges}
      />
    ),
  },
  "m-more": {
    tab: "more",
    render: () => <SelfMorePreview />,
  },
  "m-timetable": {
    tab: "more",
    render: () => <SelfTimetablePreview />,
  },
  "m-coach": {
    tab: "more",
    render: () => <SelfCoachPreview />,
  },
  "m-plan": { tab: "more", render: () => <PlanPreview /> },
  "m-assessments": {
    tab: "more",
    render: () => (
      <SelfAssessmentsPreview />
    ),
  },
  "m-achievements": { tab: "more", render: () => <SelfAchievementsPreview /> },
  "m-saved": { tab: "more", render: () => <SelfSavedPreview /> },
  "m-saved-items": { tab: "more", render: () => <SelfSavedPreview items /> },
  "m-help": { tab: "more", render: () => <SelfHelpPreview /> },
  "m-subscription": { tab: "more", render: () => <SubscriptionPreview /> },
  "m-subscription-none": { tab: "more", render: () => <SubscriptionPreview status="none" /> },
  "m-subscription-expired": { tab: "more", render: () => <SubscriptionPreview status="expired" /> },
  "m-subscription-home": { tab: "home", render: () => <SubscriptionPreview status="none" asHome /> },
  "m-loading": { tab: "more", render: () => <SubscriptionPreview status="loading" /> },
  "m-placement": { tab: "more", render: () => <SelfPlacement {...placementProps} /> },
  "m-placement-test": {
    tab: "more",
    render: () => <SelfPlacement {...placementProps} initial={{ step: 10, answers: { Learn: "Arabic" }, score: 0 }} />,
  },
  "m-placement-result": {
    tab: "more",
    render: () => (
      <SelfPlacement {...placementProps} initial={{ step: 13, answers: { Learn: "Arabic", Schedule: "5 days · 15 min" }, score: 2 }} />
    ),
  },
  "m-registration": {
    tab: "more",
    render: () => <SelfRegistration onBack={noop} onSave={() => toast("Result saved for this preview only")} onInvalid={toast} />,
  },
  "m-notifications": { tab: "more", render: () => <SelfNotificationsPreview /> },
  "m-drawer-notifications": {
    tab: "more",
    render: () => (
      <InlineDrawer title={selfNotificationsDrawer.title} sub={selfNotificationsDrawer.subtitle}>
        <SelfNotifications items={notifications} onBack={noop} />
      </InlineDrawer>
    ),
  },
  "m-drawer-gate": {
    tab: "more",
    render: () => (
      <InlineDrawer title={selfGateDrawerHead.title} sub={selfGateDrawerHead.subtitle}>
        <SelfGateDrawer action="Change the learning plan" onSend={noop} onClose={noop} />
      </InlineDrawer>
    ),
  },
});
