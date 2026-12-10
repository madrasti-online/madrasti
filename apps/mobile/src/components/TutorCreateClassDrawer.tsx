import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi, type TutorOffering } from "../api/ops";
import { useI18n } from "../i18n";
import { useTheme } from "../theme/ThemeContext";
import { Drawer } from "./Drawer";
import { Button, Field } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEVELS = ["Beginner", "Intermediate", "Advanced", "All levels"];
const MODES = ["Online", "In person"];

function dayIndexFromOffering(o: TutorOffering): number {
  const raw = `${o.days_of_week || ""} ${o.schedule || ""}`.toLowerCase();
  const hit = DAYS.findIndex((d) => raw.includes(d.toLowerCase()));
  return hit >= 0 ? hit : new Date().getDay();
}

function modeLabel(mode?: string | null): string {
  return /in[_\s-]?person/i.test(mode || "") ? "In person" : "Online";
}

function durationMins(start?: string | null, end?: string | null): string {
  if (!start || !end) return "60";
  const [sh, sm] = start.split(":").map((x) => Number(x) || 0);
  const [eh, em] = end.split(":").map((x) => Number(x) || 0);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins <= 0) mins += 24 * 60;
  return String(mins || 60);
}

function defaultsFrom(o?: TutorOffering | null) {
  if (!o) {
    return {
      name: "",
      level: LEVELS[0],
      mode: MODES[0],
      day: new Date().getDay(),
      time: "17:00",
      mins: "60",
      price: "15",
      seats: "8",
      listInMarket: true,
    };
  }
  return {
    name: o.title || "",
    level: LEVELS.includes(o.level || "") ? (o.level as string) : o.level || LEVELS[0],
    mode: modeLabel(o.mode),
    day: dayIndexFromOffering(o),
    time: (o.start_time || "17:00").slice(0, 5),
    mins: durationMins(o.start_time, o.end_time),
    price: o.price_gbp != null ? String(o.price_gbp) : "15",
    seats: o.capacity != null ? String(o.capacity) : "8",
    listInMarket: o.status === "Live",
  };
}

export function TutorCreateClassDrawer({
  open,
  onClose,
  onCreated,
  editing = null,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  /** When set, drawer edits this offering instead of creating. */
  editing?: TutorOffering | null;
}) {
  const { colors } = useTheme();
  const { t } = useI18n();
  const styles = makeStyles(colors);
  const isEdit = Boolean(editing?.id);
  const seed = defaultsFrom(editing);
  const [name, setName] = useState(seed.name);
  const [level, setLevel] = useState(seed.level);
  const [mode, setMode] = useState(seed.mode);
  const [day, setDay] = useState(seed.day);
  const [time, setTime] = useState(seed.time);
  const [mins, setMins] = useState(seed.mins);
  const [price, setPrice] = useState(seed.price);
  const [seats, setSeats] = useState(seed.seats);
  const [listInMarket, setListInMarket] = useState(seed.listInMarket);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const next = defaultsFrom(editing);
    setName(next.name);
    setLevel(next.level);
    setMode(next.mode);
    setDay(next.day);
    setTime(next.time);
    setMins(next.mins);
    setPrice(next.price);
    setSeats(next.seats);
    setListInMarket(next.listInMarket);
    setError("");
  }, [open, editing]);

  const reset = () => {
    const next = defaultsFrom(null);
    setName(next.name);
    setLevel(next.level);
    setMode(next.mode);
    setDay(next.day);
    setTime(next.time);
    setMins(next.mins);
    setPrice(next.price);
    setSeats(next.seats);
    setListInMarket(next.listInMarket);
    setError("");
  };

  const save = async () => {
    const title = name.trim();
    const priceN = Number(price);
    const seatsN = Number(seats);
    const minsN = Number(mins) || 60;
    if (!title) {
      setError("Add a class name");
      return;
    }
    if (!(priceN > 0)) {
      setError(t("classes.price_positive"));
      return;
    }
    if (!(seatsN >= 1)) {
      setError("At least 1 seat");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const start = time || "17:00";
      const [hh, mm] = start.split(":").map((x) => Number(x) || 0);
      const endDate = new Date(2000, 0, 1, hh, mm + minsN);
      const end = `${String(endDate.getHours()).padStart(2, "0")}:${String(endDate.getMinutes()).padStart(2, "0")}`;
      const body = {
        title: title.slice(0, 80),
        level,
        mode: mode === "In person" ? "in_person" : "online",
        price_gbp: priceN,
        capacity: seatsN,
        days_of_week: DAYS[day],
        start_time: start,
        end_time: end,
        schedule: `${DAYS[day]} · ${start}`,
        status: listInMarket ? "Live" : "Draft",
      };
      if (isEdit && editing) {
        await opsApi.tutorOfferingPatch(editing.id, body);
      } else {
        await opsApi.tutorOfferingCreate(body);
      }
      reset();
      onClose();
      onCreated?.();
    } catch (e) {
      setError(userMessageFromError(e, isEdit ? "Could not save class" : "Could not create class"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      title={isEdit ? "Edit class" : "Create class"}
      subtitle={
        isEdit
          ? "Update the listing parents and students see in the market."
          : "Set it up and choose whether to sell it in the market."
      }
      onClose={() => {
        reset();
        onClose();
      }}
    >
      <Field label="Class name" value={name} onChangeText={setName} placeholder="e.g. Arabic Conversation" />
      <Text style={styles.label}>Level</Text>
      <View style={styles.chips}>
        {LEVELS.map((l) => (
          <Pressable key={l} onPress={() => setLevel(l)} style={[styles.chip, level === l && styles.chipOn]}>
            <Text style={[styles.chipText, level === l && styles.chipTextOn]}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Format</Text>
      <View style={styles.chips}>
        {MODES.map((m) => (
          <Pressable key={m} onPress={() => setMode(m)} style={[styles.chip, mode === m && styles.chipOn]}>
            <Text style={[styles.chipText, mode === m && styles.chipTextOn]}>{m}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>Day</Text>
      <View style={styles.chips}>
        {DAYS.map((d, i) => (
          <Pressable key={d} onPress={() => setDay(i)} style={[styles.chip, day === i && styles.chipOn]}>
            <Text style={[styles.chipText, day === i && styles.chipTextOn]}>{d}</Text>
          </Pressable>
        ))}
      </View>
      <Field label="Start time" value={time} onChangeText={setTime} placeholder="17:00" />
      <Field label="Length (min)" value={mins} onChangeText={setMins} keyboardType="number-pad" />
      <Field label={[t("classes.per_seat"), editing?.currency?.toUpperCase()].filter(Boolean).join(" · ")}
        value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
      <Field label="Seats" value={seats} onChangeText={setSeats} keyboardType="number-pad" />
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Sell in market</Text>
        <Switch
          value={listInMarket}
          onValueChange={setListInMarket}
          trackColor={{ true: colors.brand, false: colors.line }}
          thumbColor={colors.panel}
        />
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Button
        label={busy ? (isEdit ? "Saving…" : "Creating…") : isEdit ? "Save changes" : "Create class"}
        loading={busy}
        onPress={() => void save()}
      />
    </Drawer>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    label: {
      marginTop: 10,
      marginBottom: 6,
      fontSize: 11,
      fontWeight: "700",
      color: colors.muted,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    chipOn: { backgroundColor: colors.select, borderColor: colors.select },
    chipText: { fontSize: 12, fontWeight: "700", color: colors.muted },
    chipTextOn: { color: colors.onSelect },
    switchRow: {
      marginTop: 12,
      marginBottom: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    switchLabel: { fontSize: 14, fontWeight: "700", color: colors.ink },
    err: { color: colors.rose, marginBottom: 8, fontSize: 13 },
  });
}
