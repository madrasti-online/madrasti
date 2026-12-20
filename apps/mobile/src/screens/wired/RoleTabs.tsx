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
import { saveProgressReport, type AgendaRole } from "../../api/roleDashboard";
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
import { SelfStudyHomePanel } from "../../components/SelfStudyHomePanel";
import { ReportConcernPanel } from "../../components/ReportConcernPanel";
import { SwipeAttendanceRow } from "../../components/SwipeAttendanceRow";
import { Button, Card, Empty } from "../../components/ui";
import { MenuLink } from "../shared/menu";
import { AppearanceScreen } from "../shared/Appearance";
import { ParentAccount } from "../parent/ParentAccount";
import { ParentChildren } from "../parent/ParentChildren";
import { FamilyManage } from "../parent/FamilyManage";
import { ParentHome } from "../parent/ParentHome";
import { ParentLearn } from "../parent/ParentLearn";
import { StudentHome } from "../student/StudentHome";
import { StudentMore } from "../student/StudentMore";
import { SelfMore, type SelfMorePage } from "../self/more/SelfMore";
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

function greet(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return `${part}, ${name}`;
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
};

export function RoleTabs(p: RoleTabsProps) {
  const { colors, preference, setPreference } = useTheme();
  const { t, locale, isRtl } = useI18n();
  const { user } = useAuth();
  const journeys = user?.active_journeys || [];
  const selfStudyOnly = p.role === "student" && journeys.includes("self_study") && !journeys.includes("school");
  const openStudy = (next: "home" | "learn" | "practice" | "progress") => p.setTab(next);
  const [panel, setPanel] = useState<Panel>(null);
  const [studentStyle, setStudentStyle] = useState<StudentStyle>("clean");
  const [contextId, setContextId] = useState("school");
  const [date,setDate] = useState(() => shift(new Date(),0));
  const [filterClass,setFilterClass] = useState<number | null>(null);
  const [reportStatus,setReportStatus] = useState("");
  const [familyKids, setFamilyKids] = useState<FamilyChildRow[]>([]);
  const [familyOnlyId, setFamilyOnlyId] = useState<number | null>(null);
  const [addChildOpen, setAddChildOpen] = useState(false);
  const role: AgendaRole = p.isPrivateTutor
    ? "tutor"
    : p.role === "parent" || p.role === "student" || p.role === "teacher"
      ? p.role
      : "teacher";
  const today = new Date();
  const {agenda,error:agendaError} = useAgenda(role, p.tab === "calendar" ? date : today, p.refreshKey, p.role === "parent" ? p.childId : null);
  const todays = dayItems(agenda,today);
  const upcoming = upcomingItems(agenda,today);
  const openCalendar = (classId?: number) => {setDate(shift(new Date(),0));setFilterClass(classId ?? null);p.setTab("calendar");};

  useEffect(() => {
    setPanel(null);
  }, [p.tab, p.role]);

  useEffect(() => {
    if (p.role !== "parent") return;
    void familyApi.list().then(setFamilyKids).catch(() => setFamilyKids([]));
  }, [p.role, p.refreshKey, p.children_]);

  const first = p.userName.split(" ")[0] || p.userName;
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
      {p.role !== "teacher" ? (
        <>
          <MenuLink icon="book" title={t("more.quran")} subtitle={t("more.hint.quran")} onPress={() => router.push(QURAN)} />
          <MenuLink icon="mic" title={t("more.recitation")} subtitle={t("more.recitation_sub")} onPress={() => router.push(RECITATION)} />
          {!p.kidSafe && !(p.role === "student" && selfStudyOnly) ? (
            <MenuLink icon="spark" title={t("more.self_study")} subtitle={t("more.hint.self_study")} onPress={() => setPanel("self_study")} />
          ) : null}
        </>
      ) : null}
      {p.userIsMuhaffiz ? (
        <MenuLink icon="headphones" title={t("more.recitation_inbox")} subtitle={t("more.recitation_inbox_sub")} onPress={() => router.push(RECITATION)} />
      ) : null}
      {(p.role === "parent" || p.userIsMuhaffiz) && !p.kidSafe ? (
        <MenuLink icon="money" title={t("more.packs")} subtitle={t("more.packs_sub")} onPress={() => router.push(PACKS)} />
      ) : null}
      <MenuLink icon="shield" title={t("more.safety")} subtitle={t("more.safety_sub")} onPress={() => setPanel("safeguarding")} last={p.kidSafe} />
      {p.kidSafe || (p.role === "student" && selfStudyOnly) ? null : (
        <View style={{ marginTop: 18 }}>
          <Button label={t("auth.logout")} variant="secondary" onPress={p.logout} />
        </View>
      )}
    </View>
  );

  const sub = panel ? (
    <View>
      {panel === "preferences" ? <PreferencesPanel /> : null}
      {panel === "self_study" && p.role !== "teacher" ? <SelfStudyHomePanel /> : null}
      {panel === "safeguarding" ? <ReportConcernPanel simplified={p.role === "student"} /> : null}
      {panel === "appearance" ? (
        <AppearanceScreen
          theme={preference}
          onThemeChange={(v: ThemePref) => setPreference(v)}
          studentStyle={p.role === "student" ? studentStyle : undefined}
          onStudentStyleChange={p.role === "student" ? setStudentStyle : undefined}
          onBack={() => setPanel(null)}
        />
      ) : null}
      {panel !== "appearance" ? (
        <Button label={t("onboarding.back")} variant="secondary" onPress={() => setPanel(null)} />
      ) : null}
    </View>
  ) : null;

  let body: React.ReactNode = null;

  if (p.tab === "home" && p.role === "parent") {
    const contexts = child
      ? [
          { id: "school", type: "School", title: child.school_name || "School", sub: child.class_name || "" },
          ...p.parentBookings.filter(b => b.student_name === child.full_name && b.status === "Confirmed").map((b) => ({
            id: `b-${b.id}`,
            type: "Course",
            title: b.offering,
            sub: b.requested_slot || b.student_name,
          })),
        ]
      : [];
    const ctx = contexts.find((c) => c.id === contextId) || contexts[0];
    const selectedBook = p.parentBookings.find(b => `b-${b.id}` === ctx?.id);
    const offeringId = selectedBook && agenda?.booking_offerings?.[selectedBook.id];
    const inContext = (row: typeof todays[number]) => selectedBook
      ? offeringId != null && row.session?.offering_id === offeringId
      : !row.session?.offering_id;
    const todayRow = todays.find(inContext);
    const nextRow = upcoming.find(inContext);
    body = (
      <View>
        {upcoming.filter(r=>learnerCanJoin(r.session)).map(r=>
          <Button key={r.key} label={`Join · ${r.title}`} onPress={() => p.onRoom(r.session!.id)}/>)}
        {!p.children_.length && !familyKids.length ? (
          <Card style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.ink, fontWeight: "700" }}>No children yet</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>Add a child to start the family dashboard.</Text>
            <Button
              label={t("parent.add_child")}
              onPress={() => {
                setAddChildOpen(true);
                p.setTab("children");
              }}
            />
          </Card>
        ) : null}
        <ParentHome
          labels={{certificates:"Documents",certificatesSub:"Your documents and certificates"}}
          eyebrow="Family dashboard"
          title={greet(first)}
          children_={[
            ...p.children_.map((c) => ({
              id: String(c.id),
              name: c.full_name,
              age: c.year_label || c.class_name || c.school_name,
              avatar: initials(c.full_name),
              tone: (c.id % 2 ? "violet" : "brand") as "violet" | "brand",
            })),
            ...familyKids
              .filter((f) => !p.children_.some((c) => c.family_child_id === f.id || c.full_name === f.full_name))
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
            setContextId("school");
          }}
          onManage={() => p.setTab("children")}
          onAdd={() => {
            setAddChildOpen(true);
            p.setTab("children");
          }}
          childName={familyOnlyId ? familyKids.find((f) => f.id === familyOnlyId)?.full_name || "" : child?.full_name || ""}
          childAvatar={
            familyOnlyId
              ? initials(familyKids.find((f) => f.id === familyOnlyId)?.full_name || "")
              : child
                ? initials(child.full_name)
                : ""
          }
          contexts={contexts}
          contextId={ctx?.id || "school"}
          onSelectContext={setContextId}
          detail={{
            att: child?.attendance_rate || "—",
            hw: agenda ? String(dueHw.length) : "—",
            pay: unpaid[0] ? money(unpaid[0]) : "Nothing due",
            today: todayRow ? `${todayRow.title} · ${todayRow.time}` : agendaError || (agenda ? "No class today" : "Loading…"),
            next: nextRow ? `${nextRow.title} · ${new Date(nextRow.start).toLocaleDateString()} · ${nextRow.time}` : "Nothing scheduled",
            progress: p.progress.find(r=>r.student_id === child?.id)?.title || "No progress report yet",
            update: p.announcements[0]?.title || "No new update",
          }}
          onCalendar={() => openCalendar()}
          onProgress={() => p.setTab("progress")}
          onMessage={() => p.setTab("messages")}
          onCertificates={() => p.setTab("documents")}
          onPayments={() => p.setTab("payments")}
        />
        {p.parentMeetings
          .filter((m) => m.status === "Pending")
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
          .filter((b) => b.status === "Pending")
          .map((b) => (
            <Card key={`b-${b.id}`} style={{ marginTop: 12 }}>
              <Text style={{ color: colors.ink, fontWeight: "700" }}>{b.offering}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{[b.student_name, b.requested_slot].filter(Boolean).join(" · ")}</Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <Button label={t("home.confirm")} disabled={p.bookingBusy === b.id} onPress={() => p.onBooking("booking", b.id, "Confirmed")} />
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
          title={greet(first)}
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
    const hasSchool = (agenda?.classes.length ?? 0) > 0;
    const homeMode = agenda && !hasSchool ? "self" : "school";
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
      <SelfStudyHomePanel section="home" onSection={openStudy} />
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
  } else if (p.tab === "learn" && p.role === "parent") {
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
        onOpenPayments={() => p.setTab("payments")}
        onReload={() => void p.reload()}
      />
    );
  } else if (p.tab === "children" && p.role === "parent") {
    body = (
      <View>
        <Button label="Back to Home" variant="secondary" onPress={() => p.setTab("home")} />
        <ParentChildren
          children_={[
            ...p.children_.map((c) => ({
              id: String(c.id),
              name: c.full_name,
              school: c.school_name,
              avatar: initials(c.full_name),
              tone: (c.id % 2 ? "violet" : "brand") as "violet" | "brand",
              contexts: [
                {
                  id: "school",
                  type: "School",
                  title: c.class_name || "School",
                  sub: [c.teacher_name, c.attendance_rate].filter(Boolean).join(" · "),
                },
              ],
            })),
            ...familyKids
              .filter((f) => !p.children_.some((c) => c.family_child_id === f.id || c.full_name === f.full_name))
              .map((f) => ({
                id: `f-${f.id}`,
                name: f.full_name,
                school: f.schools?.map((s) => s.name).join(" · ") || t("parent.no_school"),
                avatar: initials(f.full_name),
                tone: "brand" as const,
                contexts: [
                  {
                    id: "family",
                    type: "Family",
                    title: f.username || "Login needed",
                    sub: f.has_login ? "Child login ready" : "Create a login below",
                  },
                ],
              })),
          ]}
          onAdd={() => setAddChildOpen(true)}
          onOpen={(id) => {
            if (id.startsWith("f-")) setFamilyOnlyId(Number(id.slice(2)));
            else {
              setFamilyOnlyId(null);
              p.setChildId(Number(id));
            }
            p.setTab("home");
          }}
        />
        <View style={{ marginTop: 22 }}>
          <FamilyManage
            hideHeader
            addOpen={addChildOpen}
            onAddClose={() => setAddChildOpen(false)}
            onSaved={() => {
              void p.reload();
              void familyApi.list().then(setFamilyKids).catch(() => undefined);
            }}
          />
          <Card pad="list" style={{ marginTop: 16 }}>
            {p.attendance.slice(0, 12).map((a, i) => (
              <Text key={`${a.date}-${i}`} style={{ color: colors.ink, paddingVertical: 8 }}>
                {a.child} · {a.date} · {a.session} · {a.status}
              </Text>
            ))}
            {!p.attendance.length ? <Empty text={t("common.empty")} /> : null}
          </Card>
        </View>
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
    body = <RoleCalendar date={date} select={setDate} agenda={agenda} role={role} error={agendaError}
      classId={filterClass} onClear={() => setFilterClass(null)} onRoom={p.onRoom}/>;
  } else if (p.tab === "more") {
    body = sub ?? (
      <View>
        {p.role === "parent" ? (
          <ParentAccount
            name={p.userName}
            docsTodo={0}
            onNavigate={goMore}
            onPrivacy={() => p.setTab("account")}
            onConnectSchool={() => router.push(CONNECT)}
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
        {p.role === "student" && selfStudyOnly && !p.kidSafe ? (
          <SelfMore
            name={p.userName}
            planName={t("self.title")}
            subStatus="none"
            onLogout={p.logout}
            labels={{ logout: t("auth.logout"), eyebrow: t("nav.more") }}
            onOpen={(page: SelfMorePage) => {
              if (page === "profile") p.setTab("account");
              else if (page === "notifications") p.onOpenNotifications();
              else if (page === "preferences" || page === "appearance") setPanel(page);
              else setPanel("self_study");
            }}
          />
        ) : null}
        {p.role === "student" && !(selfStudyOnly && !p.kidSafe) ? (
          <StudentMore name={p.userName} documentsTodo={0} onNavigate={goMore} onPrivacy={() => p.setTab("account")} />
        ) : null}
        {extras}
      </View>
    );
  } else if (p.tab === "classes" && p.isSchoolTeacher) {
    body = <SchoolClassesPanel agenda={agenda} agendaError={agendaError} refresh={p.refreshKey}
      onCalendar={() => openCalendar()} onAttendance={id=>{p.setLogClassId(id);p.setTab("attendance");}}/>;
  } else if (p.tab === "classes" && p.role === "student") {
    const enrolled = journeys.includes("school") || (agenda?.classes.length ?? 0) > 0;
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
        enrolled={journeys.includes("school")}
        homework={p.homework}
        onChanged={p.reload}
        refresh={p.refreshKey}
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
    body = <SelfStudyHomePanel section={p.tab === "practice" ? "practice" : "learn"} onSection={openStudy} />;
  } else if (p.tab === "progress" && selfStudyOnly) {
    body = <SelfStudyHomePanel section="progress" onSection={openStudy} />;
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
  return (
    <StudentStyleProvider style={studentStyle} onChange={setStudentStyle}>
      {body}
    </StudentStyleProvider>
  );
}
