import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { opsApi } from "../api/ops";
import { userMessageFromError } from "../api/client";
import { Button, Card, Chip, Field, Title } from "./ui";
import { useTheme } from "../theme/ThemeContext";

type LiveSessionCreds = {
  token: string;
  url: string;
  title?: string;
  classroom_url?: string | null;
};

type Session = {
  id: number;
  title: string;
  status: string;
  room_name: string;
  host_name?: string | null;
  classroom_url?: string | null;
  scheduled_start?: string | null;
  started_at?: string | null;
};

const SHOW_BEFORE_MS = 10 * 60 * 1000;
const JOIN_BEFORE_MS = 1 * 60 * 1000;

/** Do not require('@livekit/react-native') here — that loads WebRTC at panel mount and can crash boot. */
function nativeLiveKitAvailable() {
  return Platform.OS !== "web";
}

function loadNativeRoom(): React.ComponentType<{
  open: boolean;
  session: LiveSessionCreds | null;
  onClose: () => void;
}> | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("./LiveClassRoomNative").LiveClassRoomNative;
  } catch {
    return null;
  }
}

function parseWhen(iso?: string | null) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function isVisible(s: Session, now: number) {
  if (s.status === "live") return true;
  if (s.status !== "scheduled") return false;
  const start = parseWhen(s.scheduled_start);
  if (start == null) return false;
  return start - now <= SHOW_BEFORE_MS && start >= now - 2 * 60 * 60 * 1000;
}

function canJoin(s: Session, now: number) {
  if (s.status === "live") return true;
  const start = parseWhen(s.scheduled_start);
  if (start == null) return false;
  return now >= start - JOIN_BEFORE_MS;
}

function formatCountdown(ms: number) {
  if (ms <= 0) return "Starting…";
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const mm = m % 60;
    return `${h}h ${mm}m`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Live Classroom list — only shows live / starting-soon classes.
 * Pull down to refresh; polls often so Join appears when a class goes live.
 */
export function LiveClassroomPanel({
  mode,
  refreshKey = 0,
  embedded = false,
}: {
  mode: "tutor" | "student";
  /** Bump from parent pull-to-refresh */
  refreshKey?: number;
  /** When true, skip inner ScrollView (parent already scrolls) */
  embedded?: boolean;
}) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [rows, setRows] = useState<Session[]>([]);
  const [title, setTitle] = useState("Live class");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [room, setRoom] = useState<LiveSessionCreds | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const canNative = useMemo(() => nativeLiveKitAvailable(), []);

  const load = useCallback(async () => {
    try {
      setErr(null);
      const list = await opsApi.liveSessions();
      setRows(list as Session[]);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not load live classes"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // Pause list timers while the live room Modal is open — otherwise 1Hz parent
  // re-renders thrash LiveKit and dock buttons stop responding.
  useEffect(() => {
    if (room) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [room]);

  // Poll often so Join appears as soon as a class goes live.
  useEffect(() => {
    if (room) return;
    const id = setInterval(() => void load(), 8000);
    return () => clearInterval(id);
  }, [load, room]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && !room) void load();
    });
    return () => sub.remove();
  }, [load, room]);

  const closeRoom = useCallback(() => setRoom(null), []);
  const NativeRoom = useMemo(() => (canNative ? loadNativeRoom() : null), [canNative]);

  const onPull = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const visible = useMemo(() => rows.filter((s) => isVisible(s, now)), [rows, now]);

  const openBrowser = async (url: string) => {
    const ok = await Linking.canOpenURL(url);
    if (!ok) throw new Error("Cannot open classroom URL");
    await Linking.openURL(url);
  };

  const enter = async (data: {
    token?: string;
    url?: string;
    classroom_url?: string;
    title?: string;
  }) => {
    if (canNative && data.token && data.url) {
      const NativeRoom = loadNativeRoom();
      if (NativeRoom) {
        setRoom({
          token: data.token,
          url: data.url,
          classroom_url: data.classroom_url,
          title: data.title || title,
        });
        return;
      }
    }
    if (!data.classroom_url) throw new Error("No classroom URL");
    await openBrowser(data.classroom_url);
  };

  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      const data = await opsApi.tutorLiveStart(title.trim() || "Live class");
      await enter({ ...data, title: title.trim() || "Live class" });
      await load();
    } catch (e) {
      setErr(userMessageFromError(e, "Could not start live class"));
    } finally {
      setBusy(false);
    }
  };

  const join = async (sessionId: number, sessionTitle?: string, useDemo = false) => {
    setBusy(true);
    setErr(null);
    try {
      const data = await opsApi.liveJoin(sessionId, {
        role: mode === "tutor" ? "teacher" : "student",
        use_free_demo: useDemo,
      });
      await enter({ ...data, title: sessionTitle || "Live class" });
    } catch (e: unknown) {
      const msg = userMessageFromError(e, "Could not join live class");
      if (!useDemo && mode === "student" && /pay|demo|402|payment/i.test(msg)) {
        try {
          const data = await opsApi.liveJoin(sessionId, { role: "student", use_free_demo: true });
          await enter({ ...data, title: sessionTitle || "Live class" });
          return;
        } catch (e2) {
          setErr(userMessageFromError(e2, "Could not join with free demo"));
          return;
        }
      }
      setErr(msg);
    } finally {
      setBusy(false);
    }
  };

  const roomModal =
    room && NativeRoom ? <NativeRoom open session={room} onClose={closeRoom} /> : null;

  // Students: hide the whole block when nothing is live / starting soon.
  if (mode === "student" && visible.length === 0 && !err) {
    return roomModal;
  }

  const body = (
    <View style={styles.wrap}>
      <Title>Live class</Title>
      {mode === "tutor" ? (
        <Card>
          <View style={styles.cardInner}>
            <Field label="Title" value={title} onChangeText={setTitle} placeholder="Live class" />
            <Button
              label={busy ? "Starting…" : "Start live class"}
              onPress={() => void start()}
              disabled={busy}
            />
          </View>
        </Card>
      ) : null}
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {visible.map((s) => {
        const startAt = parseWhen(s.scheduled_start);
        const live = s.status === "live";
        const joinReady = live || mode === "tutor" || canJoin(s, now);
        const msLeft = startAt != null ? startAt - now : 0;
        const countdown = !live && startAt != null && msLeft > 0 ? formatCountdown(msLeft) : null;

        return (
          <Card key={s.id}>
            <View style={styles.cardInner}>
              <View style={styles.row}>
                <Text style={styles.title}>{s.title}</Text>
                <Chip tone={live ? "good" : "amber"}>{live ? "Live" : "Soon"}</Chip>
              </View>
              {s.host_name ? <Text style={styles.meta}>{s.host_name}</Text> : null}
              <View style={styles.statusRow}>
                {countdown ? (
                  <Text style={styles.countdown}>Starts in {countdown}</Text>
                ) : live ? (
                  <Text style={styles.liveNow}>Live now</Text>
                ) : (
                  <Text style={styles.wait}>Join opens 1 min before start</Text>
                )}
                {joinReady ? (
                  <Pressable disabled={busy} onPress={() => void join(s.id, s.title)} style={styles.join}>
                    <Text style={styles.joinText}>
                      {mode === "tutor"
                        ? "Enter as teacher"
                        : live
                          ? "Join"
                          : "Join · test audio & video"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          </Card>
        );
      })}
      {roomModal}
    </View>
  );

  if (embedded) return body;

  return (
    <ScrollView
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void onPull()} tintColor={colors.brand} />
      }
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {body}
    </ScrollView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    wrap: { gap: 12, paddingBottom: 24 },
    cardInner: { gap: 10 },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
    statusRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
    },
    title: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.ink },
    meta: { color: colors.muted, fontSize: 13 },
    countdown: { flex: 1, color: colors.brand, fontSize: 15, fontWeight: "700" },
    liveNow: { flex: 1, color: colors.good, fontSize: 13, fontWeight: "700" },
    wait: { flex: 1, color: colors.muted, fontSize: 13 },
    join: {
      backgroundColor: colors.brand,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    joinText: { color: "#fff", fontWeight: "700" },
    err: { color: "#b91c1c", fontSize: 13 },
  });
}
