import React, { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { userMessageFromError } from "../api/client";
import { opsApi, type LiveSessionRow } from "../api/ops";
import { TabletGrid } from "../layout/TabletSplit";
import { useTabletLayout } from "../layout/useTabletLayout";
import { useTheme } from "../theme/ThemeContext";
import { Drawer } from "./Drawer";
import { Button, Chip, Empty, Field } from "./ui";

type NativeRoomProps = {
  open: boolean;
  session: { token: string; url: string; title?: string } | null;
  onClose: () => void;
};

function loadNativeRoom(): React.ComponentType<NativeRoomProps> | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("./LiveClassRoomNative").LiveClassRoomNative;
  } catch {
    return null;
  }
}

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

function isOnline(s: LiveSessionRow) {
  const mode = (s.delivery_mode || "online").toLowerCase();
  return mode === "online" || mode === "Online";
}

export function TutorSessionCards({
  filterDay,
  todayOnly = false,
  refreshKey = 0,
  showSectionHead = true,
}: {
  filterDay?: number;
  todayOnly?: boolean;
  refreshKey?: number;
  showSectionHead?: boolean;
}) {
  const { colors } = useTheme();
  const { isTablet, gap } = useTabletLayout();
  const styles = makeStyles(colors);
  const [sessions, setSessions] = useState<LiveSessionRow[]>([]);
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);
  const [cancelMsg, setCancelMsg] = useState("");
  const [cancelErr, setCancelErr] = useState("");
  const [room, setRoom] = useState<{ token: string; url: string; title?: string } | null>(null);

  const load = useCallback(async () => {
    setErr("");
    try {
      const cal = await opsApi.tutorCalendar(2);
      setSessions(cal.sessions || []);
    } catch (e) {
      // Fallback to live list if calendar endpoint fails
      try {
        setSessions(await opsApi.liveSessions());
      } catch (e2) {
        setErr(userMessageFromError(e2, userMessageFromError(e, "Could not load sessions")));
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Never tick the home list while the live Modal is open — 1Hz re-renders
  // recreate onClose and freeze/break room controls.
  useEffect(() => {
    if (room) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [room]);

  const closeRoom = useCallback(() => setRoom(null), []);
  const NativeRoom = useMemo(() => loadNativeRoom(), []);

  const visible = useMemo(() => {
    const online = sessions.filter(isOnline);
    if (todayOnly) {
      const day = new Date().getDay();
      return online.filter((s) => {
        const start = parseWhen(s.scheduled_start || s.started_at);
        if (start == null) return s.status === "live";
        return new Date(start).getDay() === day;
      });
    }
    if (typeof filterDay === "number") {
      return online.filter((s) => {
        const start = parseWhen(s.scheduled_start || s.started_at);
        if (start == null) return false;
        return new Date(start).getDay() === filterDay;
      });
    }
    return online;
  }, [sessions, todayOnly, filterDay]);

  const join = async (s: LiveSessionRow) => {
    setBusyId(s.id);
    setErr("");
    try {
      const data = await opsApi.liveJoin(s.id, { role: "teacher" });
      const NativeRoom = loadNativeRoom();
      if (NativeRoom && data.token && data.url) {
        setRoom({ token: data.token, url: data.url, title: s.title });
      } else if (data.classroom_url) {
        const { Linking } = await import("react-native");
        await Linking.openURL(data.classroom_url);
      }
      await load();
    } catch (e) {
      setErr(userMessageFromError(e, "Could not join"));
    } finally {
      setBusyId(null);
    }
  };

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
      if (s.offering_id || s.class_id) {
        await opsApi.tutorOfferingCancel(s.offering_id || s.class_id!, msg);
      } else {
        await opsApi.liveSessionEnd(s.id, msg);
      }
      setCancelId(null);
      setCancelMsg("");
      await load();
    } catch (e) {
      setCancelErr(userMessageFromError(e, "Could not cancel"));
    } finally {
      setBusyId(null);
    }
  };

  const cancelTarget = sessions.find((x) => x.id === cancelId);

  return (
    <View>
      {showSectionHead ? (
        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{todayOnly ? "Today's online classes" : "Sessions"}</Text>
          <Chip tone="blue">{visible.length} sessions</Chip>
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
          const canJoin = live;
          const canCancel = !ended && !cancelled && (live || s.status === "scheduled");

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
                {formatTime(s.scheduled_start || s.started_at)} · Online
                {s.join_count != null ? ` · ${s.join_count} joined` : ""}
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
                      label={busyId === s.id ? "Joining…" : "Join"}
                      onPress={() => void join(s)}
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

      {!visible.length ? <Empty text={todayOnly ? "No online classes today." : "No sessions."} /> : null}

      <Drawer
        open={cancelId != null}
        title="Cancel class"
        subtitle={cancelTarget ? `${cancelTarget.title} · ${formatTime(cancelTarget.scheduled_start)}` : undefined}
        onClose={() => setCancelId(null)}
      >
        <Text style={styles.hint}>
          This cancels this class occurrence for enrolled parents when the server supports it.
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

      {room && NativeRoom ? <NativeRoom open session={room} onClose={closeRoom} /> : null}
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
