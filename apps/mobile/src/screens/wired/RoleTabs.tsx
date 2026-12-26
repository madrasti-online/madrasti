/**
 * Real-data adapters: the new design screens, fed by the account APIs already loaded in
 * app/(app)/index.tsx. Flows that write data (attendance save, homework, live class, profile,
 * tutor class tools) stay on their working panels.
 */
import { router, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { familyApi, type FamilyChildRow } from "../../api/family";
import { learningApi, type Child, type ClassRow, type Homework, type Invoice, type Message, type ProgressRow } from "../../api/learning";
import { openWebLink, saveProgressReport, type AgendaRole } from "../../api/roleDashboard";
import { opsApi } from "../../api/ops";
import { useAgenda, RoleCalendar } from "./RoleCalendar";
import { dayItems, joinBlockReason, learnerCanJoin, shift, upcomingItems } from "./agendaDates";
import { SchoolClassesPanel } from "./SchoolClassesPanel";
import { ConversationsPanel } from "./ConversationsPanel";
import { InvoicePaymentsPanel } from "./InvoicePaymentsPanel";
import type { ParentBooking, ParentMeeting, TutorOffering, TutorProfit } from "../../api/ops";
import { userMessageFromError } from "../../api/client";
import type { TeacherKind } from "../../api/auth";
import type { AppRole } from "../../theme/colors";
import type { TabId } from "../../components/BottomNav";
import { DocumentsPanel } from "../../components/DocumentsPanel";
import { ParentSchoolExtras } from "../../components/ParentSchoolExtras";
import { PreferencesPanel } from "../../components/PreferencesPanel";
import { RecordingsPanel } from "../../components/RecordingsPanel";
import { LiveClassroomPanel } from "../../components/LiveClassroomPanel";
import { SelfStudyHomePanel } from "../../components/SelfStudyHomePanel";
import { ReportConcernPanel } from "../../components/ReportConcernPanel";
import { SwipeAttendanceRow } from "../../components/SwipeAttendanceRow";
import { Button, Card, Empty } from "../../components/ui";
import { MenuLink } from "../shared/menu";
import { AppearanceScreen } from "../shared/Appearance";
import { ParentAccount } from "../parent/ParentAccount";
import { FamilyManage } from "../parent/FamilyManage";
import { ParentHome } from "../parent/ParentHome";
import { ParentLearn } from "../parent/ParentLearn";
import { ParentFindSchool } from "../parent/ParentFindSchool";
import { ParentChildStudy } from "../parent/ParentChildStudy";
import { TutorStudentHome } from "../tutorstudent/TutorStudentHome";
import { selfStudyApi } from "../../api/selfStudy";
import { StudentHome } from "../student/StudentHome";
import { StudentMore } from "../student/StudentMore";
import { StudentMyLearning } from "../student/StudentMyLearning";
import { StudentLiveProgress } from "../student/StudentLiveProgress";
import { StudentProgress } from "../student/StudentProgress";
import { StudentTasks } from "../student/StudentTasks";
import { StudentStyleProvider, type StudentStyle } from "../student/StudentStyleContext";
import type { LiveSession } from "../student/live";
import { TeacherAttendance } from "../teacher/TeacherAttendance";
import { TeacherHome } from "../teacher/TeacherHome";
import { TeacherMore } from "../teacher/TeacherMore";
import { TutorHome } from "../tutor/TutorHome";
import { TutorMore } from "../tutor/TutorMore";
import { tutorLocale } from "../tutor/sessionLocale";
import { useTheme, type ThemePref } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";

const QURAN = "/quran" as Href;
const RECITATION = "/recitation" as Href;
const PACKS = "/packs" as Href;
const CONNECT = "/(auth)/connect-school" as Href;

type Panel =
  | null
  | "preferences"
  | "appearance"
  | "self_study"
  | "safeguarding";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0]![0]}${parts[1]![0]}` : name.slice(0, 2)).toUpperCase();
}

function greet(name: string, t: (key: string) => string, locale: string) {
  const h = new Date().getHours();
  const key = h < 12 ? "home.good_morning" : h < 17 ? "home.good_afternoon" : "home.good_evening";
  return `${t(key)}${locale === "ar" ? "، " : ", "}${name}`;
}

function money(inv: Invoice) {
  return inv.amount_label || `${(inv.currency || "GBP").toUpperCase()} ${Number(inv.net_amount ?? inv.amount_gbp).toFixed(2)}`;
}

export type RoleTabsProps = {
  tab: TabId;
  setTab: (id: TabId) => void;
  role: AppRole;
  teacherKind: TeacherKind | null;
  isPrivateTutor: boolean;
  isSchoolTeacher: boolean;
  userName: string;
  logout: () => void;
  children_: Child[];
  childId: number | null;
  setChildId: (id: number) => void;
  classes: ClassRow[];
  homework: Homework[];
  progress: ProgressRow[];
  invoices: Invoice[];
  messages: Message[];
  onOpenNotifications: () => void;
  announcements: { id: number; title: string; body: string }[];
  attendance: { date: string; child: string; status: string; session: string }[];
  parentBookings: ParentBooking[];
  parentMeetings: ParentMeeting[];
  bookingBusy: number | null;
  onBooking: (kind: "meeting" | "booking", id: number, status: "Confirmed" | "Declined") => void;
  tutorProfit: TutorProfit | null;
  tutorOfferings: TutorOffering[];
  tutorClassCount: number;
  tutorStudentCount: number;
  reload: () => Promise<void>;
  setError: (m: string) => void;
  refreshKey: number;
  onRoom: (sessionId?:number, classId?:number) => void;
  onTasks: (mode:"publish"|"submissions") => void;
  tutorSessions: React.ReactNode;
  tutorCreate: React.ReactNode;
  onTutorCreate: () => void;
  logClassId: number | null;
  setLogClassId: (id: number) => void;
  roster: { student_id: number; full_name: string }[];
  marks: Record<number, "present" | "absent" | "late">;
  setMarks: React.Dispatch<React.SetStateAction<Record<number, "present" | "absent" | "late">>>;
  savingLog: boolean;
  canSaveLog: boolean;
  onSaveLog: () => void;
  kidSafe?: boolean;
  userIsMuhaffiz?: boolean;
  learningMode?: "school" | "self_study" | "tutor" | null;
  noStudent?: boolean;
};

function scheduledParts(iso?: string | null) {
  const match = (iso || "").match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
  return { date: match?.[1] || "—", time: match?.[2] || "—" };
}

function assessmentWhy(note?: string | null) {
  const text = (note || "").trim();
  return text.replace(/^assessment\b[:\s-]*/i, "").trim() || text || "—";
}

function AssessmentCard({ meeting, t }: { meeting: ParentMeeting; t: (key: string) => string }) {
  const { colors } = useTheme();
  const when = scheduledParts(meeting.starts_at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const join = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await opsApi.meetingJoin(meeting.id);
      await openWebLink(data.classroom_url);
    } catch {
      setError(t("home.assessment_join_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginTop: 12 }}>
      <Text style={{ color: colors.ink, fontWeight: "700" }}>{t("home.assessment")}</Text>
      <Text style={{ color: colors.muted, marginTop: 4 }}>{t("home.assessment_student")}: {meeting.child_name || "—"}</Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>{t("home.assessment_tutor")}: {meeting.teacher_name || "—"}</Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>{t("home.assessment_date")}: {when.date}</Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>
        {t("home.assessment_time")}: {when.time}
        {meeting.timezone ? ` · ${meeting.timezone}` : ""}
      </Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>{t("home.assessment_why")}: {assessmentWhy(meeting.note)}</Text>
      {meeting.can_join ? (
        <View style={{ marginTop: 8 }}>
          <Button label={t("home.assessment_join")} disabled={busy} onPress={() => void join()} />
        </View>
      ) : null}
      {error ? <Text style={{ color: colors.muted, marginTop: 6 }}>{error}</Text> : null}
    </Card>
  );
}

export function RoleTabs(p: RoleTabsProps) {
  const { colors, preference, setPreference } = useTheme();
  const { t, locale, isRtl } = useI18n();
  const { user, childModeChild } = useAuth();
  const [selfKids, setSelfKids] = useState<Array<{ learnerId: number; familyChildId: number | null; userId: number | null; name: string; arabic: boolean; quran: boolean }>>([]);
  const journeys = user?.active_journeys || [];
  const selfStudyOnly =
    p.learningMode === "self_study" ||
    (p.role === "student" && !p.learningMode && journeys.includes("self_study") && !journeys.includes("school"));
  const openStudy = (next: "home" | "learn" | "practice" | "progress") => p.setTab(next);
  const [panel, setPanel] = useState<Panel>(null);
  const studentStyle: StudentStyle = "clean";
  const [contextId, setContextId] = useState("school");
  const [date,setDate] = useState(() => shift(new Date(),0));
  const [filterClass,setFilterClass] = useState<number | null>(null);
  const [reportStatus,setReportStatus] = useState("");
  const [familyKids, setFamilyKids] = useState<FamilyChildRow[]>([]);
  const [familyOnlyId, setFamilyOnlyId] = useState<number | null>(null);
  const [learnStart, setLearnStart] = useState<"hub" | "wizard" | "tutors">("hub");
  const [addChildOpen, setAddChildOpen] = useState(false);
  const role: AgendaRole = p.isPrivateTutor
    ? "tutor"
    : childModeChild
      ? "parent"
      : p.role === "parent" || p.role === "student" || p.role === "teacher"
        ? p.role
        : "teacher";
  const today = new Date();
  const agendaChildId = childModeChild ? childModeChild.studentId ?? null : p.role === "parent" ? p.childId : null;
  const schoolMember = (user?.memberships || []).some((row) => row.role === "student");
  const {agenda,error:agendaError} = useAgenda(role, p.tab === "calendar" ? date : today, p.refreshKey, agendaChildId);
  const todays = dayItems(agenda,today);
  const upcoming = upcomingItems(agenda,today);
  const openCalendar = (classId?: number) => {setDate(shift(new Date(),0));setFilterClass(classId ?? null);p.setTab("calendar");};

  useEffect(() => {
    setPanel(null);
    if (p.tab !== "learn") setLearnStart("hub");
  }, [p.tab, p.role]);

  useEffect(() => {
    if (p.role !== "parent") return;
    void familyApi.list().then(setFamilyKids).catch(() => setFamilyKids([]));
    void selfStudyApi
      .parentChildren()
      .then((res) =>
        setSelfKids(
          (res.children || []).map((row) => ({
            learnerId: row.learner.id,
            familyChildId: row.learner.family_child_id ?? null,
            userId: row.learner.user_id ?? null,
            name: row.learner.display_name,
            arabic: Boolean(row.entitlements?.arabic_access || row.entitlements?.has_active_subscription),
            quran: Boolean(row.entitlements?.quran_access || row.entitlements?.has_active_subscription),
          })),
        ),
      )
      .catch(() => setSelfKids([]));
  }, [p.role, p.refreshKey, p.children_]);

  const first = (p.kidSafe && childModeChild?.name ? childModeChild.name : p.userName).split(" ")[0] || p.userName;
  const child = p.children_.find((c) => c.id === p.childId) || p.children_[0] || null;
  const unpaid = p.invoices.filter(i => (!i.student_name || i.student_name === child?.full_name) && ["Due","Overdue"].includes(i.status));
  const dueHw = p.homework.filter(h => (!h.my_submission || h.my_submission.status === "needs_revision")
    && (!child || ((!h.student_ids || h.student_ids.includes(child.id)) && agenda?.classes.some(c => c.id===h.class_group_id))));
  const goMore = (page: string) => {
    if (page === "notifications") { p.onOpenNotifications(); return; }
    if (page === "messages") {
      p.setTab("messages");
      return;
    }
    if (page === "calendar") {openCalendar();return;}
    if (page === "quran") {
      router.push(QURAN);
      return;
    }
    if (page === "recitation") {
      router.push(RECITATION);
      return;
    }
    if (page === "classes" || page === "recordings" || page === "documents" || page === "school_extras") {
      p.setTab(page as TabId);
      return;
    }
    if (page === "availability") {
      p.setTab("availability");
      return;
    }
    if (page === "market") {
      p.setTab("market");
      return;
    }
    if (page === "profit" || page === "cashout" || page === "bank") {
      p.setTab(page === "profit" ? "progress" : page);
      return;
    }
    if (page === "privacy") {
      p.setTab("account");
      return;
    }
    if (
      page === "preferences" ||
      page === "appearance" ||
      page === "self_study" ||
      page === "safeguarding"
    ) {
      setPanel(page);
    }
  };

  const extras = (
    <View>
      {p.isPrivateTutor ? (
        <MenuLink icon="file" title={t("nav.tasks")} subtitle={tutorLocale(locale).tasksSub} onPress={() => p.setTab("homework")} />
      ) : null}
      {p.role !== "teacher" && p.role !== "parent" && p.role !== "student" ? (
        <>
          <MenuLink icon="book" title={t("more.quran")} subtitle={t("more.hint.quran")} onPress={() => router.push(QURAN)} />
          <MenuLink icon="mic" title={t("more.recitation")} subtitle={t("more.recitation_sub")} onPress={() => router.push(RECITATION)} />
        </>
      ) : null}
      {p.userIsMuhaffiz ? (
        <MenuLink icon="headphones" title={t("more.recitation_inbox")} subtitle={t("more.recitation_inbox_sub")} onPress={() => router.push(RECITATION)} />
      ) : null}
      {p.userIsMuhaffiz && !p.kidSafe ? (
        <MenuLink icon="money" title={t("more.packs")} subtitle={t("more.packs_sub")} onPress={() => router.push(PACKS)} />
      ) : null}
      {p.role === "parent" || p.role === "student" || p.kidSafe ? null : (
        <MenuLink icon="shield" title={t("more.safety")} subtitle={t("more.safety_sub")} onPress={() => setPanel("safeguarding")} last={p.kidSafe} />
      )}
      {p.kidSafe || (p.role === "student" && selfStudyOnly) ? null : (
        <View style={{ marginTop: 18 }}>
          <Button label={t("auth.logout")} variant="secondary" onPress={p.logout} />
        </View>
      )}
    </View>
  );

  const sub = panel ? (
    <View>
      {panel === "preferences" ? <PreferencesPanel hideAppearance={Boolean(p.kidSafe)} /> : null}
      {panel === "self_study" && p.role !== "teacher" ? <SelfStudyHomePanel /> : null}
      {panel === "safeguarding" ? <ReportConcernPanel simplified={p.role === "student"} /> : null}
      {panel === "appearance" ? (
        <AppearanceScreen
          theme={preference}
          onThemeChange={(v: ThemePref) => setPreference(v)}
          studentStyle={undefined}
          onStudentStyleChange={undefined}
          onBack={() => setPanel(null)}
        />
      ) : null}
      {panel !== "appearance" ? (
        <Button label={t("onboarding.back")} variant="secondary" onPress={() => setPanel(null)} />
      ) : null}
    </View>
  ) : null;

  let body: React.ReactNode = null;

  if (p.kidSafe && childModeChild && p.tab === "home" && (p.learningMode === "self_study" || (!p.learningMode && childModeChild.self && !childModeChild.school))) {
    body = <ParentChildStudy child={childModeChild} homework={p.homework} mode={p.learningMode || "self_study"} />;
  } else if (p.kidSafe && childModeChild && p.tab === "home" && p.learningMode === "tutor") {
    const tutorHit = p.parentBookings.find((b) => b.student_name === childModeChild.name && !/declin|cancel/i.test(b.status || ""));
    const nextTutor = upcoming.find((row) => row.session?.offering_id) || upcoming[0];
    body = (
      <TutorStudentHome
        avatar={(childModeChild.name.trim()[0] || "?").toUpperCase()}
        title={tutorHit?.offering || t("parent.mode_tutor")}
        nextLesson={nextTutor ? `${nextTutor.title} · ${nextTutor.time}` : tutorHit?.requested_slot || t("parent.tutor_today")}
        tutorNotes={tutorHit?.status || t("parent.tutor_today")}
        onCalendar={() => openCalendar()}
        onProgress={() => p.setTab("progress")}
      />
    );
    body = (
      <View>
        {body}
        <View style={{ marginTop: 12 }}>
          <LiveClassroomPanel mode="student" embedded />
        </View>
      </View>
    );
  } else if (p.tab === "home" && p.role === "parent" && p.noStudent) {
    if (p.learningMode === "tutor") {
      body = (
        <View>
          <TutorStudentHome
            avatar={(p.userName.trim()[0] || "?").toUpperCase()}
            title={t("parent.mode_tutor")}
            nextLesson={t("parent.tutor_today")}
            tutorNotes={t("parent.find_tutor")}
            onCalendar={() => openCalendar()}
            onProgress={() => p.setTab("progress")}
          />
          <View style={{ marginTop: 12 }}>
            <LiveClassroomPanel mode="student" embedded />
          </View>
          <View style={{ marginTop: 12 }}>
            <Button label={t("parent.find_tutor")} onPress={() => p.setTab("find_tutor")} />
          </View>
        </View>
      );
    } else if (p.learningMode === "school") {
      body = <ParentFindSchool onBack={() => p.setTab("home")} onJoin={() => router.push(CONNECT)} />;
    } else {
      body = <SelfStudyHomePanel section="home" onSection={openStudy} />;
    }
  } else if (p.tab === "home" && p.role === "parent") {
    const familyOnly = familyOnlyId ? familyKids.find((f) => f.id === familyOnlyId) : null;
    const selectedName = familyOnly?.full_name || child?.full_name || "";
    const selfHit = selfKids.find(
      (r) =>
        (familyOnly && r.familyChildId === familyOnly.id) ||
        (child?.family_child_id && r.familyChildId === child.family_child_id) ||
        (child?.user_id && r.userId === child.user_id),
    );
    const tutorHit = p.parentBookings.find((b) => b.student_name === selectedName && !/declin|cancel/i.test(b.status || ""));
    const paths = [
      ...(child && !familyOnly
        ? [{ id: "school" as const, title: child.school_name || "School", sub: child.class_name || "Homework and attendance" }]
        : familyOnly?.schools?.length
          ? [{ id: "school" as const, title: familyOnly.schools[0]!.name, sub: "School" }]
          : []),
      ...(selfHit
        ? [{ id: "self" as const, title: "Self study", sub: selfHit.quran && !selfHit.arabic ? "Quran · daily plan" : "Arabic · personal plan" }]
        : []),
      ...(tutorHit
        ? [{ id: "tutor" as const, title: tutorHit.offering, sub: tutorHit.status || "Tutor" }]
        : []),
    ].filter((path) => {
      if (p.learningMode === "school") return path.id === "school";
      if (p.learningMode === "self_study") return path.id === "self";
      if (p.learningMode === "tutor") return path.id === "tutor";
      return true;
    });
    const schoolToday = todays.filter((row) => row.classId || row.session?.class_group_id);
    const schoolUpcoming = upcoming.filter((row) => row.classId || row.session?.class_group_id);
    const todayRow = (p.learningMode === "school" || !p.learningMode ? schoolToday[0] : todays[0]) || null;
    body = (
      <View>
        <ParentHome
          eyebrow={t("parent.workspace")}
          title={greet(first, t, locale)}
          children_={[
            ...p.children_.map((c) => ({
              id: String(c.id),
              name: c.full_name,
              age: c.year_label || c.class_name || c.school_name,
              avatar: initials(c.full_name),
              tone: (c.id % 2 ? "violet" : "brand") as "violet" | "brand",
            })),
            ...familyKids
              .filter((f) => !p.children_.some((c) => c.family_child_id === f.id))
              .map((f) => ({
                id: `f-${f.id}`,
                name: f.full_name,
                age: f.username || "Family",
                avatar: initials(f.full_name),
                tone: "brand" as const,
              })),
          ]}
          childId={familyOnlyId ? `f-${familyOnlyId}` : String(child?.id || "")}
          onSelectChild={(id) => {
            if (id.startsWith("f-")) {
              setFamilyOnlyId(Number(id.slice(2)));
            } else {
              setFamilyOnlyId(null);
              p.setChildId(Number(id));
            }
          }}
          onManage={() => p.setTab("children")}
          onAdd={() => {
            setAddChildOpen(true);
            p.setTab("children");
          }}
          childName={selectedName}
          paths={paths}
          today={
            p.learningMode === "self_study"
              ? selfHit
                ? t("parent.self_lesson")
                : t("parent.no_path")
              : p.learningMode === "tutor"
                ? tutorHit?.offering || t("parent.tutor_today")
                : todayRow
                  ? `${todayRow.title} · ${todayRow.time}`
                  : agendaError || (agenda ? t("parent.no_class_today") : t("common.loading"))
          }
          onStartSchool={() => router.push(CONNECT)}
          onStartSelf={() => {
            setLearnStart("wizard");
            p.setTab("learn");
          }}
          onStartTutor={() => p.setTab("find_tutor")}
          mode={p.learningMode}
        />
        {(p.learningMode === "school" || !p.learningMode) && schoolUpcoming.length
          ? schoolUpcoming.slice(0, 4).map((row) => {
              const canJoin = learnerCanJoin(row.session);
              return (
                <Card key={row.key} style={{ marginTop: 12 }}>
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>{row.title}</Text>
                  <Text style={{ color: colors.muted, marginTop: 4 }}>
                    {[row.time, row.detail].filter(Boolean).join(" · ")}
                  </Text>
                  <View style={{ marginTop: 8 }}>
                    {canJoin && row.session ? (
                      <Button label={t("student.join")} onPress={() => p.onRoom(row.session!.id, row.classId ?? undefined)} />
                    ) : (
                      <Button label={t("nav.calendar")} variant="secondary" onPress={() => openCalendar(row.classId ?? undefined)} />
                    )}
                  </View>
                </Card>
              );
            })
          : (p.learningMode === "school" || !p.learningMode) ? (
            <View style={{ marginTop: 12 }}>
              <Button label={t("parent.open_class")} variant="secondary" onPress={() => openCalendar()} />
            </View>
          ) : null}
        {p.learningMode === "tutor" ? (
          <View style={{ marginTop: 12 }}>
            <LiveClassroomPanel mode="student" embedded />
          </View>
        ) : null}
        {p.parentMeetings
          .filter((m) => (m.note || "").toLowerCase().startsWith("assessment") && m.status !== "Declined" && m.status !== "Cancelled")
          .map((m) => (
            <AssessmentCard key={`a-${m.id}`} meeting={m} t={t} />
          ))}
        {p.parentMeetings
          .filter((m) => m.status === "Pending" && !(m.note || "").toLowerCase().startsWith("assessment"))
          .map((m) => (
            <Card key={`m-${m.id}`} style={{ marginTop: 12 }}>
              <Text style={{ color: colors.ink, fontWeight: "700" }}>{t("home.parents_evening")}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {[m.child_name, m.starts_at?.slice(0, 16), m.format].filter(Boolean).join(" · ")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <Button label={t("home.confirm")} disabled={p.bookingBusy === m.id} onPress={() => p.onBooking("meeting", m.id, "Confirmed")} />
                <Button label={t("home.decline")} variant="secondary" disabled={p.bookingBusy === m.id} onPress={() => p.onBooking("meeting", m.id, "Declined")} />
              </View>
            </Card>
          ))}
        {p.parentBookings
          .filter((b) => b.status === "Pending" || b.status === "AwaitingPayment")
          .map((b) => (
            <Card key={`b-${b.id}`} style={{ marginTop: 12 }}>
              <Text style={{ color: colors.ink, fontWeight: "700" }}>{b.offering}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{[b.student_name, b.requested_slot].filter(Boolean).join(" · ")}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>
                {b.status === "AwaitingPayment" ? t("parent.pay_booking") : t("parent.booking_waiting")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                {b.status === "AwaitingPayment" && (b.pay_url || b.payment?.pay_url) ? (
                  <Button
                    label={t("parent.booking_pay")}
                    onPress={() => {
                      void openWebLink(b.pay_url || b.payment?.pay_url).catch(() => undefined);
                    }}
                  />
                ) : null}
                <Button label={t("home.decline")} variant="secondary" disabled={p.bookingBusy === b.id} onPress={() => p.onBooking("booking", b.id, "Declined")} />
              </View>
            </Card>
          ))}
      </View>
    );
  } else if (p.tab === "home" && p.isSchoolTeacher) {
    const next = upcoming.find(r=>r.session?.status === "live") || upcoming[0];
    const inPerson = !!next?.session && next.session.delivery_mode !== "online";
    const reviews = p.homework.reduce((n,h)=>n+(h.submission_count || 0),0);
    body = (
      <View>
        <TeacherHome
          title={greet(first, t, locale)}
          next={{
            title: next?.title || (agenda ? "No upcoming class" : "Timetable"),
            sub: next ? [new Date(next.start).toLocaleDateString(),next.time,next.detail].filter(Boolean).join(" · ") : agendaError || (agenda ? "Nothing on the timetable" : "Loading…"),
          }}
          kpis={{
            classesToday: agenda ? String(todays.filter(r=>r.session?.status!=="cancelled").length) : "—",
            toReview: String(reviews),
            messages: String(p.messages.length),
          }}
          today={todays.map((c) => ({
            id: c.key,
            title: c.title,
            sub: [c.time,c.detail].join(" · "),
            icon: "book" as const,
            chip: c.session?.status,
          }))}
          labels={{toReview:"Submissions",openClass:inPerson?"View timetable":next?.session?.status==="live"?"Join class":"Start online class",assignHomeworkSub:"Create a class task"}}
          reviewSub={`${reviews} submissions`}
          onTakeAttendance={() => {if(next?.classId)p.setLogClassId(next.classId);p.setTab("attendance");}}
          onOpenClass={() => inPerson ? openCalendar(next?.classId ?? undefined) : p.onRoom(next?.session?.id,next?.classId ?? undefined)}
          onFullSchedule={() => openCalendar()}
          onAssignHomework={() => p.onTasks("publish")}
          onReview={() => p.onTasks("submissions")}
          onMessage={() => p.setTab("messages")}
        />
      </View>
    );
  } else if (p.tab === "home" && p.isPrivateTutor) {
    const L = tutorLocale(locale);
    const amount = p.tutorProfit ? `${p.tutorProfit.currency.toUpperCase()} ${p.tutorProfit.available_balance.toLocaleString(locale, {
      minimumFractionDigits: 2, maximumFractionDigits: 2,
    })}` : "—";
    body = (
      <View>
        <TutorHome
          tutorName={first}
          classes={[]}
          classCounts={{active:p.tutorOfferings.filter(o=>o.status!=="Archived").length,listed:p.tutorOfferings.filter(o=>o.status==="Live").length}}
          todaySessions={[]}
          expectedText={amount}
          labels={L}
          direction={isRtl ? "rtl" : "ltr"}
          formatCount={value => L.number.format(value)}
          summaryText={`${L.classes}: ${L.number.format(p.tutorClassCount)} · ${L.studentsBooked}: ${L.number.format(p.tutorStudentCount)}`}
          showDemoNote={false}
          onCreateClass={p.onTutorCreate}
          onProfit={() => p.setTab("progress")}
          onCalendar={() => openCalendar()}
          onClasses={() => p.setTab("classes")}
          onMarket={() => p.setTab("market")}
          sessionsContent={p.tutorSessions}
        />
        {p.tutorCreate}
      </View>
    );
  } else if (p.tab === "home" && p.role === "student") {
    const hasSchool = (agenda?.classes.length ?? 0) > 0 || Boolean(childModeChild?.school) || schoolMember || journeys.includes("school");
    const homeMode =
      p.learningMode === "self_study"
        ? "self"
        : p.learningMode === "tutor"
          ? "tutor"
          : p.learningMode === "school" || hasSchool
            ? "school"
            : agenda && !hasSchool
              ? "self"
              : "school";
    const liveSessions: LiveSession[] = upcoming.map(c => ({
      id: c.session ? String(c.session.id) : c.key,
      name: c.title,
      teacher: c.session?.host_name || "",
      day: new Date(c.start).getDay(),
      time: `${new Date(c.start).toLocaleDateString()} · ${c.time}`,
      mode: c.session ? c.session.delivery_mode==="online" ? "Online" : "In person" : undefined,
      startedAt: c.session?.started_at ? Date.parse(c.session.started_at) : undefined,
      joinable: learnerCanJoin(c.session),
      joinReason: joinBlockReason(c.session) || undefined,
      status: c.session?.status === "live" ? "live" : "scheduled",
    }));
    const sessions: LiveSession[] = liveSessions;
    const hwStatus = (status?: string | null) => {
      const key = `student.hw_${status || "open"}`;
      const label = t(key);
      return label === key ? status || t("student.hw_open") : label;
    };
    body = homeMode === "self" ? (
      <SelfStudyHomePanel
        section="home"
        onSection={openStudy}
        learnerId={childModeChild?.learnerId}
        childName={childModeChild?.name}
      />
    ) : homeMode === "tutor" ? (
      <View>
        <TutorStudentHome
          avatar={(first.trim()[0] || "?").toUpperCase()}
          title={t("parent.mode_tutor")}
          nextLesson={t("parent.tutor_today")}
          tutorNotes={t("parent.mode_tutor")}
          onCalendar={() => openCalendar()}
          onProgress={() => p.setTab("progress")}
        />
        <View style={{ marginTop: 12 }}>
          <LiveClassroomPanel mode="student" embedded />
        </View>
      </View>
    ) : (
      <View>
        {agendaError ? <Text style={{color:colors.rose}}>{agendaError}</Text>:null}
        <StudentHome
          eyebrow={t("role.student")}
          title={t("student.hi").replace("{name}", first)}
          sessions={sessions}
          onJoin={id => p.onRoom(Number(id))}
          onCalendar={() => openCalendar()}
          kpis={{
            attendance: agenda?.attendance_percent == null ? "—" : `${agenda.attendance_percent}%`,
            homework: String(p.homework.length),
            quranGoal: "—",
          }}
          todo={p.homework.slice(0, 4).map((h) => ({
            id: String(h.id),
            icon: "file" as const,
            title: h.title,
            subtitle: [h.class_name, h.due_on].filter(Boolean).join(" · "),
            chip: { label: hwStatus(h.my_submission?.status), tone: h.my_submission?.status === "returned" ? ("good" as const) : ("amber" as const) },
          }))}
          onHomework={() => p.setTab("homework")}
          onProgress={() => p.setTab("progress")}
          onRecordings={() => p.setTab("recordings")}
          onMessage={() => p.setTab("messages")}
        />
      </View>
    );
  } else if ((p.tab === "learn" || p.tab === "find_tutor") && p.role === "parent" && p.noStudent && p.learningMode === "self_study" && p.tab === "learn") {
    body = <SelfStudyHomePanel section="learn" onSection={openStudy} />;
  } else if ((p.tab === "learn" || p.tab === "find_tutor") && p.role === "parent") {
    body = (
      <ParentLearn
        schoolChildren={p.children_}
        selectedStudentId={p.childId}
        selectedFamilyChildId={familyOnlyId}
        bookings={p.parentBookings}
        homework={p.homework}
        onSelectStudent={(id) => {
          setFamilyOnlyId(null);
          p.setChildId(id);
        }}
        onSelectFamilyChild={setFamilyOnlyId}
        onManage={() => p.setTab("children")}
        onOpenCalendar={() => openCalendar()}
        onReload={() => void p.reload()}
        startView={p.tab === "find_tutor" || p.learningMode === "tutor" ? "tutors" : learnStart}
        focusMode={p.learningMode}
      />
    );
  } else if (p.tab === "find_school" && p.role === "parent") {
    body = <ParentFindSchool onBack={() => p.setTab("more")} onJoin={() => router.push(CONNECT)} />;
  } else if (p.tab === "children" && p.role === "parent") {
    body = (
      <View>
        <Button label={t("parent.back_home")} variant="secondary" onPress={() => p.setTab("home")} />
        <FamilyManage
          addOpen={addChildOpen}
          onAddClose={() => setAddChildOpen(false)}
          onSaved={() => {
            void p.reload();
            void familyApi.list().then(setFamilyKids).catch(() => undefined);
          }}
        />
      </View>
    );
  } else if (p.tab === "messages") {
    body = <ConversationsPanel refresh={p.refreshKey} onBack={() => p.setTab("home")}/>;
  } else if (p.tab === "payments" && p.role === "parent") {
    body = <InvoicePaymentsPanel invoices={p.invoices}/>;
  } else if (p.tab === "recordings" || p.tab === "documents") {
    body = <View style={{gap:12}}><Button label={t("more.back")} variant="secondary" onPress={() => p.setTab("more")}/>
      {p.tab==="documents" ? <DocumentsPanel role={p.role} teacherKind={p.teacherKind}/> :
        <RecordingsPanel role={p.role} teacherKind={p.teacherKind} refreshKey={p.refreshKey}/>}</View>;
  } else if (p.tab === "school_extras" && p.role === "parent") {
    body = <ParentSchoolExtras refreshKey={p.refreshKey} onBack={() => p.setTab("more")} />;
  } else if (p.tab === "calendar" && !p.isPrivateTutor) {
    body = <RoleCalendar date={date} select={setDate} agenda={agenda} role={p.kidSafe ? "student" : role} error={agendaError}
      classId={filterClass} onClear={() => setFilterClass(null)} onRoom={p.onRoom}/>;
  } else if (p.tab === "more") {
    body = sub ?? (
      <View>
        {p.role === "parent" ? (
          <ParentAccount
            name={p.userName}
            onNavigate={(page) => {
              if (page === "find_school") p.setTab("find_school");
              else if (page === "find_tutor") p.setTab("find_tutor");
              else if (page === "children" || page === "kids_pins") p.setTab("children");
              else if (page === "settings") setPanel("preferences");
              else if (page === "notifications") p.onOpenNotifications();
              else if (page === "safety") setPanel("safeguarding");
              else if (page === "account") p.setTab("account");
            }}
            onLogout={p.logout}
          />
        ) : null}
        {p.isSchoolTeacher ? (
          <TeacherMore name={p.userName} docsTodo={0} onNavigate={goMore} />
        ) : null}
        {p.isPrivateTutor ? (
          <TutorMore name={p.userName} docsToDo={0} onNavigate={goMore}
            labels={{ cashout: t("more.cashout"), cashoutSub: t("more.hint.cashout"),
              bank: t("payout.payment_details"), bankSub: t("payout.bank_and_paypal") }} />
        ) : null}
        {p.role === "student" ? (
          <StudentMore
            name={p.userName}
            documentsTodo={0}
            kid={Boolean(p.kidSafe)}
            onNavigate={goMore}
            onPrivacy={() => p.setTab("account")}
          />
        ) : null}
        {p.role === "parent" || p.role === "student" ? null : extras}
      </View>
    );
  } else if (p.tab === "classes" && p.isSchoolTeacher) {
    body = <SchoolClassesPanel agenda={agenda} agendaError={agendaError} refresh={p.refreshKey}
      onCalendar={() => openCalendar()} onAttendance={id=>{p.setLogClassId(id);p.setTab("attendance");}}/>;
  } else if (p.tab === "classes" && p.role === "student") {
    const enrolled =
      p.learningMode !== "self_study" &&
      (Boolean(childModeChild?.school) || journeys.includes("school") || schoolMember || (agenda?.classes.length ?? 0) > 0);
    const schoolClasses = (agenda?.classes ?? []).map((c) => {
      const session = (agenda?.sessions ?? []).find((s) => s.class_group_id === c.id && ["scheduled", "live"].includes(s.status));
      const canJoin = learnerCanJoin(session);
      return {
        id: String(c.id),
        name: c.name,
        subtitle: [c.room, c.teacher_name].filter(Boolean).join(" · "),
        chip: { label: c.status },
        onJoin: canJoin && session ? () => p.onRoom(session.id, c.id) : undefined,
        joinReason: session && !canJoin ? joinBlockReason(session) || undefined : undefined,
        onAbsence: () => undefined,
      };
    });
    body = (
      <StudentMyLearning
        enrolled={enrolled}
        classes={schoolClasses}
        onCalendar={() => openCalendar()}
        onOpenClass={(id) => {
          openCalendar(Number(id));
        }}
        onJoinTutor={() => undefined}
        onHomework={() => p.setTab("homework")}
        onSendAbsence={async (row, reason) => {
          try {
            await learningApi.absenceNote({
              class_group_id: Number(row.id),
              session_title: row.name,
              reason,
            });
          } catch (e) {
            p.setError(userMessageFromError(e, "Could not send the reason"));
            throw e instanceof Error ? e : new Error("Could not send the reason");
          }
        }}
      />
    );
  } else if (p.tab === "homework" && p.role === "student") {
    body = (
      <StudentTasks
        enrolled={Boolean(childModeChild?.school) || journeys.includes("school") || schoolMember || (agenda?.classes.length ?? 0) > 0}
        homework={p.homework}
        onChanged={p.reload}
        refresh={p.refreshKey}
        studentId={childModeChild?.studentId}
      />
    );
  } else if (p.tab === "attendance" && p.isSchoolTeacher) {
    body = (
      <View>
        <TeacherAttendance
          classes={p.classes.map((c) => ({
            id: String(c.id),
            title: c.name,
            sub: `${c.student_count} students · ${c.room || "—"}`,
            chip: p.logClassId === c.id ? "Open" : c.status,
            chipTone: p.logClassId === c.id ? "good" : "blue",
          }))}
          onOpenClass={(id) => p.setLogClassId(Number(id))}
        />
        <Card pad="none">
          {p.roster.map((s) => (
            <SwipeAttendanceRow
              key={s.student_id}
              name={s.full_name}
              status={p.marks[s.student_id] || null}
              onPresent={() => p.setMarks((m) => ({ ...m, [s.student_id]: "present" }))}
              onAbsent={() => p.setMarks((m) => ({ ...m, [s.student_id]: "absent" }))}
            />
          ))}
          {!p.roster.length ? (
            <View style={{ padding: 16 }}>
              <Empty text={t("common.empty")} />
            </View>
          ) : null}
        </Card>
        {p.logClassId && p.roster.length ? (
          <Button label={p.savingLog ? t("common.loading") : t("log.save")} disabled={!p.canSaveLog || p.savingLog} loading={p.savingLog} onPress={p.onSaveLog} />
        ) : null}
      </View>
    );
  } else if (p.tab === "learn" || p.tab === "practice") {
    body = (
      <SelfStudyHomePanel
        section={p.tab === "practice" ? "practice" : "learn"}
        onSection={openStudy}
        learnerId={childModeChild?.learnerId}
        childName={childModeChild?.name}
      />
    );
  } else if (p.tab === "progress" && selfStudyOnly) {
    body = (
      <SelfStudyHomePanel
        section="progress"
        onSection={openStudy}
        learnerId={childModeChild?.learnerId}
        childName={childModeChild?.name}
      />
    );
  } else if (p.tab === "quran") {
    body = (
      <View style={{ gap: 12 }}>
        <Button label={t("quran.edit_plan")} onPress={() => router.push("/(auth)/setup-quran" as Href)} />
        <Button label={t("quran.open_plan")} variant="secondary" onPress={() => router.push(QURAN)} />
        <Button label={t("quran.recitation")} variant="secondary" onPress={() => router.push(RECITATION)} />
      </View>
    );
  } else if (p.tab === "progress" && p.role !== "teacher") {
    const reports = p.role === "parent" && child ? p.progress.filter(r=>r.student_id === child.id) : p.progress;
    const top = reports[0];
    const schoolReports = reports.map((r) => ({
      id: String(r.id),
      icon: "chart" as const,
      title: r.title,
      subtitle: [r.class_name, r.score_label, r.percent != null ? `${r.percent}%` : ""].filter(Boolean).join(" · "),
    }));
    body = p.role === "student" ? (
      <StudentLiveProgress
        reports={reports}
        schoolReports={schoolReports}
        reportStatus={reportStatus}
        onDownload={(id) => {
          if (id.startsWith("demo")) return;
          setReportStatus("");
          void saveProgressReport(Number(id))
            .then(() => setReportStatus("Report downloaded."))
            .catch((e) => setReportStatus(userMessageFromError(e, "Could not save report.")));
        }}
      />
    ) : (
      <View><StudentProgress
        course={{
          subject: top?.class_name || "school",
          subjectLabel: top?.class_name || "Progress",
          title: top?.title || "No report yet",
          summary: top?.summary || top?.score_label || "",
          percent: top?.percent,
        }}
        reports={schoolReports}
        onDownload={id=>{setReportStatus("");void saveProgressReport(Number(id)).then(()=>setReportStatus("Report downloaded."))
          .catch(e=>setReportStatus(userMessageFromError(e,"Could not save report.")));}}
      />{reportStatus ? <Text style={{color:colors.ink}}>{reportStatus}</Text>:null}</View>
    );
  }

  if (!body) return null;
  const showStudentAssessments = p.tab === "home" && (p.role === "student" || Boolean(p.kidSafe));
  const studentAssessments = showStudentAssessments
    ? p.parentMeetings.filter((m) => (m.note || "").toLowerCase().startsWith("assessment") && m.status !== "Declined" && m.status !== "Cancelled")
    : [];
  return (
    <StudentStyleProvider style={studentStyle}>
      {body}
      {studentAssessments.map((m) => (
        <AssessmentCard key={`student-a-${m.id}`} meeting={m} t={t} />
      ))}
    </StudentStyleProvider>
  );
}
