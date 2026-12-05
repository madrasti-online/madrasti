import React, { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi } from "../api/ops";
import { useTheme } from "../theme/ThemeContext";
import { Drawer } from "./Drawer";
import { Button, Field } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LEVELS = ["Beginner", "Intermediate", "Advanced", "All levels"];
const MODES = ["Online", "In person"];

export function TutorCreateClassDrawer({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [name, setName] = useState("");
  const [level, setLevel] = useState(LEVELS[0]);
  const [mode, setMode] = useState(MODES[0]);
  const [day, setDay] = useState(new Date().getDay());
  const [time, setTime] = useState("17:00");
  const [mins, setMins] = useState("60");
  const [price, setPrice] = useState("15");
  const [seats, setSeats] = useState("8");
  const [listInMarket, setListInMarket] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setName("");
    setLevel(LEVELS[0]);
    setMode(MODES[0]);
    setDay(new Date().getDay());
    setTime("17:00");
    setMins("60");
    setPrice("15");
    setSeats("8");
    setListInMarket(true);
    setError("");
  };

  const create = async () => {
    const title = name.trim();
    const priceN = Number(price);
    const seatsN = Number(seats);
    const minsN = Number(mins) || 60;
    if (!title) {
      setError("Add a class name");
      return;
    }
    if (!(priceN > 0)) {
      setError("Set a price above £0");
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
      await opsApi.tutorOfferingCreate({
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
      });
      reset();
      onClose();
      onCreated?.();
    } catch (e) {
      setError(userMessageFromError(e, "Could not create class"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      title="Create class"
      subtitle="Set it up and choose whether to sell it in the market."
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
      <Field label="Price per seat (£)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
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
      <Button label={busy ? "Creating…" : "Create class"} loading={busy} onPress={() => void create()} />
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
