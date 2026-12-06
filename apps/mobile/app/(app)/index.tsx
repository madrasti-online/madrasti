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
import { opsApi, type ParentBooking, type ParentMeeting, type TutorProfit } from "../../src/api/ops";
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

          {tab === "home" && (role === "parent" || role === "student") ? (
            <View style={{ marginBottom: 18 }}>
              <LiveClassroomPanel mode="student" refreshKey={liveRefreshKey} embedded />
            </View>
          ) : null}

          {tab === "home" && role === "parent" && (
            <View>
              <Text style={[styles.welcomeLine, { color: colors.muted }]}>Welcome</Text>
              <Title>{user?.full_name?.split(" ")[0] || t("role.parent")}</Title>

              {!children.length ? (
                <Card style={{ marginTop: 14 }}>
                  <Text style={styles.cardTitle}>{t("auth.connect_school")}</Text>
                  <Text style={styles.childSub}>{t("auth.connect_school_hint")}</Text>
                  <Button label={t("auth.scan_qr")} onPress={() => router.push(CONNECT_SCHOOL)} />
                </Card>
              ) : null}

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ gap: 10 }}>
                {children.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => setChildId(c.id)}
                    style={[
                      styles.childCard,
                      { borderColor: colors.line, backgroundColor: colors.panel },
                      selectedChild?.id === c.id && { borderColor: colors.brand, borderWidth: 2 },
                    ]}
                  >
                    <Avatar initials={initials(c.full_name)} tone={c.id % 2 ? "violet" : "brand"} />
                    <View>
                      <Text style={[styles.childName, { color: colors.ink }]}>{c.full_name.split(" ")[0]}</Text>
                      <Text style={[styles.childSub, { color: colors.muted }]}>{c.class_name || c.school_name}</Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={{ marginTop: 16 }}>
                <Hero
                  role="parent"
                  eyebrow={selectedChild?.school_name || t("app.name")}
                  title={selectedChild?.full_name || t("nav.children")}
                  subtitle={selectedChild?.class_name || t("common.empty")}
                />
              </View>

              {(parentBookings.some((b) => b.status === "Pending") ||
                parentMeetings.some((m) => m.status === "Pending")) && (
                <View style={{ marginTop: 22 }}>
                  <Text style={styles.section}>{t("home.confirm_bookings")}</Text>
                  <Card>
                    {parentMeetings
                      .filter((m) => m.status === "Pending")
                      .map((m) => (
                        <View key={`m-${m.id}`} style={styles.bookingBlock}>
                          <ListItem
                            title={t("home.parents_evening")}
                            subtitle={[m.child_name, m.starts_at?.slice(0, 16), m.format].filter(Boolean).join(" · ")}
                            right={<Chip tone="amber">{m.status}</Chip>}
                          />
                          <View style={styles.bookingActions}>
                            <Button
                              label={t("home.confirm")}
                              disabled={bookingBusy === m.id}
                              onPress={() => {
                                setBookingBusy(m.id);
                                void opsApi
                                  .parentMeetingPatch(m.id, "Confirmed")
                                  .then(() => load())
                                  .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                                  .finally(() => setBookingBusy(null));
                              }}
                            />
                            <Button
                              label={t("home.decline")}
                              variant="secondary"
                              disabled={bookingBusy === m.id}
                              onPress={() => {
                                setBookingBusy(m.id);
                                void opsApi
                                  .parentMeetingPatch(m.id, "Declined")
                                  .then(() => load())
                                  .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                                  .finally(() => setBookingBusy(null));
                              }}
                            />
                          </View>
                        </View>
                      ))}
                    {parentBookings
                      .filter((b) => b.status === "Pending")
                      .map((b) => (
                        <View key={`b-${b.id}`} style={styles.bookingBlock}>
                          <ListItem
                            title={b.offering}
                            subtitle={[b.student_name, b.requested_slot].filter(Boolean).join(" · ")}
                            right={<Chip tone="amber">{b.status}</Chip>}
                          />
                          <View style={styles.bookingActions}>
                            <Button
                              label={t("home.confirm")}
                              disabled={bookingBusy === b.id}
                              onPress={() => {
                                setBookingBusy(b.id);
                                void opsApi
                                  .parentBookingPatch(b.id, "Confirmed")
                                  .then(() => load())
                                  .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                                  .finally(() => setBookingBusy(null));
                              }}
                            />
                            <Button
                              label={t("home.decline")}
                              variant="secondary"
                              disabled={bookingBusy === b.id}
                              onPress={() => {
                                setBookingBusy(b.id);
                                void opsApi
                                  .parentBookingPatch(b.id, "Declined")
                                  .then(() => load())
                                  .catch((e) => setError(userMessageFromError(e, t("common.error"))))
                                  .finally(() => setBookingBusy(null));
                              }}
                            />
                          </View>
                        </View>
                      ))}
                  </Card>
                </View>
              )}

              <View style={styles.kpiRow}>
                <Kpi label="Attendance" value={selectedChild?.attendance_rate || "—"} Icon={CheckSquare} />
                <Kpi label="Homework" value={String(dueCount)} tone="saffron" Icon={FileText} />
                <Kpi
                  label="Due"
                  value={unpaid[0] ? unpaid[0].amount_label || `£${unpaid[0].amount_gbp}` : "—"}
                  tone="sky"
                  Icon={CreditCard}
                />
              </View>

              <View style={{ marginTop: 22 }}>
                <SectionHead title={t("home.today")} actionLabel="Children" onAction={() => setTab("children")} />
                <Card>
                  {homework.slice(0, 3).map((h) => (
                    <ListItem
                      key={h.id}
                      title={h.title}
                      subtitle={[h.class_name, h.due_on].filter(Boolean).join(" · ")}
                      right={<Chip tone="amber">Due</Chip>}
                    />
                  ))}
                  {!homework.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>

              <View style={styles.quickGrid}>
                <QuickTile
                  title="Progress"
                  subtitle={selectedChild?.class_name || "Child progress"}
                  Icon={ChartColumn}
                  onPress={() => setTab("children")}
                />
                <QuickTile
                  title="Message"
                  subtitle="Teacher or school office"
                  Icon={MessageCircle}
                  onPress={() => setTab("messages")}
                />
                <QuickTile
                  title="Certificates"
                  subtitle="Documents and files"
                  Icon={FileText}
                  onPress={() => setTab("more")}
                />
                <QuickTile
                  title="Payments"
                  subtitle={unpaid[0] ? unpaid[0].amount_label || `£${unpaid[0].amount_gbp}` : "Invoices"}
                  Icon={CreditCard}
                  onPress={() => setTab("payments")}
                />
              </View>

              <View style={{ marginTop: 22 }}>
                <SectionHead title={t("nav.announcements")} />
                <Card>
                  {announcements.slice(0, 4).map((a) => (
                    <ListItem key={a.id} title={a.title} subtitle={a.body.slice(0, 90)} />
                  ))}
                  {!announcements.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          )}

          {tab === "home" && isPrivateTutor && (
            <View>
              <View style={styles.greetingRow}>
                <Avatar
                  initials={initials(user?.full_name || "T")}
                  uri={mediaUrl(user?.avatar_url) || undefined}
                  size={48}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.welcomeLine, { color: colors.muted }]}>Welcome</Text>
                  <Title>{user?.full_name || t("profile.kind_private")}</Title>
                </View>
                <Button label="+ Class" onPress={() => setTutorCreateOpen(true)} />
              </View>
              <TabletSplit
                style={{ marginTop: 16 }}
                left={
                  <View style={{ gap: isTablet ? gap : 0 }}>
                    <Hero
                      role="teacher"
                      privateTutor
                      eyebrow="Expected this week"
                      title={`${tutorProfit?.currency || "GBP"} ${Number(tutorProfit?.estimated_total ?? 0).toFixed(2)}`}
                      subtitle={`${tutorClassCount} classes · ${tutorStudentCount} students booked`}
                    >
                      <View style={styles.heroActions}>
                        <Button label="View profit" variant="onHero" onPress={() => setTab("progress")} />
                        <Button label={t("nav.calendar")} variant="ghostHero" onPress={() => setTab("availability")} />
                      </View>
                    </Hero>
                    <View style={[styles.quickGrid, isTablet && styles.quickGridTablet]}>
                      <QuickTile
                        title={t("freelancer.my_classes")}
                        subtitle={`${tutorClassCount} active`}
                        Icon={BookOpen}
                        onPress={() => setTab("classes")}
                      />
                      <QuickTile
                        title={t("nav.market")}
                        subtitle={`${tutorSubjectCount || 0} listed`}
                        Icon={Wallet}
                        onPress={() => setTab("market")}
                      />
                    </View>
                  </View>
                }
                right={
                  <View style={{ marginTop: isTablet ? 0 : 22 }}>
                    <TutorSessionCards todayOnly refreshKey={liveRefreshKey} />
                  </View>
                }
              />
              <TutorCreateClassDrawer
                open={tutorCreateOpen}
                onClose={() => setTutorCreateOpen(false)}
                onCreated={() => {
                  setLiveRefreshKey((k) => k + 1);
                  void load();
                }}
              />
            </View>
          )}

          {tab === "home" && isSchoolTeacher && (
            <View>
              <Text style={[styles.welcomeLine, { color: colors.muted }]}>Welcome</Text>
              <Title>{user?.full_name?.split(" ")[0] || t("role.teacher")}</Title>
              <TabletSplit
                style={{ marginTop: 16 }}
                left={
                  <View style={{ gap: isTablet ? gap : 0 }}>
                    <Hero
                      role="teacher"
                      eyebrow="Next class"
                      title={classes[0]?.name || `${classes.length} classes`}
                      subtitle={`${classes[0]?.student_count ?? 0} students · ${classes[0]?.room || "—"}`}
                    >
                      <View style={styles.heroActions}>
                        <Button label="Take attendance" variant="onHero" onPress={() => setTab("attendance")} />
                        <Button label="Open class" variant="ghostHero" onPress={() => setTab("classes")} />
                      </View>
                    </Hero>
                    <View style={[styles.kpiRow, isTablet && { marginTop: 4 }]}>
                      <Kpi label="Classes" value={String(classes.length)} Icon={BookOpen} />
                      <Kpi label="To review" value={String(homework.length)} tone="saffron" Icon={FileText} />
                      <Kpi label="Messages" value={String(messages.length)} tone="sky" Icon={MessageCircle} />
                    </View>
                    <View style={[styles.quickGrid, isTablet && styles.quickGridTablet]}>
                      <QuickTile title="Attendance" subtitle="Log today's class" Icon={CheckSquare} onPress={() => setTab("attendance")} />
                      <QuickTile title="Assign" subtitle="Create homework" Icon={FileText} onPress={() => setTab("homework")} />
                      <QuickTile title="Review" subtitle={`${homework.length} tasks`} Icon={BookOpen} onPress={() => setTab("homework")} />
                      <QuickTile title="Message" subtitle="Class conversations" Icon={MessageCircle} onPress={() => setTab("messages")} />
                    </View>
                  </View>
                }
                right={
                  <View style={{ marginTop: isTablet ? 0 : 22 }}>
                    <SectionHead title="Today" actionLabel="Full schedule" onAction={() => setTab("classes")} />
                    <Card>
                      {classes.slice(0, isTablet ? 8 : 5).map((c) => (
                        <ListItem
                          key={c.id}
                          title={c.name}
                          subtitle={`${c.student_count} students · ${c.room || "—"}`}
                          right={<Chip>{c.status}</Chip>}
                        />
                      ))}
                      {!classes.length ? <Empty text={t("common.empty")} /> : null}
                    </Card>
                  </View>
                }
              />
            </View>
          )}

          {tab === "home" && role === "student" && (
            <View>
              {kids.enabled ? (
                <KidsHero
                  title={user?.full_name?.split(" ")[0] || t("role.student")}
                  subtitle={`Welcome · ${classes[0]?.name || t("nav.classes")}`}
                  chips={[
                    `${homework.length} homework`,
                    `${classes.length} classes`,
                    kids.band !== "adult" ? kids.band : "",
                  ].filter(Boolean)}
                  initials={initials(user?.full_name || "S")}
                  avatarUri={mediaUrl(user?.avatar_url)}
                >
                  <View style={styles.heroActions}>
                    <Button label="Open homework" variant="onHero" onPress={() => setTab("homework")} />
                    <Button label="Classes" variant="ghostHero" onPress={() => setTab("classes")} />
                  </View>
                </KidsHero>
              ) : (
                <>
                  <View style={styles.nameWithAvatar}>
                    <Avatar
                      initials={initials(user?.full_name || "S")}
                      uri={mediaUrl(user?.avatar_url) || undefined}
                      size={52}
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.welcomeLine, { color: colors.muted }]}>Welcome</Text>
                      <Title>{user?.full_name?.split(" ")[0] || t("role.student")}</Title>
                    </View>
                  </View>
                  <View style={{ marginTop: 16 }}>
                    <Hero
                      role="student"
                      eyebrow="Next lesson"
                      title={classes[0]?.name || t("nav.classes")}
                      subtitle={`${homework.length} homework assigned`}
                    >
                      <View style={styles.heroActions}>
                        <Button label="Calendar" variant="onHero" onPress={() => setTab("more")} />
                      </View>
                    </Hero>
                  </View>
                </>
              )}
              <View style={styles.kpiRow}>
                <Kpi label="Classes" value={String(classes.length)} Icon={BookOpen} />
                <Kpi label="Homework" value={String(homework.length)} tone="saffron" Icon={FileText} />
                <Kpi
                  label="Progress"
                  value={progress[0]?.percent != null ? `${progress[0].percent}%` : String(progress.length)}
                  tone="sky"
                  Icon={ChartColumn}
                />
              </View>
              <View style={{ marginTop: 22 }}>
                <SectionHead title="What to do next" actionLabel="All" onAction={() => setTab("homework")} />
                <Card>
                  {homework.slice(0, 4).map((h) => (
                    <ListItem
                      key={h.id}
                      title={h.title}
                      subtitle={[h.class_name, h.due_on].filter(Boolean).join(" · ")}
                      right={
                        <Chip tone={h.my_submission?.status === "returned" ? "good" : "amber"}>
                          {h.my_submission?.status || "Open"}
                        </Chip>
                      }
                    />
                  ))}
                  {!homework.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
              <View style={styles.quickGrid}>
                <QuickTile title="Homework" subtitle={`${homework.length} open`} Icon={FileText} onPress={() => setTab("homework")} />
                <QuickTile title="Classes" subtitle={`${classes.length} classes`} Icon={BookOpen} onPress={() => setTab("classes")} />
                <QuickTile title="Progress" subtitle="Results and scores" Icon={ChartColumn} onPress={() => setTab("progress")} />
                <QuickTile title="Messages" subtitle="School and class" Icon={MessageCircle} onPress={() => setTab("messages")} />
              </View>
            </View>
          )}

          {tab === "children" && (
            <View>
              <Eyebrow>{t("nav.children")}</Eyebrow>
              <Title>Family learning</Title>
              <Button label={t("account.connect_school")} variant="soft" onPress={() => router.push(CONNECT_SCHOOL)} />
              {children.map((c) => (
                <Card key={c.id} style={{ marginTop: 14 }}>
                  <View style={styles.row}>
                    <View style={{ flexDirection: "row", gap: 10, alignItems: "center", flex: 1 }}>
                      <Avatar initials={initials(c.full_name)} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle}>{c.full_name}</Text>
                        <Text style={styles.childSub}>{c.school_name}</Text>
                      </View>
                    </View>
                    <Button
                      label="Open"
                      variant="secondary"
                      onPress={() => {
                        setChildId(c.id);
                        setTab("home");
                      }}
                    />
                  </View>
                  <ListItem title={c.class_name || "No class"} subtitle={c.teacher_name || ""} right={<Chip>{c.attendance_rate}</Chip>} />
                </Card>
              ))}
              {!children.length ? <Empty text={t("common.empty")} /> : null}

              <View style={{ marginTop: 22 }}>
                <Text style={styles.section}>{t("nav.attendance")}</Text>
                <Card>
                  {attendance.slice(0, 12).map((a, i) => (
                    <ListItem key={`${a.date}-${a.child}-${i}`} title={a.child} subtitle={`${a.date} · ${a.session}`} right={<Chip>{a.status}</Chip>} />
                  ))}
                  {!attendance.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          )}

          {tab === "messages" && (
            <View>
              <Eyebrow>{t("nav.messages")}</Eyebrow>
              <Title>{t("nav.messages")}</Title>
              <View style={{ marginTop: 14 }}>
                <SectionHead title="Inbox" />
              </View>
              <Card>
                {messages.map((m) => (
                  <ListItem key={m.id} title={m.subject || "Message"} subtitle={m.body.slice(0, 80)} />
                ))}
                {!messages.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
              <Card style={{ marginTop: 14 }}>
                <Field label="To (email)" value={msgTo} onChangeText={setMsgTo} autoCapitalize="none" />
                <Field label="Message" value={msgBody} onChangeText={setMsgBody} multiline />
                <Button
                  label="Send message"
                  onPress={async () => {
                    await learningApi.sendMessage({
                      recipient_email: msgTo,
                      subject: "Message from Madrasti app",
                      body: msgBody,
                    });
                    setMsgBody("");
                    await load();
                  }}
                />
              </Card>
            </View>
          )}

          {tab === "payments" && (
            <View>
              <Eyebrow>{t("nav.payments")}</Eyebrow>
              <Title>{t("nav.payments")}</Title>
              <View style={{ marginTop: 14 }}>
                <SectionHead title="Invoices" />
              </View>
              <Card>
                {invoices.map((inv) => (
                  <ListItem
                    key={inv.id}
                    title={inv.description}
                    subtitle={`${inv.invoice_no} · ${inv.school_name || ""}`}
                    right={<Chip tone={inv.status === "Paid" ? "good" : "amber"}>{inv.amount_label || `£${inv.amount_gbp}`}</Chip>}
                  />
                ))}
                {!invoices.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            </View>
          )}

          {tab === "more" && (
            <MoreMenu
              role={role}
              teacherKind={isPrivateTutor ? "private" : teacherKind}
              onTab={setTab}
              displayName={user?.full_name || ""}
              onOpenNotifications={() => setDrawer("notifications")}
              onLanguage={() => setLocale(locale === "ar" ? "en" : "ar")}
              onLogout={() => void logout()}
            />
          )}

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

          {tab === "classes" && role === "student" ? (
            <View style={{ gap: 18 }}>
              <LiveClassroomPanel mode="student" refreshKey={liveRefreshKey} embedded />
              <View>
                <Eyebrow>{t("nav.classes")}</Eyebrow>
                <Title>{t("nav.classes")}</Title>
                <Card style={{ marginTop: 14 }}>
                  {classes.map((c) => (
                    <ListItem key={c.id} title={c.name} subtitle={`${c.student_count} students`} right={<Chip>{c.status}</Chip>} />
                  ))}
                  {!classes.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          ) : null}

          {tab === "classes" && isSchoolTeacher && (
            <View style={{ gap: 18 }}>
              <LiveClassroomPanel mode="tutor" refreshKey={liveRefreshKey} embedded />
              <View>
                <Eyebrow>{t("nav.classes")}</Eyebrow>
                <Title>{t("nav.classes")}</Title>
                <Card style={{ marginTop: 14 }}>
                  {classes.map((c) => (
                    <ListItem key={c.id} title={c.name} subtitle={`${c.student_count} students`} right={<Chip>{c.status}</Chip>} />
                  ))}
                  {!classes.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          )}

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

          {tab === "attendance" && role === "teacher" && (
            <View>
              <Eyebrow>{t("nav.log")}</Eyebrow>
              <Title>{t("nav.log")}</Title>
              <Text style={styles.childSub}>{t("log.swipe_hint")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginVertical: 10 }}>
                {classes.map((c) => (
                  <Pressable key={c.id} onPress={() => setLogClassId(c.id)} style={[styles.lang, logClassId === c.id && styles.langOn]}>
                    <Text style={[styles.langText, logClassId === c.id && styles.langTextOn]}>{c.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Card style={{ marginTop: 4, overflow: "hidden", padding: 0 }}>
                {roster.map((s) => (
                  <SwipeAttendanceRow
                    key={s.student_id}
                    name={s.full_name}
                    status={marks[s.student_id] || null}
                    onPresent={() => setMarks((m) => ({ ...m, [s.student_id]: "present" }))}
                    onAbsent={() => setMarks((m) => ({ ...m, [s.student_id]: "absent" }))}
                  />
                ))}
                {!roster.length ? (
                  <View style={{ padding: 16 }}>
                    <Empty text={t("common.empty")} />
                  </View>
                ) : null}
              </Card>
              {logClassId && roster.length ? (
                <Button
                  label={savingLog ? t("common.loading") : t("log.save")}
                  loading={savingLog}
                  onPress={async () => {
                    setSavingLog(true);
                    try {
                      const payload = roster.map((s) => ({
                        student_id: s.student_id,
                        status: (marks[s.student_id] || "present") as "present" | "absent" | "late",
                      }));
                      await learningApi.takeAttendance({ class_group_id: logClassId, marks: payload });
                      await load();
                    } catch (e) {
                      setError(userMessageFromError(e, t("common.error")));
                    } finally {
                      setSavingLog(false);
                    }
                  }}
                />
              ) : null}
              {!classes.length ? <Empty text={t("common.empty")} /> : null}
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

          {tab === "progress" && !isPrivateTutor && (
            <View>
              <Eyebrow>{t("nav.progress")}</Eyebrow>
              <Title>{t("nav.progress")}</Title>
              <View style={{ marginTop: 14 }}>
                <SectionHead title="Results" />
              </View>
              <Card>
                {progress.map((p) => (
                  <ListItem
                    key={p.id}
                    title={p.title}
                    subtitle={[p.class_name, p.score_label].filter(Boolean).join(" · ")}
                    right={p.percent != null ? <Chip>{p.percent}%</Chip> : undefined}
                  />
                ))}
                {!progress.length ? <Empty text={t("common.empty")} /> : null}
              </Card>
            </View>
          )}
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
