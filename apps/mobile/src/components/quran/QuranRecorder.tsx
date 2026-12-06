import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from "expo-audio";
import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { prepareUploadFile, appendUploadFile } from "../../api/upload";
import { useTheme } from "../../theme/ThemeContext";
import { Button, Chip } from "../ui";

type Props = {
  /** Upload the recorded file; return when server accepts. */
  onUpload: (form: FormData, durationMs: number) => Promise<void>;
  /** After a successful upload + optional parent submit. */
  onSubmitted?: () => void;
  submitLabel?: string;
  hint?: string;
  disabled?: boolean;
};

/** Record recitation, listen back, then send to teacher / tutor. */
export function QuranRecorder({
  onUpload,
  onSubmitted,
  submitLabel = "Send to teacher",
  hint = "Record your recitation, listen to check it, then send for marking.",
  disabled,
}: Props) {
  const { colors } = useTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);
  const startedAt = useRef(0);
  const playbackRef = useRef<AudioPlayer | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [playingBack, setPlayingBack] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);

  const recording = !!recState.isRecording;

  useEffect(() => {
    return () => {
      playbackRef.current?.remove();
      playbackRef.current = null;
    };
  }, []);

  const stopPlayback = () => {
    const p = playbackRef.current;
    playbackRef.current = null;
    if (p) {
      try {
        p.pause();
      } catch {
        /* ignore */
      }
      p.remove();
    }
    setPlayingBack(false);
  };

  const start = async () => {
    setErr("");
    setDone(false);
    stopPlayback();
    setUri(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setErr("Microphone permission is required");
        return;
      }
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        interruptionMode: "doNotMix",
        shouldPlayInBackground: false,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      startedAt.current = Date.now();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not start recording");
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await recorder.stop();
      const u = recorder.uri;
      const ms = Math.max(0, Date.now() - startedAt.current);
      setUri(u);
      setDurationMs(ms);
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not stop recording");
    } finally {
      setBusy(false);
    }
  };

  const listen = async () => {
    if (!uri) return;
    setErr("");
    try {
      if (playingBack) {
        stopPlayback();
        return;
      }
      stopPlayback();
      await setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        interruptionMode: "duckOthers",
        shouldPlayInBackground: false,
      });
      const player = createAudioPlayer({ uri });
      playbackRef.current = player;
      player.addListener("playbackStatusUpdate", (st) => {
        setPlayingBack(!!st.playing);
        if (st.didJustFinish) stopPlayback();
      });
      player.play();
      setPlayingBack(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not play recording");
      stopPlayback();
    }
  };

  const send = async () => {
    if (!uri) return;
    stopPlayback();
    setBusy(true);
    setErr("");
    try {
      const file = await prepareUploadFile(uri, "recording.m4a", "audio/mp4");
      const form = new FormData();
      appendUploadFile(form, "file", file);
      form.append("duration_ms", String(Math.round(durationMs)));
      await onUpload(form, durationMs);
      setDone(true);
      onSubmitted?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.wrap, { borderColor: colors.line, backgroundColor: colors.panel }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: colors.ink }]}>Your recitation</Text>
        {done ? (
          <Chip tone="good">Sent</Chip>
        ) : recording ? (
          <Chip tone="rose">Recording</Chip>
        ) : uri ? (
          <Chip tone="amber">Ready</Chip>
        ) : null}
      </View>
      <Text style={[styles.hint, { color: colors.muted }]}>{hint}</Text>
      {err ? <Text style={[styles.err, { color: colors.rose }]}>{err}</Text> : null}
      {uri && !recording ? (
        <Text style={[styles.hint, { color: colors.muted }]}>
          Length ~{Math.round(durationMs / 1000)}s — listen first, then send
        </Text>
      ) : null}
      <View style={styles.row}>
        {!recording ? (
          <Button label="Record" variant="soft" disabled={disabled || busy} onPress={() => void start()} />
        ) : (
          <Button label="Stop" variant="primary" disabled={busy} onPress={() => void stop()} />
        )}
        {uri && !recording ? (
          <>
            <Button
              label={playingBack ? "Stop listen" : "Listen"}
              variant="secondary"
              disabled={disabled || busy}
              onPress={() => void listen()}
            />
            <Button label="Re-record" variant="secondary" disabled={disabled || busy} onPress={() => void start()} />
            <Button
              label={busy ? "Sending…" : submitLabel}
              loading={busy}
              disabled={disabled || busy || done}
              onPress={() => void send()}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 14,
    marginTop: 12,
    gap: 8,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontSize: 16, fontWeight: "800" },
  hint: { fontSize: 12, lineHeight: 18 },
  err: { fontSize: 13 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
});
