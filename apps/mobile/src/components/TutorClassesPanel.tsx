import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi, type TutorOffering } from "../api/ops";
import { useTheme } from "../theme/ThemeContext";
import { TutorCreateClassDrawer } from "./TutorCreateClassDrawer";
import { Button, Chip, Empty, Eyebrow, Kpi, Title } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function subjectOf(name: string) {
  const n = name.toLowerCase();
  if (/tajweed/.test(n)) return "Tajweed";
  if (/quran|hifz/.test(n)) return "Quran";
  if (/arabic/.test(n)) return "Arabic";
  return "Class";
}

function gbp(n?: number | null) {
  return `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dayLabel(o: TutorOffering) {
  const raw = (o.days_of_week || o.schedule || "").trim();
  const hit = DAYS.find((d) => raw.toLowerCase().includes(d.toLowerCase()));
  return hit || raw.split(/[·,]/)[0]?.trim() || "—";
}

export function TutorClassesPanel() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [rows, setRows] = useState<TutorOffering[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      setRows(await opsApi.tutorOfferings());
    } catch (e) {
      setError(userMessageFromError(e, "Could not load classes"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleMarket = async (o: TutorOffering) => {
    setBusyId(o.id);
    setError("");
    try {
      const listed = o.status === "Live";
      await opsApi.tutorOfferingPatch(o.id, { status: listed ? "Draft" : "Live" });
      await load();
    } catch (e) {
      setError(userMessageFromError(e, "Could not update listing"));
    } finally {
      setBusyId(null);
    }
  };

  const active = rows.filter((r) => r.status !== "Archived");

  return (
    <View>
      <View style={styles.greeting}>
        <View style={{ flex: 1 }}>
          <Eyebrow>Teaching</Eyebrow>
          <Title>My classes</Title>
        </View>
        <Button label="+ New" onPress={() => setCreateOpen(true)} />
      </View>
      {error ? <Text style={styles.err}>{error}</Text> : null}

      {active.map((o) => {
        const listed = o.status === "Live";
        const booked = o.confirmed ?? o.students ?? 0;
        const seats = o.capacity ?? 0;
        const price = o.price_gbp ?? 0;
        return (
          <View key={o.id} style={styles.card}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.tag}>{subjectOf(o.title)}</Text>
                <Text style={styles.name}>{o.title}</Text>
                <Text style={styles.meta}>
                  {[dayLabel(o), o.start_time || null, o.mode, o.level].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Chip tone={listed ? "good" : "amber"}>{listed ? "In market" : "Private"}</Chip>
            </View>
            <View style={styles.kpis}>
              <Kpi label="per seat" value={gbp(price)} />
              <Kpi label="booked" value={seats ? `${booked}/${seats}` : String(booked)} tone="saffron" />
              <Kpi label="per session" value={gbp(price * booked)} tone="sky" />
            </View>
            <Button
              label={
                busyId === o.id ? "Saving…" : listed ? "Remove from market" : "Sell in market"
              }
              variant={listed ? "secondary" : "primary"}
              onPress={() => void toggleMarket(o)}
              disabled={busyId === o.id}
            />
          </View>
        );
      })}

      {!active.length ? <Empty text="No classes yet. Tap + New." /> : null}

      <TutorCreateClassDrawer open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => void load()} />
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    greeting: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 8 },
    err: { color: colors.rose, marginBottom: 8 },
    card: {
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      borderRadius: 24,
      padding: 16,
      marginTop: 12,
      gap: 10,
    },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    tag: {
      fontSize: 9,
      fontWeight: "800",
      color: colors.brand,
      textTransform: "uppercase",
      letterSpacing: 1,
    },
    name: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink, marginTop: 2 },
    meta: { color: colors.muted, fontSize: 12, marginTop: 4 },
    kpis: { flexDirection: "row", gap: 8 },
  });
}
