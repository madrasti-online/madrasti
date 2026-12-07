/**
 * Self Study · Timetable — exact port of the zip's `selfTimetable()`.
 * Days/slots come in through props; slots outside the learner's plan are filtered the same way
 * the zip does (Quran + revision need Quran access, the rest Arabic access).
 */
import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Section } from "../../../components/parts";
import { Chip } from "../../../components/ui";
import { useTheme } from "../../../theme/ThemeContext";
import { SBtn, SHead } from "./parts";
import type { SelfAccess } from "./SelfProgress";
import type { SlotTarget } from "./selfNav";

export type SlotKind = "arabic" | "quran" | "practice" | "revision" | "assessment" | "rest";
export type SlotStatus = "done" | "missed" | "today" | "next" | "rest";
export type SelfSlot = { kind: SlotKind; title: string; status: SlotStatus; target: SlotTarget; sub?: string };
export type SelfDay = { name: string; items: SelfSlot[] };

export type SelfTimetableProps = {
  access: SelfAccess;
  days: SelfDay[];
  /** Selected day index; the zip opens on Friday (4). */
  initialDay?: number;
  onBack: () => void;
  /** selfOpenSlot(target) */
  onOpenSlot: (target: SlotTarget) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = {
  eyebrow: "Timetable",
  title: "My week",
  back: "Back",
  restDay: "Rest day",
  relax: "Relax and recharge",
  time: "17:00 · 15 min",
  completed: "Completed",
  missed: "Missed",
  today: "Today",
  rest: "Rest",
  upcoming: "Upcoming",
  arabic: "Arabic",
  quran: "Quran",
  practice: "Practice",
  revision: "Revision",
  assessment: "Assessment",
};

const EMOJI: Record<SlotKind, string> = { rest: "😴", arabic: "📘", quran: "📖", practice: "🎮", revision: "🔁", assessment: "🎯" };

export function SelfTimetable(p: SelfTimetableProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const { colors } = useTheme();
  const [d, setD] = useState(p.initialDay ?? 4);
  const rest: SelfSlot = { kind: "rest", title: L.restDay, status: "rest", target: "" };
  const days = p.days.map((day) => {
    const items = day.items.filter((it) =>
      it.kind === "rest" ? true : it.kind === "quran" || it.kind === "revision" ? p.access.quran : p.access.arabic,
    );
    return { name: day.name, items: items.length ? items : [rest] };
  });
  const sideColor: Record<SlotKind, string> = {
    arabic: colors.sky,
    quran: colors.good,
    practice: colors.saffron,
    revision: colors.plum,
    assessment: colors.rose,
    rest: colors.line,
  };
  const legend: [SlotKind, string][] = [
    ["arabic", L.arabic],
    ["quran", L.quran],
    ["practice", L.practice],
    ["revision", L.revision],
    ["assessment", L.assessment],
  ];
  return (
    <View>
      <SHead eyebrow={L.eyebrow} title={L.title} onBack={p.onBack} backLabel={L.back} />

      {/* .calendar-week — 7 columns, gap 4; each .btn is a self-study 48px button (11px) */}
      <View style={{ flexDirection: "row", gap: 4 }}>
        {days.map((day, i) => (
          <View key={day.name} style={{ flex: 1, minWidth: 0 }}>
            <SBtn
              selected={d === i}
              onPress={() => setD(i)}
              accessibilityLabel={day.name}
              style={{ paddingHorizontal: 14 }}
            >
              <Text style={{ fontSize: 11, lineHeight: 15.4, fontWeight: "700", color: d === i ? colors.onSelect : colors.ink, flexShrink: 0 }}>
                {day.name}
              </Text>
              <Text style={{ fontSize: 9.17, lineHeight: 12.83, marginTop: 4, fontWeight: "700", color: d === i ? colors.onSelect : colors.ink, flexShrink: 0 }}>
                {day.items[0]!.kind === "rest" ? "·" : day.items.length}
              </Text>
            </SBtn>
          </View>
        ))}
      </View>

      <Section style={{ gap: 10 }}>
        {days[d]!.items.map((it, i) => {
          const isRest = it.status === "rest";
          const chip =
            it.status === "done"
              ? { tone: "good" as const, label: L.completed }
              : it.status === "missed"
                ? { tone: "rose" as const, label: L.missed }
                : it.status === "today"
                  ? { tone: "blue" as const, label: L.today }
                  : { tone: "amber" as const, label: isRest ? L.rest : L.upcoming };
          return (
            <Pressable
              key={`${it.title}-${i}`}
              disabled={isRest}
              onPress={() => p.onOpenSlot(it.target)}
              accessibilityRole="button"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                backgroundColor: colors.panel,
                borderWidth: 1,
                borderColor: colors.line,
                borderStartWidth: 4,
                borderStartColor: sideColor[it.kind],
                borderRadius: 20,
                padding: 16,
              }}
            >
              <Text style={{ fontSize: 26 }}>{EMOJI[it.kind]}</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>{it.title}</Text>
                <Text style={{ fontSize: 11, lineHeight: 15.4, marginTop: 2, color: colors.muted }}>
                  {isRest ? L.relax : it.sub ?? L.time}
                </Text>
              </View>
              <Chip tone={chip.tone}>{chip.label}</Chip>
            </Pressable>
          );
        })}
      </Section>

      {/* .self-legend */}
      <Section style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {legend.map(([k, label]) => (
          <View key={k} style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: sideColor[k], marginEnd: 5 }} />
            <Text style={{ fontSize: 10, color: colors.muted }}>{label}</Text>
          </View>
        ))}
      </Section>
    </View>
  );
}
