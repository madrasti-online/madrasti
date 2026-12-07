import { router, type Href } from "expo-router";
import {
  BookOpen,
  ChartColumn,
  CheckSquare,
  CreditCard,
  FileText,
  MessageCircle,
  Users,
  Wallet,
} from "lucide-react-native";

const CONNECT_SCHOOL = "/(auth)/connect-school" as Href;
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { opsApi, type ParentBooking, type ParentMeeting, type TutorOffering, type TutorProfit } from "../../src/api/ops";
import { useAuth } from "../../src/auth/AuthContext";
import { AppHeader } from "../../src/components/AppHeader";
import { BottomNav, type TabId } from "../../src/components/BottomNav";
import { Drawer } from "../../src/components/Drawer";
import { SwipeAttendanceRow } from "../../src/components/SwipeAttendanceRow";
import { FreelancerClassesPanel } from "../../src/components/FreelancerClassesPanel";
import { KidsBackdrop } from "../../src/components/kids/KidsBackdrop";
import { KidsHero } from "../../src/components/kids/KidsHero";
import { LiveClassroomPanel } from "../../src/components/LiveClassroomPanel";
import { MoreMenu } from "../../src/components/MoreMenu";
import { AvailabilityEditor } from "../../src/components/AvailabilityEditor";
import { ProfilePanel } from "../../src/components/ProfilePanel";
import { TutorCalendar } from "../../src/components/TutorCalendar";
import { TutorClassesPanel } from "../../src/components/TutorClassesPanel";
import { TutorCreateClassDrawer } from "../../src/components/TutorCreateClassDrawer";
import { TutorSessionCards } from "../../src/components/TutorSessionCards";
import { QuranTeacherMarkPanel } from "../../src/components/quran/QuranTeacherMarkPanel";
import { StudentHomeworkPanel } from "../../src/components/StudentHomeworkPanel";
import { TeacherTasksPanel } from "../../src/components/TeacherTasksPanel";
import { TabletSplit } from "../../src/layout/TabletSplit";
import { useTabletLayout } from "../../src/layout/useTabletLayout";
import {
  Avatar,
  Button,
  Card,
  Chip,
  Empty,
  Eyebrow,
  Field,
  Hero,
  Kpi,
  ListItem,
  QuickTile,
  Screen,
  SectionHead,
  Title,
} from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { mediaUrl } from "../../src/lib/mediaUrl";
import { colors as palette } from "../../src/theme/colors";
import { useKidsTheme } from "../../src/theme/KidsThemeContext";
import { useSurfaceBg } from "../../src/theme/useSurfaceBg";
import { useTheme } from "../../src/theme/ThemeContext";
import { RoleTabs } from "../../src/screens/wired/RoleTabs";

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Remount all home state whenever the signed-in user changes (logout→login / account switch). */
export default function AppHome() {
  const { user } = useAuth();
  if (!user) return null;
  return <AppHomeSession key={user.id} />;
}

function AppHomeSession() {
  const { user, role, setRole, availableRoles, teacherKind, logout, refreshUser } = useAuth();
  const { colors } = useTheme();
  const kids = useKidsTheme();
  const surfaceBg = useSurfaceBg();
  const { isTablet, gap } = useTabletLayout();
  const { t, locale, setLocale } = useI18n();
  /** Only explicit private tutors get freelancer screens — never call tutor APIs for school teachers. */
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  const isSchoolTeacher = role === "teacher" && !isPrivateTutor;
  const [tab, setTab] = useState<TabId>("home");
  const [drawer, setDrawer] = useState<"notifications" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [liveRefreshKey, setLiveRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [tutorProfit, setTutorProfit] = useState<TutorProfit | null>(null);
  const [tutorClassCount, setTutorClassCount] = useState(0);
  const [tutorStudentCount, setTutorStudentCount] = useState(0);
  const [tutorSubjectCount, setTutorSubjectCount] = useState(0);
  const [tutorOfferings, setTutorOfferings] = useState<TutorOffering[]>([]);

  const [children, setChildren] = useState<Child[]>([]);
  const [childId, setChildId] = useState<number | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [progress, setProgress] = useState<ProgressRow[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [announcements, setAnnouncements] = useState<{ id: number; title: string; body: string; school_name?: string }[]>([]);
  const [parentBookings, setParentBookings] = useState<ParentBooking[]>([]);
  const [parentMeetings, setParentMeetings] = useState<ParentMeeting[]>([]);
  const [bookingBusy, setBookingBusy] = useState<number | null>(null);
  const [attendance, setAttendance] = useState<{ date: string; child: string; status: string; session: string }[]>([]);
  const [msgBody, setMsgBody] = useState("");
  const [msgTo, setMsgTo] = useState("");
  const [hwClassId, setHwClassId] = useState<number | null>(null);
  const [logClassId, setLogClassId] = useState<number | null>(null);
  const [roster, setRoster] = useState<{ student_id: number; full_name: string }[]>([]);
  const [marks, setMarks] = useState<Record<number, "present" | "absent" | "late">>({});
  const [savingLog, setSavingLog] = useState(false);
  const [tutorCreateOpen, setTutorCreateOpen] = useState(false);

  const selectedChild = useMemo(
    () => children.find((c) => c.id === childId) || children[0] || null,
    [children, childId],
  );

  const load = useCallback(async () => {
    setError("");
    try {
      const notif = await learningApi.notifications().catch(() => [] as NotificationRow[]);
      setNotifications(notif);
      setAnnouncements(await learningApi.announcementsMine().catch(() => []));

      if (role === "parent") {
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
        setInvoices(inv);
        setMessages(msgs);
        setHomework(hw);
        setAttendance(att);
        setParentBookings(books);
        setParentMeetings(meets);
        setProgress(await learningApi.progressMine().catch(() => []));
      } else if (role === "teacher" && isPrivateTutor) {
        const [offerings, students, profit, msgs, profile] = await Promise.all([
          opsApi.tutorOfferings().catch(() => []),
          opsApi.tutorStudents().catch(() => []),
          opsApi.tutorProfit().catch(() => null),
          learningApi.messages().catch(() => [] as Message[]),
          opsApi.tutorProfile().catch(() => null),
        ]);
        setTutorClassCount(offerings.length);
        setTutorStudentCount(students.length);
        const subjectParts = [
          ...(profile?.subjects || "").split(/[,;/|]/).map((s) => s.trim()).filter(Boolean),
          ...offerings.map((o) => (o.level || "").trim()).filter(Boolean),
        ];
        setTutorSubjectCount(new Set(subjectParts).size || offerings.length);
        setTutorOfferings(offerings);
        setTutorProfit(profit);
        setMessages(msgs);
      } else if (role === "teacher") {
        const [cls, hw] = await Promise.all([
          learningApi.classes(),
          learningApi.homeworkStaff().catch(() => [] as Homework[]),
        ]);
        setClasses(cls);
        setHomework(hw);
        if (!hwClassId && cls[0]) setHwClassId(cls[0].id);
        if (!logClassId && cls[0]) setLogClassId(cls[0].id);
        setMessages(await learningApi.messages().catch(() => []));
        setProgress(await learningApi.progressStaff().catch(() => []));
      } else {
        const [hw, prog, msgs] = await Promise.all([
          learningApi.homeworkMine().catch(() => [] as Homework[]),
          learningApi.progressMine().catch(() => [] as ProgressRow[]),
          learningApi.messages().catch(() => [] as Message[]),
        ]);
        setHomework(hw);
        setProgress(prog);
        setMessages(msgs);
        setClasses(await learningApi.classes().catch(() => []));
      }
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    }
  }, [role, isPrivateTutor, childId, hwClassId, logClassId, t]);

  useEffect(() => {
    if (role !== "teacher" || !logClassId || tab !== "attendance") return;
    void (async () => {
      try {
        const list = await learningApi.roster(logClassId);
        setRoster(list);
        setMarks({});
      } catch {
        setRoster([]);
      }
    })();
  }, [role, logClassId, tab]);

  useEffect(() => {
    setTab("home");
    setError("");
    setChildId(null);
    setHwClassId(null);
    setLogClassId(null);
    setRoster([]);
    setMarks({});
    setTutorProfit(null);
    setTutorClassCount(0);
    setTutorStudentCount(0);
    setTutorSubjectCount(0);
    setTutorOfferings([]);
    void load();
  }, [user?.id, role, isPrivateTutor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep bell badge fresh when messages / alerts arrive.
  useEffect(() => {
    const id = setInterval(() => {
      void learningApi
        .notifications()
        .then(setNotifications)
        .catch(() => undefined);
    }, 15000);
    return () => clearInterval(id);
  }, []);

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
    await load();
    setRefreshing(false);
  };

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const dueCount = homework.filter((h) => !h.my_submission || h.my_submission.status === "submitted").length;
  const unpaid = invoices.filter((i) => i.status === "Due" || i.status === "Overdue");
  const returnedStars = homework.filter((h) => h.my_submission?.status === "returned").length;

  useEffect(() => {
    if (role === "student") kids.setStarCount(returnedStars);
  }, [role, returnedStars, kids.setStarCount]);

  return (
    <KidsBackdrop>
      <View style={{ flex: 1, backgroundColor: kids.enabled ? "transparent" : surfaceBg }}>
      <AppHeader
        unreadCount={unreadCount}
        teacherKind={isPrivateTutor ? "private" : teacherKind}
        onOpenNotifications={() => setDrawer("notifications")}
        onOpenProfile={() => setTab("account")}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand} />}
      >
        <Screen>
          {error ? <Text style={styles.err}>{error}</Text> : null}

          <RoleTabs
            tab={tab}
            setTab={setTab}
            role={role}
            teacherKind={teacherKind}
            isPrivateTutor={isPrivateTutor}
            isSchoolTeacher={isSchoolTeacher}
            userName={user?.full_name || ""}
            locale={locale}
            setLocale={setLocale}
            logout={() => void logout()}
            children_={children}
            childId={childId}
            setChildId={setChildId}
            classes={classes}
            homework={homework}
            progress={progress}
            invoices={invoices}
            messages={messages}
            notifications={notifications}
            announcements={announcements}
            attendance={attendance}
            parentBookings={parentBookings}
            parentMeetings={parentMeetings}
            bookingBusy={bookingBusy}
            onBooking={(kind, id, status) => {
              setBookingBusy(id);
              const req = kind === "meeting" ? opsApi.parentMeetingPatch(id, status) : opsApi.parentBookingPatch(id, status);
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
            liveStudent={<LiveClassroomPanel mode="student" refreshKey={liveRefreshKey} embedded />}
            liveTutor={<LiveClassroomPanel mode="tutor" refreshKey={liveRefreshKey} embedded />}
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
            setLogClassId={setLogClassId}
            roster={roster}
            marks={marks}
            setMarks={setMarks}
            savingLog={savingLog}
            onSaveLog={() => {
              if (!logClassId) return;
              setSavingLog(true);
              const payload = roster.map((s) => ({
                student_id: s.student_id,
                status: (marks[s.student_id] || "present") as "present" | "absent" | "late",
              }));
              void learningApi
                .takeAttendance({ class_group_id: logClassId, marks: payload })
                .then(() => load())
                .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                .finally(() => setSavingLog(false));
            }}
          />
          {tab === "account" && (
            <ProfilePanel
              user={user}
              role={role}
              availableRoles={availableRoles}
              onRoleChange={setRole}
              teacherKind={isPrivateTutor ? "private" : teacherKind}
              onSaved={() => refreshUser()}
              onConnectSchool={isPrivateTutor ? undefined : () => router.push(CONNECT_SCHOOL)}
              onDeleted={() => void logout()}
            />
          )}

          {tab === "availability" && isPrivateTutor ? <TutorCalendar refreshKey={liveRefreshKey} /> : null}
          {tab === "availability" && !isPrivateTutor ? (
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


          {tab === "homework" && (
            <View>
              {role === "teacher" ? (
                <>
                  <Eyebrow>{t("nav.tasks")}</Eyebrow>
                  <Title>{t("nav.tasks")}</Title>
                  <TeacherTasksPanel classes={classes} homework={homework} onChanged={load} />
                  {!isPrivateTutor ? (
                    <View style={{ marginTop: 22 }}>
                      <QuranTeacherMarkPanel />
                    </View>
                  ) : null}
                </>
              ) : (
                <StudentHomeworkPanel homework={homework} onChanged={load} />
              )}
            </View>
          )}

          {tab === "progress" && isPrivateTutor ? <FreelancerClassesPanel mode="profit" /> : null}

        </Screen>
      </ScrollView>

      <BottomNav
        role={role}
        teacherKind={isPrivateTutor ? "private" : teacherKind}
        active={tab}
        onChange={setTab}
      />

      <Drawer
        open={drawer === "notifications"}
        title={t("notifications.title")}
        subtitle="Tap to mark read"
        onClose={() => setDrawer(null)}
      >
        {notifications.map((n) => (
          <Pressable
            key={n.id}
            onPress={async () => {
              await learningApi.markRead(n.id);
              await load();
            }}
          >
            <ListItem title={n.title} subtitle={n.body || n.kind} right={!n.read ? <Chip tone="blue">New</Chip> : undefined} />
          </Pressable>
        ))}
        {!notifications.length ? <Empty text={t("notifications.empty")} /> : null}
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
