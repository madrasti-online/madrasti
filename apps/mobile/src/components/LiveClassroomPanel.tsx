import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { opsApi } from "../api/ops";
import { userMessageFromError } from "../api/client";
import { Button, Card, Chip, Empty, Eyebrow, Field, Title } from "./ui";
import { colors } from "../theme/colors";
import type { LiveSessionCreds } from "./LiveClassRoomNative";

type Session = {
  id: number;
  title: string;
  status: string;
  room_name: string;
  host_name?: string | null;
  classroom_url?: string | null;
};

function nativeLiveKitAvailable() {
  if (Platform.OS === "web") return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("@livekit/react-native");
    return true;
  } catch {
    return false;
  }
}

/**
 * Live Classroom — prefers in-app LiveKit (EAS/dev APK).
 * Falls back to opening classroom_url in the browser on Expo Go.
 */
export function LiveClassroomPanel({ mode }: { mode: "tutor" | "student" }) {
  const [rows, setRows] = useState<Session[]>([]);
  const [title, setTitle] = useState("Live class");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [room, setRoom] = useState<LiveSessionCreds | null>(null);
  const canNative = useMemo(() => nativeLiveKitAvailable(), []);

  const NativeRoom = useMemo(() => {
    if (!canNative) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require("./LiveClassRoomNative").LiveClassRoomNative as React.ComponentType<{
        open: boolean;
        session: LiveSessionCreds | null;
        onClose: () => void;
      }>;
    } catch {
      return null;
    }
  }, [canNative]);

  const load = useCallback(async () => {
    try {
      setErr(null);
      const list = await opsApi.liveSessions();
      setRows(list);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not load live classes"));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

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
    if (NativeRoom && data.token && data.url) {
      setRoom({
        token: data.token,
        url: data.url,
        classroom_url: data.classroom_url,
        title: data.title || title,
      });
      return;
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

  return (
    <View style={styles.wrap}>
      <Eyebrow>Live Classroom</Eyebrow>
      <Title>Online class</Title>
      <Text style={styles.hint}>
        {NativeRoom
          ? "In-app video (LiveKit). Tap a tile for fullscreen. Settings for layout & whiteboard."
          : "This build opens the classroom in your browser. Install the new APK for in-app video."}
      </Text>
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
      {rows.length === 0 ? <Empty text="No live classes yet" /> : null}
      {rows.map((s) => (
        <Card key={s.id}>
          <View style={styles.cardInner}>
            <View style={styles.row}>
              <Text style={styles.title}>{s.title}</Text>
              <Chip tone={s.status === "live" ? "good" : "amber"}>{s.status}</Chip>
            </View>
            <Text style={styles.meta}>{s.host_name || s.room_name}</Text>
            <Pressable disabled={busy} onPress={() => void join(s.id, s.title)} style={styles.join}>
              <Text style={styles.joinText}>{mode === "tutor" ? "Enter as teacher" : "Join"}</Text>
            </Pressable>
          </View>
        </Card>
      ))}

      {NativeRoom ? (
        <NativeRoom open={!!room} session={room} onClose={() => setRoom(null)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, paddingBottom: 24 },
  hint: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  cardInner: { gap: 10 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { color: colors.muted, fontSize: 13 },
  join: {
    alignSelf: "flex-start",
    backgroundColor: colors.brand,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  joinText: { color: "#fff", fontWeight: "700" },
  err: { color: "#b91c1c", fontSize: 13 },
});
