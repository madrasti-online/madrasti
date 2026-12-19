/**
 * Parent · Home — exact port of the zip's `parentHome()` (pages/parentHome.js).
 * Presentational: data and handlers come in through props so the same screen runs on
 * mock data (design preview) and on real data (app/(app)/index.tsx).
 */
import React from "react";
import { ScrollView, Text, View } from "react-native";

import { ChildCard, Greeting, Section, stripStyle } from "../../components/parts";
import { Avatar, Card, Chip, Eyebrow, Hero, Kpi, ListItem, SectionHead, Title } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { ContextCardExact, QuickTileExact } from "./parts";

export type ParentChild = { id: string; name: string; age: string; avatar: string; tone?: "brand" | "violet" };
export type ParentContext = { id: string; type: string; title: string; sub: string };
export type ParentHomeDetail = {
  att: string;
  hw: string;
  pay: string;
  today: string;
  next: string;
  progress: string;
  update: string;
};

export type ParentHomeProps = {
  /** "Family dashboard" */
  eyebrow: string;
  /** "Good evening, Omar" */
  title: string;
  children_: ParentChild[];
  childId: string;
  onSelectChild: (id: string) => void;
  onManage: () => void;
  onAdd?: () => void;
  childName: string;
  childAvatar: string;
  contexts: ParentContext[];
  contextId: string;
  onSelectContext: (id: string) => void;
  detail: ParentHomeDetail;
  onCalendar: () => void;
  onProgress: () => void;
  onMessage: () => void;
  onCertificates: () => void;
  onPayments: () => void;
  labels?: Partial<Record<keyof typeof defaultLabels, string>>;
};

const defaultLabels = {
  chooseChild: "Choose child",
  manage: "Manage",
  add: "Add",
  schoolAndCourses: "School & courses",
  viewing: "Viewing",
  attendance: "Attendance",
  homeworkDue: "Homework due",
  payment: "Payment",
  todayAndNext: "Today & next",
  calendar: "Calendar",
  today: "Today",
  comingUp: "Coming up",
  progress: "Progress",
  message: "Message",
  messageSub: "Teacher or school office",
  certificates: "Certificates",
  certificatesSub: "Download verified PDFs",
  payments: "Payments",
  paymentsSub: "Invoices, receipts and plans",
  latestUpdate: "Latest update",
  newChip: "New",
  relevantTo: "Relevant to",
};

export function ParentHome(p: ParentHomeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const ctx = p.contexts.find((c) => c.id === p.contextId) || p.contexts[0];
  const d = p.detail;
  return (
    <View>
      <Greeting>
        <Eyebrow>{p.eyebrow}</Eyebrow>
        <Title>{p.title}</Title>
      </Greeting>

      {/* .greeting margin-bottom 16 collapses with .section margin-top 22 → 22 */}
      <Section style={{ marginTop: 6 }}>
        <SectionHead title={L.chooseChild} actionLabel={L.manage} onAction={p.onManage} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stripStyle}>
          {p.children_.map((c) => (
            <ChildCard
              key={c.id}
              name={c.name.split(" ")[0]!}
              sub={c.age}
              avatar={c.avatar}
              tone={c.tone}
              active={p.childId === c.id}
              onPress={() => p.onSelectChild(c.id)}
            />
          ))}
          {p.onAdd ? (
            <ChildCard name={L.add} sub="+" avatar="+" tone="brand" onPress={p.onAdd} />
          ) : null}
        </ScrollView>
      </Section>

      <Section>
        <SectionHead title={`${p.childName} · ${L.schoolAndCourses}`} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stripStyle}>
          {p.contexts.map((c) => (
            <ContextCardExact
              key={c.id}
              tag={c.type}
              title={c.title}
              sub={c.sub}
              active={p.contextId === c.id}
              onPress={() => p.onSelectContext(c.id)}
            />
          ))}
        </ScrollView>
      </Section>

      <Section>
        <Hero
          role="parent"
          eyebrow={L.viewing}
          title={ctx?.title || ""}
          titleSize={18}
          subtitle={`${p.childName} · ${ctx?.sub || ""}`}
          right={<Avatar initials={p.childAvatar} tone="dark" />}
        />
      </Section>

      <Section>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Kpi icon="check" label={L.attendance} value={d.att} tone="brand" />
          <Kpi icon="file" label={L.homeworkDue} value={d.hw} tone="saffron" />
          <Kpi icon="money" label={L.payment} value={d.pay} tone="sky" />
        </View>
      </Section>

      <Section>
        <Card pad="list">
          <SectionHead title={L.todayAndNext} actionLabel={L.calendar} onAction={p.onCalendar} />
          <ListItem icon="cal" title={L.today} subtitle={d.today} right={<Chip tone="good">{L.today}</Chip>} />
          <ListItem icon="cal" tone="blue" title={L.comingUp} subtitle={d.next} last />
        </Card>
      </Section>

      <Section>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <QuickTileExact icon="chart" title={L.progress} subtitle={d.progress} onPress={p.onProgress} />
          <QuickTileExact icon="msg" title={L.message} subtitle={L.messageSub} onPress={p.onMessage} />
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
          <QuickTileExact icon="file" title={L.certificates} subtitle={L.certificatesSub} onPress={p.onCertificates} />
          <QuickTileExact icon="money" title={L.payments} subtitle={L.paymentsSub} onPress={p.onPayments} />
        </View>
      </Section>

      <Section>
        <Card pad="list">
          <SectionHead title={L.latestUpdate} />
          <ListItem
            icon="bell"
            tone="amber"
            title={d.update}
            subtitle={`${L.relevantTo} ${ctx?.title || ""}`}
            right={<Chip tone="amber">{L.newChip}</Chip>}
            last
          />
        </Card>
      </Section>
    </View>
  );
}

void Text;
void useTheme;
