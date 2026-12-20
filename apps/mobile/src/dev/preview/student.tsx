import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { BundleLessonDrawer, bundleLessonDrawerHead } from "../../screens/student/BundleLessonDrawer";
import { ClassroomDrawer, classroomDrawerHead } from "../../screens/student/ClassroomDrawer";
import { ContextSwitcher, type StudentContextId } from "../../screens/student/ContextSwitcher";
import { DeleteAccountDrawer, deleteAccountDrawerHead } from "../../screens/student/DeleteAccountDrawer";
import type { LiveSession } from "../../screens/student/live";
import { MessageDrawer, messageDrawerHead } from "../../screens/student/MessageDrawer";
import { MenuLink, StudentPage } from "../../screens/student/parts";
import { QuranHomework, type QuranHw, type QuranRecording } from "../../screens/student/QuranHomework";
import { StudentBundlePage } from "../../screens/student/StudentBundlePage";
import { StudentClasses } from "../../screens/student/StudentClasses";
import { StudentHome } from "../../screens/student/StudentHome";
import { StudentHomework } from "../../screens/student/StudentHomework";
import { StudentHomeworkPanel } from "../../components/StudentHomeworkPanel";
import { StudentMore } from "../../screens/student/StudentMore";
import { Button } from "../../components/ui";
import { useI18n } from "../../i18n";
import { usePreviewGo, usePreviewNav } from "../previewNav";
import { StudentProgress } from "../../screens/student/StudentProgress";
import { StudentStyleControl } from "../../screens/student/StudentStyleControl";
import { StudentStyleProvider, useStudentColors, type StudentStyle } from "../../screens/student/StudentStyleContext";
import { UploadDrawer, uploadDrawerHead } from "../../screens/student/UploadDrawer";
import type { PreviewPage } from "./types";

const noop = () => undefined;

// ---- zip mock data (madrasti.js) ----
const demoLiveStart = Date.now() - 8 * 60 * 1000;
const courseSessions: LiveSession[] = [
  { id: "q4-session", name: "Monday Quran", teacher: "Ust. Mariam", day: 1, time: "17:00", mins: 60, mode: "Online", status: "scheduled" },
  { id: "a2-session", name: "Wednesday Arabic", teacher: "Mr Khalid", day: new Date().getDay(), time: "18:00", mins: 60, mode: "Online", status: "live", startedAt: demoLiveStart },
  { id: "school-session", name: "Saturday School", teacher: "Al Noor School", day: 6, time: "09:30", mins: 210, mode: "In person", status: "ended" },
];

const lessonLibrary = [
  { id: "arabic-vocab", name: "Arabic vocabulary: family", kind: "H5P · Quiz", subject: "Arabic", mins: 10, question: "Which word means “father”?", choices: ["أب", "أم", "أخت"], answer: 0 },
  { id: "arabic-reading", name: "Reading: short vowels", kind: "H5P · Flashcards", subject: "Arabic", mins: 8, question: "Which mark is the short “a” vowel?", choices: ["Fatha", "Kasra", "Damma"], answer: 0 },
  { id: "quran-revision", name: "Surah Al-Mulk: revision", kind: "Lesson · Reading", subject: "Quran", mins: 12, question: "How many ayahs are in Surah Al-Mulk?", choices: ["20", "30", "40"], answer: 1 },
  { id: "tajweed", name: "Tajweed: clear pronunciation", kind: "H5P · Knowledge check", subject: "Quran", mins: 10, question: "What does Tajweed help you practise?", choices: ["Correct Quran pronunciation", "Mental arithmetic", "Handwriting"], answer: 0 },
];

/** `homeworkBundles` filtered to `recipients.includes('yousef')` (only week50 / Quran Level 4). */
const week50 = { id: "week50", name: "Week 50 · Quran practice", week: 50, className: "Quran Level 4", due: "2026-12-13", lessons: ["quran-revision", "tajweed"], done: [] as string[] };

const quranHomework: QuranHw[] = [
  {
    id: "mulk",
    surah: "Surah Al-Mulk",
    ayahs: "Ayah 1–2",
    due: "Mon 8 Dec",
    teacher: "Ustadh Kareem",
    status: "todo",
    note: "Recite slowly with clear madd.",
    ayat: [
      ["تَبَارَكَ", "الَّذِي", "بِيَدِهِ", "الْمُلْكُ", "وَهُوَ", "عَلَىٰ", "كُلِّ", "شَيْءٍ", "قَدِيرٌ"],
      ["الَّذِي", "خَلَقَ", "الْمَوْتَ", "وَالْحَيَاةَ", "لِيَبْلُوَكُمْ", "أَيُّكُمْ", "أَحْسَنُ", "عَمَلًا", "وَهُوَ", "الْعَزِيزُ", "الْغَفُورُ"],
    ],
  },
  {
    id: "fatiha",
    surah: "Surah Al-Fatiha",
    ayahs: "Ayah 1–3",
    due: "Fri 5 Dec",
    teacher: "Ustadh Kareem",
    status: "submitted",
    note: "Focus on tajweed of the letter ح.",
    ayat: [["بِسْمِ", "اللَّهِ", "الرَّحْمَٰنِ", "الرَّحِيمِ"], ["الْحَمْدُ", "لِلَّهِ", "رَبِّ", "الْعَالَمِينَ"], ["الرَّحْمَٰنِ", "الرَّحِيمِ"]],
  },
];

const studentContexts: { id: StudentContextId; label: string; sub: string }[] = [
  { id: "school", label: "School Student", sub: "Al Noor Weekend School" },
  { id: "tutor", label: "Private Tutor Student", sub: "1:1 Arabic with Ustadha Huda" },
  { id: "self", label: "Self Study Student", sub: "Independent Arabic & Quran" },
];

// ---- preview helpers ----

/** Wraps a page in the student style from `?style=playful|clean` (default clean). */
function Styled({ children }: { children: React.ReactNode }) {
  const q = useLocalSearchParams<{ style?: string }>();
  const [style, setStyle] = useState<StudentStyle>(q.style === "playful" ? "playful" : "clean");
  useEffect(() => setStyle(q.style === "playful" ? "playful" : "clean"), [q.style]);
  return (
    <StudentStyleProvider style={style} onChange={setStyle}>
      {children}
    </StudentStyleProvider>
  );
}

/** Inline stand-in for the shared drawer sheet: `.drawer-head` (title/sub + close) and `.drawer-body`. */
function DrawerFrame({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  const c = useStudentColors();
  return (
    <StudentPage>
      <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 32, backgroundColor: c.bg, overflow: "hidden", marginTop: 8 }}>
        <View style={{ width: 42, height: 5, borderRadius: 9, backgroundColor: c.line, alignSelf: "center", marginTop: 9 }} />
        <View style={{ paddingTop: 8, paddingHorizontal: 18, paddingBottom: 14, flexDirection: "row", gap: 12, alignItems: "flex-start" }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: c.ink }}>{title}</Text>
            <Text style={{ fontSize: 12, lineHeight: 18, color: c.muted, marginTop: 3 }}>{subtitle}</Text>
          </View>
          <Pressable style={{ width: 40, height: 40, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.panel, alignItems: "center", justifyContent: "center" }}>
            <Icon name="close" size={18} color={c.ink} strokeWidth={1.9} />
          </Pressable>
        </View>
        <View style={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 28 }}>{children}</View>
      </View>
    </StudentPage>
  );
}

function HomeworkPage() {
  const [filter, setFilter] = useState<"all" | "interactive" | "quran">("all");
  return (
    <StudentHomework
      bundles={[{ id: week50.id, week: week50.week, name: week50.name, due: week50.due, done: week50.done.length, total: week50.lessons.length }]}
      quran={quranHomework.map(({ id, surah, ayahs, due, status }) => ({ id, surah, ayahs, due, status }))}
      filter={filter}
      onFilter={setFilter}
      onOpenBundle={noop}
      onOpenQuran={noop}
    />
  );
}

/** Simulates `hwStartRec` / `hwStopRec` / `submitQuranHw` so the screen's states can be exercised. */
function QuranPage({ id }: { id: string }) {
  const base = quranHomework.find((q) => q.id === id)!;
  const [hw, setHw] = useState(base);
  const [rec, setRec] = useState<QuranRecording>({ state: "idle", secs: 0 });
  const start = useRef(0);
  useEffect(() => {
    if (rec.state !== "recording") return;
    const t = setInterval(() => setRec((r) => ({ ...r, secs: Math.floor((Date.now() - start.current) / 1000) })), 250);
    return () => clearInterval(t);
  }, [rec.state]);
  return (
    <QuranHomework
      hw={hw}
      recording={rec}
      onBack={noop}
      onStartRec={() => {
        start.current = Date.now();
        setRec({ state: "recording", secs: 0 });
      }}
      onStopRec={() => setRec({ state: "ready", secs: Math.max(1, Math.floor((Date.now() - start.current) / 1000)), hasAudio: true })}
      onSubmit={() => setHw((h) => ({ ...h, status: "submitted" }))}
    />
  );
}

function BundleLessonPage() {
  const l = lessonLibrary.find((x) => x.id === "quran-revision")!;
  const [sel, setSel] = useState<number | null>(null);
  const head = bundleLessonDrawerHead(l.name, l.kind);
  return (
    <DrawerFrame title={head.title} subtitle={head.subtitle}>
      <BundleLessonDrawer question={l.question} choices={l.choices} selected={sel} onSelect={setSel} onComplete={noop} />
    </DrawerFrame>
  );
}

function UploadPage() {
  const [comment, setComment] = useState("");
  return (
    <DrawerFrame {...uploadDrawerHead}>
      <UploadDrawer homeworkTitle="Arabic Reading · Pages 24–28" onPickFile={noop} onDownload={noop} comment={comment} onComment={setComment} onSubmit={noop} />
    </DrawerFrame>
  );
}

function MessagePage() {
  const recipients = ["Al Noor Admin Office", "Ust. Mariam", "Mr Khalid"];
  const [to, setTo] = useState(recipients[0]!);
  const [msg, setMsg] = useState("");
  return (
    <DrawerFrame {...messageDrawerHead}>
      <MessageDrawer recipients={recipients} to={to} onTo={setTo} message={msg} onMessage={setMsg} onSend={noop} />
    </DrawerFrame>
  );
}

function DeletePage() {
  const [v, setV] = useState("");
  return (
    <DrawerFrame {...deleteAccountDrawerHead}>
      <DeleteAccountDrawer value={v} onChange={setV} onConfirm={noop} />
    </DrawerFrame>
  );
}

function ContextPage() {
  const [ctx, setCtx] = useState<StudentContextId>("school");
  return (
    <StudentPage>
      <ContextSwitcher contexts={studentContexts} active={ctx} onSwitch={setCtx} />
    </StudentPage>
  );
}

function StylePage() {
  const q = useLocalSearchParams<{ style?: string }>();
  const [style, setStyle] = useState<StudentStyle>(q.style === "playful" ? "playful" : "clean");
  return (
    <StudentStyleProvider style={style} onChange={setStyle}>
      <StudentPage>
        <StudentStyleControl value={style} onChange={setStyle} />
      </StudentPage>
    </StudentStyleProvider>
  );
}

function StudentHomePreview() {
  const { t } = useI18n();
  return (
    <StudentHome
      eyebrow={t("role.student")}
      title={t("student.hi").replace("{name}", "Yousef")}
      sessions={courseSessions}
      onJoin={noop}
      onCalendar={noop}
      kpis={{ attendance: "96%", homework: "2", quranGoal: "75%" }}
      todo={[
        { id: "reading", icon: "file", tone: "amber", title: "Arabic Reading · Pages 24–28", subtitle: "Due Friday · download worksheet", action: { label: t("student.hw_open"), onPress: noop } },
        { id: "quran", icon: "book", title: "Quran revision", subtitle: "Ayah 19–24 · practice before Monday", chip: { label: t("student.quran") } },
        { id: "feedback", icon: "chart", tone: "blue", title: "Teacher feedback", subtitle: "Great reading · pronunciation note", chip: { label: t("notifications.new"), tone: "blue" } },
      ]}
      onHomework={noop}
      onProgress={noop}
      onRecordings={noop}
      onMessage={noop}
    />
  );
}

function StudentMorePreview() {
  const { t } = useI18n();
  const go = usePreviewGo();
  const nav = usePreviewNav();
  return (
    <View>
      <StudentMore name="Yousef Saleh" documentsTodo={1} onNavigate={go} onPrivacy={() => go("privacy")} />
      <MenuLink icon="book" title={t("more.quran")} subtitle={t("more.hint.quran")} onPress={() => go("quran")} />
      <MenuLink icon="mic" title={t("more.recitation")} subtitle={t("more.recitation_sub")} onPress={() => go("recitation")} />
      <MenuLink icon="spark" title={t("more.self_study")} subtitle={t("more.hint.self_study")} onPress={() => go("self_study")} />
      <MenuLink icon="shield" title={t("more.safety")} subtitle={t("more.safety_sub")} onPress={() => go("safety")} />
      <View style={{ marginTop: 18 }}>
        <Button label={t("auth.logout")} variant="secondary" onPress={() => nav?.logout()} />
      </View>
    </View>
  );
}

const styled = (tab: string, el: () => React.ReactElement): PreviewPage => ({ tab, render: () => <Styled>{el()}</Styled> });

/** Mock-data preview pages for the "student" (school) role. Key = ?page= value; `&style=playful|clean`. */
export const pages: Record<string, PreviewPage> = {
  home: styled("home", () => <StudentHomePreview />),
  classes: styled("classes", () => (
    <StudentClasses
      onCalendar={noop}
      onTestClassroom={noop}
      classes={[
        { id: "q4", name: "Monday Quran", subtitle: "17:00 · Room 2 · Ust. Mariam", chip: { label: "Level 4" }, joinReason: "Join opens shortly before the class starts.", onAbsence: noop },
        { id: "a2", name: "Wednesday Arabic", subtitle: "18:00 · Room 5 · Mr Khalid", tone: "blue", chip: { label: "A2", tone: "blue" }, onJoin: noop, onAbsence: noop },
        { id: "school", name: "Saturday School", subtitle: "09:30–13:00 · Al Noor School", tone: "amber", joinReason: "This class is in person.", onAbsence: noop },
      ]}
    />
  )),
  tasks: styled("homework", () => <StudentHomeworkPanel onChanged={noop} homework={[]} quranSubscribed />),
  homework: styled("homework", () => <HomeworkPage />),
  "quran-homework": styled("homework", () => <QuranPage id="mulk" />),
  "quran-homework-submitted": styled("homework", () => <QuranPage id="fatiha" />),
  bundle: styled("homework", () => (
    <StudentBundlePage
      week={week50.week}
      name={week50.name}
      className={week50.className}
      due={week50.due}
      lessons={week50.lessons.map((id) => {
        const l = lessonLibrary.find((x) => x.id === id)!;
        return { id, name: l.name, kind: l.kind, mins: l.mins, done: week50.done.includes(id) };
      })}
      onBack={noop}
      onOpenLesson={noop}
    />
  )),
  progress: styled("progress", () => (
    <StudentProgress
      course={{ subject: "Quran", subjectLabel: "Quran", title: "Quran Level 4", summary: "Surah Al-Mulk · 18 of 24 ayahs completed", percent: 75 }}
      reports={[
        { id: "autumn", icon: "chart", tone: "blue", title: "Autumn progress report", subtitle: "Published 18 Oct · PDF" },
        { id: "ql3", icon: "file", title: "Quran Level 3 Certificate", subtitle: "Verified certificate · QR ID QL3-2841" },
      ]}
      onDownload={noop}
    />
  )),
  more: styled("more", () => <StudentMorePreview />),
  "context-switcher": styled("more", () => <ContextPage />),
  "style-control": { tab: "more", render: () => <StylePage /> },
  "drawer-upload": styled("home", () => <UploadPage />),
  "drawer-message": styled("home", () => <MessagePage />),
  "drawer-bundle-lesson": styled("homework", () => <BundleLessonPage />),
  "drawer-classroom": styled("home", () => (
    <DrawerFrame {...classroomDrawerHead}>
      <ClassroomDrawer session={courseSessions[1]} />
    </DrawerFrame>
  )),
  "drawer-delete-account": styled("more", () => <DeletePage />),
};
