/**
 * Student (school) · Homework — exact port of the zip's `studentHomework()` with
 * `hwStatusChip()` and `setHwFilter()` (All / Arabic / Quran segment).
 */
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../components/icons/Icon";
import { useI18n } from "../../i18n";
import {
  Card,
  Chip,
  Greeting,
  Kpi,
  Kpis,
  Muted,
  ProgressLine,
  Section,
  SectionHead,
  Segment,
  StudentPage,
  iconRadius,
  softTone,
} from "./parts";
import { useStudentColors } from "./StudentStyleContext";

export type HwFilter = "all" | "interactive" | "quran";
export type QuranHwStatus = "todo" | "submitted" | "revise";

/** A weekly lesson bundle as seen by the student (`homeworkBundles` + `completion.yousef`). */
export type StudentBundle = { id: string; week: number; name: string; due: string; done: number; total: number };
/** `quranHomework` item. */
export type StudentQuranHw = { id: string; surah: string; ayahs: string; due: string; status: QuranHwStatus };

export type StudentHomeworkProps = {
  bundles: StudentBundle[];
  quran: StudentQuranHw[];
  /** Controlled filter; omit to let the screen keep it (`state.hwFilter`). */
  filter?: HwFilter;
  onFilter?: (f: HwFilter) => void;
  onOpenBundle: (id: string) => void;
  onOpenQuran: (id: string) => void;
  labels?: Partial<typeof defaultLabels> & { eyebrow?: string; title?: string };
};

const defaultLabels = {
  eyebrow: "Assignments",
  toDo: "To do",
  submitted: "Submitted",
  thisWeek: "This week",
  all: "All",
  arabic: "Arabic",
  quran: "Quran",
  bundleEyebrow: "Arabic · Week {week}",
  bundleSub: "{done}/{total} lessons · Due {due}",
  done: "Done",
  open: "Open",
  noArabic: "No Arabic homework.",
  quranEyebrow: "Quran · {ayahs}",
  quranSub: "Listen, record and submit · Due {due}",
  needsRevision: "Needs revision",
  footnote: "Demo homework · recordings stay on this device and are not sent.",
};

type L = typeof defaultLabels;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** `hwStatusChip(s)`. */
export function HwStatusChip({ status, labels }: { status: QuranHwStatus; labels?: Partial<L> }) {
  const Lx = { ...defaultLabels, ...(labels || {}) };
  if (status === "submitted") return <Chip>{Lx.submitted}</Chip>;
  if (status === "revise") return <Chip tone="rose">{Lx.needsRevision}</Chip>;
  return <Chip tone="amber">{Lx.toDo}</Chip>;
}

/** `.hw-item` — icon 44 r14, eyebrow / display title / muted line (+ progress), chip on the right. */
export function HwItem({
  icon,
  tone,
  eyebrow,
  title,
  subtitle,
  progress,
  right,
  last,
  onPress,
}: {
  icon: IconName;
  tone: "blue" | "good";
  eyebrow: string;
  title: string;
  subtitle: string;
  progress?: number;
  right: React.ReactNode;
  last?: boolean;
  onPress: () => void;
}) {
  const c = useStudentColors();
  const t = softTone(c, tone);
  return (
    <Pressable onPress={onPress} style={[styles.item, { borderBottomColor: c.line, borderBottomWidth: last ? 0 : 1 }]}>
      <View style={[styles.icon, iconRadius(c), { backgroundColor: t.bg }]}>
        <Icon name={icon} size={20} color={t.fg} strokeWidth={1.9} round />
      </View>
      <View style={styles.body}>
        <Text style={[styles.eyebrow, { color: c.brand }]}>{eyebrow}</Text>
        <Text style={[styles.title, { color: c.ink }]}>{title}</Text>
        <Text style={{ fontSize: 12, color: c.muted }}>{subtitle}</Text>
        {progress !== undefined ? <ProgressLine value={progress} height={6} style={{ marginTop: 4 }} /> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function StudentHomework(p: StudentHomeworkProps) {
  const { t } = useI18n();
  const L = { ...defaultLabels, title: t("nav.tasks"), ...p.labels };
  const [own, setOwn] = useState<HwFilter>("all");
  const f = p.filter ?? own;
  const setFilter = (v: HwFilter) => {
    setOwn(v);
    p.onFilter?.(v);
  };
  const todoQ = p.quran.filter((q) => q.status !== "submitted").length;
  const todoB = p.bundles.filter((b) => b.done < b.total).length;
  const submitted = p.quran.filter((q) => q.status === "submitted").length;
  return (
    <StudentPage>
      <Greeting eyebrow={L.eyebrow} title={L.title} />
      <Kpis>
        <Kpi index={0} icon="file" value={String(todoQ + todoB)} label={L.toDo} />
        <Kpi index={1} icon="check" value={String(submitted)} label={L.submitted} />
        <Kpi index={2} icon="cal" value={String(p.quran.length + p.bundles.length)} label={L.thisWeek} />
      </Kpis>
      <Segment
        style={{ marginTop: 22 }}
        value={f}
        onChange={setFilter}
        options={[
          { id: "all", label: L.all },
          { id: "interactive", label: L.arabic },
          { id: "quran", label: L.quran },
        ]}
      />

      {f !== "quran" ? (
        <Section>
          <SectionHead title={L.arabic} right={<Chip tone="blue">{p.bundles.length}</Chip>} />
          <Card pad="hw">
            {p.bundles.length ? (
              p.bundles.map((b, i) => (
                <HwItem
                  key={b.id}
                  icon="book"
                  tone="blue"
                  eyebrow={fill(L.bundleEyebrow, { week: b.week })}
                  title={b.name}
                  subtitle={fill(L.bundleSub, { done: b.done, total: b.total, due: b.due })}
                  progress={b.total ? Math.round((b.done / b.total) * 100) : 0}
                  right={b.done === b.total ? <Chip>{L.done}</Chip> : <Chip tone="blue">{L.open}</Chip>}
                  last={i === p.bundles.length - 1}
                  onPress={() => p.onOpenBundle(b.id)}
                />
              ))
            ) : (
              <Muted>{L.noArabic}</Muted>
            )}
          </Card>
        </Section>
      ) : null}

      {f !== "interactive" ? (
        <Section>
          <SectionHead title={L.quran} right={<Chip>{p.quran.length}</Chip>} />
          <Card pad="hw">
            {p.quran.map((q, i) => (
              <HwItem
                key={q.id}
                icon="mic"
                tone="good"
                eyebrow={fill(L.quranEyebrow, { ayahs: q.ayahs })}
                title={q.surah}
                subtitle={fill(L.quranSub, { due: q.due })}
                right={<HwStatusChip status={q.status} labels={L} />}
                last={i === p.quran.length - 1}
                onPress={() => p.onOpenQuran(q.id)}
              />
            ))}
          </Card>
        </Section>
      ) : null}

      {L.footnote ? <Muted style={{ fontSize: 11, lineHeight: 16.5 }}>{L.footnote}</Muted> : null}
    </StudentPage>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 48 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  body: { flex: 1, minWidth: 0, gap: 3 },
  eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase" },
  title: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 15 },
});
