import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { TeacherKind } from "../api/auth";
import { userMessageFromError } from "../api/client";
import { opsApi, type ParentMeeting } from "../api/ops";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { Button, Card, Chip, Empty, Eyebrow, Field, ListItem, Title } from "./ui";

type Slot = { dow: number; start: string; end: string };

const DOW = [
  { id: 0, label: "Mon" },
  { id: 1, label: "Tue" },
  { id: 2, label: "Wed" },
  { id: 3, label: "Thu" },
  { id: 4, label: "Fri" },
  { id: 5, label: "Sat" },
  { id: 6, label: "Sun" },
];

/**
 * Tutor/school “My availability”:
 * - Weekly hours parents can see
 * - Send a parents’ evening slot (parent confirms in app + email)
 */
export function AvailabilityEditor({ teacherKind }: { teacherKind?: TeacherKind | null }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const isPrivate = teacherKind === "private";
  const [slots, setSlots] = useState<Slot[]>([]);
  const [timezone, setTimezone] = useState("Europe/London");
  const [note, setNote] = useState("");
  const [meetings, setMeetings] = useState<ParentMeeting[]>([]);
  const [form, setForm] = useState({
    parent_email: "",
    child_name: "",
    format: isPrivate ? "in_person" : "at_school",
    starts_at: "",
    online_url: "",
    note: "",
  });
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const meets = await opsApi.meetingsMine().catch(() => [] as ParentMeeting[]);
      setMeetings(meets);
      if (isPrivate) {
        const p = await opsApi.tutorProfile();
        setNote(p.availability_note || "");
        setTimezone(p.timezone || "Europe/London");
        setSlots(Array.isArray(p.availability_slots) ? p.availability_slots : []);
      }
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    }
  }, [isPrivate, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleDow = (dow: number) => {
    setSlots((prev) => {
      if (prev.some((s) => s.dow === dow)) return prev.filter((s) => s.dow !== dow);
      return [...prev, { dow, start: "16:00", end: "17:00" }].sort((a, b) => a.dow - b.dow);
    });
  };

  const updateSlot = (dow: number, patch: Partial<Slot>) => {
    setSlots((prev) => prev.map((s) => (s.dow === dow ? { ...s, ...patch } : s)));
  };

  const saveSlots = async () => {
    if (!isPrivate) return;
    setBusy(true);
    setError("");
    setOk("");
    try {
      await opsApi.tutorProfilePatch({
        availability_note: note,
        availability_slots: slots,
        timezone: timezone.trim() || "Europe/London",
      });
      setOk(t("profile.saved"));
      await load();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  const sendMeeting = async () => {
    if (!form.parent_email.trim() || !form.starts_at.trim()) {
      setError(t("availability.need_email_time"));
      return;
    }
    setBusy(true);
    setError("");
    setOk("");
    try {
      const local = form.starts_at.includes("T") ? form.starts_at : form.starts_at.replace(" ", "T");
      const starts = new Date(local);
      if (Number.isNaN(starts.getTime())) throw new Error(t("availability.bad_time"));
      await opsApi.meetingCreate({
        parent_email: form.parent_email.trim(),
        child_name: form.child_name.trim() || null,
        format: form.format,
        starts_at: starts.toISOString(),
        timezone: timezone.trim() || "Europe/London",
        online_url: form.format === "online" ? form.online_url.trim() || null : null,
        note: form.note.trim() || null,
      });
      setForm({
        parent_email: "",
        child_name: "",
        format: isPrivate ? "in_person" : "at_school",
        starts_at: "",
        online_url: "",
        note: "",
      });
      setOk(t("availability.sent"));
      await load();
    } catch (e) {
      setError(userMessageFromError(e, t("common.error")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Eyebrow>{t("more.availability")}</Eyebrow>
      <Title>{t("availability.title")}</Title>
      <Text style={styles.lead}>{t("availability.lead")}</Text>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      {ok ? <Text style={styles.ok}>{ok}</Text> : null}

      {isPrivate ? (
        <Card style={{ marginTop: 14 }}>
          <Text style={styles.section}>{t("availability.weekly")}</Text>
          <View style={styles.dowRow}>
            {DOW.map((d) => {
              const on = slots.some((s) => s.dow === d.id);
              return (
                <Pressable
                  key={d.id}
                  onPress={() => toggleDow(d.id)}
                  style={[styles.dowChip, on && styles.dowChipOn]}
                >
                  <Text style={[styles.dowText, on && styles.dowTextOn]}>{d.label}</Text>
                </Pressable>
              );
            })}
          </View>
          {slots.map((s) => (
            <View key={s.dow} style={styles.slotRow}>
              <Text style={styles.slotDow}>{DOW.find((d) => d.id === s.dow)?.label}</Text>
              <Field
                label={t("availability.start")}
                value={s.start}
                onChangeText={(v) => updateSlot(s.dow, { start: v })}
                placeholder="16:00"
                autoCapitalize="none"
              />
              <Field
                label={t("availability.end")}
                value={s.end}
                onChangeText={(v) => updateSlot(s.dow, { end: v })}
                placeholder="17:00"
                autoCapitalize="none"
              />
            </View>
          ))}
          {!slots.length ? <Empty text={t("availability.pick_days")} /> : null}
          <Field
            label={t("profile.timezone")}
            value={timezone}
            onChangeText={setTimezone}
            placeholder="Europe/London"
            autoCapitalize="none"
          />
          <Field
            label={t("profile.availability_note")}
            value={note}
            onChangeText={setNote}
            multiline
            placeholder={t("freelancer.schedule_ph")}
          />
          <Button
            label={busy ? t("common.loading") : t("profile.availability_save")}
            loading={busy}
            onPress={() => void saveSlots()}
          />
        </Card>
      ) : (
        <Card style={{ marginTop: 14 }}>
          <Empty text={t("availability.school_hint")} />
        </Card>
      )}

      <View style={{ marginTop: 22 }}>
        <Text style={styles.section}>{t("home.parents_evening")}</Text>
        <Card>
          <Field
            label={t("availability.parent_email")}
            value={form.parent_email}
            onChangeText={(v) => setForm((f) => ({ ...f, parent_email: v }))}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <Field
            label={t("availability.child_name")}
            value={form.child_name}
            onChangeText={(v) => setForm((f) => ({ ...f, child_name: v }))}
          />
          <Text style={styles.label}>{t("availability.format")}</Text>
          <View style={styles.dowRow}>
            {(isPrivate
              ? [
                  { value: "in_person", label: t("availability.in_person") },
                  { value: "online", label: t("availability.online") },
                ]
              : [
                  { value: "at_school", label: t("availability.at_school") },
                  { value: "online", label: t("availability.online") },
                ]
            ).map((o) => (
              <Pressable
                key={o.value}
                onPress={() => setForm((f) => ({ ...f, format: o.value }))}
                style={[styles.dowChip, form.format === o.value && styles.dowChipOn]}
              >
                <Text style={[styles.dowText, form.format === o.value && styles.dowTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>
          <Field
            label={t("availability.starts_at")}
            value={form.starts_at}
            onChangeText={(v) => setForm((f) => ({ ...f, starts_at: v }))}
            placeholder="2026-12-01 16:30"
            autoCapitalize="none"
          />
          {form.format === "online" ? (
            <Field
              label={t("availability.online_url")}
              value={form.online_url}
              onChangeText={(v) => setForm((f) => ({ ...f, online_url: v }))}
              autoCapitalize="none"
              placeholder="https://"
            />
          ) : null}
          <Field
            label={t("availability.note")}
            value={form.note}
            onChangeText={(v) => setForm((f) => ({ ...f, note: v }))}
            multiline
          />
          <Button
            label={busy ? t("common.loading") : t("availability.send")}
            loading={busy}
            onPress={() => void sendMeeting()}
          />
        </Card>
      </View>

      <View style={{ marginTop: 22 }}>
        <Text style={styles.section}>{t("availability.sent_list")}</Text>
        <Card>
          {meetings.map((m) => (
            <ListItem
              key={m.id}
              title={m.parent_email}
              subtitle={[m.child_name, m.starts_at?.slice(0, 16), m.format].filter(Boolean).join(" · ")}
              right={<Chip tone={m.status === "Confirmed" ? "good" : m.status === "Declined" ? "rose" : "amber"}>{m.status}</Chip>}
            />
          ))}
          {!meetings.length ? <Empty text={t("availability.none")} /> : null}
        </Card>
      </View>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    lead: { color: colors.muted, marginTop: 6, marginBottom: 4, lineHeight: 20 },
    err: { color: colors.rose, marginTop: 10, fontWeight: "600" },
    ok: { color: colors.good, marginTop: 10, fontWeight: "600" },
    section: { fontWeight: "800", color: colors.ink, fontSize: 15, marginBottom: 10 },
    label: { fontWeight: "700", color: colors.ink, marginBottom: 8, marginTop: 4 },
    dowRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
    dowChip: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.bg,
    },
    dowChipOn: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
    dowText: { fontWeight: "700", color: colors.muted, fontSize: 12 },
    dowTextOn: { color: colors.brandDeep },
    slotRow: { marginBottom: 4 },
    slotDow: { fontWeight: "800", color: colors.ink, marginBottom: 4 },
  });
}
