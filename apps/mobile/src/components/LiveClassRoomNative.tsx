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
  Bell,
  Hand,
  Image as ImageIcon,
  Maximize2,
  Mic,
  MicOff,
  MoreHorizontal,
  SwitchCamera,
  Video,
  VideoOff,
  LayoutGrid,
  Columns2,
  Sparkles,
  Volume2,
  PenLine,
  LogOut,
} from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as ImagePicker from "expo-image-picker";

import { colors } from "../theme/colors";
import { Drawer } from "./Drawer";
import { LiveClassBackgroundSheet, type BgId } from "./LiveClassBackgroundSheet";
import { LiveClassDrawing } from "./LiveClassDrawing";

/** Brand teal used on web classroom + app icon */
const TEAL = "#11818F";
const TEAL_DEEP = "#0d6f7a";
const MINT_BG = "#E8F4F6";
const SAFFRON = "#E5B445";
/** Light role highlights (match approved mock) */
const TEACHER_GREEN = "#2F9B6A";
const TEACHER_GREEN_SOFT = "rgba(47,155,106,0.22)";
const STUDENT_ORANGE = "#E67E22";
const STUDENT_ORANGE_SOFT = "rgba(230,126,34,0.22)";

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

function isTeacherParticipant(identity?: string, metadata?: string) {
  if ((identity || "").toLowerCase().startsWith("teacher-")) return true;
  try {
    const role = (JSON.parse(metadata || "{}") as { role?: string }).role;
    return role === "admin" || role === "teacher";
  } catch {
    return false;
  }
}

function RoomBody({
  title,
  onLeave,
}: {
  title?: string;
  onLeave: () => void;
}) {
  const insets = useSafeAreaInsets();
  const tracks = useTracks([Track.Source.Camera, Track.Source.ScreenShare], {
    onlySubscribed: false,
  });
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bgOpen, setBgOpen] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  const [bgId, setBgId] = useState<BgId>("none");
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
  const dockH = 118;
  const usableH = height - insets.top - insets.bottom - 56 - dockH;
  const count = tracks.length;
  const gap = 8;
  const pad = 12;

  /**
   * Auto: 1 = full, 2 = vertical split, 3+ = 2-col grid
   * Split: always stacked vertically (equal height)
   * Grid: always 2-column wrap
   */
  const effectiveLayout: "single" | "split" | "grid" = (() => {
    if (focused || count <= 1) return "single";
    if (layoutMode === "split") return "split";
    if (layoutMode === "grid") return "grid";
    // auto
    return count === 2 ? "split" : "grid";
  })();

  const cols = effectiveLayout === "grid" ? 2 : 1;
  const rows =
    effectiveLayout === "single"
      ? 1
      : effectiveLayout === "split"
        ? Math.max(count, 1)
        : Math.max(1, Math.ceil(count / cols));
  const stageInnerW = width - pad * 2;
  const cellW =
    effectiveLayout === "grid" ? (stageInnerW - gap) / 2 : stageInnerW;
  const cellH =
    effectiveLayout === "single"
      ? usableH
      : (usableH - gap * Math.max(rows - 1, 0)) / rows;

  const toggleMic = async () => {
    await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
  };
  const toggleCam = async () => {
    await localParticipant.setCameraEnabled(!isCameraEnabled);
  };

  /** Flip front/back using react-native-webrtc track API. */
  const flipCamera = async () => {
    try {
      const pub = localParticipant.getTrackPublication(Track.Source.Camera);
      const media = pub?.track?.mediaStreamTrack as
        | { _switchCamera?: () => void; getSettings?: () => { facingMode?: string } }
        | undefined;
      if (media?._switchCamera) {
        media._switchCamera();
        return;
      }
      const cur = media?.getSettings?.()?.facingMode === "environment" ? "environment" : "user";
      const next = cur === "user" ? "environment" : "user";
      await pub?.track?.restartTrack?.({ facingMode: next });
    } catch {
      /* some devices have only one camera */
    }
  };

  const pickCustomBg = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!res.canceled) setBgId("custom");
  };

  const renderTile = (item: TrackReferenceOrPlaceholder, styleExtra?: object) => {
    const key = trackKey(item);
    const name = item.participant.name || item.participant.identity;
    const teacher = isTeacherParticipant(item.participant.identity, item.participant.metadata);
    const tagBg = teacher ? TEACHER_GREEN : STUDENT_ORANGE;
    const rim = teacher ? TEACHER_GREEN_SOFT : STUDENT_ORANGE_SOFT;
    return (
      <Pressable
        key={key}
        style={[styles.tile, { borderColor: rim, shadowColor: tagBg }, styleExtra]}
        onPress={() => setFocusedKey((cur) => (cur === key ? null : key))}
      >
        {isTrackReference(item) ? (
          <VideoTrack trackRef={item} style={StyleSheet.absoluteFill} objectFit="cover" />
        ) : (
          <View style={[styles.placeholder, { backgroundColor: tagBg }]}>
            <Text style={styles.placeholderText}>{name.slice(0, 1).toUpperCase()}</Text>
          </View>
        )}
        <View style={[styles.nameTag, { backgroundColor: tagBg }]}>
          <Text style={styles.nameText} numberOfLines={1}>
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
        <Pressable style={styles.bellBtn} onPress={() => setDrawerOpen(true)} accessibilityLabel="Notifications">
          <Bell size={18} color={TEAL_DEEP} />
        </Pressable>
      </View>

      <View style={[styles.stage, { height: usableH, paddingHorizontal: pad }]}>
        {tracks.length === 0 ? (
          <View style={styles.emptyStage}>
            <Sparkles size={28} color={SAFFRON} />
            <Text style={styles.emptyText}>Waiting for video…</Text>
          </View>
        ) : focused || effectiveLayout === "single" ? (
          renderTile(focused || tracks[0], {
            width: stageInnerW,
            height: usableH,
          })
        ) : effectiveLayout === "split" ? (
          <View style={[styles.splitCol, { height: usableH }]}>
            {tracks.map((t, i) =>
              renderTile(t, {
                width: cellW,
                flex: 1,
                minHeight: 100,
                marginBottom: i === tracks.length - 1 ? 0 : gap,
              }),
            )}
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {tracks.map((t, i) =>
              renderTile(t, {
                width: cellW,
                height: Math.max(cellH, 120),
                marginBottom: gap,
                marginRight: i % 2 === 0 ? gap : 0,
              }),
            )}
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
          <DockBtn outline label="Switch" onPress={() => void flipCamera()}>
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
      </View>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Class options">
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
                setFocusedKey(null);
                setLayoutMode(id);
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
            setDrawerOpen(false);
            setBgOpen(true);
          }}
        >
          <ImageIcon size={18} color={TEAL} />
          <Text style={styles.optRowText}>Change background</Text>
          <Text style={styles.optHint}>{bgId === "none" ? "" : bgId}</Text>
        </Pressable>
        <Pressable
          style={styles.optRow}
          onPress={() => {
            setDrawerOpen(false);
            setDrawOpen(true);
          }}
        >
          <PenLine size={18} color={TEAL} />
          <Text style={styles.optRowText}>Drawing tools</Text>
        </Pressable>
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
        <Pressable style={styles.optRow} onPress={() => setSpeakerOn((v) => !v)}>
          <Volume2 size={18} color={TEAL} />
          <Text style={styles.optRowText}>Speaker</Text>
          <View style={[styles.toggle, speakerOn && styles.toggleOn]}>
            <View style={[styles.toggleKnob, speakerOn && styles.toggleKnobOn]} />
          </View>
        </Pressable>
        <Pressable
          style={styles.optRow}
          onPress={() => {
            setDrawerOpen(false);
            setDrawOpen(true);
          }}
        >
          <PenLine size={18} color={TEAL} />
          <Text style={styles.optRowText}>Open whiteboard</Text>
        </Pressable>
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

      <LiveClassBackgroundSheet
        open={bgOpen}
        value={bgId}
        onClose={() => setBgOpen(false)}
        onChange={setBgId}
        onUpload={() => void pickCustomBg()}
      />
      <LiveClassDrawing open={drawOpen} onClose={() => setDrawOpen(false)} />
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
        <RoomBody title={session.title} onLeave={onClose} />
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
  bellBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  stage: { minHeight: 0 },
  splitCol: { flex: 1, flexDirection: "column", alignItems: "center" },
  gridWrap: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "flex-start",
    justifyContent: "space-between",
  },
  tile: {
    overflow: "hidden",
    backgroundColor: TEAL_DEEP,
    borderRadius: 18,
    borderWidth: 3,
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
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: "85%",
    flexDirection: "row",
    alignItems: "center",
  },
  nameText: { color: "#fff", fontSize: 13, fontWeight: "700", flexShrink: 1 },
  emptyStage: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  emptyText: { color: TEAL_DEEP, fontWeight: "600" },
  dockWrap: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 14,
    paddingBottom: 4,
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
  optHint: { color: colors.muted, fontSize: 12, textTransform: "capitalize" },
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
