import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { useTheme } from "../../theme/ThemeContext";
import { AttendanceDrawer } from "../../screens/teacher/AttendanceDrawer";
import { ClassroomDrawer } from "../../screens/teacher/ClassroomDrawer";
import { DeleteAccountDrawer } from "../../screens/teacher/DeleteAccountDrawer";
import { teacherDrawerHeads, workFormLabels, type DrawerHead } from "../../screens/teacher/drawerHeads";
import { LessonHomeworkDrawer } from "../../screens/teacher/LessonHomeworkDrawer";
import { MessageDrawer } from "../../screens/teacher/MessageDrawer";
import { ReportDrawer } from "../../screens/teacher/ReportDrawer";
import { ReviewDrawer } from "../../screens/teacher/ReviewDrawer";
import { SafeguardingDrawer } from "../../screens/teacher/SafeguardingDrawer";
import { StudentNoteDrawer } from "../../screens/teacher/StudentNoteDrawer";
import { TagsDrawer } from "../../screens/teacher/TagsDrawer";
import { TeacherAttendance } from "../../screens/teacher/TeacherAttendance";
import { TeacherBundlePage } from "../../screens/teacher/TeacherBundlePage";
import { TeacherCalendar } from "../../screens/teacher/TeacherCalendar";
import { TeacherClassPage, type ClassFilter } from "../../screens/teacher/TeacherClassPage";
import { TeacherClasses } from "../../screens/teacher/TeacherClasses";
import { TeacherHome } from "../../screens/teacher/TeacherHome";
import { TeacherBundleList, TeacherHomework } from "../../screens/teacher/TeacherHomework";
import { TeacherMore } from "../../screens/teacher/TeacherMore";
import { Button } from "../../components/ui";
import { useI18n } from "../../i18n";
import { MenuLink } from "../../screens/shared/menu";
import { usePreviewGo, usePreviewNav } from "../previewNav";
import { TeacherStudentPage } from "../../screens/teacher/TeacherStudentPage";
import { WorkFormDrawer } from "../../screens/teacher/WorkFormDrawer";
import type {
  CourseSession,
  HomeworkBundle,
  LessonLibraryItem,
  StudentLogEntry,
  StudentTagKey,
  TeacherClass,
} from "../../screens/teacher/types";
import type { PreviewPage } from "./types";

const noop = () => undefined;

function TeacherMorePreview() {
  const { t } = useI18n();
  const go = usePreviewGo();
  const nav = usePreviewNav();
  return (
    <View>
      <TeacherMore name="Mariam Hassan" docsTodo={teacherDocsTodo} onNavigate={go} />
      <MenuLink icon="shield" title={t("more.safety")} subtitle={t("more.safety_sub")} onPress={() => go("safety")} />
      <View style={{ marginTop: 18 }}>
        <Button label={t("auth.logout")} variant="secondary" onPress={() => nav?.logout()} />
      </View>
    </View>
  );
}

/* ---- zip mock data (madrasti.js), verbatim ---- */

const classesData: Record<string, TeacherClass> = {
  q4: {
    id: "q4",
    name: "Quran Level 4",
    time: "Mon 17:00",
    icon: "",
    students: [
      { id: "adam", name: "Adam Noor", att: 78, hw: "6/8", tags: ["attention", "attendance", "homework"] },
      { id: "layla", name: "Layla Karim", att: 92, hw: "7/8", tags: ["reading"] },
      { id: "yousef", name: "Yousef Saleh", att: 98, hw: "8/8", tags: ["star"] },
      { id: "maya", name: "Maya Hasan", att: 88, hw: "5/8", tags: ["homework"] },
      { id: "omar", name: "Omar Ali", att: 95, hw: "8/8", tags: [] },
      { id: "sara", name: "Sara Idris", att: 100, hw: "8/8", tags: ["new"] },
    ],
  },
  a2: {
    id: "a2",
    name: "Arabic A2",
    time: "Wed 18:15",
    icon: "blue",
    students: [
      { id: "hamza", name: "Hamza Rahman", att: 81, hw: "4/7", tags: ["attention", "homework"] },
      { id: "noor", name: "Noor Aziz", att: 96, hw: "7/7", tags: ["star"] },
      { id: "ibrahim", name: "Ibrahim Musa", att: 90, hw: "6/7", tags: ["reading"] },
      { id: "zainab", name: "Zainab Ali", att: 94, hw: "7/7", tags: [] },
    ],
  },
  qa: {
    id: "qa",
    name: "Quran Assessment Group",
    time: "Sat 10:30",
    icon: "amber",
    students: [
      { id: "yahya", name: "Yahya Omar", att: 85, hw: "2/3", tags: ["attention"] },
      { id: "amina", name: "Amina Faris", att: 99, hw: "3/3", tags: ["star"] },
      { id: "bilal", name: "Bilal Hadi", att: 93, hw: "3/3", tags: [] },
    ],
  },
};
const classList = Object.values(classesData);

const lessonLibrary: LessonLibraryItem[] = [
  { id: "arabic-vocab", name: "Arabic vocabulary: family", kind: "H5P · Quiz", subject: "Arabic", mins: 10 },
  { id: "arabic-reading", name: "Reading: short vowels", kind: "H5P · Flashcards", subject: "Arabic", mins: 8 },
  { id: "quran-revision", name: "Surah Al-Mulk: revision", kind: "Lesson · Reading", subject: "Quran", mins: 12 },
  { id: "tajweed", name: "Tajweed: clear pronunciation", kind: "H5P · Knowledge check", subject: "Quran", mins: 10 },
];

const homeworkBundles: HomeworkBundle[] = [
  {
    id: "week50",
    name: "Week 50 · Quran practice",
    week: 50,
    classId: "q4",
    due: "2026-12-13",
    lessons: ["quran-revision", "tajweed"],
    recipients: classesData.q4!.students.map((s) => s.id),
    completion: { adam: ["quran-revision"], layla: ["quran-revision", "tajweed"], yousef: [], maya: [], omar: [], sara: ["quran-revision", "tajweed"] },
  },
  {
    id: "arabic50",
    name: "Week 50 · Arabic foundations",
    week: 50,
    classId: "a2",
    due: "2026-12-13",
    lessons: ["arabic-vocab", "arabic-reading"],
    recipients: classesData.a2!.students.map((s) => s.id),
    completion: { hamza: ["arabic-vocab", "arabic-reading"], noor: [], ibrahim: ["arabic-vocab"], zainab: [] },
  },
];

const demoLiveStart = Date.now() - 8 * 60 * 1000;
const courseSessions: CourseSession[] = [
  { id: "q4-session", name: "Monday Quran", teacher: "Ust. Mariam", day: 1, time: "17:00", mins: 60, mode: "Online", status: "scheduled" },
  { id: "a2-session", name: "Wednesday Arabic", teacher: "Mr Khalid", day: new Date().getDay(), time: "18:00", mins: 60, mode: "Online", status: "live", startedAt: demoLiveStart },
  { id: "school-session", name: "Saturday School", teacher: "Al Noor School", day: 6, time: "09:30", mins: 210, mode: "In person", status: "ended" },
];

/** staffDocs.teacher → 2 missing/expired */
const teacherDocsTodo = 2;

const attendanceNames = ["Yousef Saleh", "Layla Karim", "Adam Noor", "Maya Hasan", "Omar Ali"];

/* ---- preview helpers ---- */

function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const show = (m: string) => {
    setMsg(m);
    setTimeout(() => setMsg(null), 1800);
  };
  return { show, node: msg ? <Toast msg={msg} /> : null };
}

/** `.toast` — solid pill with the saffron ✓ (preview only). */
function Toast({ msg }: { msg: string }) {
  const { colors } = useTheme();
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", zIndex: 40 }}>
      <View style={{ backgroundColor: colors.solid, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 8, maxWidth: "88%" }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: colors.saffron, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 11, color: colors.ink }}>✓</Text>
        </View>
        <Text style={{ color: colors.onSolid, fontSize: 12, fontWeight: "600" }}>{msg}</Text>
      </View>
    </View>
  );
}

/** Inline stand-in for the shared Drawer shell (`.drawer` / `.drawer-head` / `.drawer-body`). */
function DrawerFrame({ head, children }: { head: DrawerHead; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        marginHorizontal: -16,
        marginTop: -8,
        backgroundColor: colors.bg,
        borderTopLeftRadius: 32,
        borderTopRightRadius: 32,
        borderWidth: 1,
        borderColor: colors.line,
      }}
    >
      <View style={{ position: "absolute", top: 9, alignSelf: "center", width: 42, height: 5, borderRadius: 9, backgroundColor: colors.line }} />
      <View style={{ paddingTop: 22, paddingHorizontal: 18, paddingBottom: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, letterSpacing: -0.36, color: colors.ink }}>{head.title}</Text>
          <Text style={{ fontSize: 12, lineHeight: 18, marginTop: 3, color: colors.muted }}>{head.subtitle}</Text>
        </View>
        <Pressable style={{ width: 40, height: 40, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={18} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      </View>
      <View style={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 28 }}>{children}</View>
    </View>
  );
}

function WithToast({ children }: { children: (toast: (m: string) => void) => React.ReactNode }) {
  const t = useToast();
  return (
    <View>
      {children(t.show)}
      {t.node}
    </View>
  );
}

/* ---- stateful page demos (state lives here, screens stay presentational) ---- */

function ClassesDemo({ initialClass = null, initialStudent = null }: { initialClass?: string | null; initialStudent?: string | null }) {
  const t = useToast();
  const [cls, setCls] = useState<string | null>(initialClass);
  const [student, setStudent] = useState<string | null>(initialStudent);
  const [sel, setSel] = useState<string[]>([]);
  const [filter, setFilter] = useState<ClassFilter>("all");
  const [log] = useState<Record<string, StudentLogEntry[]>>({});
  const c = cls ? classesData[cls] : undefined;
  const s = c && student ? c.students.find((x) => x.id === student) : undefined;
  let body: React.ReactNode;
  if (c && s) {
    body = (
      <TeacherStudentPage
        student={s}
        className={c.name}
        log={log[s.id] || []}
        onBack={() => setStudent(null)}
        onAssignWork={() => t.show("openDrawer('hwStudent')")}
        onWriteReport={() => t.show("openDrawer('report')")}
        onEditTags={() => t.show("openDrawer('tags')")}
      />
    );
  } else if (c) {
    body = (
      <TeacherClassPage
        cls={c}
        filter={filter}
        onFilter={setFilter}
        selected={sel}
        onToggleSelect={(id) => setSel((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))}
        onBack={() => {
          setCls(null);
          setStudent(null);
        }}
        onOpenStudent={setStudent}
        onHomeworkAll={() => t.show("openDrawer('hwAll')")}
        onExtraWork={() => t.show("openDrawer('hwExtra')")}
        onToast={t.show}
      />
    );
  } else {
    body = (
      <TeacherClasses
        classes={classList}
        onCalendar={() => t.show("go('calendar')")}
        onOpenClass={(id) => {
          setCls(id);
          setStudent(null);
          setSel([]);
          setFilter("all");
        }}
        onOpenStudent={(cid, sid) => {
          setCls(cid);
          setStudent(sid);
        }}
        onQuickNote={() => t.show("openDrawer('studentNote')")}
        onSafeguarding={() => t.show("openDrawer('safeguarding')")}
      />
    );
  }
  return (
    <View>
      {body}
      {t.node}
    </View>
  );
}

function HomeworkDemo() {
  const t = useToast();
  return (
    <View>
      <TeacherHomework
        bundles={homeworkBundles}
        classes={classesData}
        library={lessonLibrary}
        submissions={[
          { id: "s1", title: "Arabic Reading · Yousef", sub: "Submitted today · PDF" },
          { id: "s2", title: "Surah Al-Mulk · Adam", sub: "Audio submission · 54 sec" },
        ]}
        onCreate={() => t.show("openDrawer('lessonHomework')")}
        onOpenBundle={(id) => t.show(`openBundle('${id}')`)}
        onAssignWork={() => t.show("openDrawer('homework')")}
        onReview={() => t.show("openDrawer('review')")}
        onRevise={() => t.show("Marked: needs revision")}
      />
      {t.node}
    </View>
  );
}

function CalendarDemo() {
  const [day, setDay] = useState(new Date().getDay());
  const t = useToast();
  return (
    <View>
      <TeacherCalendar sessions={courseSessions} day={day} onDay={setDay} onBack={() => t.show("go('account')")} onJoin={() => t.show("openDrawer('classroom')")} />
      {t.node}
    </View>
  );
}

function TagsDemo() {
  const [tags, setTags] = useState<StudentTagKey[]>(["attention", "attendance", "homework"]);
  return (
    <DrawerFrame head={teacherDrawerHeads.tags("Adam Noor")}>
      <TagsDrawer tags={tags} onToggle={(k) => setTags((l) => (l.includes(k) ? l.filter((x) => x !== k) : [...l, k]))} />
    </DrawerFrame>
  );
}

function HomeworkDrawerDemo() {
  const [classId, setClassId] = useState("q4");
  return (
    <WithToast>
      {(toast) => (
        <DrawerFrame head={teacherDrawerHeads.homework()}>
          <WorkFormDrawer
            key={classId}
            target="all"
            submitLabel={workFormLabels.homework}
            classOptions={classList.map((c) => ({ value: c.id, label: c.name }))}
            classId={classId}
            onChangeClass={setClassId}
            onSubmit={(v) => toast(`${v.type} added for ${classesData[classId]!.students.length} students`)}
            onToast={toast}
          />
        </DrawerFrame>
      )}
    </WithToast>
  );
}

const studentOptions = ["Adam Noor", "Layla Karim", "Yousef Saleh"].map((n) => ({ value: n, label: n }));

/** Mock-data preview pages for the "teacher" role. Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  home: {
    tab: "home",
    render: () => (
      <TeacherHome
        title="Good evening, Mariam"
        next={{ title: "Quran Level 4 · 17:00", sub: "24 students · Room 2 · starts in 35 minutes" }}
        kpis={{ classesToday: "3", toReview: "11", messages: "4" }}
        today={[
          { id: "q4", icon: "book", title: "Quran Level 4", sub: "17:00 · Room 2 · 24 students", chip: "Next" },
          { id: "a2", icon: "book", tone: "blue", title: "Arabic A2", sub: "18:15 · Room 5 · 18 students" },
          { id: "pm", icon: "cal", tone: "amber", title: "Parent meeting", sub: "19:30 · Omar Saleh · Online" },
        ]}
        reviewSub="11 submissions waiting"
        onTakeAttendance={noop}
        onOpenClass={noop}
        onFullSchedule={noop}
        onAssignHomework={noop}
        onReview={noop}
        onMessage={noop}
      />
    ),
  },
  classes: { tab: "classes", render: () => <ClassesDemo /> },
  class: { tab: "classes", render: () => <ClassesDemo initialClass="q4" /> },
  student: { tab: "classes", render: () => <ClassesDemo initialClass="q4" initialStudent="adam" /> },
  attendance: {
    tab: "attendance",
    render: () => (
      <TeacherAttendance
        classes={[
          { id: "q4", title: "Quran Level 4", sub: "Today · 17:00 · 24 students", chip: "Not taken", chipTone: "amber" },
          { id: "a2", tone: "blue", title: "Arabic A2", sub: "Today · 18:15 · 18 students", chip: "Upcoming", chipTone: "blue" },
          { id: "sat", title: "Saturday Quran", sub: "Last class · 22 present / 2 absent", chip: "Complete", chipTone: "good" },
        ]}
        onStart={noop}
      />
    ),
  },
  homework: { tab: "homework", render: () => <HomeworkDemo /> },
  bundles: {
    tab: "homework",
    render: () => <TeacherBundleList bundles={homeworkBundles} classes={classesData} library={lessonLibrary} onOpenBundle={noop} />,
  },
  bundle: {
    tab: "bundle",
    render: () => <TeacherBundlePage bundle={homeworkBundles[0]!} cls={classesData.q4!} library={lessonLibrary} onBack={noop} />,
  },
  more: {
    tab: "more",
    render: () => <TeacherMorePreview />,
  },
  calendar: { tab: "calendar", render: () => <CalendarDemo /> },

  "drawer-attendance": {
    tab: "attendance",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.attendance()}>
        <AttendanceDrawer
          students={attendanceNames.map((n, i) => ({ id: n, name: n, sub: i === 2 ? "Previous absence: 1" : "Swipe to mark attendance" }))}
          onSave={noop}
        />
      </DrawerFrame>
    ),
  },
  "drawer-lessonHomework": {
    tab: "homework",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.lessonHomework()}>
            <LessonHomeworkDrawer
              classes={classList}
              library={lessonLibrary}
              onSubmit={(v) => toast(`Demo homework assigned to ${v.recipients.length} students`)}
              onToast={toast}
            />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-homework": { tab: "homework", render: () => <HomeworkDrawerDemo /> },
  "drawer-hwAll": {
    tab: "classes",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.hwAll("Quran Level 4", 6)}>
            <WorkFormDrawer target="all" submitLabel={workFormLabels.hwAll} onSubmit={(v) => toast(`${v.type} added for 6 students`)} onToast={toast} />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-hwExtra": {
    tab: "classes",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.hwExtra(["Adam Noor", "Maya Hasan"])}>
            <WorkFormDrawer target="extra" submitLabel={workFormLabels.hwExtra(2)} onSubmit={(v) => toast(`${v.type} added for 2 students`)} onToast={toast} />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-hwStudent": {
    tab: "classes",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.hwStudent("Adam Noor")}>
            <WorkFormDrawer target="one" submitLabel={workFormLabels.hwStudent("Adam Noor")} onSubmit={(v) => toast(`${v.type} added for Adam Noor`)} onToast={toast} />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-review": {
    tab: "homework",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.review()}>
        <ReviewDrawer fileName="Submission.pdf" fileMeta="Uploaded today · 1.8 MB" onDownload={noop} onSubmit={noop} />
      </DrawerFrame>
    ),
  },
  "drawer-message": {
    tab: "home",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.message()}>
        <MessageDrawer recipients={["Al Noor Admin Office", "Ust. Mariam", "Mr Khalid"].map((n) => ({ value: n, label: n }))} onSend={noop} />
      </DrawerFrame>
    ),
  },
  "drawer-studentNote": {
    tab: "classes",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.studentNote()}>
        <StudentNoteDrawer students={studentOptions} onSave={noop} />
      </DrawerFrame>
    ),
  },
  "drawer-safeguarding": {
    tab: "classes",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.safeguarding()}>
        <SafeguardingDrawer students={studentOptions.slice(0, 2)} onEscalate={noop} />
      </DrawerFrame>
    ),
  },
  "drawer-report": {
    tab: "classes",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.report("Adam Noor")}>
            <ReportDrawer onSave={() => toast("Report added for Adam Noor")} onToast={toast} />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-tags": { tab: "classes", render: () => <TagsDemo /> },
  "drawer-deleteAccount": {
    tab: "more",
    render: () => (
      <WithToast>
        {(toast) => (
          <DrawerFrame head={teacherDrawerHeads.deleteAccount()}>
            <DeleteAccountDrawer onConfirm={() => toast("Account deletion requested (preview)")} onToast={toast} />
          </DrawerFrame>
        )}
      </WithToast>
    ),
  },
  "drawer-classroom": {
    tab: "calendar",
    render: () => (
      <DrawerFrame head={teacherDrawerHeads.classroom()}>
        <ClassroomDrawer session={courseSessions[1]!} />
      </DrawerFrame>
    ),
  },
};
