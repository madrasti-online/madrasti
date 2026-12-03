import * as DocumentPicker from "expo-document-picker";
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
  Linking,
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
import { LiveClassroomPanel } from "../../src/components/LiveClassroomPanel";
import { MoreMenu } from "../../src/components/MoreMenu";
import { AvailabilityEditor } from "../../src/components/AvailabilityEditor";
import { ProfilePanel } from "../../src/components/ProfilePanel";
import { TeacherTasksPanel } from "../../src/components/TeacherTasksPanel";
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
  Screen,
  Title,
} from "../../src/components/ui";
import { useI18n } from "../../src/i18n";
import { colors } from "../../src/theme/colors";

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
  const { t, locale, setLocale } = useI18n();
  /** Only explicit private tutors get freelancer screens — never call tutor APIs for school teachers. */
  const isPrivateTutor = role === "teacher" && teacherKind === "private";
  const isSchoolTeacher = role === "teacher" && !isPrivateTutor;
  const [tab, setTab] = useState<TabId>("home");
  const [drawer, setDrawer] = useState<"notifications" | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [liveRefreshKey, setLiveRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [busyHw, setBusyHw] = useState<number | null>(null);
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

  const submitWithFile = async (h: Homework) => {
    setBusyHw(h.id);
    setError("");
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      const uploaded = await learningApi.uploadHomeworkFile(
        h.id,
        asset.uri,
        asset.name || "homework.bin",
        asset.mimeType || undefined,
      );
      await learningApi.submitHomework(h.id, {
        comment: "Submitted from Madrasti app",
        file_name: uploaded.file_name,
        file_url: uploaded.file_url,
      });
      await load();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusyHw(null);
    }
  };

  const openFile = async (url?: string | null) => {
    if (!url) return;
    await Linking.openURL(url);
  };

  const dueCount = homework.filter((h) => !h.my_submission || h.my_submission.status === "submitted").length;
  const unpaid = invoices.filter((i) => i.status === "Due" || i.status === "Overdue");

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppHeader unreadCount={unreadCount} onOpenNotifications={() => setDrawer("notifications")} />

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
              <Eyebrow>{t("home.greeting")}</Eyebrow>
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
                    style={[styles.childCard, selectedChild?.id === c.id && styles.childCardOn]}
                  >
                    <Avatar initials={initials(c.full_name)} tone={c.id % 2 ? "violet" : "brand"} />
                    <View>
                      <Text style={styles.childName}>{c.full_name.split(" ")[0]}</Text>
                      <Text style={styles.childSub}>{c.class_name || c.school_name}</Text>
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
                <Text style={styles.section}>{t("home.today")}</Text>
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

              <View style={{ marginTop: 22 }}>
                <Text style={styles.section}>{t("nav.announcements")}</Text>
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
              <Eyebrow>{t("home.greeting")}</Eyebrow>
              <Title>{user?.full_name?.split(" ")[0] || t("profile.kind_private")}</Title>
              <View style={{ marginTop: 16 }}>
                <Hero
                  role="teacher"
                  eyebrow={t("profile.kind_private")}
                  title={t("freelancer.profit_title")}
                  subtitle={`${tutorProfit?.currency || "GBP"} ${tutorProfit?.estimated_total?.toFixed?.(2) ?? "0.00"}`}
                />
              </View>
              <View style={styles.kpiGrid}>
                <View style={styles.kpiCell}>
                  <Kpi label={t("nav.classes")} value={String(tutorClassCount)} Icon={BookOpen} />
                </View>
                <View style={styles.kpiCell}>
                  <Kpi label={t("home.students")} value={String(tutorStudentCount)} tone="sky" Icon={Users} />
                </View>
                <View style={styles.kpiCell}>
                  <Kpi label={t("profile.subjects")} value={String(tutorSubjectCount)} tone="saffron" Icon={FileText} />
                </View>
                <View style={styles.kpiCell}>
                  <Kpi
                    label={t("more.profit")}
                    value={`${tutorProfit?.currency || "GBP"} ${tutorProfit?.estimated_total?.toFixed?.(0) ?? "0"}`}
                    tone="saffron"
                    Icon={Wallet}
                  />
                </View>
              </View>
              <View style={{ marginTop: 16, gap: 10 }}>
                <Button label={t("nav.classes")} onPress={() => setTab("classes")} />
                <Button label={t("more.profit")} variant="soft" onPress={() => setTab("progress")} />
                <Button label={t("more.request_payout")} variant="secondary" onPress={() => setTab("progress")} />
              </View>
              <View style={{ marginTop: 22 }}>
                <Text style={styles.section}>{t("nav.messages")}</Text>
                <Card>
                  {messages.slice(0, 3).map((m) => (
                    <ListItem key={m.id} title={m.subject || m.body.slice(0, 40)} subtitle={m.body.slice(0, 80)} />
                  ))}
                  {!messages.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          )}

          {tab === "home" && isSchoolTeacher && (
            <View>
              <Eyebrow>{t("home.greeting")}</Eyebrow>
              <Title>{user?.full_name?.split(" ")[0] || t("role.teacher")}</Title>
              <View style={{ marginTop: 16 }}>
                <Hero role="teacher" eyebrow={t("app.teaching_workspace")} title={`${classes.length} classes`} subtitle={`${homework.length} homework items`} />
              </View>
              <View style={styles.kpiRow}>
                <Kpi label="Classes" value={String(classes.length)} Icon={BookOpen} />
                <Kpi label="Homework" value={String(homework.length)} tone="saffron" Icon={FileText} />
                <Kpi label="Messages" value={String(messages.length)} tone="sky" Icon={MessageCircle} />
              </View>
              <View style={{ marginTop: 22 }}>
                <Text style={styles.section}>{t("nav.classes")}</Text>
                <Card>
                  {classes.slice(0, 5).map((c) => (
                    <ListItem key={c.id} title={c.name} subtitle={`${c.student_count} students · ${c.room || "—"}`} right={<Chip>{c.status}</Chip>} />
                  ))}
                  {!classes.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
              <View style={{ marginTop: 22 }}>
                <Text style={styles.section}>{t("nav.announcements")}</Text>
                <Card>
                  {announcements.slice(0, 3).map((a) => (
                    <ListItem key={a.id} title={a.title} subtitle={a.body.slice(0, 80)} />
                  ))}
                  {!announcements.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              </View>
            </View>
          )}

          {tab === "home" && role === "student" && (
            <View>
              <Eyebrow>{t("home.greeting")}</Eyebrow>
              <Title>{user?.full_name?.split(" ")[0] || t("role.student")}</Title>
              <View style={{ marginTop: 16 }}>
                <Hero role="student" eyebrow={t("app.learning_workspace")} title={t("nav.homework")} subtitle={`${homework.length} assigned`} />
              </View>
              <View style={styles.kpiRow}>
                <Kpi label="Homework" value={String(homework.length)} Icon={FileText} />
                <Kpi label="Progress" value={String(progress.length)} tone="saffron" Icon={ChartColumn} />
                <Kpi label="Classes" value={String(classes.length)} tone="sky" Icon={BookOpen} />
              </View>
              <View style={{ marginTop: 22 }}>
                <Card>
                  {homework.slice(0, 4).map((h) => (
                    <ListItem
                      key={h.id}
                      title={h.title}
                      subtitle={h.class_name || ""}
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
              <Card style={{ marginTop: 14 }}>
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
              <Card style={{ marginTop: 14 }}>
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
              childrenList={role === "parent" ? children : undefined}
              onTab={setTab}
              onChildAction={(id, next) => {
                setChildId(id);
                setTab(next);
              }}
              onConnect={() => router.push(CONNECT_SCHOOL)}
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

          {tab === "availability" && (
            <AvailabilityEditor teacherKind={isPrivateTutor ? "private" : teacherKind} />
          )}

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

          {tab === "classes" && isPrivateTutor ? (
            <View style={{ gap: 18 }}>
              <LiveClassroomPanel mode="tutor" refreshKey={liveRefreshKey} embedded />
              <FreelancerClassesPanel mode="classes" />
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
              <Eyebrow>{role === "teacher" ? t("nav.tasks") : t("nav.homework")}</Eyebrow>
              <Title>{role === "teacher" ? t("nav.tasks") : t("nav.homework")}</Title>
              {role === "teacher" ? (
                <TeacherTasksPanel classes={classes} homework={homework} onChanged={load} />
              ) : (
                <Card style={{ marginTop: 14 }}>
                  {homework.map((h) => (
                    <View key={h.id} style={styles.hwBlock}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {h.title}
                      </Text>
                      <Text style={styles.childSub} numberOfLines={2}>
                        {[h.class_name, h.due_on].filter(Boolean).join(" · ")}
                      </Text>
                      <Chip tone={h.my_submission?.status === "returned" ? "good" : "amber"}>
                        {h.my_submission?.status || "Open"}
                      </Chip>
                      <View style={styles.hwActions}>
                        <Button
                          label={busyHw === h.id ? t("common.loading") : t("homework.upload")}
                          variant="soft"
                          loading={busyHw === h.id}
                          onPress={() => void submitWithFile(h)}
                        />
                        {h.my_submission?.file_url ? (
                          <Button
                            label={t("homework.download")}
                            variant="secondary"
                            onPress={() => void openFile(h.my_submission?.file_url)}
                          />
                        ) : null}
                      </View>
                    </View>
                  ))}
                  {!homework.length ? <Empty text={t("common.empty")} /> : null}
                </Card>
              )}
            </View>
          )}

          {tab === "progress" && isPrivateTutor ? <FreelancerClassesPanel mode="profit" /> : null}

          {tab === "progress" && !isPrivateTutor && (
            <View>
              <Eyebrow>{t("nav.progress")}</Eyebrow>
              <Title>{t("nav.progress")}</Title>
              <Card style={{ marginTop: 14 }}>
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
  );
}

const styles = StyleSheet.create({
  err: { color: colors.rose, marginBottom: 10, fontSize: 13 },
  kpiRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  kpiCell: { width: "48%", flexGrow: 1 },
  section: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink, marginBottom: 10 },
  bookingBlock: { paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  bookingActions: { flexDirection: "row", gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  childCard: {
    minWidth: 150,
    padding: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  childCardOn: { borderColor: colors.brand, borderWidth: 2 },
  childName: { fontSize: 13, fontWeight: "700", color: colors.ink },
  childSub: { fontSize: 10, color: colors.muted, marginTop: 2 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  cardTitle: { fontSize: 14, fontWeight: "700", color: colors.ink },
  lang: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  langText: { fontWeight: "700", fontSize: 12, color: colors.ink },
  langTextOn: { color: colors.onBrand },
  hwBlock: { borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 10, marginBottom: 6 },
  hwActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 4 },
});
