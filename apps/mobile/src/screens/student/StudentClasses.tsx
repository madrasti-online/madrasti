/** Student (school) · Classes — exact port of the zip's `studentClasses()`. */
import React, { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";

import { Icon } from "../../components/icons/Icon";
import { Btn, Chip, Greeting, H2, Muted, StudentPage, type ChipTone, type SoftTone } from "./parts";
import { useStudentColors } from "./StudentStyleContext";

export type StudentClassRow = {
  id: string;
  name: string;
  /** "17:00 · Room 2 · Ust. Mariam" */
  subtitle: string;
  tone?: SoftTone;
  chip?: { label: string; tone?: ChipTone };
  /** Live online session the student can enter. */
  onJoin?: () => void;
  /** Why Join is not shown. */
  joinReason?: string;
  onAbsence?: () => void;
};

export type StudentClassesProps = {
  classes: StudentClassRow[];
  onCalendar: () => void;
  onOpenClass?: (id: string) => void;
  onTestClassroom?: () => void;
  /** Sends the absence reason to the class teacher. Omit in preview — the card still closes. */
  onSendAbsence?: (row: { id: string; name: string }, reason: string) => Promise<void> | void;
  labels?: Partial<typeof defaultLabels>;
  /** Hide the page greeting when My learning already shows the title and subject menu. */
  hideHeader?: boolean;
};

const defaultLabels = {
  eyebrow: "Schedule",
  title: "My classes",
  calendar: "Calendar",
  join: "Join",
  absence: "I'll be absent",
  test: "Test classroom",
};

export function StudentClasses(p: StudentClassesProps) {
  const L = { ...defaultLabels, ...(p.labels || {}) };
  const c = useStudentColors();
  const [ask, setAsk] = useState<StudentClassRow | null>(null);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");
  const page = (
    <>
      {p.hideHeader ? null : <Greeting eyebrow={L.eyebrow} title={L.title} right={<Btn label={L.calendar} onPress={p.onCalendar} />} />}
      {p.onTestClassroom && !p.hideHeader ? (
        <Btn variant="primary" icon="camera" label={L.test} onPress={p.onTestClassroom} style={{ marginBottom: 12 }} />
      ) : null}
      <View style={{ gap: 14 }}>
        {p.classes.map((row) => {
          const live = Boolean(row.onJoin);
          return (
            <Pressable
              key={row.id}
              onPress={p.onOpenClass ? () => p.onOpenClass?.(row.id) : undefined}
              style={{
                backgroundColor: c.panel,
                borderRadius: 24,
                borderWidth: 1,
                borderColor: c.line,
                padding: 16,
                gap: 12,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
                <View style={{ width: 44, height: 44, borderRadius: 16, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
                  <Icon name="book" size={20} color={c.brand} strokeWidth={1.9} round />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: c.ink }}>{row.name}</Text>
                  <Muted>{row.subtitle}</Muted>
                </View>
                {row.chip ? <Chip tone={row.chip.tone}>{row.chip.label}</Chip> : null}
              </View>
              {row.joinReason ? (
                <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>{row.joinReason}</Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  disabled={!live}
                  onPress={row.onJoin}
                  style={{
                    flex: 1,
                    height: 48,
                    borderRadius: 16,
                    backgroundColor: live ? c.solid : c.bgDeep,
                    alignItems: "center",
                    justifyContent: "center",
                    flexDirection: "row",
                    gap: 6,
                    opacity: live ? 1 : 0.55,
                  }}
                >
                  {live ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#7dffa8" }} /> : null}
                  <Text style={{ color: live ? c.onSolid : c.muted, fontWeight: "700", fontSize: 14 }}>{L.join}</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setReason("");
                    setNote("");
                    setAsk(row);
                  }}
                  style={{
                    flex: 1,
                    height: 48,
                    borderRadius: 16,
                    backgroundColor: c.roseSoft,
                    borderWidth: 1.5,
                    borderColor: c.rose,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: c.rose, fontWeight: "700", fontSize: 14 }} numberOfLines={1} adjustsFontSizeToFit>
                    {L.absence}
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Modal visible={ask != null} transparent animationType="fade" onRequestClose={() => setAsk(null)}>
        <Pressable
          onPress={() => setAsk(null)}
          style={{ flex: 1, backgroundColor: "rgba(7,35,42,0.46)", justifyContent: "center", alignItems: "center", padding: 22 }}
        >
          <Pressable
            onPress={() => undefined}
            style={{
              width: "100%",
              maxWidth: 340,
              backgroundColor: c.panel,
              borderRadius: 28,
              padding: 20,
              gap: 12,
              borderWidth: 1,
              borderColor: c.line,
            }}
          >
            <H2>{ask?.name}</H2>
            <Muted>Tell your teacher why you will be absent.</Muted>
            <TextInput
              value={reason}
              onChangeText={setReason}
              placeholder="Reason"
              placeholderTextColor={c.muted}
              multiline
              style={{
                minHeight: 96,
                borderWidth: 1.5,
                borderColor: c.line,
                borderRadius: 18,
                padding: 12,
                color: c.ink,
                textAlignVertical: "top",
                fontSize: 15,
              }}
            />
            {note ? <Text style={{ color: c.rose }}>{note}</Text> : null}
            <Btn
              variant="dangerPrimary"
              full
              label={sending ? "Sending…" : "Send to teacher"}
              disabled={sending || !reason.trim()}
              onPress={() => {
                if (!ask || !reason.trim()) return;
                setSending(true);
                void Promise.resolve(p.onSendAbsence?.({ id: ask.id, name: ask.name }, reason.trim()))
                  .then(() => setAsk(null))
                  .catch((e: unknown) => setNote(e instanceof Error ? e.message : "Could not send the reason"))
                  .finally(() => setSending(false));
              }}
            />
            <Btn label="Cancel" full onPress={() => setAsk(null)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
  return p.hideHeader ? page : <StudentPage>{page}</StudentPage>;
}
