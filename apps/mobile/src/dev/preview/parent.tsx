import { router } from "expo-router";
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import SetupQuranScreen from "../../../app/(auth)/setup-quran";
import type { Child } from "../../api/learning";
import { Icon } from "../../components/icons/Icon";
import { GuestQuran } from "../../guest/GuestQuran";
import { FamilyManage } from "../../screens/parent/FamilyManage";
import { ParentAccount } from "../../screens/parent/ParentAccount";
import { MenuLink } from "../../screens/shared/menu";
import { Button } from "../../components/ui";
import { useI18n } from "../../i18n";
import { usePreviewGo, usePreviewNav } from "../previewNav";
import { ParentChildren } from "../../screens/parent/ParentChildren";
import { ParentLearn } from "../../screens/parent/ParentLearn";
import { ParentDeleteAccountDrawer, parentDeleteAccountDrawerHead } from "../../screens/parent/ParentDeleteAccountDrawer";
import { ParentHome } from "../../screens/parent/ParentHome";
import { ParentFindSchool } from "../../screens/parent/ParentFindSchool";
import { ParentChildStudy } from "../../screens/parent/ParentChildStudy";
import { ParentMessageDrawer, parentMessageDrawerHead } from "../../screens/parent/ParentMessageDrawer";
import { ParentMessages } from "../../screens/parent/ParentMessages";
import { ParentNotificationsDrawer, parentNotificationsDrawerHead } from "../../screens/parent/ParentNotificationsDrawer";
import { ParentPayments } from "../../screens/parent/ParentPayments";
import { ParentProfileDrawer, parentProfileDrawerHead } from "../../screens/parent/ParentProfileDrawer";
import { ParentProfileEditDrawer, parentProfileEditDrawerHead } from "../../screens/parent/ParentProfileEditDrawer";
import { useTheme } from "../../theme/ThemeContext";
import type { PreviewPage } from "./types";

const noop = () => undefined;

/** zip madrasti.js `children` */
const children = {
  yousef: {
    name: "Yousef Saleh",
    age: 10,
    school: "Al Noor Weekend School",
    avatar: "YS",
    contexts: [
      { id: "school", type: "School", title: "Al Noor School", sub: "Main branch" },
      { id: "quran", type: "Course", title: "Monday Quran", sub: "Level 4 · 17:00" },
      { id: "arabic", type: "Course", title: "Wednesday Arabic", sub: "A2 · 18:00" },
    ],
  },
  layla: {
    name: "Layla Saleh",
    age: 7,
    school: "Al Noor Weekend School",
    avatar: "LS",
    contexts: [
      { id: "school", type: "School", title: "Al Noor School", sub: "Main branch" },
      { id: "turkish", type: "Course", title: "Saturday Turkish", sub: "A1 · 11:30" },
      { id: "math", type: "Course", title: "Tuesday Maths", sub: "Online · 17:30" },
    ],
  },
};
type ChildId = keyof typeof children;
const childIds = Object.keys(children) as ChildId[];

const kids = childIds.map((id) => ({
  id,
  name: children[id].name,
  age: `Age ${children[id].age}`,
  avatar: children[id].avatar,
  tone: id === "layla" ? ("violet" as const) : undefined,
}));

/** zip parentHome() `detail` per context */
const detailFor = (ctx: string) =>
  ctx === "school"
    ? { att: "96%", hw: "2", pay: "£45", today: "School day · 09:30–13:00", next: "Parent meeting · Mon 16:30", progress: "Autumn report published", update: "School starts 10:30 next Sunday" }
    : ctx === "quran"
      ? { att: "97%", hw: "1", pay: "Paid", today: "Monday Quran · 17:00", next: "Next: 26 Oct · Room 2", progress: "Surah Al-Mulk · 75%", update: "Teacher feedback added" }
      : ctx === "arabic"
        ? { att: "94%", hw: "1", pay: "£20", today: "Wednesday Arabic · 18:00", next: "Next: 28 Oct · Room 5", progress: "Arabic A2 · Good progress", update: "New worksheet uploaded" }
        : ctx === "turkish"
          ? { att: "98%", hw: "0", pay: "Paid", today: "Saturday Turkish · 11:30", next: "Next: 24 Oct", progress: "A1 · Unit 3", update: "Vocabulary list uploaded" }
          : { att: "93%", hw: "2", pay: "£30", today: "Tuesday Maths · 17:30", next: "Online · 27 Oct", progress: "Fractions · 82%", update: "Recording available" };

/** zip madrasti.js `staffProfiles.parent` */
const parentProfile = {
  name: "Omar Saleh",
  email: "omar.saleh@gmail.com",
  phone: "+44 7700 900789",
  address: "12 Park Road",
  country: "United Kingdom",
  city: "Birmingham",
  title: "Primary guardian",
  joined: "Sep 2024",
  initials: "OS",
};

function HomePreview() {
  const { t, locale } = useI18n();
  const [child, setChild] = useState<ChildId>("yousef");
  const c = children[child];
  const hour = new Date().getHours();
  const hello = hour < 12 ? t("home.good_morning") : hour < 17 ? t("home.good_afternoon") : t("home.good_evening");
  return (
    <ParentHome
      eyebrow={t("parent.workspace")}
      title={`${hello}${locale === "ar" ? "، " : ", "}Omar`}
      children_={kids}
      childId={child}
      onSelectChild={(id) => setChild(id as ChildId)}
      onManage={noop}
      onAdd={noop}
      childName={c.name}
      paths={[{ id: "school", title: c.school, sub: c.contexts[0]?.title || "School" }]}
      today={c.contexts[0] ? `${c.contexts[0].title} · homework` : "No class today"}
      onStartSchool={noop}
      onStartSelf={noop}
      onStartTutor={noop}
    />
  );
}

function EmptyHomePreview() {
  const { t, locale } = useI18n();
  const hour = new Date().getHours();
  const hello = hour < 12 ? t("home.good_morning") : hour < 17 ? t("home.good_afternoon") : t("home.good_evening");
  return (
    <ParentHome
      eyebrow={t("parent.workspace")}
      title={`${hello}${locale === "ar" ? "، " : ", "}Omar`}
      children_={[{ id: "nora", name: "Nora Saleh", age: "Family", avatar: "NS" }]}
      childId="nora"
      onSelectChild={noop}
      onManage={noop}
      onAdd={noop}
      childName="Nora Saleh"
      paths={[]}
      today="No lessons yet"
      onStartSchool={noop}
      onStartSelf={noop}
      onStartTutor={noop}
    />
  );
}

/** Preview-only stand-in for the shared `Drawer` shell: `.drawer` + `.drawer-head` + `.drawer-body`. */
function DrawerPreview({ title, subtitle, children: body }: { title: string; subtitle: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginHorizontal: -16, marginTop: -8, backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, borderWidth: 1, borderColor: colors.line }}>
      <View style={{ width: 42, height: 5, borderRadius: 9, backgroundColor: colors.line, alignSelf: "center", marginTop: 9 }} />
      <View style={{ paddingTop: 8, paddingHorizontal: 18, paddingBottom: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, lineHeight: 21.6, letterSpacing: -0.36, color: colors.ink }}>{title}</Text>
          <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 }}>{subtitle}</Text>
        </View>
        <Pressable style={{ width: 40, height: 40, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, alignItems: "center", justifyContent: "center" }}>
          <Icon name="close" size={18} color={colors.ink} strokeWidth={1.9} />
        </Pressable>
      </View>
      <View style={{ paddingTop: 4, paddingHorizontal: 18, paddingBottom: 28 }}>{body}</View>
    </View>
  );
}

const previewKids: Child[] = [
  {
    id: 1,
    full_name: "Yousef Saleh",
    status: "active",
    school_name: "Al Noor School",
    school_id: 1,
    class_name: "Wednesday Arabic",
    class_names: ["Wednesday Arabic", "Monday Quran"],
    attendance_rate: "96%",
    user_id: 11,
    has_login: true,
    family_child_id: 1,
  },
  {
    id: 2,
    full_name: "Layla Saleh",
    status: "active",
    school_name: "Iqra Weekend School",
    school_id: 2,
    class_name: "Tuesday Maths",
    class_names: ["Tuesday Maths", "Saturday Turkish"],
    attendance_rate: "94%",
    user_id: null,
    has_login: true,
    family_child_id: 2,
  },
];

const previewFamily = [
  {
    id: 1,
    full_name: "Yousef Saleh",
    user_id: 11,
    username: "yousef",
    has_login: true,
    is_active: true,
    schools: [{ id: 1, name: "Al Noor School", student_id: 1 }],
  },
  {
    id: 2,
    full_name: "Layla Saleh",
    user_id: null,
    username: null,
    has_login: false,
    is_active: true,
    schools: [{ id: 2, name: "Iqra Weekend School", student_id: 2 }],
  },
];

const previewTutors = [
  { id: 1, display_name: "Ust. Mariam", slug: "mariam", city: "Birmingham", subjects: "Quran · Arabic", rate_label: "from £18" },
  { id: 2, display_name: "Mr Khalid", slug: "khalid", city: "Online", subjects: "Arabic", rate_label: "from £15" },
];

function FamilyPreview() {
  const [addOpen, setAddOpen] = useState(false);
  return (
    <View>
      <ParentChildren
        children_={previewKids.map((c) => ({
          id: String(c.id),
          name: c.full_name,
          school: c.school_name,
          avatar: c.full_name
            .split(" ")
            .map((part) => part[0])
            .join("")
            .slice(0, 2),
          tone: c.id % 2 ? ("violet" as const) : ("brand" as const),
          contexts: [
            {
              id: "school",
              type: "School",
              title: c.class_name || "School",
              sub: c.attendance_rate || "",
            },
          ],
        }))}
        onAdd={() => setAddOpen(true)}
        onOpen={noop}
      />
      <View style={{ marginTop: 22 }}>
        <FamilyManage
          hideHeader
          addOpen={addOpen}
          onAddClose={() => setAddOpen(false)}
          preview={{ family: previewFamily, schoolKids: previewKids }}
        />
      </View>
    </View>
  );
}

function ParentMorePreview() {
  const { t } = useI18n();
  const go = usePreviewGo();
  const nav = usePreviewNav();
  return (
    <View>
      <ParentAccount
        name={parentProfile.name}
        onNavigate={go}
        onLogout={() => nav?.logout()}
      />
    </View>
  );
}

function LearnPreview({
  childId,
  subject,
  view,
}: {
  childId: number;
  subject?: "arabic" | "quran";
  view?: "hub" | "choose" | "wizard" | "tutors";
}) {
  return (
    <ParentLearn
      schoolChildren={previewKids}
      selectedStudentId={childId}
      bookings={[]}
      homework={[]}
      onSelectStudent={noop}
      onManage={noop}
      onOpenCalendar={noop}
      onReload={noop}
      preview={{
        family: previewFamily,
        selfRows: [],
        tutors: previewTutors,
        offerings: [{ id: 9, title: "Arabic evening class", schedule: "Tue 18:00", price_gbp: 18 }],
        startSubject: subject,
        startView: view,
      }}
    />
  );
}

function PreviewMenu() {
  const links = [
    ["home", "Home"],
    ["home-empty", "Home · no path yet"],
    ["family", "Manage children"],
    ["learn", "Learn · Yousef Arabic"],
    ["find-school", "Find a school"],
    ["find-tutor", "Find a tutor"],
    ["child-mode", "Child mode"],
    ["learn-done", "Self study done"],
    ["learn-quran", "Learn · Yousef Quran"],
    ["learn-choose", "Learn · Layla not enrolled"],
    ["learn-wizard", "Arabic self study wizard"],
    ["learn-quran-wizard", "Quran self study wizard"],
    ["learn-tutors", "Find a tutor"],
    ["messages", "Messages"],
    ["payments", "Payments"],
    ["account", "More"],
    ["quran-setup", "Quran plan wizard"],
    ["quran-page", "Quran page"],
  ] as const;
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: "800", fontSize: 22 }}>Preview screens</Text>
      <Text>No login. Sample data only.</Text>
      {links.map(([page, label]) => (
        <Pressable
          key={page}
          onPress={() => router.push(`/design-preview?role=parent&page=${page}`)}
          style={{ padding: 12, borderRadius: 12, backgroundColor: "#fff", borderWidth: 1, borderColor: "#d7e0dc" }}
        >
          <Text style={{ fontWeight: "700" }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Mock-data preview pages for the "parent" role. Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  menu: { tab: "home", render: () => <PreviewMenu /> },
  home: { tab: "home", render: () => <HomePreview /> },
  "home-empty": { tab: "home", render: () => <EmptyHomePreview /> },
  family: {
    tab: "children",
    render: () => <FamilyPreview />,
  },
  learn: { tab: "learn", render: () => <LearnPreview childId={1} subject="arabic" /> },
  "learn-quran": { tab: "learn", render: () => <LearnPreview childId={1} subject="quran" /> },
  "learn-choose": { tab: "learn", render: () => <LearnPreview childId={2} subject="arabic" view="choose" /> },
  "learn-wizard": { tab: "learn", render: () => <LearnPreview childId={1} subject="arabic" view="wizard" /> },
  "learn-quran-wizard": { tab: "learn", render: () => <LearnPreview childId={1} subject="quran" view="wizard" /> },
  "learn-tutors": { tab: "learn", render: () => <LearnPreview childId={2} subject="arabic" view="tutors" /> },
  "find-school": {
    tab: "more",
    render: () => (
      <ParentFindSchool
        onBack={noop}
        onJoin={noop}
        preview={[
          { id: 1, name: "Al Noor Weekend School", slug: "al-noor", city: "Birmingham" },
          { id: 2, name: "Iqra Weekend School", slug: "iqra", city: "London" },
        ]}
      />
    ),
  },
  "find-tutor": { tab: "more", render: () => <LearnPreview childId={1} subject="arabic" view="tutors" /> },
  "child-mode": {
    tab: "home",
    render: () => (
      <ParentChildStudy
        child={{ name: "Yousef Saleh", username: "yousef", learnerId: null, studentId: 1, familyChildId: 1, school: true, self: null }}
        homework={[{ id: 1, title: "Arabic reading", class_group_id: 1, class_name: "Wednesday Arabic", due_on: "28 Oct", student_ids: [1] }]}
      />
    ),
  },
  "learn-done": { tab: "learn", render: () => <LearnPreview childId={1} subject="arabic" view="wizard" /> },
  "quran-setup": { tab: "learn", render: () => <SetupQuranScreen /> },
  "quran-page": {
    tab: "learn",
    render: () => (
      <GuestQuran
        preview={{
          parts: [{ chapter: 1, name_simple: "Al-Fatihah", name_arabic: "الفاتحة", verses_count: 7, revelation_place: "makkah" }],
          edition: { id: 1, language: "english", name: "English" },
          meanings: {
            "1:1": "In the name of Allah, the Entirely Merciful, the Especially Merciful.",
            "1:2": "All praise is due to Allah, Lord of the worlds.",
            "1:3": "The Entirely Merciful, the Especially Merciful.",
            "1:4": "Master of the Day of Judgment.",
            "1:5": "It is You we worship and You we ask for help.",
          },
          chapter: {
            chapter_number: 1,
            name_arabic: "الفاتحة",
            name_simple: "Al-Fatihah",
            verses: [
              { verse_number: 1, verse_key: "1:1", text_uthmani: "بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ", words: [{ text: "بِسْمِ" }, { text: "اللَّهِ" }, { text: "الرَّحْمَٰنِ" }, { text: "الرَّحِيمِ" }] },
              { verse_number: 2, verse_key: "1:2", text_uthmani: "الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ", words: [{ text: "الْحَمْدُ" }, { text: "لِلَّهِ" }, { text: "رَبِّ" }, { text: "الْعَالَمِينَ" }] },
              { verse_number: 3, verse_key: "1:3", text_uthmani: "الرَّحْمَٰنِ الرَّحِيمِ", words: [{ text: "الرَّحْمَٰنِ" }, { text: "الرَّحِيمِ" }] },
              { verse_number: 4, verse_key: "1:4", text_uthmani: "مَالِكِ يَوْمِ الدِّينِ", words: [{ text: "مَالِكِ" }, { text: "يَوْمِ" }, { text: "الدِّينِ" }] },
              { verse_number: 5, verse_key: "1:5", text_uthmani: "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ", words: [{ text: "إِيَّاكَ" }, { text: "نَعْبُدُ" }, { text: "وَإِيَّاكَ" }, { text: "نَسْتَعِينُ" }] },
            ],
            timestamps: [],
          },
        }}
      />
    ),
  },
  children: {
    tab: "children",
    render: () => (
      <ParentChildren
        children_={childIds.map((id) => ({
          id,
          name: children[id].name,
          school: children[id].school,
          avatar: children[id].avatar,
          tone: id === "layla" ? "violet" : "brand",
          contexts: children[id].contexts,
        }))}
        onOpen={noop}
      />
    ),
  },
  messages: {
    tab: "messages",
    render: () => (
      <ParentMessages
        threads={[
          { id: "1", from: "Ust. Mariam", preview: "Yousef did very well in recitation today.", time: "2m" },
          { id: "2", from: "Al Noor Admin Office", preview: "Your parent meeting is confirmed for Monday.", tone: "blue" },
          { id: "3", from: "Mr Khalid", preview: "Arabic worksheet feedback is ready.", tone: "amber" },
        ]}
        onBack={noop}
        onNewMessage={noop}
      />
    ),
  },
  payments: {
    tab: "payments",
    render: () => (
      <View style={{ gap: 12 }}>
        <ParentPayments
          balance="£95.00"
          balanceSub="Across Yousef and Layla · 2 items due"
          onPayNow={noop}
          invoices={[
            { id: "1", title: "Yousef · Term instalment", sub: "Due 28 Oct · Al Noor School", chip: "£45", paid: false, tone: "amber" },
            { id: "2", title: "Layla · Maths Support", sub: "Due 30 Oct · Online course", chip: "£50", paid: false, tone: "blue" },
            { id: "3", title: "Science Museum Trip", sub: "Paid 02 Oct · Receipt #R1901", chip: "Paid", paid: true },
          ]}
        />
        <View style={{ borderRadius: 18, borderWidth: 1, borderColor: "#d7e0dc", backgroundColor: "#fff", padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: "800" }}>Arabic self-study sessions</Text>
          <Text>Hours and price come from the server.</Text>
          <Button label="Buy 1 Arabic hour" variant="secondary" onPress={noop} />
        </View>
        <View style={{ borderRadius: 18, borderWidth: 1, borderColor: "#d7e0dc", backgroundColor: "#fff", padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: "800" }}>Tutor packs</Text>
          <Text>Live hour pack · £25</Text>
        </View>
      </View>
    ),
  },
  account: {
    tab: "account",
    render: () => <ParentMorePreview />,
  },
  "drawer-message": {
    tab: "messages",
    render: () => (
      <DrawerPreview {...parentMessageDrawerHead}>
        <ParentMessageDrawer recipients={["Al Noor Admin Office", "Ust. Mariam", "Mr Khalid"]} onSend={noop} />
      </DrawerPreview>
    ),
  },
  "drawer-deleteAccount": {
    tab: "account",
    render: () => (
      <DrawerPreview {...parentDeleteAccountDrawerHead}>
        <ParentDeleteAccountDrawer onConfirm={noop} onInvalid={noop} />
      </DrawerPreview>
    ),
  },
  "drawer-notifications": {
    tab: "home",
    render: () => (
      <DrawerPreview {...parentNotificationsDrawerHead}>
        <ParentNotificationsDrawer
          items={[
            { id: "1", title: "School update", body: "Parent meeting timetable changed" },
            { id: "2", title: "Homework due", body: "Yousef · Arabic Reading" },
            { id: "3", title: "Payment receipt", body: "£45.00 received" },
          ]}
          onRead={noop}
          onDelete={noop}
        />
      </DrawerPreview>
    ),
  },
  "drawer-profile": {
    tab: "account",
    render: () => (
      <DrawerPreview {...parentProfileDrawerHead}>
        <ParentProfileDrawer profile={parentProfile} roleLabel="Parent" onChangePhoto={noop} onEdit={noop} />
      </DrawerPreview>
    ),
  },
  "drawer-profileEdit": {
    tab: "account",
    render: () => (
      <DrawerPreview {...parentProfileEditDrawerHead}>
        <ParentProfileEditDrawer profile={parentProfile} onChangePhoto={noop} onSave={noop} onInvalid={noop} />
      </DrawerPreview>
    ),
  },
};
