import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  ScrollView,
  Switch,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  useConnectionState,
  useLocalParticipant,
  useRemoteParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/react-native";
import { LocalVideoTrack, Track } from "livekit-client";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import {
  Bell,
  Hand,
  LogOut,
  Mic,
  MicOff,
  MoreHorizontal,
  PenLine,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  Maximize2,
  type LucideIcon,
} from "lucide-react-native";
import type { RoomCredentials } from "../../api/classroom";
import { getApiBaseUrl } from "../../api/config";
import { LiveClassDrawing } from "../LiveClassDrawing";
import { useClassroomEvents } from "./useClassroomEvents";
import { mayDraw, teacher } from "./classroomProtocol";
import { setDrawingAccess } from "./drawingAccess";

type Props = {
  session: RoomCredentials;
  onLeave: () => void;
  onFailure: (message: string) => void;
};
const teal = "#11818F";
function Control({
  text,
  icon: Icon,
  action,
  active,
  disabled,
}: {
  text: string;
  icon?: LucideIcon;
  action: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={action}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={[s.control, active && s.active, disabled && { opacity: 0.45 }]}
    >
      {Icon ? <Icon size={18} color={active ? "white" : teal} /> : null}
      <Text
        style={{
          color: active ? "white" : teal,
          fontSize: 12,
          fontWeight: "700",
        }}
      >
        {text}
      </Text>
    </Pressable>
  );
}
// AudioSession is process-global. Serialize start/stop across retries, fast
// navigation and React strict-mode cleanup before a subsequent room starts.
let audioQueue: Promise<void> = Promise.resolve();
function audioWork(job: () => Promise<void>) {
  const task = audioQueue.then(job);
  audioQueue = task.catch(() => {});
  return task;
}
export function ClassroomMediaRoom(props: Props) {
  const { session, onFailure, onLeave } = props;
  const [ready, setReady] = useState(false);
  const [deviceFailure, setDeviceFailure] = useState(false);
  const reportDeviceFailure = useCallback(() => setDeviceFailure(true), []);
  useEffect(() => {
    let active = true;
    void audioWork(() => AudioSession.startAudioSession()).then(
      () => {
        if (active) setReady(true);
      },
      () => {
        if (active) onFailure("Could not start device audio for this class.");
      },
    );
    return () => {
      active = false;
      void audioWork(() => AudioSession.stopAudioSession()).catch(() => {});
    };
  }, [onFailure]);
  const disconnected = useCallback(
    () => onFailure("The classroom connection closed."),
    [onFailure],
  );
  const failed = useCallback(
    () =>
      onFailure(
        "Could not connect to this native classroom. Check your connection or continue in the browser.",
      ),
    [onFailure],
  );
  if (!ready)
    return (
      <View style={s.center}>
        <Text>Starting classroom audio…</Text>
        <Control text="Leave" action={onLeave} />
      </View>
    );
  return (
    <LiveKitRoom
      serverUrl={session.url}
      token={session.token}
      connect
      audio={false}
      video={false}
      options={{ adaptiveStream: { pixelDensity: "screen" } }}
      onDisconnected={disconnected}
      onError={failed}
      onMediaDeviceFailure={reportDeviceFailure}
    >
      <Body
        {...props}
        deviceFailure={deviceFailure}
        dismissDeviceFailure={() => setDeviceFailure(false)}
      />
    </LiveKitRoom>
  );
}

function Body({
  session,
  onLeave,
  onFailure,
  deviceFailure,
  dismissDeviceFailure,
}: Props & { deviceFailure: boolean; dismissDeviceFailure: () => void }) {
  const room = useRoomContext(),
    connection = useConnectionState();
  const {
    localParticipant: local,
    isMicrophoneEnabled,
    isCameraEnabled,
  } = useLocalParticipant();
  const ev = useClassroomEvents(room);
  const peers = useRemoteParticipants();
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [sheet, setSheet] = useState<"options" | "notes" | "board" | null>(
    null,
  );
  const [error, setError] = useState(""),
    [permissionDenied, setPermissionDenied] = useState(false);
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [outputs, setOutputs] = useState<string[]>([]),
    [routeError, setRouteError] = useState(false);
  const [layout, setLayout] = useState<"auto" | "grid" | "split">("auto");
  const [focus, setFocus] = useState<string | null>(null);
  const connected = connection === "connected";
  useEffect(() => {
    if (!connected || !local.identity.startsWith("mda1-")) return;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 5000);
    // Not required to enter/remain in the room. The SFU observer can independently recover it.
    void fetch(`${getApiBaseUrl()}/modules/classroom/livekit/confirm-connection`, {
      method: "POST", headers: { Authorization: `Bearer ${session.token}` }, signal: abort.signal,
    }).catch(() => {}).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); abort.abort(); };
  }, [connected, local.identity, session.token]);
  useEffect(() => {
    let mounted = true;
    void activateKeepAwakeAsync("live-class")
      .then(() => {
        if (!mounted) void deactivateKeepAwake("live-class").catch(() => {});
      })
      .catch(() => {});
    return () => {
      mounted = false;
      void deactivateKeepAwake("live-class").catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (sheet !== "options") return;
    let active = true;
    void AudioSession.getAudioOutputs().then(
      (list) => {
        if (active) {
          setOutputs(list);
          setRouteError(false);
        }
      },
      () => {
        if (active) {
          setOutputs([]);
          setRouteError(true);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [sheet]);
  const act = async (label: string, fn: () => Promise<unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setPermissionDenied(false);
    try {
      await fn();
    } catch (e) {
      // Some RN WebRTC errors aren't Error subclasses.
      const issue = String((e as { message?: string })?.message || "");
      const denied = /denied|permission|notallowed|securityerror/i.test(issue);
      setPermissionDenied(denied);
      setError(
        denied
          ? `${label}: permission denied. Check device settings and the teacher's permissions.`
          : `${label} failed. Check your device or try again.`,
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const changeCamera = async () => {
    const track = local.getTrackPublication(Track.Source.Camera)?.track;
    if (!(track instanceof LocalVideoTrack))
      throw new Error("No active camera");
    const facing = track.mediaStreamTrack.getSettings().facingMode;
    await track.restartTrack({
      facingMode: facing === "environment" ? "user" : "environment",
    });
  };
  const keyOf = (t: (typeof tracks)[number]) =>
    `${t.participant.identity}/${t.source}`;
  const pinned = tracks.find((t) => keyOf(t) === focus);
  const visible = pinned ? [pinned] : tracks;
  const columns =
    !pinned &&
    tracks.length > 1 &&
    (layout === "grid" || (layout === "auto" && tracks.length > 2))
      ? 2
      : 1;
  const [stageHeight, setStageHeight] = useState(280);
  const tileWidth = (width - 24 - (columns - 1) * 8) / columns;
  const tileHeight = Math.max(
    105,
    (stageHeight - 8 * Math.max(0, Math.ceil(visible.length / columns) - 1)) /
      Math.max(1, Math.ceil(visible.length / columns)),
  );
  const pip =
    tracks.find(
      (t) =>
        t.source === Track.Source.Camera &&
        isTrackReference(t) &&
        teacher(t.participant.metadata) &&
        !t.publication.isMuted,
    ) ?? tracks.find((t) => isTrackReference(t) && !t.publication.isMuted);
  if (sheet === "board")
    return (
      <View
        style={{
          flex: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}
      >
        <LiveClassDrawing
          key={`${ev.pageKey}:${ev.draw}`}
          events={ev}
          me={local.identity}
          onClose={() => setSheet(null)}
          pip={
            pip && isTrackReference(pip) ? (
              <VideoTrack trackRef={pip} style={StyleSheet.absoluteFill} />
            ) : undefined
          }
        />
      </View>
    );
  const err = error ? (
    <View style={s.message}>
      <Text accessibilityRole="alert">{error}</Text>
      {permissionDenied && (
        <Control
          text="Device settings"
          action={() => void act("Open settings", Linking.openSettings)}
        />
      )}
    </View>
  ) : null;
  const hostMic =
    local.attributes.microphones !== "false" || isMicrophoneEnabled;
  const hostCam = local.attributes.cameras !== "false" || isCameraEnabled;
  return (
    <View
      style={[
        s.root,
        { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>
            {session.title || "Live class"}
          </Text>
          <Text style={s.status}>{connected ? "Live" : connection}</Text>
        </View>
        <Control
          text={ev.unread ? "New notices" : "Notifications"}
          icon={Bell}
          action={() => {
            ev.markRead();
            setSheet("notes");
          }}
        />
        <Control text="Leave" icon={LogOut} action={onLeave} />
      </View>
      {err}
      {deviceFailure && !error && (
        <View style={s.message}>
          <Text accessibilityRole="alert">
            A camera or microphone is unavailable. You can stay in class and
            retry the device.
          </Text>
          <Control text="Dismiss" action={dismissDeviceFailure} />
        </View>
      )}
      {sheet ? (
        <ScrollView contentContainerStyle={s.sheet}>
          <View style={s.head}>
            <Text style={[s.title, { flex: 1 }]}>
              {sheet === "notes" ? "Class notifications" : "Class options"}
            </Text>
            <Control text="Close" action={() => setSheet(null)} />
          </View>
          {sheet === "notes" ? (
            ev.notices.length ? (
              ev.notices.map((msg, i) => (
                <Text style={s.message} key={`${i}:${msg}`}>
                  {msg}
                </Text>
              ))
            ) : (
              <Text>No room events yet.</Text>
            )
          ) : (
            <>
              <Text style={s.label}>Video layout</Text>
              <View style={s.row}>
                {(["auto", "split", "grid"] as const).map((v) => (
                  <Control
                    key={v}
                    text={v}
                    active={layout === v}
                    action={() => {
                      setLayout(v);
                      setFocus(null);
                      setSheet(null);
                    }}
                  />
                ))}
              </View>
              <Text style={s.label}>Audio output</Text>
              <View style={s.row}>
                {outputs.map((id) => (
                  <Control
                    key={id}
                    text={id === "force_speaker" ? "Speaker" : id}
                    icon={Volume2}
                    disabled={busy}
                    action={() =>
                      void act("Select audio output", async () => {
                        await AudioSession.selectAudioOutput(id);
                        setSheet(null);
                      })
                    }
                  />
                ))}
                {!outputs.length && (
                  <Text>
                    {routeError
                      ? "Audio routing unavailable."
                      : "Using system audio route."}
                  </Text>
                )}
              </View>
              <Control
                text="Open whiteboard"
                icon={PenLine}
                action={() => setSheet("board")}
              />
              {ev.admin && peers.some((p) => !teacher(p.metadata)) && (
                <>
                  <Text style={s.label}>Students allowed to draw</Text>
                  {peers
                    .filter((p) => !teacher(p.metadata))
                    .map((p) => (
                      <View key={p.identity} style={s.head}>
                        <Text style={{ flex: 1 }}>{p.name || p.identity}</Text>
                        <Switch
                          accessibilityLabel={`Allow ${p.name || p.identity} to draw`}
                          disabled={!connected || busy}
                          value={mayDraw(
                            p.metadata,
                            p.attributes.drawing,
                            room.metadata,
                          )}
                          onValueChange={(allowed) =>
                            void act("Drawing permission", () =>
                              setDrawingAccess(
                                session,
                                room.name,
                                p.identity,
                                allowed,
                              ),
                            )
                          }
                        />
                      </View>
                    ))}
                </>
              )}
              {session.classroom_url && (
                <Control
                  text="Continue in browser"
                  action={() =>
                    onFailure("Continue this class in your browser.")
                  }
                />
              )}
            </>
          )}
        </ScrollView>
      ) : (
        <>
          <View
            style={s.stage}
            onLayout={(e) => setStageHeight(e.nativeEvent.layout.height)}
          >
            <ScrollView contentContainerStyle={s.tiles}>
              {!visible.length && (
                <Text style={s.message}>Waiting for participants…</Text>
              )}
              {visible.map((t) => {
                const name =
                  t.participant.name || t.participant.identity || "Participant";
                return (
                  <Pressable
                    key={keyOf(t)}
                    accessibilityLabel={`Focus ${name}`}
                    disabled={tracks.length < 2}
                    onPress={() => setFocus(pinned ? null : keyOf(t))}
                    style={[
                      s.tile,
                      {
                        width: tileWidth,
                        height: tileHeight,
                        borderColor: teacher(t.participant.metadata)
                          ? "#2F9B6A"
                          : "#E67E22",
                      },
                    ]}
                  >
                    {isTrackReference(t) &&
                    t.publication.track &&
                    !t.publication.isMuted ? (
                      <VideoTrack
                        trackRef={t}
                        style={StyleSheet.absoluteFill}
                        objectFit={
                          t.source === Track.Source.ScreenShare
                            ? "contain"
                            : "cover"
                        }
                      />
                    ) : (
                      <Text style={s.initial}>
                        {name.slice(0, 1).toUpperCase()}
                      </Text>
                    )}
                    <Text style={s.name}>
                      {name}
                      {ev.hands.includes(t.participant.identity)
                        ? " · Hand raised"
                        : ""}
                      {t.source === Track.Source.ScreenShare ? " · Screen" : ""}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
          <View style={s.dock}>
            <Control
              text="Mic"
              icon={isMicrophoneEnabled ? Mic : MicOff}
              active={isMicrophoneEnabled}
              disabled={busy || !connected || !hostMic}
              action={() =>
                void act("Microphone", () =>
                  local.setMicrophoneEnabled(!isMicrophoneEnabled),
                )
              }
            />
            <Control
              text="Camera"
              icon={isCameraEnabled ? Video : VideoOff}
              active={isCameraEnabled}
              disabled={busy || !connected || !hostCam}
              action={() =>
                void act("Camera", () =>
                  local.setCameraEnabled(!isCameraEnabled),
                )
              }
            />
            <Control
              text="Switch camera"
              icon={SwitchCamera}
              disabled={busy || !isCameraEnabled}
              action={() => void act("Switch camera", changeCamera)}
            />
            {!ev.admin && (
              <Control
                text={ev.raised ? "Lower hand" : "Raise hand"}
                icon={Hand}
                active={ev.raised}
                disabled={busy || !connected}
                action={() => void act("Hand", ev.toggleHand)}
              />
            )}
            <Control
              text="Focus"
              icon={Maximize2}
              disabled={tracks.length < 2}
              action={() => setFocus(pinned ? null : keyOf(tracks[0]))}
            />
            <Control
              text="Whiteboard"
              icon={PenLine}
              disabled={!connected}
              action={() => setSheet("board")}
            />
            <Control
              text="More"
              icon={MoreHorizontal}
              action={() => setSheet("options")}
            />
          </View>
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#E8F4F6" },
  head: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12 },
  center: { flex: 1, gap: 12, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "700", color: "#0d6f7a" },
  status: { color: teal, fontWeight: "700" },
  stage: { flex: 1, paddingHorizontal: 12 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: {
    backgroundColor: "#0d6f7a",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontSize: 32, color: "white" },
  name: {
    position: "absolute",
    bottom: 8,
    left: 8,
    backgroundColor: "#0d6571",
    color: "white",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dock: {
    backgroundColor: "white",
    padding: 10,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    justifyContent: "center",
  },
  control: {
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#b1d6d8",
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 3,
  },
  active: { backgroundColor: teal },
  message: {
    backgroundColor: "#fff",
    borderRadius: 10,
    margin: 4,
    padding: 10,
    gap: 4,
  },
  label: { color: "#0d6571", fontWeight: "700" },
  sheet: { gap: 12, padding: 12 },
});
