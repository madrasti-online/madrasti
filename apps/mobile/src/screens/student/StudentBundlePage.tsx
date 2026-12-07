/**
 * Student (school) · Weekly homework bundle — the zip's `bundlePage()` for `state.role==='student'`
 * (opened by `openBundle(id)`, lessons open `openBundleLesson(id)`).
 */
import React from "react";

import { Btn, Greeting, ListItem, Muted, Section, SectionHead, StudentPage } from "./parts";

export type BundleLesson = { id: string; name: string; kind: string; mins: number; done: boolean };

export type StudentBundlePageProps = {
  week: number;
  name: string;
  className: string;
  due: string;
  lessons: BundleLesson[];
  onBack: () => void;
  onOpenLesson: (id: string) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Week {week}",
  back: "Back",
  meta: "{className} · Due {due}",
  lessons: "Lessons",
  lessonSub: "{kind} · {mins} min",
  start: "Start lesson",
  review: "Review",
  complete: "{done}/{total} lessons complete",
};

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export function StudentBundlePage(p: StudentBundlePageProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const done = p.lessons.filter((l) => l.done).length;
  return (
    <StudentPage>
      <Greeting eyebrow={fill(L.eyebrow, { week: p.week })} title={p.name} right={<Btn label={L.back} onPress={p.onBack} />} />
      <Muted>{fill(L.meta, { className: p.className, due: p.due })}</Muted>
      <Section>
        <SectionHead title={L.lessons} />
      </Section>
      {p.lessons.map((l) => (
        <ListItem
          key={l.id}
          icon="book"
          tone="blue"
          title={l.name}
          subtitle={fill(L.lessonSub, { kind: l.kind, mins: l.mins })}
          right={<Btn label={l.done ? L.review : L.start} onPress={() => p.onOpenLesson(l.id)} />}
        />
      ))}
      <Muted>{fill(L.complete, { done, total: p.lessons.length })}</Muted>
    </StudentPage>
  );
}
