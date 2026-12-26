import { router, type Href } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SwipeRow } from "../../src/components/SwipeRow";
import {
  BackHandler,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  accountInbox,
  learningApi,
  type Child,
  type ClassRow,
  type Homework,
  type Invoice,
  type Message,
  type NotificationRow,
  type ProgressRow,
} from "../../src/api/learning";
import { userMessageFromError } from "../../src/api/client";
import { roleDashboard } from "../../src/api/roleDashboard";
import { dateKey } from "../../src/screens/wired/agendaDates";
import { opsApi, type ParentBooking, type ParentMeeting, type TutorOffering, type TutorProfit } from "../../src/api/ops";
import { approveKidsRequest, denyKidsRequest, kidsRequests, type KidsRequestRow } from "../../src/api/auth";
import { familyApi, type FamilyChildRow } from "../../src/api/family";
import { selfStudyApi } from "../../src/api/selfStudy";
import { quranApi } from "../../src/api/quran";
import { assistantMobileScopes, isAssistantAccount, staffMembershipLabel, useAuth } from "../../src/auth/AuthContext";
import type { HeaderKid, LearningMode } from "../../src/components/ParentHeaderTools";
import { AppHeader } from "../../src/components/AppHeader";
import { BottomNav, type TabId } from "../../src/components/BottomNav";
import { Drawer } from "../../src/components/Drawer";
import { FreelancerClassesPanel } from "../../src/components/FreelancerClassesPanel";
import { KidsBackdrop } from "../../src/components/kids/KidsBackdrop";
import { LiveClassroomPanel } from "../../src/components/LiveClassroomPanel";
import { ReportConcernPanel } from "../../src/components/ReportConcernPanel";
import { AvailabilityEditor } from "../../src/components/AvailabilityEditor";
import { ProfilePanel } from "../../src/components/ProfilePanel";
import { StaffWebPortal } from "../../src/components/StaffWebPortal";
import { TutorCalendar } from "../../src/components/TutorCalendar";
import { TutorClassesPanel } from "../../src/components/TutorClassesPanel";
import { TutorCreateClassDrawer } from "../../src/components/TutorCreateClassDrawer";
import { TutorSessionCards } from "../../src/components/TutorSessionCards";
import { StudentHomeworkPanel } from "../../src/components/StudentHomeworkPanel";
import { TeacherTasksPanel } from "../../src/components/TeacherTasksPanel";
import {
  Button,
  Card,
  Chip,
  Empty,
  Eyebrow,
  ListItem,
  Screen,
  Title,
} from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors as palette } from "../../src/theme/colors";
import { useKidsTheme } from "../../src/theme/KidsThemeContext";
import { useSurfaceBg } from "../../src/theme/useSurfaceBg";
import { useTheme } from "../../src/theme/ThemeContext";
import { RoleTabs } from "../../src/screens/wired/RoleTabs";
import { useFocusDock, useFocusMode } from "../../src/screens/self/learning/focusMode";
import { TutorWorkPanel } from "../../src/screens/wired/TutorWorkPanel";

const CONNECT_SCHOOL = "/(auth)/connect-school" as Href;

/** Remount all home state whenever the signed-in user changes (logout→login / account switch). */
export default function AppHome() {
  const { user, role, teacherKind } = useAuth();
  if (!user) return null;
  return <AppHomeSession key={`${user.id}:${role}:${teacherKind}`} />;
}

function AppHomeSession() {
  const { user, accessToken, role, setRole, availableRoles, teacherKind, logout, refreshUser, childMode, childModeChild, enterChildMode } = useAuth();
  const kidSafe = childMode || user?.account_kind === "child";
  const childJourneys = childModeChild
    ? [...(childModeChild.school ? ["school"] : []), ...(childModeChild.self ? ["self_study"] : [])]
    : user?.active_journeys;
  const assistantScopes = isAssistantAccount(user) ? assistantMobileScopes(user) : null;
  const { colors } = useTheme();
  const focus = useFocusMode();
  const dock = useFocusDock();
  const kids = useKidsTheme();
  const surfaceBg = useSurfaceBg();
  const { t } = useI18n();
  /** Only explicit private tutors get freelancer screens — never call tutor APIs for school teachers. */
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  const isSchoolTeacher = role === "teacher" && !isPrivateTutor;
  const [tab, setTab] = useState<TabId>("home");
  const [sessionId,setSessionId] = useState<number>();
  const [sessionClassId,setSessionClassId] = useState<number>();
  const [taskMode,setTaskMode] = useState<"publish"|"submissions"|"menu">("menu");
  const [drawer, setDrawer] = useState<"notifications" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [liveRefreshKey, setLiveRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [tutorProfit, setTutorProfit] = useState<TutorProfit | null>(null);
  const [tutorClassCount, setTutorClassCount] = useState(0);
  const [tutorStudentCount, setTutorStudentCount] = useState(0);
  const [tutorOfferings, setTutorOfferings] = useState<TutorOffering[]>([]);

  const [children, setChildren] = useState<Child[]>([]);
  const [childId, setChildId] = useState<number | null>(null);
  const [familyKids, setFamilyKids] = useState<FamilyChildRow[]>([]);
  const [selfKids, setSelfKids] = useState<Array<{ learnerId: number; familyChildId: number | null; userId: number | null; arabic: boolean; quran: boolean }>>([]);
  const [learningMode, setLearningMode] = useState<LearningMode | null>(null);
  const [familyReady, setFamilyReady] = useState(false);
  const [ownPath, setOwnPath] = useState<{ school: boolean; self: boolean; tutor: boolean; arabic: boolean; quran: boolean } | null>(null);
  const signedInLearner = user?.account_kind === "child" || user?.account_kind === "adult_learner";
  const noStudent = role === "parent" && !childMode && familyReady && children.length === 0 && familyKids.length === 0;
  const [kidsRequestsPending, setKidsRequestsPending] = useState<KidsRequestRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const inbox = useMemo(() => accountInbox(accessToken), [accessToken]);
  const { page: inboxPage, busy: inboxBusy, error: inboxError } = useSyncExternalStore(inbox.subscribe, inbox.getSnapshot);
  const [announcements, setAnnouncements] = useState<{ id: number; title: string; body: string; school_name?: string }[]>([]);
  const [parentBookings, setParentBookings] = useState<ParentBooking[]>([]);
  const [parentMeetings, setParentMeetings] = useState<ParentMeeting[]>([]);
  const [bookingBusy, setBookingBusy] = useState<number | null>(null);
  const [attendance, setAttendance] = useState<{ date: string; child: string; status: string; session: string }[]>([]);
  const [logClassId, setLogClassId] = useState<number | null>(null);
  const [roster, setRoster] = useState<{ student_id: number; full_name: string }[]>([]);
  const [marks, setMarks] = useState<Record<number, "present" | "absent" | "late">>({});
  const [savedMarks,setSavedMarks] = useState<typeof marks>({});
  const [markDate,setMarkDate] = useState("");
  const [savingLog, setSavingLog] = useState(false);
  const [attendanceNotice,setAttendanceNotice] = useState("");
  const [tutorCreateOpen, setTutorCreateOpen] = useState(false);
  const [classroomReport, setClassroomReport] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      if (role === "staff") {
        return;
      }
      setAnnouncements(await learningApi.announcementsMine().catch(() => []));

      if (role === "parent" || childMode) {
        const [kids, inv, msgs, hw, att, books, meets] = await Promise.all([
          learningApi.children(),
          learningApi.invoicesMine().catch(() => [] as Invoice[]),
          learningApi.messages().catch(() => [] as Message[]),
          learningApi.homeworkMine().catch(() => [] as Homework[]),
          learningApi.parentAttendance().catch(() => []),
          opsApi.parentBookings().catch(() => [] as ParentBooking[]),
          opsApi.parentMeetings().catch(() => [] as ParentMeeting[]),
        ]);
        setChildren(kids);
        if (!childId && kids[0]) setChildId(kids[0].id);
        const [family, self] = await Promise.all([
          familyApi.list().catch(() => [] as FamilyChildRow[]),
          selfStudyApi.parentChildren().catch(() => ({ children: [] })),
        ]);
        setFamilyKids(family);
        setSelfKids(
          (self.children || []).map((row) => ({
            learnerId: row.learner.id,
            familyChildId: row.learner.family_child_id ?? null,
            userId: row.learner.user_id ?? null,
            arabic: Boolean(row.entitlements?.arabic_access),
            quran: Boolean(row.entitlements?.quran_access),
          })),
        );
        setFamilyReady(true);
        setInvoices(inv);
        setMessages(msgs);
        setHomework(hw);
        setAttendance(att);
        setParentBookings(books);
        setParentMeetings(meets);
        setProgress(await learningApi.progressMine().catch(() => []));
      } else if (role === "teacher" && isPrivateTutor) {
        const [offerings, students, profit] = await Promise.all([
          opsApi.tutorOfferings(),
          opsApi.tutorStudents(),
          opsApi.tutorProfit(),
        ]);
        setTutorClassCount(offerings.length);
        setTutorStudentCount(students.filter(s => s.confirmed ? s.confirmed > 0 : s.status === "Confirmed").length);
        setTutorOfferings(offerings);
        setTutorProfit(profit);
      } else if (role === "teacher") {
        const [cls, hw] = await Promise.all([
          roleDashboard.staffClasses().catch(() => [] as ClassRow[]),
          learningApi.homeworkStaff().catch(() => [] as Homework[]),
        ]);
        setClasses(cls);
        setHomework(hw.filter(h=>cls.some(c=>c.id===h.class_group_id)));
        if (!logClassId && cls[0]) setLogClassId(cls[0].id);
        setMessages(await learningApi.messages().catch(() => []));
      } else {
        if (role === "student") {
          setParentMeetings(await opsApi.parentMeetings().catch(() => [] as ParentMeeting[]));
        }
        const [hw, prog, msgs] = await Promise.all([
          (childMode && !childModeChild?.studentId
            ? Promise.resolve([] as Homework[])
            : learningApi.homeworkMine(childMode ? childModeChild?.studentId : null)
          ).catch(() => [] as Homework[]),
          learningApi.progressMine().catch(() => [] as ProgressRow[]),
          learningApi.messages().catch(() => [] as Message[]),
        ]);
        setHomework(hw);
        setProgress(prog);
        setMessages(msgs);
      }
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
      if (role === "parent" && !childMode) setFamilyReady(true);
    }
  }, [role, isPrivateTutor, childId, logClassId, t, childMode, childModeChild?.studentId]);

  useEffect(() => {
    if (role === "parent" && !childMode) return;
    setFamilyReady(false);
  }, [role, childMode]);

  useEffect(() => {
    if (!signedInLearner) {
      setOwnPath(null);
      return;
    }
    let alive = true;
    void (async () => {
      const journeys = user?.active_journeys || [];
      const schoolMember = (user?.memberships || []).some((row) => row.role === "student");
      const [me, today] = await Promise.all([
        selfStudyApi.me().catch(() => null),
        quranApi.meToday().catch(() => null),
      ]);
      if (!alive) return;
      const arabic = Boolean(me?.entitlements?.arabic_access);
      const quran = Boolean(me?.entitlements?.quran_access || today);
      setOwnPath({
        school: schoolMember || journeys.includes("school"),
        self: Boolean(me?.learner) || arabic || quran || journeys.includes("self_study") || journeys.includes("quran"),
        tutor: journeys.includes("tutor_student"),
        arabic,
        quran,
      });
    })();
    return () => {
      alive = false;
    };
  }, [signedInLearner, user?.id, user?.active_journeys, user?.memberships]);

  useEffect(() => {
    if (childMode) setTab("home");
  }, [childMode]);

  useEffect(() => {
    if (role !== "parent" || childMode) {
      setKidsRequestsPending([]);
      return;
    }
    void kidsRequests().then(setKidsRequestsPending).catch(() => setKidsRequestsPending([]));
  }, [role, childMode]);

  useEffect(() => {
    if (role !== "teacher" || !logClassId || tab !== "attendance") return;
    let active = true;
    setRoster([]);
    setMarks({});
    setAttendanceNotice("");
    setSavedMarks({});
    const on = dateKey(new Date());
    setMarkDate(on);
    void (async () => {
      try {
        const list = await roleDashboard.roster(logClassId,on);
        if (active) {
          const existing:typeof marks = {};
          for(const s of list) if(s.attendance_mark)existing[s.student_id]=s.attendance_mark;
          setRoster(list);setSavedMarks(existing);setMarks(existing);
        }
      } catch (e) {
        if (active) setError(userMessageFromError(e,"Could not load roster."));
      }
    })();
    return () => {active = false;};
  }, [role, logClassId, tab]);

  useEffect(() => {
    setTab("home");
    setError("");
    setChildId(null);
    setLogClassId(null);
    setRoster([]);
    setMarks({});
    setTutorProfit(null);
    setTutorClassCount(0);
    setTutorStudentCount(0);
    setTutorOfferings([]);
    void load();
  }, [user?.id, role, isPrivateTutor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep bell badge fresh when messages / alerts arrive.
  useEffect(() => {
    inbox.activate();
    void inbox.refresh();
    const id = setInterval(() => void inbox.refresh(), 15000);
    return () => { clearInterval(id); inbox.cancel(); };
  }, [inbox]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const onBack = () => {
      if (drawer) {
        setDrawer(null);
        return true;
      }
      if (tab !== "home") {
        setTab("home");
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener("hardwareBackPress", onBack);
    return () => sub.remove();
  }, [drawer, tab]);

  const onRefresh = async () => {
    setRefreshing(true);
    setLiveRefreshKey((k) => k + 1);
    await Promise.all([load(), inbox.refresh()]);
    setRefreshing(false);
  };

  const unreadCount = inboxPage?.unread_count ?? 0;
  const openNotifications = () => {
    setDrawer("notifications");
    void inbox.refresh();
    if (role === "parent" && !childMode) void kidsRequests().then(setKidsRequestsPending).catch(() => setKidsRequestsPending([]));
  };
  const selectedSchool = children.find((row) => row.id === childId) || null;
  const selectedFamily =
    familyKids.find((row) => row.id === selectedSchool?.family_child_id) ||
    familyKids.find((row) => row.user_id && row.user_id === selectedSchool?.user_id) ||
    (!selectedSchool ? familyKids[0] : null) ||
    null;
  const selectedName = selectedSchool?.full_name || selectedFamily?.full_name || "";
  const learningModes = useMemo<LearningMode[]>(() => {
    if (signedInLearner && !childMode && ownPath) {
      const modes: LearningMode[] = [];
      if (ownPath.school) modes.push("school");
      if (ownPath.self) modes.push("self_study");
      modes.push("tutor");
      return modes;
    }
    return ["school", "self_study", "tutor"];
  }, [signedInLearner, childMode, ownPath]);
  const headerKids: HeaderKid[] = familyKids.map((row) => ({ id: row.id, name: row.full_name, hasPin: Boolean(row.has_pin) }));
  const openKid = async (kid: HeaderKid, pin: string) => {
    await familyApi.verifyChildPin(kid.id, pin);
    const family = familyKids.find((row) => row.id === kid.id);
    const school = children.find((row) => row.family_child_id === kid.id || (family?.user_id && row.user_id === family.user_id));
    const learner = selfKids.find((row) => row.familyChildId === kid.id || (family?.user_id && row.userId === family.user_id));
    enterChildMode({
      name: kid.name,
      username: family?.username ?? null,
      learnerId: learner?.learnerId ?? null,
      studentId: school?.id ?? family?.schools?.[0]?.student_id ?? null,
      familyChildId: kid.id,
      school: Boolean(school || family?.schools?.length),
      self: !learner ? null : learner.quran && learner.arabic ? "both" : learner.quran ? "quran" : "arabic",
    });
    setLearningMode(school ? "school" : learner ? "self_study" : "tutor");
    setTab("home");
  };
  const chooseLearningMode = (mode: LearningMode) => {
    setLearningMode(mode);
    setTab("home");
  };
  useEffect(() => {
    if (learningMode) return;
    if (signedInLearner && !childMode) {
      if (!ownPath) return;
      setLearningMode(ownPath.school ? "school" : ownPath.self ? "self_study" : ownPath.tutor ? "tutor" : "self_study");
      return;
    }
    if (role !== "parent" || childMode) return;
    if (!familyReady) return;
    if (!children.length && !familyKids.length) {
      setLearningMode("self_study");
      return;
    }
    setLearningMode(selectedSchool || selectedFamily?.schools?.length ? "school" : "self_study");
  }, [role, childMode, learningMode, familyReady, children.length, familyKids.length, selectedSchool, selectedFamily, signedInLearner, ownPath]);
  const openNotification = async (n: NotificationRow) => {
    if (inboxBusy || (!n.read && !(await inbox.change({ kind: "read", id: n.id })))) return;
    const kind = String(n.kind || "");
    const target =
      kind === "school_message" || kind === "message"
        ? "messages"
        : ["progress", "report_card"].includes(kind) && role === "parent"
          ? "school_extras"
        : ["progress", "report_card"].includes(kind) && role !== "teacher"
          ? "progress"
          : ["homework", "tutor_assignment"].includes(kind)
            ? "homework"
            : ["live_class_started", "class_emergency", "class_cancelled"].includes(kind)
              ? "classroom"
              : kind === "fee_invoice"
                ? "payments"
                : kind === "meeting_confirm" || kind === "booking_approved"
                  ? role === "parent"
                    ? "home"
                    : "calendar"
                  : kind === "safeguarding" || kind.startsWith("safeguarding")
                    ? "more"
                    : isPrivateTutor && kind.startsWith("tutor_payout")
                      ? "progress"
                      : null;
    if (target) {
      setDrawer(null);
      setTab(target as TabId);
    }
  };

  const returnedStars = homework.filter((h) => h.my_submission?.status === "returned").length;

  useEffect(() => {
    if (role === "student") kids.setStarCount(returnedStars);
  }, [role, returnedStars, kids.setStarCount]);

  if (role === "staff") {
    return (
      <KidsBackdrop>
        <View style={{ flex: 1, backgroundColor: kids.enabled ? "transparent" : surfaceBg }}>
          <AppHeader
            unreadCount={0}
            teacherKind={null}
            onOpenNotifications={() => undefined}
            onOpenProfile={() => setTab("more")}
          />
          <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
            <Screen>
              {tab === "account" || tab === "more" ? (
                <ProfilePanel
                  user={user}
                  role={role}
                  availableRoles={availableRoles}
                  onRoleChange={setRole}
                  teacherKind={null}
                  onSaved={() => refreshUser()}
                  onDeleted={() => void logout()}
                />
              ) : (
                <StaffWebPortal membershipLabel={staffMembershipLabel(user)} />
              )}
            </Screen>
          </ScrollView>
          <BottomNav role={role} teacherKind={null} active={tab === "account" ? "more" : tab} journeys={user?.active_journeys} onChange={(next) => setTab(next === "more" ? "account" : next)} />
        </View>
      </KidsBackdrop>
    );
  }

  return (
    <KidsBackdrop>
      <View style={{ flex: 1, backgroundColor: kids.enabled ? "transparent" : surfaceBg }}>
      {focus ? null : (
      <AppHeader
        unreadCount={unreadCount}
        teacherKind={isPrivateTutor ? "private" : teacherKind}
        onOpenNotifications={openNotifications}
        onOpenProfile={() => setTab(role === "parent" || role === "student" || kidSafe ? "account" : "more")}
        learningModes={learningModes}
        learningMode={learningMode}
        onLearningMode={chooseLearningMode}
        kids={signedInLearner && !childMode ? [] : headerKids}
        onKidPin={openKid}
        onSetKidPin={async (kid, pin) => {
          await familyApi.setChildPin(kid.id, pin);
          setFamilyKids(await familyApi.list());
        }}
      />
      )}
      <ScrollView
        contentContainerStyle={{ paddingBottom: focus ? 148 : 120, paddingTop: focus ? 12 : 0 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      >
        <Screen>
          {error ? <Text style={styles.err}>{error}</Text> : null}

          <RoleTabs
            kidSafe={kidSafe}
            learningMode={learningMode}
            noStudent={noStudent}
            userIsMuhaffiz={Boolean(user?.tutor_profile)}
            tab={tab}
            setTab={setTab}
            role={role}
            teacherKind={teacherKind}
            isPrivateTutor={isPrivateTutor}
            isSchoolTeacher={isSchoolTeacher}
            userName={user?.full_name || ""}
            logout={() => void logout()}
            children_={children}
            childId={childId}
            setChildId={setChildId}
            classes={classes}
            homework={homework}
            progress={progress}
            invoices={invoices}
            messages={messages}
            onOpenNotifications={openNotifications}
            announcements={announcements}
            attendance={attendance}
            parentBookings={parentBookings}
            parentMeetings={parentMeetings}
            bookingBusy={bookingBusy}
            onBooking={(kind, id, status) => {
              setBookingBusy(id);
              const req =
                kind === "meeting"
                  ? opsApi.parentMeetingPatch(id, status)
                  : opsApi.parentBookingPatch(id, "Declined");
              void req
                .then(() => load())
                .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                .finally(() => setBookingBusy(null));
            }}
            tutorProfit={tutorProfit}
            tutorOfferings={tutorOfferings}
            tutorClassCount={tutorClassCount}
            tutorStudentCount={tutorStudentCount}
            reload={load}
            setError={setError}
            refreshKey={liveRefreshKey}
            onRoom={(id,cid) => {setSessionId(id);setSessionClassId(cid);setTab("classroom");}}
            onTasks={(mode) => {setTaskMode(mode);setTab("homework");}}
            tutorSessions={<TutorSessionCards todayOnly refreshKey={liveRefreshKey} />}
            tutorCreate={
              <TutorCreateClassDrawer
                open={tutorCreateOpen}
                onClose={() => setTutorCreateOpen(false)}
                onCreated={() => {
                  setLiveRefreshKey((k) => k + 1);
                  void load();
                }}
              />
            }
            onTutorCreate={() => setTutorCreateOpen(true)}
            logClassId={logClassId}
            setLogClassId={id => {if(!savingLog)setLogClassId(id);}}
            roster={roster}
            marks={marks}
            setMarks={setMarks}
            savingLog={savingLog}
            canSaveLog={!!logClassId && roster.some(s=>marks[s.student_id] && marks[s.student_id]!==savedMarks[s.student_id])}
            onSaveLog={() => {
              if (!logClassId || savingLog) return;
              const payload = roster.filter(s=>marks[s.student_id] && marks[s.student_id]!==savedMarks[s.student_id]).map((s) => ({
                student_id: s.student_id,
                status: marks[s.student_id]!,
              }));
              if(!payload.length)return;
              setSavingLog(true);
              void learningApi
                .takeAttendance({ class_group_id: logClassId, session_date:markDate, marks: payload })
                .then(() => {setSavedMarks({...marks});setAttendanceNotice("Attendance saved.");return load();})
                .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                .finally(() => setSavingLog(false));
            }}
          />
          {tab==="attendance" && attendanceNotice ? <Text style={{color:colors.good}} accessibilityLiveRegion="polite">{attendanceNotice}</Text>:null}
          {tab === "classroom" ? (
            classroomReport ? (
              <View>
                <Pressable onPress={() => setClassroomReport(false)} accessibilityRole="button">
                  <Text style={{ color: colors.brand, fontWeight: "700", marginBottom: 12 }}>Back to live class</Text>
                </Pressable>
                <ReportConcernPanel simplified={role === "student"} />
              </View>
            ) : (
              <LiveClassroomPanel
                mode={isSchoolTeacher ? "teacher" : isPrivateTutor ? "tutor" : "student"}
                initialSessionId={sessionId}
                initialClassId={sessionClassId}
                onInitialOpenHandled={() => {
                  setSessionId(undefined);
                  setSessionClassId(undefined);
                }}
                refreshKey={liveRefreshKey}
                embedded
                onReportSafety={() => setClassroomReport(true)}
              />
            )
          ) : null}
          {tab === "account" && (
            <ProfilePanel
              user={user}
              role={role}
              availableRoles={kidSafe ? ["student"] : availableRoles}
              onRoleChange={kidSafe ? undefined : setRole}
              teacherKind={isPrivateTutor ? "private" : teacherKind}
              simple={kidSafe || role === "student"}
              onBack={kidSafe || role === "student" ? () => setTab("more") : undefined}
              onSaved={() => refreshUser()}
              onConnectSchool={isPrivateTutor || kidSafe || role === "student" ? undefined : () => router.push(CONNECT_SCHOOL)}
              onDeleted={() => void logout()}
            />
          )}

          {tab === "calendar" && isPrivateTutor ? <TutorCalendar refreshKey={liveRefreshKey} /> : null}
          {tab === "availability" && role === "teacher" ? (
            <AvailabilityEditor teacherKind={teacherKind} />
          ) : null}

          {tab === "announcements" && (
            <View>
              <Eyebrow>{t("nav.announcements")}</Eyebrow>
              <Title>{t("nav.announcements")}</Title>
              <Card style={{ marginTop: 14 }}>
                {announcements.map((a) => (
                  <ListItem key={a.id} title={a.title} subtitle={[a.school_name, a.body.slice(0, 120)].filter(Boolean).join(" · ")} />
                ))}
                {!announcements.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            </View>
          )}

          {tab === "schools" && (
            <View>
              <Eyebrow>{t("nav.schools")}</Eyebrow>
              <Title>{t("nav.schools")}</Title>
              <Card style={{ marginTop: 14 }}>
                {(user?.memberships || []).map((m) => (
                  <ListItem
                    key={`${m.organisation_id}-${m.role}`}
                    title={m.organisation_name || `School #${m.organisation_id}`}
                    subtitle={String(m.role).replace(/_/g, " ")}
                    right={<Chip>{m.status || "active"}</Chip>}
                  />
                ))}
                {!(user?.memberships || []).length ? <Empty text={t("common.empty")} /> : null}
              </Card>
              <Button label={t("account.connect_school")} variant="soft" onPress={() => router.push(CONNECT_SCHOOL)} />
            </View>
          )}

          {tab === "classes" && isPrivateTutor ? <TutorClassesPanel /> : null}

          {tab === "market" && isPrivateTutor ? <FreelancerClassesPanel mode="classes" /> : null}


          {tab === "attendance" && role !== "teacher" && (
            <View>
              <Eyebrow>{t("nav.attendance")}</Eyebrow>
              <Title>{t("nav.attendance")}</Title>
              <Card style={{ marginTop: 14 }}>
                {attendance.slice(0, 40).map((a, i) => (
                  <ListItem
                    key={`${a.date}-${a.child}-${i}`}
                    title={a.child || user?.full_name || t("nav.attendance")}
                    subtitle={`${a.date} · ${a.session}`}
                    right={<Chip>{a.status}</Chip>}
                  />
                ))}
                {!attendance.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            </View>
          )}


          {tab === "homework" && role !== "student" && (
            <View>
              {role === "teacher" ? (
                <>
                  <Eyebrow>{t("nav.tasks")}</Eyebrow>
                  <Title>{t("nav.tasks")}</Title>
                  {isPrivateTutor ? <TutorWorkPanel staff refresh={liveRefreshKey}/> :
                    <TeacherTasksPanel initialMode={taskMode} classes={classes} homework={homework} onChanged={load} />}
                </>
              ) : (
                <><StudentHomeworkPanel homework={homework} onChanged={load} />
                  <TutorWorkPanel refresh={liveRefreshKey}/></>
              )}
            </View>
          )}

          {(tab === "progress" || tab === "cashout" || tab === "bank") && isPrivateTutor ?
            <FreelancerClassesPanel key={tab} mode={tab === "progress" ? "profit" : tab} onNavigate={setTab} onChanged={load}/> : null}

        </Screen>
      </ScrollView>

      {focus ? dock : (
      <BottomNav
        role={kidSafe ? "student" : role}
        teacherKind={isPrivateTutor ? "private" : teacherKind}
        active={tab}
        journeys={childJourneys}
        kidSafe={kidSafe}
        assistantScopes={role === "teacher" ? assistantScopes : null}
        study={
          Boolean(learningMode === "self_study" && (kidSafe || role === "student" || noStudent)) ||
          Boolean(kidSafe && !learningMode && childModeChild?.self && !childModeChild.school) ||
          (!kidSafe && role === "student" && !learningMode && (user?.active_journeys || []).includes("self_study") && !(user?.active_journeys || []).includes("school"))
        }
        tutorStudent={
          Boolean(learningMode === "tutor" && (kidSafe || role === "student" || noStudent)) ||
          (!kidSafe && role === "student" && !learningMode && (user?.active_journeys || []).includes("tutor_student") && !(user?.active_journeys || []).includes("school"))
        }
        onChange={(next) => {if(next === "homework")setTaskMode("menu");setTab(next);}}
      />
      )}

      <Drawer
        open={drawer === "notifications"}
        title={t("notifications.title")}
        onClose={() => setDrawer(null)}
      >
        <GestureHandlerRootView style={{ gap: 8 }}>
          {inboxPage ? <Button label={t("notifications.mark_all")} size="md" variant="soft"
            disabled={!unreadCount || inboxBusy} onPress={() => void inbox.change({ kind: "all" })} /> : null}
          {inboxError ? <Text accessibilityLiveRegion="polite" style={styles.err}>{t(`notifications.${inboxError}_error`)}</Text> : null}
          {inboxError === "load" ? <Button label={t("common.retry")} size="md" onPress={() => void inbox.refresh()} /> : null}
          {kidsRequestsPending.map((row) => (
            <Card key={`kids-${row.id}`}>
              <Text style={{ fontWeight: "800", color: colors.ink }}>{row.child_name}</Text>
              <Text style={{ color: colors.muted, marginTop: 4 }}>{t("parent.kids_request").replace("{device}", row.device_label)}</Text>
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <Button
                  label={t("parent.approve_kids")}
                  size="md"
                  onPress={() =>
                    void approveKidsRequest(row.id)
                      .then(() => kidsRequests())
                      .then(setKidsRequestsPending)
                      .catch(() => undefined)
                  }
                />
                <Button
                  label={t("parent.deny_kids")}
                  size="md"
                  variant="secondary"
                  onPress={() =>
                    void denyKidsRequest(row.id)
                      .then(() => kidsRequests())
                      .then(setKidsRequestsPending)
                      .catch(() => undefined)
                  }
                />
              </View>
            </Card>
          ))}
          {inboxPage?.items.map(n => (
            <SwipeRow key={n.id} mode="reset" leftLabel={t("notifications.read")} rightLabel={t("profile.delete_confirm")}
              onSwipeRight={() => { if (!n.read) void inbox.change({ kind: "read", id: n.id }); }}
              onSwipeLeft={() => void inbox.change({ kind: "delete", id: n.id })}>
              <Pressable accessibilityRole="button" disabled={inboxBusy} onPress={() => void openNotification(n)}
                accessibilityActions={[{ name: "delete", label: t("profile.delete_confirm") }]}
                onAccessibilityAction={e => { if (e.nativeEvent.actionName === "delete") void inbox.change({ kind: "delete", id: n.id }); }}
                style={{ flex: 1 }}>
                <ListItem title={n.title} subtitle={n.body || n.kind}
                  right={!n.read ? <Chip tone="blue">{t("notifications.new")}</Chip> : undefined} />
              </Pressable>
            </SwipeRow>
          ))}
          {inboxPage?.items.length === 0 ? <Empty text={t("notifications.empty")} /> :
            !inboxPage && !inboxError ? <Empty text={t("common.loading")} /> : null}
        </GestureHandlerRootView>
      </Drawer>
      </View>
    </KidsBackdrop>
  );
}

const styles = StyleSheet.create({
  err: { color: palette.rose, marginBottom: 10, fontSize: 13 },
  kpiRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  kpiCell: { width: "48%", flexGrow: 1 },
  section: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: palette.ink, marginBottom: 10 },
  bookingBlock: { paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.line },
  bookingActions: { flexDirection: "row", gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  childCard: {
    minWidth: 150,
    padding: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.panel,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  childCardOn: { borderColor: palette.select, borderWidth: 2 },
  childName: { fontSize: 13, fontWeight: "700", color: palette.ink },
  childSub: { fontSize: 10, color: palette.muted, marginTop: 2 },
  greetingRow: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  nameWithAvatar: { flexDirection: "row", alignItems: "center", gap: 12 },
  welcomeLine: { fontSize: 13, fontWeight: "600", marginBottom: 2 },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  quickGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 },
  quickGridTablet: { marginTop: 12, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: "700", color: palette.ink },
  lang: {
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.panel,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langOn: { backgroundColor: palette.select, borderColor: palette.select },
  langText: { fontWeight: "700", fontSize: 12, color: palette.ink },
  langTextOn: { color: palette.onSelect },
  hwBlock: { borderBottomWidth: 1, borderBottomColor: palette.line, paddingBottom: 10, marginBottom: 6 },
  hwActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 4 },
});
