import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi } from "../api/ops";
import { classroomApi } from "../api/classroom";
import { roleDashboard, type AgendaSession } from "../api/roleDashboard";
import { dateKey, sessionTime, shift, weekOf } from "../screens/wired/agendaDates";
import { LiveClassroomPanel } from "./LiveClassroomPanel";
import { TabletGrid } from "../layout/TabletSplit";
import { useTabletLayout } from "../layout/useTabletLayout";
import { useTheme } from "../theme/ThemeContext";
import { Drawer } from "./Drawer";
import { Button, Chip, Empty, Field } from "./ui";

function subjectOf(name: string) {
  const n = name.toLowerCase();
  if (/tajweed/.test(n)) return "Tajweed";
  if (/quran|hifz/.test(n)) return "Quran";
  if (/arabic/.test(n)) return "Arabic";
  return "Class";
}

function parseWhen(iso?: string | null) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function formatTime(iso?: string | null) {
  const ms = parseWhen(iso);
  if (ms == null) return "—";
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function timerText(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isOnline(s: AgendaSession) {
  return s.delivery_mode?.toLowerCase() === "online";
}

export function TutorSessionCards({
  date,
  todayOnly = false,
  refreshKey = 0,
  showSectionHead = true,
}: {
  date?: Date;
  todayOnly?: boolean;
  refreshKey?: number;
  showSectionHead?: boolean;
}) {
  const { colors } = useTheme();
  const { isTablet, gap } = useTabletLayout();
  const styles = makeStyles(colors);
  const [sessions, setSessions] = useState<AgendaSession[]>([]);
  const [loading,setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [cancelMsg, setCancelMsg] = useState("");
  const [cancelErr, setCancelErr] = useState("");
  const [room, setRoom] = useState<number | null>(null);
  const selected = dateKey(date || new Date(now));
  const monday = weekOf(date || new Date(now))[0]!.getTime();
  const [revision,setRevision] = useState(0);

  useEffect(() => {
    if (room != null) return;
    let active = true;
    let fetching = false;
    let materialised = false;
    setErr("");
    setSessions([]);
    setLoading(true);
    async function fetchWeek() {
      if (fetching) return;
      fetching = true;
      try {
        // Materialise the tutor's recurring online offerings before querying this dated window.
        if (!materialised) {
          await opsApi.tutorCalendar(4);
          materialised = true;
        }
        if (!active) return;
        const cal = await roleDashboard.agenda("tutor", new Date(monday), shift(new Date(monday), 7));
        if (active) {setSessions(cal.sessions);setErr("");}
      } catch (e) {
        if (active) setErr(userMessageFromError(e, "Could not load sessions"));
      } finally {
        fetching = false;
        if (active) setLoading(false);
      }
    }
    void fetchWeek();
    const timer = setInterval(fetchWeek, 30000);
    return () => {active = false; clearInterval(timer);};
  }, [monday, refreshKey, revision,room]);

  // Never tick the home list while the live Modal is open — 1Hz re-renders
  // recreate onClose and freeze/break room controls.
  useEffect(() => {
    if (room) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [room]);

  const visible = useMemo(() => sessions.filter(s =>
    (!todayOnly || isOnline(s)) && dateKey(new Date(sessionTime(s))) === selected
  ), [sessions, todayOnly, selected]);

  const confirmCancel = async () => {
    const s = sessions.find((x) => x.id === cancelId);
    if (!s) return;
    const msg = cancelMsg.trim();
    if (!msg || msg.length > 500) {
      setCancelErr("Write a cancellation message (up to 500 characters).");
      return;
    }
    setBusyId(s.id);
    setCancelErr("");
    try {
      await classroomApi.cancelSession(s.id, msg);
      setCancelId(null);
      setCancelMsg("");
      setRevision(r => r+1);
    } catch (e) {
      setCancelErr(userMessageFromError(e, "Could not cancel"));
    } finally {
      setBusyId(null);
    }
  };

  const cancelTarget = sessions.find((x) => x.id === cancelId);

  if (room != null) return <View style={{gap:10}}>
    <Button label="Back to sessions" variant="secondary" onPress={() => {setRoom(null);setRevision(r=>r+1);}}/>
    <LiveClassroomPanel mode="tutor" initialSessionId={room} embedded/>
  </View>;
  return (
    <View>
      {showSectionHead ? (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{todayOnly ? "Today's online classes" : "Sessions"}</Text>
          {!loading && !err ? <Chip tone="blue">{visible.length} sessions</Chip> : null}
        </View>
      ) : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}

      <TabletGrid style={isTablet ? { gap } : undefined} minChildWidth={280}>
        {visible.map((s) => {
          const startMs = parseWhen(s.scheduled_start || s.started_at);
          const live = s.status === "live";
          const ended = s.status === "ended" || s.status === "cancelled";
          const cancelled = s.status === "cancelled";
          const secondsToStart =
            !live && !ended && startMs != null ? Math.ceil((startMs - now) / 1000) : null;
          const showCountdown =
            secondsToStart != null && secondsToStart > 0 && secondsToStart <= 15 * 60;
          const canJoin = isOnline(s) && (live || s.status === "scheduled");
          const canCancel = s.status === "scheduled";

          return (
            <View key={s.id} style={[styles.card, isTablet && styles.cardTablet]}>
              <Text style={styles.tag}>{subjectOf(s.title)}</Text>
              <View style={styles.row}>
                <Text style={styles.name}>{s.title}</Text>
                <Chip tone={cancelled ? "rose" : live ? "good" : "blue"}>
                  {cancelled ? "Cancelled" : live ? "Live now" : ended ? "Ended" : "Scheduled"}
                </Chip>
              </View>
              <Text style={styles.meta}>
                {formatTime(s.scheduled_start || s.started_at)} · {isOnline(s) ? "Online" : "In person"}
              </Text>
              {live && s.started_at ? (
                <Text style={styles.liveTiming}>
                  Elapsed{" "}
                  <Text style={styles.strong}>
                    {timerText(Math.max(0, Math.floor((now - (parseWhen(s.started_at) || now)) / 1000)))}
                  </Text>
                </Text>
              ) : null}
              {showCountdown ? (
                <Text style={styles.countdown}>
                  Starts in <Text style={styles.strong}>{timerText(secondsToStart!)}</Text>
                </Text>
              ) : null}
              {!cancelled ? (
                <View style={styles.actions}>
                  {canJoin ? (
                    <Button
                      label={live ? "Join" : "Join & start"}
                      onPress={() => setRoom(s.id)}
                      disabled={busyId === s.id}
                    />
                  ) : null}
                  {canCancel ? (
                    <Button
                      label="Cancel class"
                      variant="secondary"
                      onPress={() => {
                        setCancelId(s.id);
                        setCancelMsg("");
                        setCancelErr("");
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </TabletGrid>

      {!visible.length && !err ? <Empty text={loading ? "Loading sessions…" : todayOnly ? "No online classes today." : "No sessions."} /> : null}

      <Drawer
        open={cancelId != null}
        title="Cancel class"
        subtitle={cancelTarget ? `${cancelTarget.title} · ${formatTime(cancelTarget.scheduled_start)}` : undefined}
        onClose={() => setCancelId(null)}
      >
        <Text style={styles.hint}>
          Only this scheduled occurrence will be cancelled.
        </Text>
        <Field
          label="Cancellation message"
          value={cancelMsg}
          onChangeText={setCancelMsg}
          multiline
          placeholder="Explain why this class is cancelled…"
        />
        {cancelErr ? <Text style={styles.err}>{cancelErr}</Text> : null}
        <View style={styles.actions}>
          <Button label="Keep class" variant="secondary" onPress={() => setCancelId(null)} />
          <Button
            label={busyId === cancelId ? "Cancelling…" : "Confirm cancellation"}
            onPress={() => void confirmCancel()}
            disabled={busyId === cancelId}
          />
        </View>
      </Drawer>

    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 10,
    },
    sectionTitle: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink },
    err: { color: colors.rose, marginBottom: 8, fontSize: 13 },
    card: {
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.panel,
      borderRadius: 24,
      padding: 16,
      marginBottom: 12,
      gap: 6,
    },
    cardTablet: { marginBottom: 0, flex: 1 },
    tag: {
      fontSize: 9,
      fontWeight: "800",
      color: colors.brand,
      textTransform: "uppercase",
      letterSpacing: 1,
    },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    name: { flex: 1, fontFamily: "BricolageGrotesque_700Bold", fontSize: 18, color: colors.ink },
    meta: { color: colors.muted, fontSize: 12 },
    liveTiming: { color: colors.muted, fontSize: 12, marginTop: 4 },
    countdown: { color: colors.brand, fontSize: 13, fontWeight: "600", marginTop: 4 },
    strong: { fontWeight: "800", color: colors.ink },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
    hint: { color: colors.muted, fontSize: 12, marginBottom: 10, lineHeight: 18 },
  });
}
