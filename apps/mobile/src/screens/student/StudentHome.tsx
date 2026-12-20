/**
 * Student (school) · Home — exact port of the zip's `studentHome()` with
 * `studentNextSession()`, `liveTiming()` and `studentLiveAction()`.
 * Presentational: data and handlers come in through props.
 */
import React from "react";
import { Text, View } from "react-native";

import type { IconName } from "../../components/icons/Icon";
import { useI18n } from "../../i18n";
import { LiveTiming, canJoinSession, nextSession, type LiveSession } from "./live";
import {
  Btn,
  Card,
  Chip,
  Greeting,
  Hero,
  HeroMuted,
  Kpi,
  Kpis,
  ListItem,
  Quick,
  Section,
  SectionHead,
  StudentPage,
  type ChipTone,
  type SoftTone,
} from "./parts";
import { useStudentColors } from "./StudentStyleContext";

/** A "What to do next" row: `cardList(tone, icon, title, sub, right)`. */
export type StudentTodo = {
  id: string;
  icon: IconName;
  tone?: SoftTone;
  title: string;
  subtitle: string;
  /** Right side: a `.btn` … */
  action?: { label: string; onPress: () => void };
  /** … or a `.status-chip`. */
  chip?: { label: string; tone?: ChipTone };
};

export type StudentHomeProps = {
  /** "Student" */
  eyebrow: string;
  /** "Hi Yousef" */
  title: string;
  /** `courseSessions` — the hero shows the first joinable one, else the first. */
  sessions: LiveSession[];
  onJoin: (sessionId: string) => void;
  onCalendar: () => void;
  kpis: { attendance: string; homework: string; quranGoal: string };
  todo: StudentTodo[];
  onHomework: () => void;
  onProgress: () => void;
  onRecordings: () => void;
  onMessage: () => void;
  labels?: Partial<typeof defaultLabels> & { homeworkTile?: string };
};

const defaultLabels = {
  nextLesson: "Next lesson",
  liveNow: "Live now",
  scheduled: "Scheduled",
  join: "Join",
  calendar: "Calendar",
  elapsed: "Elapsed",
  remaining: "Remaining",
  attendance: "Attendance",
  homework: "Homework",
  quranGoal: "Quran goal",
  whatNext: "What to do next",
  homeworkSub: "Download and submit",
  progress: "Progress",
  progressSub: "Reports and certificates",
  recordings: "Recordings",
  recordingsSub: "Previous online lessons",
  teacherMessage: "Teacher message",
  teacherMessageSub: "If your course allows chat",
};

export function StudentHome(p: StudentHomeProps) {
  const { t, isRtl } = useI18n();
  const L = {
    ...defaultLabels,
    nextLesson: t("student.next_lesson"),
    liveNow: t("student.live_now"),
    scheduled: t("student.scheduled"),
    join: t("student.join"),
    calendar: t("nav.calendar"),
    elapsed: t("student.elapsed"),
    remaining: t("student.remaining"),
    attendance: t("student.attendance"),
    homework: t("student.homework"),
    quranGoal: t("nav.progress"),
    whatNext: t("student.what_next"),
    homeworkTile: t("nav.tasks"),
    homeworkSub: t("student.homework_sub"),
    progress: t("student.progress"),
    progressSub: t("student.progress_sub"),
    recordings: t("student.recordings"),
    recordingsSub: t("student.recordings_sub"),
    teacherMessage: t("student.teacher_message"),
    teacherMessageSub: t("student.teacher_message_sub"),
    ...p.labels,
  };
  const c = useStudentColors();
  const s = nextSession(p.sessions);
  const live = s?.status === "live";
  const align = isRtl ? ("right" as const) : ("left" as const);
  return (
    <StudentPage>
      <Greeting eyebrow={p.eyebrow} title={p.title} />

      {s ? (
        <Hero>
          <HeroMuted>{L.nextLesson}</HeroMuted>
          <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 19, marginTop: 3, color: c.onBrand, letterSpacing: 0, textAlign: align }}>
            {s.name}
          </Text>
          <HeroMuted>{[s.time,s.teacher,live ? L.liveNow : L.scheduled].filter(Boolean).join(" · ")}</HeroMuted>
          {live ? <LiveTiming session={s} color={c.onBrand} labels={{ elapsed: L.elapsed, remaining: L.remaining }} /> : null}
          {canJoinSession(s) ? (
            <Btn variant="onHero" icon="camera" label={L.join} onPress={() => p.onJoin(s.id)} style={{ marginTop: 12 }} />
          ) : (
            <>
              {s.joinReason ? <HeroMuted>{s.joinReason}</HeroMuted> : null}
              <Btn variant="onHero" label={L.calendar} onPress={p.onCalendar} style={{ marginTop: 12 }} />
            </>
          )}
        </Hero>
      ) : <Btn label={L.calendar} onPress={p.onCalendar}/>}

      <Section>
        <Kpis>
          <Kpi index={0} icon="check" value={p.kpis.attendance} label={L.attendance} />
          <Kpi index={1} icon="file" value={p.kpis.homework} label={L.homework} />
          <Kpi index={2} icon="chart" value={p.kpis.quranGoal} label={L.quranGoal} />
        </Kpis>
      </Section>

      <Section>
        <Card>
          <SectionHead title={L.whatNext} />
          {p.todo.map((t, i) => (
            <ListItem
              key={t.id}
              icon={t.icon}
              tone={t.tone}
              title={t.title}
              subtitle={t.subtitle}
              last={i === p.todo.length - 1}
              right={
                t.action ? (
                  <Btn label={t.action.label} onPress={t.action.onPress} />
                ) : t.chip ? (
                  <Chip tone={t.chip.tone}>{t.chip.label}</Chip>
                ) : undefined
              }
            />
          ))}
        </Card>
      </Section>

      <Section>
        <View style={{ flexDirection: isRtl ? "row-reverse" : "row", gap: 10 }}>
          <Quick icon="file" title={L.homeworkTile} subtitle={L.homeworkSub} onPress={p.onHomework} />
          <Quick icon="chart" title={L.progress} subtitle={L.progressSub} onPress={p.onProgress} />
        </View>
        <View style={{ flexDirection: isRtl ? "row-reverse" : "row", gap: 10, marginTop: 10 }}>
          <Quick icon="camera" title={L.recordings} subtitle={L.recordingsSub} onPress={p.onRecordings} />
          <Quick icon="msg" title={L.teacherMessage} subtitle={L.teacherMessageSub} onPress={p.onMessage} />
        </View>
      </Section>
    </StudentPage>
  );
}
