/**
 * Teacher · Homework — exact port of the zip's `teacherHomework()` with `bundleCard()`,
 * `swipeHomework()` and `swipePublished()` rows (pages/teacherHomework.js, swipeHomework.js,
 * swipePublished.js; swipe behaviour from initSwipes()).
 */
import React from "react";
import { View, type ViewStyle } from "react-native";

import { Chip, Eyebrow, Title } from "../../components/ui";
import { useI18n } from "../../i18n";
import { BundleCard } from "./BundleCard";
import { Btn, GreetingRow, ListBody, SectionHeadRow, SwipeRow } from "./parts";
import type { HomeworkBundle, LessonLibraryItem, TeacherClass } from "./types";

export type TeacherSubmission = { id: string; title: string; sub: string };

/** `swipeHomework(title, sub)` — Review (swipe toward end) / Revise (swipe toward start). */
export function SwipeHomeworkRow({
  title,
  sub,
  onReview,
  onRevise,
  labels,
  style,
}: {
  title: string;
  sub: string;
  onReview: () => void;
  onRevise: () => void;
  labels?: { review?: string; revise?: string; swipe?: string };
  style?: ViewStyle;
}) {
  return (
    <SwipeRow
      startLabel={labels?.review ?? "Review"}
      endLabel={labels?.revise ?? "Revise"}
      endTone="amber"
      onStart={onReview}
      onEnd={onRevise}
      style={style}
    >
      <ListBody title={title} subtitle={sub} />
      <Chip tone="amber">{labels?.swipe ?? "Swipe"}</Chip>
    </SwipeRow>
  );
}

/** `swipePublished(title, sub)` — Edit (swipe toward end) / Delete (swipe toward start). */
export function SwipePublishedRow({
  title,
  sub,
  onEdit,
  onDelete,
  labels,
  style,
}: {
  title: string;
  sub: string;
  onEdit: () => void;
  onDelete: () => void;
  labels?: { edit?: string; delete?: string; swipe?: string };
  style?: ViewStyle;
}) {
  return (
    <SwipeRow
      startLabel={labels?.edit ?? "Edit"}
      endLabel={labels?.delete ?? "Delete"}
      startTone="blue"
      onStart={onEdit}
      onEnd={onDelete}
      style={style}
    >
      <ListBody title={title} subtitle={sub} />
      <Chip tone="good">{labels?.swipe ?? "Swipe"}</Chip>
    </SwipeRow>
  );
}

export type TeacherHomeworkProps = {
  bundles: HomeworkBundle[];
  classes: Record<string, Pick<TeacherClass, "name">>;
  library: LessonLibraryItem[];
  submissions: TeacherSubmission[];
  onCreate: () => void;
  onOpenBundle: (id: string) => void;
  onAssignWork: () => void;
  /** swipe right on a submission → openDrawer('review') */
  onReview: (id: string) => void;
  /** swipe left → "Marked: needs revision" */
  onRevise: (id: string) => void;
  labels?: Partial<typeof defaultLabels> & { title?: string };
};

const defaultLabels = {
  eyebrow: "Assignments",
  create: "Create",
  weekly: "Weekly homework",
  demoData: "Demo data",
  written: "Written assignments",
  assignWork: "Assign work",
};

/** The "Weekly homework" block: section head + bundle cards. */
export function TeacherBundleList(p: Pick<TeacherHomeworkProps, "bundles" | "classes" | "library" | "onOpenBundle" | "labels">) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  return (
    <View>
      <SectionHeadRow title={L.weekly} right={<Chip tone="blue">{L.demoData}</Chip>} />
      {p.bundles.map((b) => (
        <BundleCard key={b.id} bundle={b} className={p.classes[b.classId]?.name ?? ""} library={p.library} onOpen={p.onOpenBundle} />
      ))}
    </View>
  );
}

export function TeacherHomework(p: TeacherHomeworkProps) {
  const { t } = useI18n();
  const L = { ...defaultLabels, title: t("nav.tasks"), ...p.labels };
  return (
    <View>
      <GreetingRow right={<Btn variant="primary" icon="plus" label={L.create} onPress={p.onCreate} />}>
        <Eyebrow>{L.eyebrow}</Eyebrow>
        <Title>{L.title}</Title>
      </GreetingRow>
      <TeacherBundleList {...p} />
      <SectionHeadRow
        title={L.written}
        style={{ marginTop: 22 }}
        right={<Btn variant="link" icon="plus" label={L.assignWork} onPress={p.onAssignWork} />}
      />
      <View>
        {p.submissions.map((s, i) => (
          <SwipeHomeworkRow
            key={s.id}
            title={s.title}
            sub={s.sub}
            onReview={() => p.onReview(s.id)}
            onRevise={() => p.onRevise(s.id)}
            style={i === 0 ? { marginTop: 0 } : undefined}
          />
        ))}
      </View>
    </View>
  );
}
