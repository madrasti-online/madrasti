import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import {
  SelfHome,
  SelfLearn,
  SelfLessonPage,
  SelfLoading,
  SelfLockedState,
  SelfPractice,
  SelfPracticeRun,
  SelfQuranPlayer,
  StudentContextSwitcher,
  type SelfAccess,
  type SelfBadge,
  type SelfLearnTab,
  type SelfLesson,
  type SelfLessonContent,
  type SelfPracticeCategory,
  type SelfQuranPlan,
  type SelfStudentContext,
  type SelfUnit,
  type SelfWeekDay,
} from "../../screens/self/learning";
import { selfStudyBg } from "../../theme/designTokens";
import { useTheme } from "../../theme/ThemeContext";
import { pages as morePages } from "./self-more";
import type { PreviewPage } from "./types";

const noop = () => undefined;

/* ---- zip mock data (madrasti.js), verbatim ---- */

const SELF_PLANS = {
  arabic: { arabic: true, quran: false },
  quran: { arabic: false, quran: true },
  complete: { arabic: true, quran: true },
} as const;
const selfSub = { status: "active" as "active" | "expired", plan: "complete" as keyof typeof SELF_PLANS };

type RawLesson = Omit<SelfLesson, "status">;
const selfUnits: { id: string; title: string; lessons: RawLesson[] }[] = [
  {
    id: "u1",
    title: "Unit 1 · Greetings",
    lessons: [
      { id: "l1", title: "Saying hello", ar: "السَّلامُ عَلَيْكُم", mins: 8, kind: "lesson", art: "wave" },
      { id: "l2", title: "What is your name?", ar: "ما اسْمُكَ؟", mins: 10, kind: "lesson", art: "chat" },
      { id: "c1", title: "Revision checkpoint", ar: "مُراجَعة", mins: 6, kind: "checkpoint", art: "star" },
    ],
  },
  {
    id: "u2",
    title: "Unit 2 · My family",
    lessons: [
      { id: "l3", title: "My family", ar: "عائِلَتي", mins: 12, kind: "lesson", art: "family" },
      { id: "l4", title: "Brother and sister", ar: "أَخي وَأُخْتي", mins: 10, kind: "lesson", art: "family" },
      { id: "c2", title: "Revision checkpoint", ar: "مُراجَعة", mins: 6, kind: "checkpoint", art: "star" },
    ],
  },
  {
    id: "u3",
    title: "Unit 3 · At school",
    lessons: [
      { id: "l5", title: "In the classroom", ar: "في الصَّفِّ", mins: 12, kind: "lesson", art: "school" },
      { id: "l6", title: "My school bag", ar: "حَقيبَتي", mins: 10, kind: "lesson", art: "school" },
      { id: "m1", title: "Monthly assessment", ar: "تَقْييم شَهْري", mins: 20, kind: "assessment", art: "target" },
    ],
  },
];

const selfProgress = {
  done: ["l1", "l2", "c1"],
  stars: 46,
  mistakes: [] as { lesson: string; q: string; answer: string }[],
  practice: { letters: 80, vocab: 60, reading: 45, listening: 70, writing: 20, grammar: 25, games: 50, quran: 65 } as Record<string, number>,
  minutes: [20, 15, 0, 25, 10, 0, 0],
};

const SELF_LESSON_CONTENT: Record<string, SelfLessonContent> = {
  l3: {
    words: [
      ["أُمّي", "my mother"],
      ["أَبي", "my father"],
      ["عائِلَتي", "my family"],
    ],
    explain: "Add ـي to the end of a word to say “my”.",
    q: "How do you say “my father”?",
    choices: ["أُمّي", "أَبي", "أَخي"],
    answer: 1,
  },
};

const selfQuran: SelfQuranPlan = {
  surah: "Surah Al-Mulk",
  surahAr: "سورة المُلك",
  target: "Ayah 1–4",
  today: [2, 3],
  reciter: "Mishary Alafasy",
  recent: "Surah Al-Fatiha",
  older: "Surah Al-Ikhlas · An-Nas",
  verses: [
    ["تَبَارَكَ", "الَّذِي", "بِيَدِهِ", "الْمُلْكُ", "وَهُوَ", "عَلَىٰ", "كُلِّ", "شَيْءٍ", "قَدِيرٌ"],
    ["الَّذِي", "خَلَقَ", "الْمَوْتَ", "وَالْحَيَاةَ", "لِيَبْلُوَكُمْ", "أَيُّكُمْ", "أَحْسَنُ", "عَمَلًا", "وَهُوَ", "الْعَزِيزُ", "الْغَفُورُ"],
    ["الَّذِي", "خَلَقَ", "سَبْعَ", "سَمَاوَاتٍ", "طِبَاقًا", "مَّا", "تَرَىٰ", "فِي", "خَلْقِ", "الرَّحْمَٰنِ", "مِن", "تَفَاوُتٍ", "فَارْجِعِ", "الْبَصَرَ", "هَلْ", "تَرَىٰ", "مِن", "فُطُورٍ"],
    ["ثُمَّ", "ارْجِعِ", "الْبَصَرَ", "كَرَّتَيْنِ", "يَنقَلِبْ", "إِلَيْكَ", "الْبَصَرُ", "خَاسِئًا", "وَهُوَ", "حَسِيرٌ"],
  ],
  marks: [
    { practised: true, self: true, parent: true },
    { practised: true, self: false, parent: false },
    { practised: false, self: false, parent: false },
    { practised: false, self: false, parent: false },
  ],
};

const selfRevision: SelfQuranPlan = {
  surah: "Surah Al-Fatiha",
  surahAr: "سورة الفاتحة",
  reciter: "Mishary Alafasy",
  verses: [
    ["بِسْمِ", "اللَّهِ", "الرَّحْمَٰنِ", "الرَّحِيمِ"],
    ["الْحَمْدُ", "لِلَّهِ", "رَبِّ", "الْعَالَمِينَ"],
    ["الرَّحْمَٰنِ", "الرَّحِيمِ"],
  ],
  marks: Array.from({ length: 3 }, () => ({ practised: false, self: false, parent: false })),
};

const selfOlderRevision: SelfQuranPlan = {
  surah: "Surah Al-Ikhlas",
  surahAr: "سورة الإخلاص",
  reciter: "Mishary Alafasy",
  verses: [
    ["قُلْ", "هُوَ", "اللَّهُ", "أَحَدٌ"],
    ["اللَّهُ", "الصَّمَدُ"],
    ["لَمْ", "يَلِدْ", "وَلَمْ", "يُولَدْ"],
    ["وَلَمْ", "يَكُن", "لَّهُ", "كُفُوًا", "أَحَدٌ"],
  ],
  marks: Array.from({ length: 4 }, () => ({ practised: false, self: false, parent: false })),
};

const RECITERS = ["Mishary Alafasy", "Mahmoud Khalil Al-Husary", "Abdul Basit Abdus Samad"];

const PRACTICE_CATS: [string, string, SelfPracticeCategory["icon"], SelfPracticeCategory["tone"]][] = [
  ["letters", "Letters and sounds", "letters", "blue"],
  ["vocab", "Vocabulary", "book", ""],
  ["reading", "Reading", "file", "amber"],
  ["listening", "Listening", "ear", "violet"],
  ["writing", "Writing", "pen", "rose"],
  ["grammar", "Grammar", "spark", "blue"],
  ["games", "Interactive games", "game", "amber"],
  ["mistakes", "Review previous mistakes", "repeat", "rose"],
  ["quran", "Quran revision", "headphones", ""],
];
const PRACTICE_Q = { q: "Which word means “book”?", choices: ["كِتاب", "قَلَم", "بَيْت"], answer: 0 };
const PRACTICE_QUESTIONS: Record<string, typeof PRACTICE_Q> = {
  letters: { q: "Which letter makes the sound “b”?", choices: ["ب", "ت", "ث"], answer: 0 },
  vocab: PRACTICE_Q,
  reading: { q: "Read بَيْت — choose its meaning.", choices: ["House", "Book", "Door"], answer: 0 },
  listening: { q: "Listen to قَلَم — choose its meaning.", choices: ["Pen", "Book", "House"], answer: 0 },
  writing: { q: "Which spelling means “book”?", choices: ["كِتاب", "تِكاب", "كِبات"], answer: 0 },
  grammar: { q: "Choose “my mother”.", choices: ["أُمّي", "أُمّ", "أَبي"], answer: 0 },
  games: { q: "Match the word: بَيْت", choices: ["House", "Moon", "Book"], answer: 0 },
};

const studentContexts: SelfStudentContext[] = [
  { id: "school", label: "School Student", sub: "Al Noor Weekend School" },
  { id: "tutor", label: "Private Tutor Student", sub: "1:1 Arabic with Ustadha Huda" },
  { id: "self", label: "Self Study Student", sub: "Independent Arabic & Quran" },
];

/* ---- zip helpers (selfAccess, selfLessonStatus, selfWeak ...) ---- */

function access(plan: keyof typeof SELF_PLANS = selfSub.plan, status = selfSub.status): SelfAccess {
  const p = SELF_PLANS[plan];
  return { arabic: status === "active" && p.arabic, quran: status === "active" && p.quran };
}

function units(acc: SelfAccess, done = selfProgress.done): SelfUnit[] {
  const all = selfUnits.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u.id })));
  const cur = all.findIndex((l) => !done.includes(l.id));
  const status = (i: number): SelfLesson["status"] => {
    if (!acc.arabic) return "locked";
    if (done.includes(all[i]!.id)) return "done";
    if (i === cur) return "current";
    return all[i]!.unit === all[cur]?.unit ? "upcoming" : "locked";
  };
  let i = 0;
  return selfUnits.map((u) => ({ id: u.id, title: u.title, lessons: u.lessons.map((l) => ({ ...l, status: status(i++) })) }));
}

function lessonContent(l: RawLesson): SelfLessonContent {
  return (
    SELF_LESSON_CONTENT[l.id] || {
      words: [[l.ar, l.title]],
      explain: "Listen, repeat and read the words aloud.",
      q: "Which one says “" + l.title + "”?",
      choices: [l.ar, "شُكْراً", "مَعَ السَّلامَة"],
      answer: 0,
    }
  );
}

function badges(): SelfBadge[] {
  return [
    { icon: "star", name: "First lesson", earned: true },
    { icon: "flame", name: "4-day streak", earned: true },
    { icon: "book", name: "Al-Fatiha revised", earned: true },
    { icon: "crown", name: "Unit 2 complete", earned: selfProgress.done.includes("c2") },
    { icon: "target", name: "Monthly assessment", earned: selfProgress.done.includes("m1") },
    { icon: "book", name: "Juz progress", earned: false },
  ];
}

const week: SelfWeekDay[] = (["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const).map((day, i) => ({
  day,
  state: (["done", "done", "rest", "done", "today", "next", "rest"] as const)[i]!,
}));

function practiceCats(acc: SelfAccess): { weak: SelfPracticeCategory[]; cats: SelfPracticeCategory[] } {
  const weakIds = acc.arabic
    ? Object.entries(selfProgress.practice)
        .filter(([k]) => k !== "quran")
        .sort((a, b) => a[1] - b[1])
        .slice(0, 2)
        .map(([k]) => k)
    : [];
  const toCat = ([id, label, icon, tone]: (typeof PRACTICE_CATS)[number]): SelfPracticeCategory => ({
    id,
    label,
    icon,
    tone,
    pct: id === "mistakes" ? undefined : selfProgress.practice[id],
    mistakes: id === "mistakes" ? selfProgress.mistakes.length : undefined,
    locked: (id === "quran" && !acc.quran) || (id !== "quran" && !acc.arabic),
    recommended: weakIds.includes(id),
  });
  return {
    weak: weakIds.map((k) => toCat(PRACTICE_CATS.find((c) => c[0] === k)!)),
    cats: PRACTICE_CATS.filter(([k]) => (k === "quran" ? acc.quran : acc.arabic)).map(toCat),
  };
}

/* ---- self-study page background (--m-bg of data-study="self") ---- */

function SelfBg({ children }: { children: React.ReactNode }) {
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

/* ---- stateful preview wrappers (mirror the zip's handlers) ---- */

function HomePreview({ plan = selfSub.plan }: { plan?: keyof typeof SELF_PLANS }) {
  const acc = access(plan);
  const all = units(acc).flatMap((u) => u.lessons);
  const cur = all.find((l) => l.status === "current");
  return (
    <SelfBg>
      <SelfHome
        avatar="YS"
        eyebrow="Self Study · Level A1"
        title="Assalamu alaikum, Yousef"
        access={acc}
        goalMinutes={selfProgress.minutes[4] || 0}
        goalTarget={20}
        streak="4-day"
        current={cur ? { id: cur.id, title: cur.title, ar: cur.ar, art: cur.art, mins: cur.mins, pct: 40, minsLeft: Math.ceil(cur.mins * 0.6) } : null}
        quranBar={acc.quran ? { pct: 35, line: "about 8 min left" } : null}
        quran={{ surah: selfQuran.surah, surahAr: selfQuran.surahAr, target: selfQuran.target!, recent: selfQuran.recent! }}
        arabicUnit="Unit 2 · My family"
        arabicPct={45}
        quranPct={35}
        week={week}
        badges={badges()}
        onOpenLesson={noop}
        onStartQuran={noop}
        onOpenLearn={noop}
        onTimetable={noop}
        onAssessments={noop}
        onAchievements={noop}
      />
    </SelfBg>
  );
}

function LearnPreview({ initialTab, plan = selfSub.plan }: { initialTab: SelfLearnTab; plan?: keyof typeof SELF_PLANS }) {
  const [tab, setTab] = useState<SelfLearnTab>(initialTab);
  const [reciter, setReciter] = useState(selfQuran.reciter);
  const acc = access(plan);
  return (
    <SelfBg>
      <SelfLearn
        tab={tab}
        onTab={setTab}
        access={acc}
        onSeePlans={noop}
        arabic={{
          level: "A1 · Beginner Arabic",
          lessonsDone: selfProgress.done.filter((id) => id.startsWith("l")).length,
          lessonsTotal: 6,
          pct: Math.round((selfProgress.done.length / 9) * 100),
          units: units(acc),
          onOpenLesson: noop,
        }}
        quran={{
          plan: { ...selfQuran, reciter },
          reciters: RECITERS,
          onSetReciter: setReciter,
          onStartQuran: noop,
          onOpenVerse: noop,
          selectedChapter: 67,
          surahs: [
            { chapter: 1, name: "Al-Fatihah", nameAr: "الفاتحة", ayahs: 7, place: "Makkah" },
            { chapter: 2, name: "Al-Baqarah", nameAr: "البقرة", ayahs: 286, place: "Madinah" },
            { chapter: 67, name: "Al-Mulk", nameAr: "الملك", ayahs: 30, place: "Makkah" },
            { chapter: 112, name: "Al-Ikhlas", nameAr: "الإخلاص", ayahs: 4, place: "Makkah" },
            { chapter: 113, name: "Al-Falaq", nameAr: "الفلق", ayahs: 5, place: "Makkah" },
          ],
          onSelectSurah: noop,
        }}
      />
    </SelfBg>
  );
}

function LessonPreview({ lessonId = "l3", initialStep = 0, initialAnswer = null }: { lessonId?: string; initialStep?: number; initialAnswer?: number | null }) {
  const lesson = selfUnits.flatMap((u) => u.lessons).find((l) => l.id === lessonId)!;
  const content = lessonContent(lesson);
  const [step, setStep] = useState(initialStep);
  const [answer, setAnswer] = useState<number | null>(initialAnswer);
  const [playing, setPlaying] = useState(false);
  const [word, setWord] = useState(-1);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
    setWord(-1);
  };
  useEffect(() => stop, []);
  return (
    <SelfBg>
      <SelfLessonPage
        lesson={lesson}
        content={content}
        step={step}
        answer={answer}
        playing={playing}
        word={word}
        onClose={noop}
        onBookmark={noop}
        onListen={() => {
          stop();
          setPlaying(true);
          let i = 0;
          setWord(0);
          timer.current = setInterval(() => {
            i += 1;
            if (i >= content.words.length) stop();
            else setWord(i);
          }, 700);
        }}
        onStep={(d) => {
          stop();
          setStep((s) => Math.max(0, Math.min(2, s + d)));
          setAnswer(null);
        }}
        onAnswer={setAnswer}
        onFinish={noop}
      />
    </SelfBg>
  );
}

function QuranPlayerPreview({ kind = "new" }: { kind?: "new" | "revision" | "older" }) {
  const base = kind === "older" ? selfOlderRevision : kind === "revision" ? selfRevision : selfQuran;
  const [plan, setPlan] = useState<SelfQuranPlan>(base);
  const [verse, setVerse] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [word, setWord] = useState(-1);
  const [repeat, setRepeat] = useState(false);
  const [group, setGroup] = useState(false);
  const [hide, setHide] = useState(false);
  const [reps, setReps] = useState(3);
  const [recording, setRecording] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const live = useRef({ verse, word, repeat, group, reps });
  live.current = { verse, word, repeat, group, reps };

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPlaying(false);
    setWord(-1);
  };
  useEffect(() => stop, []);

  const play = () => {
    if (playing) return stop();
    setPlaying(true);
    let w = 0;
    let v = live.current.verse;
    let pass = 1;
    setWord(0);
    timer.current = setInterval(() => {
      const s = live.current;
      w += 1;
      if (w >= plan.verses[v]!.length) {
        if (s.group) {
          if (v < plan.verses.length - 1) {
            v += 1;
            w = 0;
          } else if (pass < s.reps) {
            pass += 1;
            v = 0;
            w = 0;
          } else return stop();
          setVerse(v);
        } else if (s.repeat && pass < s.reps) {
          pass += 1;
          w = 0;
        } else return stop();
      }
      setWord(w);
    }, 700);
  };

  return (
    <SelfBg>
      <SelfQuranPlayer
        plan={plan}
        verse={verse}
        playing={playing}
        word={word}
        repeat={repeat}
        group={group}
        hide={hide}
        reps={reps}
        recording={recording}
        reciters={RECITERS}
        onClose={noop}
        onBookmark={noop}
        onSetReciter={(r) => setPlan((q) => ({ ...q, reciter: r }))}
        onVerse={(d) => {
          stop();
          setVerse((v) => Math.max(0, Math.min(plan.verses.length - 1, v + d)));
        }}
        onJump={(index) => {
          stop();
          setVerse(index);
        }}
        onWord={(index) => setWord(index)}
        onPlay={play}
        previewTranslation={
          kind === "new"
            ? {
                name: "English",
                lines: [
                  "Blessed is He in whose hand is dominion, and He is over all things competent.",
                  "Who created death and life to test you as to which of you is best in deed — and He is the Exalted in Might, the Forgiving.",
                  "Who created seven heavens in layers. You do not see in the creation of the Most Merciful any inconsistency. So return your vision: do you see any breaks?",
                  "Then return your vision twice again. Your vision will return to you humbled while it is fatigued.",
                ],
              }
            : undefined
        }
        onRepeatMode={(mode) => {
          setRepeat(mode === "one");
          setGroup(mode !== "one");
        }}
        onToggle={(k) => {
          if (k === "repeat") {
            setRepeat((r) => !r);
            if (!repeat) setGroup(false);
          } else if (k === "group") {
            setGroup((g) => !g);
            if (!group) setRepeat(false);
          } else setHide((h) => !h);
        }}
        onReps={setReps}
        onRecord={() => setRecording((r) => !r)}
        onMark={(i, k) =>
          setPlan((q) => ({
            ...q,
            marks: q.marks.map((m, j) => (j === i ? { ...m, [k]: true, ...(k === "self" ? { practised: true } : {}) } : m)),
          }))
        }
      />
    </SelfBg>
  );
}

function PracticePreview({ plan = selfSub.plan }: { plan?: keyof typeof SELF_PLANS }) {
  const acc = access(plan);
  const { weak, cats } = practiceCats(acc);
  return (
    <SelfBg>
      <SelfPractice arabic={acc.arabic} weak={weak} categories={cats} stars={selfProgress.stars} onOpenPractice={noop} />
    </SelfBg>
  );
}

function PracticeRunPreview({ cat = "vocab", mistakes = selfProgress.mistakes }: { cat?: string; mistakes?: typeof selfProgress.mistakes }) {
  const [answer, setAnswer] = useState<number | null>(null);
  const c = PRACTICE_CATS.find((x) => x[0] === cat)!;
  return (
    <SelfBg>
      <SelfPracticeRun
        title={c[1]}
        mode={cat === "mistakes" ? "mistakes" : "question"}
        question={PRACTICE_QUESTIONS[cat] || PRACTICE_Q}
        answer={answer}
        mistakes={mistakes}
        onClose={noop}
        onAnswer={setAnswer}
        onFinish={noop}
        onRetryLesson={noop}
      />
    </SelfBg>
  );
}

function ContextPreview() {
  const [active, setActive] = useState<SelfStudentContext["id"]>("self");
  return (
    <SelfBg>
      <StudentContextSwitcher contexts={studentContexts} active={active} onSwitch={setActive} />
    </SelfBg>
  );
}

const l3 = selfUnits[1]!.lessons[0]!;
const l3c = lessonContent(l3);

/** Mock-data preview pages for the "self" role (Self Study student). Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  home: { tab: "home", render: () => <HomePreview /> },
  "home-quran-only": { tab: "home", render: () => <HomePreview plan="quran" /> },
  "home-arabic-only": { tab: "home", render: () => <HomePreview plan="arabic" /> },
  learn: { tab: "learn", render: () => <LearnPreview initialTab="arabic" /> },
  quran: { tab: "learn", render: () => <LearnPreview initialTab="quran" /> },
  "learn-locked": { tab: "learn", render: () => <LearnPreview initialTab="quran" plan="arabic" /> },
  locked: {
    tab: "learn",
    render: () => (
      <SelfBg>
        <SelfLockedState kind="Arabic Learning" expired onSeePlans={noop} />
      </SelfBg>
    ),
  },
  lesson: { tab: "learn", render: () => <LessonPreview /> },
  "lesson-question": { tab: "learn", render: () => <LessonPreview initialStep={1} /> },
  "lesson-wrong": { tab: "learn", render: () => <LessonPreview initialStep={1} initialAnswer={0} /> },
  "lesson-complete": { tab: "learn", render: () => <LessonPreview initialStep={2} /> },
  "quran-player": { tab: "learn", render: () => <QuranPlayerPreview /> },
  "quran-revision": { tab: "learn", render: () => <QuranPlayerPreview kind="revision" /> },
  "quran-older": { tab: "learn", render: () => <QuranPlayerPreview kind="older" /> },
  practice: { tab: "practice", render: () => <PracticePreview /> },
  "practice-run": { tab: "practice", render: () => <PracticeRunPreview /> },
  "practice-mistakes": { tab: "practice", render: () => <PracticeRunPreview cat="mistakes" /> },
  "practice-mistakes-list": {
    tab: "practice",
    render: () => <PracticeRunPreview cat="mistakes" mistakes={[{ lesson: "l3", q: l3c.q, answer: l3c.choices[l3c.answer]! }]} />,
  },
  loading: { tab: "learn", render: () => <SelfBg><SelfLoading onRetry={noop} /></SelfBg> },
  "context-switcher": { tab: "account", render: () => <ContextPreview /> },
  ...morePages,
};
