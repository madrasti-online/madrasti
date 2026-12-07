/**
 * Student learning-context switcher — the zip's `contextSwitcher()` / `switchStudentContext(id)`
 * (School Student / Private Tutor Student / Self Study Student). Shown in the student profile
 * drawer and on Preferences; switching is a prop callback.
 */
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Avatar, Section, SectionHead } from "./parts";
import { useStudentColors } from "./StudentStyleContext";

export type StudentContextId = "school" | "tutor" | "self";
export type StudentContextOption = { id: StudentContextId; label: string; sub: string };

export type ContextSwitcherProps = {
  contexts: StudentContextOption[];
  active: StudentContextId;
  onSwitch: (id: StudentContextId) => void;
  labels?: Partial<typeof defaultLabels>;
};

const defaultLabels = { title: "Learning context" };

export function ContextSwitcher(p: ContextSwitcherProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = useStudentColors();
  return (
    <Section>
      <SectionHead title={L.title} />
      <View style={{ gap: 10 }}>
        {p.contexts.map((x) => {
          const on = p.active === x.id;
          return (
            <View
              key={x.id}
              style={on ? { borderRadius: 23, borderWidth: 3, borderColor: `${c.select}59`, margin: -3 } : undefined}
            >
              <Pressable
                onPress={() => p.onSwitch(x.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.option, { backgroundColor: c.panel, borderColor: on ? c.select : c.line }]}
              >
                <Avatar
                  tone={x.id === "self" ? "violet" : x.id === "tutor" ? "blue" : "brand"}
                  icon={x.id === "self" ? "spark" : x.id === "tutor" ? "user" : "book"}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.label, { color: c.ink }]}>{x.label}</Text>
                  <Text style={[styles.sub, { color: c.muted }]}>{x.sub}</Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  option: { borderWidth: 1, borderRadius: 20, padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  label: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 11 },
});
