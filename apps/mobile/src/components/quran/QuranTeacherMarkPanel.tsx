import { createAudioPlayer } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { getApiAuthToken, userMessageFromError } from "../../api/client";
import { quranApi } from "../../api/quran";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Chip, Empty, Eyebrow, Title } from "../ui";

/** School teacher: listen to submitted Quran recordings and mark them. */
export function QuranTeacherMarkPanel() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [assignments, setAssignments] = useState<Array<Record<string, unknown>>>([]);
  const [monitorId, setMonitorId] = useState<number | null>(null);
  const [rows, setRows] = useState<
    Array<{
      student_id: number;
      student_name?: string;
      state: string;
      session?: { id: number } | null;
      recording?: { id: number; status?: string } | null;
      assessment?: { status?: string; feedback?: string | null } | null;
    }>
  >([]);
  const [title, setTitle] = useState("");
  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);

  useEffect(() => {
    return () => {
      playerRef.current?.remove();
      playerRef.current = null;
    };
  }, []);

  const loadList = useCallback(async () => {
    setErr("");
    try {
      const res = await quranApi.schoolHomework();
      setAssignments(res.assignments || []);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not load Quran homework"));
      setAssignments([]);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const openMonitor = async (id: number) => {
    setBusy(true);
    setErr("");
    try {
      const res = await quranApi.schoolMonitor(id);
      setMonitorId(id);
      setTitle(String(res.assignment?.title || "Quran homework"));
      setRows(res.students || []);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not open submissions"));
    } finally {
      setBusy(false);
    }
  };

  const playRecording = async (recordingId: number) => {
    setBusy(true);
    setErr("");
    try {
      const token = await getApiAuthToken();
      const url = quranApi.recordingAudioPath(recordingId);
      const dest = `${FileSystem.cacheDirectory || ""}quran-rec-${recordingId}.m4a`;
      const dl = await FileSystem.downloadAsync(url, dest, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      playerRef.current?.remove();
      const player = createAudioPlayer({ uri: dl.uri });
      playerRef.current = player;
      player.addListener("playbackStatusUpdate", (st) => {
        if (st.didJustFinish) {
          player.remove();
          if (playerRef.current === player) playerRef.current = null;
        }
      });
      player.play();
    } catch (e) {
      setErr(userMessageFromError(e, "Could not play recording"));
    } finally {
      setBusy(false);
    }
  };

  const assess = async (sessionId: number, status: "mastered" | "needs_revision" | "needs_relearning") => {
    setBusy(true);
    setErr("");
    try {
      await quranApi.schoolAssess(sessionId, { status });
      if (monitorId) await openMonitor(monitorId);
    } catch (e) {
      setErr(userMessageFromError(e, "Could not save mark"));
    } finally {
      setBusy(false);
    }
  };

  if (monitorId) {
    return (
      <View>
        <View style={styles.top}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Mark Quran</Eyebrow>
            <Title>{title}</Title>
          </View>
          <Button
            label="Back"
            variant="secondary"
            onPress={() => {
              setMonitorId(null);
              void loadList();
            }}
          />
        </View>
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {rows.map((r) => (
          <View key={r.student_id} style={styles.card}>
            <Text style={styles.name}>{r.student_name || `Student ${r.student_id}`}</Text>
            <Chip tone={r.state === "submitted" ? "amber" : r.state === "assessed" ? "good" : "blue"}>
              {r.state}
            </Chip>
            {r.assessment?.status ? (
              <Text style={styles.hint}>Marked: {r.assessment.status}</Text>
            ) : null}
            <View style={styles.row}>
              {r.recording?.id ? (
                <Button
                  label={busy ? "…" : "Play recording"}
                  variant="soft"
                  disabled={busy}
                  onPress={() => void playRecording(Number(r.recording!.id))}
                />
              ) : (
                <Text style={styles.hint}>No recording yet</Text>
              )}
            </View>
            {r.session?.id && r.state === "submitted" ? (
              <View style={styles.row}>
                <Button label="Mastered" disabled={busy} onPress={() => void assess(r.session!.id, "mastered")} />
                <Button
                  label="Needs revision"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void assess(r.session!.id, "needs_revision")}
                />
                <Button
                  label="Re-learn"
                  variant="soft"
                  disabled={busy}
                  onPress={() => void assess(r.session!.id, "needs_relearning")}
                />
              </View>
            ) : null}
          </View>
        ))}
        {!rows.length ? <Empty text="No students on this assignment." /> : null}
      </View>
    );
  }

  return (
    <View>
      <Eyebrow>Teacher</Eyebrow>
      <Title>Quran to mark</Title>
      <Text style={styles.hint}>Listen to student recordings and mark mastery.</Text>
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {assignments.map((a) => (
        <View key={String(a.id)} style={styles.card}>
          <Text style={styles.name}>{String(a.title || "Assignment")}</Text>
          <Button
            label={busy ? "Opening…" : "Open submissions"}
            variant="soft"
            disabled={busy}
            onPress={() => void openMonitor(Number(a.id))}
          />
        </View>
      ))}
      {!assignments.length ? <Empty text="No Quran homework to mark." /> : null}
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    top: { flexDirection: "row", alignItems: "flex-end", gap: 10, marginBottom: 8 },
    hint: { color: colors.muted, fontSize: 12, marginTop: 6, lineHeight: 18 },
    err: { color: colors.rose, marginTop: 8, fontSize: 13 },
    card: {
      borderWidth: 1.5,
      borderColor: colors.line,
      borderRadius: 18,
      padding: 14,
      marginTop: 10,
      gap: 8,
      backgroundColor: colors.panel,
    },
    name: { fontSize: 16, fontWeight: "800", color: colors.ink },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  });
}
