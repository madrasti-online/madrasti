import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { ParentAccount } from "../../screens/parent/ParentAccount";
import { ParentChildren } from "../../screens/parent/ParentChildren";
import { ParentDeleteAccountDrawer, parentDeleteAccountDrawerHead } from "../../screens/parent/ParentDeleteAccountDrawer";
import { ParentHome } from "../../screens/parent/ParentHome";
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
  const [child, setChild] = useState<ChildId>("yousef");
  const [ctx, setCtx] = useState("school");
  const c = children[child];
  return (
    <ParentHome
      eyebrow="Family dashboard"
      title="Good evening, Omar"
      children_={kids}
      childId={child}
      onSelectChild={(id) => {
        setChild(id as ChildId);
        setCtx(children[id as ChildId].contexts[0]!.id);
      }}
      onManage={noop}
      onAdd={noop}
      childName={c.name}
      childAvatar={c.avatar}
      contexts={c.contexts}
      contextId={ctx}
      onSelectContext={setCtx}
      detail={detailFor(ctx)}
      onCalendar={noop}
      onProgress={noop}
      onMessage={noop}
      onCertificates={noop}
      onPayments={noop}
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

/** Mock-data preview pages for the "parent" role. Key = ?page= value. */
export const pages: Record<string, PreviewPage> = {
  home: { tab: "home", render: () => <HomePreview /> },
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
    ),
  },
  account: {
    tab: "account",
    render: () => <ParentAccount name={parentProfile.name} docsTodo={1} onNavigate={noop} onConnectSchool={noop} />,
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
