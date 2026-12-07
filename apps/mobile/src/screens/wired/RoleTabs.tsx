/**
 * Real-data adapters: the new design screens, fed by the account APIs already loaded in
 * app/(app)/index.tsx. Flows that write data (attendance save, homework, live class, profile,
 * tutor class tools) stay on their working panels.
 */
import { router, type Href } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { Child, ClassRow, Homework, Invoice, Message, NotificationRow, ProgressRow } from "../../api/learning";
import { learningApi } from "../../api/learning";
import type { ParentBooking, ParentMeeting, TutorOffering, TutorProfit } from "../../api/ops";
import { userMessageFromError } from "../../api/client";
import type { TeacherKind } from "../../api/auth";
import type { AppRole } from "../../theme/colors";
import type { TabId } from "../../components/BottomNav";
import { DocumentsPanel } from "../../components/DocumentsPanel";
import { PreferencesPanel } from "../../components/PreferencesPanel";
import { RecordingsPanel } from "../../components/RecordingsPanel";
import { SelfStudyHomePanel } from "../../components/SelfStudyHomePanel";
import { SwipeAttendanceRow } from "../../components/SwipeAttendanceRow";
import { Button, Card, Empty, Field } from "../../components/ui";
import { MenuLink } from "../shared/menu";
import { AppearanceScreen } from "../shared/Appearance";
import { LanguageScreen } from "../shared/LanguageScreen";
import { NotificationsScreen } from "../shared/Notifications";
import { MessagesScreen } from "../shared/MessagesScreen";
import { ParentAccount } from "../parent/ParentAccount";
import { ParentChildren } from "../parent/ParentChildren";
import { ParentHome } from "../parent/ParentHome";
import { ParentMessages } from "../parent/ParentMessages";
import { ParentPayments } from "../parent/ParentPayments";
import { StudentClasses } from "../student/StudentClasses";
import { StudentHome } from "../student/StudentHome";
import { StudentMore } from "../student/StudentMore";
import { StudentProgress } from "../student/StudentProgress";
import { StudentStyleProvider, type StudentStyle } from "../student/StudentStyleContext";
import type { LiveSession } from "../student/live";
import { TeacherAttendance } from "../teacher/TeacherAttendance";
import { TeacherClasses } from "../teacher/TeacherClasses";
import { TeacherHome } from "../teacher/TeacherHome";
import { TeacherMore } from "../teacher/TeacherMore";
import type { TeacherClass } from "../teacher/types";
import { TutorHome } from "../tutor/TutorHome";
import { TutorMore } from "../tutor/TutorMore";
import type { TutorClass } from "../tutor/model";
import { useTheme, type ThemePref } from "../../theme/ThemeContext";
import { useI18n } from "../../i18n";

const QURAN = "/quran" as Href;
const CONNECT = "/(auth)/connect-school" as Href;

type Panel =
  | null
  | "documents"
  | "recordings"
  | "preferences"
  | "language"
  | "appearance"
  | "notifications"
  | "self_study"
  | "compose";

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
  return inv.amount_label || `£${Number(inv.amount_gbp).toFixed(2)}`;
}

function offeringToClass(o: TutorOffering): TutorClass {
  const raw = (o.days_of_week || "").toLowerCase();
  const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const day = names.findIndex((d) => raw.includes(d));
  const inPerson = /person|site|centre|center|school/i.test(o.mode || "");
  return {
    id: String(o.id),
    name: o.title,
    level: o.level || "",
    mode: inPerson ? "In person" : "Online",
    day: day < 0 ? new Date().getDay() : day,
    time: (o.start_time || o.schedule || "").slice(0, 5) || "—",
    mins: 45,
    price: Number(o.price_gbp || 0),
    seats: o.capacity || 0,
    booked: o.confirmed ?? o.students ?? 0,
    listed: o.status !== "draft" && o.status !== "hidden" && o.status !== "unlisted",
  };
}

export type RoleTabsProps = {
  tab: TabId;
  setTab: (id: TabId) => void;
  role: AppRole;
  teacherKind: TeacherKind | null;
  isPrivateTutor: boolean;
  isSchoolTeacher: boolean;
  userName: string;
  locale: "en" | "ar";
  setLocale: (l: "en" | "ar") => void;
  logout: () => void;
  children_: Child[];
  childId: number | null;
  setChildId: (id: number) => void;
  classes: ClassRow[];
  homework: Homework[];
  progress: ProgressRow[];
  invoices: Invoice[];
  messages: Message[];
  notifications: NotificationRow[];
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
  liveStudent: React.ReactNode;
  liveTutor: React.ReactNode;
  tutorSessions: React.ReactNode;
  tutorCreate: React.ReactNode;
  onTutorCreate: () => void;
  logClassId: number | null;
  setLogClassId: (id: number) => void;
  roster: { student_id: number; full_name: string }[];
  marks: Record<number, "present" | "absent" | "late">;
  setMarks: React.Dispatch<React.SetStateAction<Record<number, "present" | "absent" | "late">>>;
  savingLog: boolean;
  onSaveLog: () => void;
};

export function RoleTabs(p: RoleTabsProps) {
  const { colors, preference, setPreference } = useTheme();
  const { t } = useI18n();
  const [panel, setPanel] = useState<Panel>(null);
  const [studentStyle, setStudentStyle] = useState<StudentStyle>("clean");
  const [hiddenNotes, setHiddenNotes] = useState<Record<string, boolean>>({});
  const [msgTo, setMsgTo] = useState("");
  const [msgBody, setMsgBody] = useState("");
  const [contextId, setContextId] = useState("school");

  useEffect(() => {
    setPanel(null);
  }, [p.tab, p.role]);

  const first = p.userName.split(" ")[0] || p.userName;
  const child = p.children_.find((c) => c.id === p.childId) || p.children_[0] || null;
  const unpaid = p.invoices.filter((i) => i.status === "Due" || i.status === "Overdue");
  const dueHw = p.homework.filter((h) => !h.my_submission || h.my_submission.status === "submitted");
  const notes = p.notifications
    .filter((n) => !hiddenNotes[String(n.id)])
    .map((n) => ({ id: String(n.id), title: n.title, sub: n.body || n.kind }));

  const markRead = async (id: string) => {
    setHiddenNotes((m) => ({ ...m, [id]: true }));
    try {
      await learningApi.markRead(Number(id));
    } catch {
      /* the row stays hidden this visit */
    }
  };
  const deleteNote = async (id: string) => {
    setHiddenNotes((m) => ({ ...m, [id]: true }));
    try {
      await learningApi.deleteNotification(Number(id));
    } catch {
      /* the row stays hidden this visit */
    }
  };

  const goMore = (page: string) => {
    if (page === "messages") {
      p.setTab("messages");
      return;
    }
    if (page === "classes" || page === "calendar") {
      p.setTab(p.isPrivateTutor || p.isSchoolTeacher ? (page === "calendar" && p.isPrivateTutor ? "availability" : "classes") : "classes");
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
      p.setTab("progress");
      return;
    }
    if (page === "privacy") {
      p.setTab("account");
      return;
    }
    if (
      page === "documents" ||
      page === "recordings" ||
      page === "preferences" ||
      page === "language" ||
      page === "appearance" ||
      page === "notifications" ||
      page === "self_study"
    ) {
      setPanel(page);
    }
  };

  const extras = (
    <View style={{ marginTop: 8 }}>
      <MenuLink icon="book" title="Quran" subtitle="Plan, homework and revision" onPress={() => router.push(QURAN)} />
      <MenuLink icon="spark" title="Self study" subtitle="Arabic and Quran on your own" onPress={() => setPanel("self_study")} />
      {p.role === "parent" ? (
        <MenuLink icon="people" title="Connect a school" subtitle="Scan the school code" onPress={() => router.push(CONNECT)} />
      ) : null}
      <MenuLink icon="logout" title="Log out" subtitle="Leave this account" onPress={p.logout} last />
    </View>
  );

  const sub = panel ? (
    <View>
      {panel === "documents" ? <DocumentsPanel role={p.role} teacherKind={p.teacherKind} /> : null}
      {panel === "recordings" ? <RecordingsPanel role={p.role} teacherKind={p.teacherKind} /> : null}
      {panel === "preferences" ? <PreferencesPanel /> : null}
      {panel === "self_study" ? <SelfStudyHomePanel /> : null}
      {panel === "language" ? (
        <LanguageScreen
          value={p.locale === "ar" ? "Arabic" : "English"}
          onBack={() => setPanel(null)}
          onChange={(l) => p.setLocale(l === "Arabic" ? "ar" : "en")}
        />
      ) : null}
      {panel === "appearance" ? (
        <AppearanceScreen
          theme={preference}
          onThemeChange={(v: ThemePref) => setPreference(v)}
          studentStyle={p.role === "student" ? studentStyle : undefined}
          onStudentStyleChange={p.role === "student" ? setStudentStyle : undefined}
          onBack={() => setPanel(null)}
        />
      ) : null}
      {panel === "notifications" ? (
        <NotificationsScreen items={notes} onRead={markRead} onDelete={deleteNote} onBack={() => setPanel(null)} />
      ) : null}
      {panel !== "language" && panel !== "appearance" && panel !== "notifications" ? (
        <Button label="Back" variant="secondary" onPress={() => setPanel(null)} />
      ) : null}
    </View>
  ) : null;

  let body: React.ReactNode = null;

  if (p.tab === "home" && p.role === "parent") {
    const contexts = child
      ? [
          { id: "school", type: "School", title: child.school_name || "School", sub: child.class_name || "Main" },
          ...p.parentBookings.slice(0, 3).map((b) => ({
            id: `b-${b.id}`,
            type: "Course",
            title: b.offering,
            sub: b.requested_slot || b.student_name,
          })),
        ]
      : [];
    const ctx = contexts.find((c) => c.id === contextId) || contexts[0];
    const nextMeet = p.parentMeetings[0];
    const nextBook = p.parentBookings[0];
    body = (
      <View>
        {p.liveStudent}
        {!p.children_.length ? (
          <Card style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.ink, fontWeight: "700" }}>{t("auth.connect_school")}</Text>
            <Text style={{ color: colors.muted, marginTop: 4 }}>{t("auth.connect_school_hint")}</Text>
            <Button label={t("auth.scan_qr")} onPress={() => router.push(CONNECT)} />
          </Card>
        ) : null}
        <ParentHome
          eyebrow="Family dashboard"
          title={greet(first)}
          children_={p.children_.map((c) => ({
            id: String(c.id),
            name: c.full_name,
            age: c.year_label || c.class_name || c.school_name,
            avatar: initials(c.full_name),
            tone: c.id % 2 ? "violet" : "brand",
          }))}
          childId={String(child?.id || "")}
          onSelectChild={(id) => {
            p.setChildId(Number(id));
            setContextId("school");
          }}
          onManage={() => p.setTab("children")}
          childName={child?.full_name || ""}
          childAvatar={child ? initials(child.full_name) : ""}
          contexts={contexts}
          contextId={ctx?.id || "school"}
          onSelectContext={setContextId}
          detail={{
            att: child?.attendance_rate || "—",
            hw: String(dueHw.length),
            pay: unpaid[0] ? money(unpaid[0]) : "Paid",
            today: child?.class_name || child?.school_name || "No class today",
            next: nextMeet
              ? [nextMeet.starts_at?.slice(0, 16), nextMeet.format].filter(Boolean).join(" · ")
              : nextBook?.requested_slot || "Nothing scheduled",
            progress: p.progress[0]?.title || child?.class_name || "Progress",
            update: p.announcements[0]?.title || "No new update",
          }}
          onCalendar={() => p.setTab("children")}
          onProgress={() => p.setTab("children")}
          onMessage={() => p.setTab("messages")}
          onCertificates={() => {
            p.setTab("more");
            setPanel("documents");
          }}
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
    const next = p.classes[0];
    body = (
      <View>
        <TeacherHome
          title={greet(first)}
          next={{
            title: next?.name || (p.classes.length ? `${p.classes.length} classes` : "No class"),
            sub: next ? `${next.student_count} students · ${next.room || "—"}` : "Nothing on the timetable",
          }}
          kpis={{
            classesToday: String(p.classes.length),
            toReview: String(p.homework.length),
            messages: String(p.messages.length),
          }}
          today={p.classes.slice(0, 6).map((c) => ({
            id: String(c.id),
            title: c.name,
            sub: `${c.student_count} students · ${c.room || "—"}`,
            icon: "book" as const,
            chip: c.status,
          }))}
          reviewSub={p.homework.length ? `${p.homework.length} to review` : "Nothing waiting"}
          onTakeAttendance={() => p.setTab("attendance")}
          onOpenClass={() => p.setTab("classes")}
          onFullSchedule={() => p.setTab("classes")}
          onAssignHomework={() => p.setTab("homework")}
          onReview={() => p.setTab("homework")}
          onMessage={() => p.setTab("messages")}
        />
      </View>
    );
  } else if (p.tab === "home" && p.isPrivateTutor) {
    const amount = `${p.tutorProfit?.currency || "GBP"} ${Number(p.tutorProfit?.estimated_total ?? 0).toFixed(2)}`;
    body = (
      <View>
        <TutorHome
          tutorName={first}
          classes={p.tutorOfferings.map(offeringToClass)}
          todaySessions={[]}
          expectedText={amount}
          summaryText={`${p.tutorClassCount} classes · ${p.tutorStudentCount} students booked`}
          showDemoNote={false}
          onCreateClass={p.onTutorCreate}
          onProfit={() => p.setTab("progress")}
          onCalendar={() => p.setTab("availability")}
          onClasses={() => p.setTab("classes")}
          onMarket={() => p.setTab("market")}
          onJoin={() => undefined}
          onCancelSession={() => undefined}
        />
        {p.tutorSessions}
        {p.tutorCreate}
      </View>
    );
  } else if (p.tab === "home" && p.role === "student") {
    const sessions: LiveSession[] = p.classes.slice(0, 4).map((c) => ({
      id: String(c.id),
      name: c.name,
      teacher: c.teacher_name || "",
      day: new Date().getDay(),
      time: c.room || "",
      mins: 45,
      mode: "In person",
      status: "scheduled",
    }));
    body = (
      <View>
        {p.liveStudent}
        <StudentHome
          eyebrow="Student"
          title={`Hi ${first}`}
          sessions={sessions}
          onJoin={() => undefined}
          onCalendar={() => p.setTab("classes")}
          kpis={{
            attendance: "—",
            homework: String(p.homework.length),
            quranGoal: p.progress[0]?.percent != null ? `${p.progress[0].percent}%` : "—",
          }}
          labels={{ quranGoal: "Progress" }}
          todo={p.homework.slice(0, 4).map((h) => ({
            id: String(h.id),
            icon: "file" as const,
            title: h.title,
            subtitle: [h.class_name, h.due_on].filter(Boolean).join(" · "),
            chip: { label: h.my_submission?.status || "Open", tone: h.my_submission?.status === "returned" ? ("good" as const) : ("amber" as const) },
          }))}
          onHomework={() => p.setTab("homework")}
          onProgress={() => p.setTab("progress")}
          onRecordings={() => {
            p.setTab("more");
            setPanel("recordings");
          }}
          onMessage={() => p.setTab("messages")}
        />
      </View>
    );
  } else if (p.tab === "children" && p.role === "parent") {
    body = (
      <View>
        <ParentChildren
          children_={p.children_.map((c) => ({
            id: String(c.id),
            name: c.full_name,
            school: c.school_name,
            avatar: initials(c.full_name),
            tone: c.id % 2 ? "violet" : "brand",
            contexts: [
              {
                id: "school",
                type: "School",
                title: c.class_name || "School",
                sub: [c.teacher_name, c.attendance_rate].filter(Boolean).join(" · "),
              },
            ],
          }))}
          onOpen={(id) => {
            p.setChildId(Number(id));
            p.setTab("home");
          }}
        />
        <View style={{ marginTop: 22 }}>
          <Card pad="list">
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
    const threads = p.messages.map((m) => ({
      id: String(m.id),
      from: m.from_name || m.subject || "Message",
      preview: m.body.slice(0, 90),
      title: m.subject || m.from_name || "Message",
      sub: m.body.slice(0, 90),
    }));
    const compose = panel === "compose" || true;
    body = (
      <View>
        {p.role === "parent" ? (
          <ParentMessages
            threads={threads}
            onBack={() => p.setTab("home")}
            onNewMessage={() => setPanel("compose")}
          />
        ) : (
          <MessagesScreen
            conversations={threads}
            onBack={() => p.setTab("home")}
            onNewMessage={() => setPanel("compose")}
          />
        )}
        {compose ? (
          <Card style={{ marginTop: 14 }}>
            <Field label="To (email)" value={msgTo} onChangeText={setMsgTo} autoCapitalize="none" />
            <Field label="Message" value={msgBody} onChangeText={setMsgBody} multiline />
            <Button
              label="Send message"
              onPress={() => {
                void learningApi
                  .sendMessage({ recipient_email: msgTo, subject: "Message from Madrasti app", body: msgBody })
                  .then(() => {
                    setMsgBody("");
                    return p.reload();
                  })
                  .catch((e) => p.setError(userMessageFromError(e, t("common.error"))));
              }}
            />
          </Card>
        ) : null}
      </View>
    );
  } else if (p.tab === "payments" && p.role === "parent") {
    const total = unpaid.reduce((s, i) => s + Number(i.amount_gbp || 0), 0);
    body = (
      <ParentPayments
        balance={unpaid.length ? `£${total.toFixed(2)}` : "£0.00"}
        balanceSub={
          unpaid.length
            ? `Across ${new Set(unpaid.map((i) => i.student_name).filter(Boolean)).size || 1} · ${unpaid.length} items due`
            : "Nothing due"
        }
        onPayNow={() => p.setError("Payment checkout is not open in the app yet.")}
        invoices={p.invoices.map((inv) => ({
          id: String(inv.id),
          title: inv.description,
          sub: [inv.invoice_no, inv.school_name, inv.student_name].filter(Boolean).join(" · "),
          chip: inv.status === "Paid" ? "Paid" : money(inv),
          paid: inv.status === "Paid",
          tone: inv.status === "Paid" ? "brand" : "amber",
        }))}
      />
    );
  } else if (p.tab === "more") {
    body = sub ?? (
      <View>
        {p.role === "parent" ? (
          <ParentAccount name={p.userName} docsTodo={0} onNavigate={goMore} onDeleteAccount={() => p.setTab("account")} />
        ) : null}
        {p.isSchoolTeacher ? (
          <TeacherMore name={p.userName} docsTodo={0} onNavigate={goMore} onDeleteAccount={() => p.setTab("account")} />
        ) : null}
        {p.isPrivateTutor ? (
          <TutorMore name={p.userName} docsToDo={0} onNavigate={goMore} onDeleteAccount={() => p.setTab("account")} />
        ) : null}
        {p.role === "student" ? (
          <StudentMore name={p.userName} documentsTodo={0} onNavigate={goMore} onDeleteAccount={() => p.setTab("account")} />
        ) : null}
        {extras}
      </View>
    );
  } else if (p.tab === "classes" && p.isSchoolTeacher) {
    const mapped: TeacherClass[] = p.classes.map((c) => ({
      id: String(c.id),
      name: c.name,
      time: c.room || "—",
      icon: "",
      students: [],
      studentCount: c.student_count,
    }));
    body = (
      <View style={{ gap: 18 }}>
        {p.liveTutor}
        <TeacherClasses
          classes={mapped}
          onCalendar={() => p.setTab("classes")}
          onOpenClass={(id) => {
            p.setLogClassId(Number(id));
            p.setTab("attendance");
          }}
          onOpenStudent={() => undefined}
          onQuickNote={() => p.setTab("homework")}
          onSafeguarding={() => p.setTab("account")}
        />
      </View>
    );
  } else if (p.tab === "classes" && p.role === "student") {
    body = (
      <View style={{ gap: 18 }}>
        {p.liveStudent}
        <StudentClasses
          classes={p.classes.map((c) => ({
            id: String(c.id),
            name: c.name,
            subtitle: [c.room, c.teacher_name, `${c.student_count} students`].filter(Boolean).join(" · "),
            chip: { label: c.status },
          }))}
          onCalendar={() => p.setTab("classes")}
        />
      </View>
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
          onStart={() => {
            const id = p.logClassId || p.classes[0]?.id;
            if (id) p.setLogClassId(id);
          }}
          onOpenClass={(id) => p.setLogClassId(Number(id))}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginVertical: 10 }}>
          {p.classes.map((c) => {
            const on = p.logClassId === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => p.setLogClassId(c.id)}
                style={{
                  borderWidth: 1,
                  borderColor: on ? colors.select : colors.line,
                  backgroundColor: on ? colors.select : colors.panel,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={{ fontWeight: "700", fontSize: 12, color: on ? colors.onSelect : colors.ink }}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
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
          <Button label={p.savingLog ? t("common.loading") : t("log.save")} loading={p.savingLog} onPress={p.onSaveLog} />
        ) : null}
      </View>
    );
  } else if (p.tab === "progress" && p.role === "student") {
    const top = p.progress[0];
    body = (
      <StudentProgress
        course={{
          subject: top?.class_name || "school",
          subjectLabel: top?.class_name || "Progress",
          title: top?.title || "No report yet",
          summary: top?.summary || top?.score_label || "",
          percent: top?.percent ?? 0,
        }}
        reports={p.progress.slice(0, 8).map((r) => ({
          id: String(r.id),
          icon: "chart" as const,
          title: r.title,
          subtitle: [r.class_name, r.score_label, r.percent != null ? `${r.percent}%` : ""].filter(Boolean).join(" · "),
        }))}
        onDownload={() => undefined}
      />
    );
  }

  if (!body) return null;
  return (
    <StudentStyleProvider style={studentStyle} onChange={setStudentStyle}>
      {body}
    </StudentStyleProvider>
  );
}
