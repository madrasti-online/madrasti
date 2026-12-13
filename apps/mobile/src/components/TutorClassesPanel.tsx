import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { classroomApi } from "../api/classroom";
import { opsApi, type TutorOffering } from "../api/ops";
import { LiveClassRoomNative } from "./LiveClassRoomNative";
import { useI18n } from "../i18n";
import { TabletGrid } from "../layout/TabletSplit";
import { useTabletLayout } from "../layout/useTabletLayout";
import { useTheme } from "../theme/ThemeContext";
import { TutorCreateClassDrawer } from "./TutorCreateClassDrawer";
import { TutorClassMetrics } from "./TutorClassMetrics";
import { Button, Chip, Empty, Eyebrow, Title } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function subjectOf(name: string) {
  const n = name.toLowerCase();
  if (/tajweed/.test(n)) return "Tajweed";
  if (/quran|hifz/.test(n)) return "Quran";
  if (/arabic/.test(n)) return "Arabic";
  return "Class";
}

function dayLabel(o: TutorOffering) {
  const raw = (o.days_of_week || o.schedule || "").trim();
  const hit = DAYS.find((d) => raw.toLowerCase().includes(d.toLowerCase()));
  return hit || raw.split(/[·,]/)[0]?.trim() || "—";
}

export function TutorClassesPanel() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { isTablet, gap } = useTabletLayout();
  const styles = makeStyles(colors);
  const [rows, setRows] = useState<TutorOffering[]>([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [testRoom, setTestRoom] = useState<{ token: string; url: string; classroom_url?: string | null; title?: string } | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      setRows(await opsApi.tutorOfferings());
    } catch (e) {
      setError(userMessageFromError(e, t("classes.load_failed")));
    }
  }, [t]);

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
      setError(userMessageFromError(e, t("classes.update_failed")));
    } finally {
      setBusyId(null);
    }
  };

  const active = rows.filter((r) => r.status !== "Archived");

  return (
    <View>
      <View style={styles.greeting}>
        <View style={{ flex: 1 }}>
          <Eyebrow>{t("classes.teaching")}</Eyebrow>
          <Title>{t("freelancer.my_classes")}</Title>
        </View>
        <Button label={t("classes.new")} onPress={() => setCreateOpen(true)} />
      </View>
      <Button label={testBusy ? "…" : "Test classroom"} variant="secondary" disabled={testBusy} onPress={() => {
        setTestBusy(true);
        setError("");
        void classroomApi.startTutor("Test classroom").then((data) => {
          setTestRoom({ token: data.token, url: data.url, classroom_url: data.classroom_url, title: data.title || "Test classroom" });
        }).catch((e) => setError(userMessageFromError(e, "Could not start the test classroom")))
          .finally(() => setTestBusy(false));
      }} />
      {error ? <Text style={styles.err}>{error}</Text> : null}

      <TabletGrid style={isTablet ? { marginTop: 4, gap } : undefined} minChildWidth={320}>
        {active.map((o) => {
          const listed = o.status === "Live";
          return (
            <View key={o.id} style={[styles.card, isTablet && styles.cardTablet]}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tag}>{t(`classes.subject_${subjectOf(o.title).toLowerCase()}`)}</Text>
                  <Text style={styles.name}>{o.title}</Text>
                  <Text style={styles.meta}>
                    {[dayLabel(o), o.start_time || null, o.mode, o.level].filter(Boolean).join(" · ")}
                  </Text>
                </View>
                <Chip tone={listed ? "good" : "amber"}>{t(listed ? "classes.listed" : "classes.private")}</Chip>
              </View>
              <TutorClassMetrics offering={o} />
              <Button
                label={
                  t(busyId === o.id ? "common.loading" : listed ? "classes.unlist" : "classes.list")
                }
                variant={listed ? "secondary" : "primary"}
                onPress={() => void toggleMarket(o)}
                disabled={busyId === o.id}
              />
            </View>
          );
        })}
      </TabletGrid>

      {!active.length && !error ? <Empty text={t("classes.empty")} /> : null}

      <TutorCreateClassDrawer open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => void load()} />
      <LiveClassRoomNative open={testRoom != null} session={testRoom} onClose={() => setTestRoom(null)} />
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
    cardTablet: { marginTop: 0, flex: 1 },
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
  });
}
