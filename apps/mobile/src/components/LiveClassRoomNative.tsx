import {
  AudioSession,
  LiveKitRoom,
  VideoTrack,
  isTrackReference,
  useLocalParticipant,
  useTracks,
  type TrackReferenceOrPlaceholder,
} from "@livekit/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { Track } from "livekit-client";
import {
  GraduationCap,
  Hand,
  Maximize2,
  Mic,
  MicOff,
  MoreHorizontal,
  PhoneOff,
  SwitchCamera,
  User,
  Video,
  VideoOff,
  LayoutGrid,
  Columns2,
  Sparkles,
  Volume2,
  PenLine,
  LogOut,
  FlipHorizontal2,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "../theme/colors";
import { Drawer } from "./Drawer";

/** Brand teal used on web classroom + app icon */
const TEAL = "#11818F";
const TEAL_DEEP = "#0d6f7a";
const MINT_BG = "#E8F4F6";
const SAFFRON = "#E5B445";

export type LiveSessionCreds = {
  token: string;
  url: string;
  classroom_url?: string | null;
  title?: string;
};

type Props = {
  open: boolean;
  session: LiveSessionCreds | null;
  onClose: () => void;
};

function trackKey(t: TrackReferenceOrPlaceholder) {
  if (isTrackReference(t)) return `${t.participant.identity}-${t.publication.trackSid}`;
  return `ph-${t.participant.identity}-${t.source}`;
}

function isTeacherMeta(metadata?: string) {
  try {
    return (JSON.parse(metadata || "{}") as { role?: string }).role === "admin";
  } catch {
    return false;
  }
}

function RoomBody({
  title,
  classroomUrl,
  onLeave,
}: {
  title?: string;
  classroomUrl?: string | null;
  onLeave: () => void;
}) {
  const insets = useSafeAreaInsets();
  const tracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], {
    onlySubscribed: false,
  });
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<"auto" | "split" | "grid">("auto");
  const [speakerOn, setSpeakerOn] = useState(true);

  useEffect(() => {
    void activateKeepAwakeAsync("live-class");
    return () => {
      deactivateKeepAwake("live-class");
    };
  }, []);

  const focused = useMemo(
    () => (focusedKey ? tracks.find((t) => trackKey(t) === focusedKey) : null),
    [focusedKey, tracks],
  );

  const { width, height } = Dimensions.get("window");
  const dockH = 148;
  const usableH = height - insets.top - insets.bottom - 56 - dockH;
  const count = Math.max(tracks.length, 1);
  const useSplit =
    layoutMode === "split" || (layoutMode === "auto" && count === 2 && !focused);
  const cols = focused ? 1 : useSplit ? 1 : count <= 1 ? 1 : 2;
  const rows = focused ? 1 : useSplit ? 2 : Math.max(1, Math.ceil(count / cols));
  const cellW = width - 24;
  const cellH = useSplit || focused ? usableH / Math.max(rows, 1) - 6 : (usableH - 12) / rows;
  const gridCellW = focused || useSplit ? cellW : (width - 28) / cols;

  const toggleMic = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };
  const toggleCam = async () => {
    await localParticipant.setCameraEnabled(!isCameraEnabled);
  };

  const renderTile = (item: TrackReferenceOrPlaceholder, full = false) => {
    const key = trackKey(item);
    const name = item.participant.name || item.participant.identity;
    const teacher = isTeacherMeta(item.participant.metadata);
    return (
      <Pressable
        key={key}
        style={[
          styles.tile,
          full
            ? styles.tileFull
            : {
                width: useSplit || focused ? cellW : gridCellW,
                height: full ? usableH : cellH,
                marginHorizontal: useSplit || focused ? 12 : 2,
                marginVertical: 3,
              },
        ]}
        onPress={() => setFocusedKey((cur) => (cur === key ? null : key))}
      >
        {isTrackReference(item) ? (
          <VideoTrack trackRef={item} style={StyleSheet.absoluteFill} objectFit="cover" />
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderText}>{name.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <View style={styles.nameTag}>
          {teacher ? <GraduationCap size={12} color="#fff" /> : <User size={12} color="#fff" />}
          <Text style={styles.nameText} numberOfLines={1}>
            {teacher ? "Teacher · " : "Student · "}
            {name}
          </Text>
        </View>
      </Pressable>
    );
  };

  const DockBtn = ({
    active,
    outline,
    label,
    onPress,
    children,
  }: {
    active?: boolean;
    outline?: boolean;
    label: string;
    onPress: () => void;
    children: React.ReactNode;
  }) => (
    <Pressable style={styles.dockItem} onPress={onPress}>
      <View style={[styles.dockCircle, active && styles.dockCircleOn, outline && styles.dockCircleOutline]}>
        {children}
      </View>
      <Text style={styles.dockLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View style={[styles.room, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.livePillText}>Live</Text>
        </View>
        <Text style={styles.liveTitle} numberOfLines={1}>
          {title || "Live class"}
        </Text>
        <Pressable style={styles.closeBtn} onPress={onLeave} accessibilityLabel="Close">
          <X size={18} color={TEAL_DEEP} />
        </Pressable>
      </View>

      <View style={[styles.stage, { height: usableH }]}>
        {focused ? (
          renderTile(focused, true)
        ) : tracks.length === 0 ? (
          <View style={styles.emptyStage}>
            <Sparkles size={28} color={SAFFRON} />
            <Text style={styles.emptyText}>Waiting for video…</Text>
          </View>
        ) : (
          <View style={[styles.grid, useSplit && styles.gridSplit]}>
            {tracks.map((t) => renderTile(t))}
          </View>
        )}
      </View>

      <View style={[styles.dockWrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.dockRow}>
          <DockBtn
            active={isMicrophoneEnabled}
            outline={!isMicrophoneEnabled}
            label="Mic"
            onPress={() => void toggleMic()}
          >
            {isMicrophoneEnabled ? (
              <Mic size={20} color="#fff" />
            ) : (
              <MicOff size={20} color={TEAL} />
            )}
          </DockBtn>
          <DockBtn
            active={isCameraEnabled}
            outline={!isCameraEnabled}
            label="Camera"
            onPress={() => void toggleCam()}
          >
            {isCameraEnabled ? (
              <Video size={20} color="#fff" />
            ) : (
              <VideoOff size={20} color={TEAL} />
            )}
          </DockBtn>
          <DockBtn
            outline
            label="Switch"
            onPress={() => {
              /* flip handled via drawer on some devices */
              setDrawerOpen(true);
            }}
          >
            <SwitchCamera size={20} color={TEAL} />
          </DockBtn>
          <DockBtn outline label="Hand" onPress={() => setDrawerOpen(true)}>
            <Hand size={20} color={TEAL} />
          </DockBtn>
          <DockBtn
            outline
            label="Full"
            onPress={() =>
              setFocusedKey((k) => (k ? null : tracks[0] ? trackKey(tracks[0]) : null))
            }
          >
            <Maximize2 size={20} color={TEAL} />
          </DockBtn>
          <DockBtn outline label="More" onPress={() => setDrawerOpen(true)}>
            <MoreHorizontal size={20} color={TEAL} />
          </DockBtn>
        </View>
        <Pressable style={styles.endBtn} onPress={onLeave}>
          <PhoneOff size={22} color="#fff" />
        </Pressable>
        <Text style={styles.endLabel}>End call</Text>
      </View>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Class options"
        subtitle="Layout, devices, and whiteboard"
      >
        <Text style={styles.optLabel}>Layout</Text>
        <View style={styles.seg}>
          {(
            [
              ["auto", "Auto", Sparkles],
              ["split", "Split", Columns2],
              ["grid", "Grid", LayoutGrid],
            ] as const
          ).map(([id, label, Icon]) => (
            <Pressable
              key={id}
              style={[styles.segBtn, layoutMode === id && styles.segBtnOn]}
              onPress={() => {
                setLayoutMode(id);
                setFocusedKey(null);
              }}
            >
              <Icon size={14} color={layoutMode === id ? "#fff" : TEAL} />
              <Text style={[styles.segText, layoutMode === id && styles.segTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          style={styles.optRow}
          onPress={() => {
            if (tracks[0]) setFocusedKey(trackKey(tracks[0]));
            setDrawerOpen(false);
          }}
        >
          <Maximize2 size={18} color={TEAL} />
          <Text style={styles.optRowText}>Fullscreen</Text>
        </Pressable>
        <Pressable
          style={styles.optRow}
          onPress={() => {
            setFocusedKey(null);
            setDrawerOpen(false);
          }}
        >
          <FlipHorizontal2 size={18} color={TEAL} />
          <Text style={styles.optRowText}>Flip camera / exit fullscreen</Text>
        </Pressable>
        <Pressable style={styles.optRow} onPress={() => setSpeakerOn((v) => !v)}>
          <Volume2 size={18} color={TEAL} />
          <Text style={styles.optRowText}>Speaker</Text>
          <View style={[styles.toggle, speakerOn && styles.toggleOn]}>
            <View style={[styles.toggleKnob, speakerOn && styles.toggleKnobOn]} />
          </View>
        </Pressable>
        {classroomUrl ? (
          <Pressable
            style={[styles.optRow, styles.optPrimary]}
            onPress={() => {
              void Linking.openURL(classroomUrl);
              setDrawerOpen(false);
            }}
          >
            <PenLine size={18} color="#fff" />
            <Text style={[styles.optRowText, { color: "#fff" }]}>Open whiteboard</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.optRow, styles.optDanger]}
          onPress={() => {
            setDrawerOpen(false);
            onLeave();
          }}
        >
          <LogOut size={18} color={colors.rose} />
          <Text style={[styles.optRowText, { color: colors.rose }]}>Leave class</Text>
        </Pressable>
      </Drawer>
    </View>
  );
}

export function LiveClassRoomNative({ open, session, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    let stopped = false;
    void (async () => {
      try {
        await AudioSession.startAudioSession();
      } catch {
        /* ignore */
      }
    })();
    return () => {
      if (stopped) return;
      stopped = true;
      void AudioSession.stopAudioSession();
    };
  }, [open]);

  if (!open || !session) return null;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <LiveKitRoom
        serverUrl={session.url}
        token={session.token}
        connect
        audio
        video
        onDisconnected={onClose}
        options={{ adaptiveStream: { pixelDensity: "screen" } }}
      >
        <RoomBody title={session.title} classroomUrl={session.classroom_url} onLeave={onClose} />
      </LiveKitRoom>
    </Modal>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: MINT_BG },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: TEAL,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: SAFFRON },
  livePillText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  liveTitle: {
    flex: 1,
    color: TEAL_DEEP,
    fontWeight: "700",
    fontSize: 17,
    fontFamily: "BricolageGrotesque_700Bold",
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  stage: { minHeight: 0 },
  grid: { flex: 1, flexDirection: "row", flexWrap: "wrap", justifyContent: "center", paddingHorizontal: 4 },
  gridSplit: { flexDirection: "column", alignItems: "center" },
  tile: {
    overflow: "hidden",
    backgroundColor: TEAL_DEEP,
    borderRadius: 18,
  },
  tileFull: {
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 18,
    overflow: "hidden",
    flex: 1,
  },
  placeholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: TEAL,
    minHeight: 120,
  },
  placeholderText: { color: "#fff", fontSize: 28, fontWeight: "700" },
  nameTag: {
    position: "absolute",
    left: 10,
    bottom: 10,
    backgroundColor: TEAL,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: "85%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: { color: "#fff", fontSize: 12, fontWeight: "600", flexShrink: 1 },
  emptyStage: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  emptyText: { color: TEAL_DEEP, fontWeight: "600" },
  dockWrap: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 14,
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
  },
  dockRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
    paddingHorizontal: 4,
  },
  dockItem: { alignItems: "center", width: 56, gap: 4 },
  dockCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: TEAL,
    alignItems: "center",
    justifyContent: "center",
  },
  dockCircleOn: { backgroundColor: TEAL },
  dockCircleOutline: {
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: TEAL,
  },
  dockLabel: { fontSize: 10, color: TEAL_DEEP, fontWeight: "600" },
  endBtn: {
    marginTop: 12,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.rose,
    alignItems: "center",
    justifyContent: "center",
  },
  endLabel: { marginTop: 4, fontSize: 11, fontWeight: "700", color: colors.rose },
  optLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.muted,
    textTransform: "uppercase",
    marginBottom: 8,
  },
  seg: { flexDirection: "row", gap: 8, marginBottom: 16 },
  segBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#fff",
    paddingVertical: 10,
  },
  segBtnOn: { backgroundColor: TEAL, borderColor: TEAL },
  segText: { fontSize: 12, fontWeight: "700", color: TEAL },
  segTextOn: { color: "#fff" },
  optRow: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  optRowText: { color: colors.ink, fontWeight: "600", fontSize: 14, flex: 1 },
  optPrimary: { backgroundColor: TEAL, borderColor: TEAL },
  optDanger: { marginTop: 4 },
  toggle: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.line,
    padding: 2,
    justifyContent: "center",
  },
  toggleOn: { backgroundColor: TEAL },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#fff",
  },
  toggleKnobOn: { alignSelf: "flex-end" },
});
