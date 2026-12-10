/**
 * Private tutor · Home — exact port of the zip's `tutorHome()` (pages/tutorHome.js).
 * Presentational: classes, today's online sessions and handlers come in through props.
 */
import React from "react";
import { View } from "react-native";

import { Section } from "../../components/parts";
import { QuickTile } from "../../components/ui";
import { gbp, tutorWeekly, type TutorClass, type TutorSession } from "./model";
import { Greeting, HeroMuted, HeroTitle, Muted, SectionHeadRow, SessionActions, StatusChip, TutorHero, ZBtn } from "./parts";
import { TutorSessionCard, type sessionCardLabels } from "./TutorSessionCard";

const defaultLabels = {
  eyebrow: "Freelance tutor",
  welcome: "Welcome,",
  newClass: "+ Class",
  expectedThisWeek: "Expected this week",
  classes: "classes",
  studentsBooked: "students booked",
  viewProfit: "View profit",
  calendar: "Calendar",
  myClasses: "My classes",
  active: "active",
  market: "Market",
  listed: "listed",
  todayOnline: "Today's online classes",
  sessions: "sessions",
  noOnlineToday: "No online classes today.",
  demoNote: "Demo schedule · classroom connection and cancellation delivery are not connected.",
};

export type TutorHomeProps = {
  tutorName: string;
  classes: TutorClass[];
  /** Online sessions happening today (zip: `sessionList()` filtered by today + Online). */
  todaySessions: TutorSession[];
  onCreateClass: () => void;
  onProfit: () => void;
  onCalendar: () => void;
  onClasses: () => void;
  onMarket: () => void;
  sessionsContent?: React.ReactNode;
  classCounts?: {active:number; listed:number};
  direction?: "ltr" | "rtl";
  formatCount?: (value: number) => string;
  onJoin?: (sessionId: string) => void;
  onCancelSession?: (sessionId: string) => void;
  /** Real weekly figure from the API. Falls back to the sum of class prices. */
  expectedText?: string;
  /** Real "N classes · N students booked" line. */
  summaryText?: string;
  /** Hide the demo disclaimer line when real data is shown. */
  showDemoNote?: boolean;
  labels?: Partial<typeof defaultLabels>;
  sessionLabels?: Partial<typeof sessionCardLabels>;
};

export function TutorHome(p: TutorHomeProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const students = p.classes.reduce((sum, c) => sum + c.booked, 0);
  const listed = p.classes.filter((c) => c.listed).length;
  const count = p.formatCount ?? String;
  return (
    <View style={{ direction: p.direction }}>
      <Greeting
        eyebrow={L.eyebrow}
        title={`${L.welcome} ${p.tutorName}`}
        right={<ZBtn variant="primary" label={L.newClass} onPress={p.onCreateClass} />}
      />

      {/* `.greeting` margin-bottom 16 collapses with `.hero.section` margin-top 22 */}
      <TutorHero style={{ marginTop: 22 - 16 }}>
        <HeroMuted>{L.expectedThisWeek}</HeroMuted>
        <HeroTitle>{p.expectedText ?? gbp(tutorWeekly(p.classes))}</HeroTitle>
        <HeroMuted>{p.summaryText ?? `${p.classes.length} ${L.classes} · ${students} ${L.studentsBooked}`}</HeroMuted>
        <SessionActions>
          <ZBtn variant="onHero" label={L.viewProfit} onPress={p.onProfit} />
          <ZBtn variant="ghostHero" label={L.calendar} onPress={p.onCalendar} />
        </SessionActions>
      </TutorHero>

      <Section>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <QuickTile icon="book" title={L.myClasses} subtitle={`${count(p.classCounts?.active ?? p.classes.length)} ${L.active}`} onPress={p.onClasses} />
          <QuickTile icon="money" title={L.market} subtitle={`${count(p.classCounts?.listed ?? listed)} ${L.listed}`} onPress={p.onMarket} />
        </View>
      </Section>

      <Section>
        {p.sessionsContent ?? <>
        <SectionHeadRow title={L.todayOnline} right={<StatusChip tone="blue">{`${p.todaySessions.length} ${L.sessions}`}</StatusChip>} />
        {p.todaySessions.length ? (
          p.todaySessions.map((c) => (
            <TutorSessionCard key={c.id} session={c} onJoin={p.onJoin!} onCancel={p.onCancelSession!} labels={p.sessionLabels} />
          ))
        ) : (
          <Muted>{L.noOnlineToday}</Muted>
        )}
        {p.showDemoNote === false ? null : <Muted>{L.demoNote}</Muted>}
        </>}
      </Section>
    </View>
  );
}
