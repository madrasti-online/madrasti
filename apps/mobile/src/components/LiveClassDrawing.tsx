import {
  VideoTrack,
  isTrackReference,
  useLocalParticipant,
  useTracks,
} from "@livekit/react-native";
import { Track } from "livekit-client";
import {
  ArrowUpRight,
  Circle,
  Crosshair,
  Eraser,
  Highlighter,
  ImagePlus,
  Minus,
  Pencil,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Video,
  VideoOff,
  X,
} from "lucide-react-native";
import React, { useMemo, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const TEAL = "#11818F";

type Tool =
  | "pen"
  | "highlighter"
  | "eraser"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "text"
  | "laser"
  | "image";

type Stroke = {
  d: string;
  color: string;
  width: number;
  opacity: number;
};

const COLORS = ["#e11d48", "#111827", TEAL, "#16a34a", "#eab308"];
const WIDTHS = [2, 4, 7, 11];

const TOOLS: { id: Tool; label: string; Icon: typeof Pencil }[] = [
  { id: "pen", label: "Pen", Icon: Pencil },
  { id: "highlighter", label: "Highlighter", Icon: Highlighter },
  { id: "eraser", label: "Eraser", Icon: Eraser },
  { id: "line", label: "Line", Icon: Minus },
  { id: "arrow", label: "Arrow", Icon: ArrowUpRight },
  { id: "rect", label: "Rect", Icon: Square },
  { id: "ellipse", label: "Ellipse", Icon: Circle },
  { id: "text", label: "Text", Icon: Type },
  { id: "laser", label: "Laser", Icon: Crosshair },
  { id: "image", label: "Image", Icon: ImagePlus },
];

function isTeacher(identity?: string, metadata?: string) {
  if ((identity || "").toLowerCase().startsWith("teacher-")) return true;
  try {
    const role = (JSON.parse(metadata || "{}") as { role?: string }).role;
    return role === "admin" || role === "teacher";
  } catch {
    return false;
  }
}

/** In-app whiteboard with optional teacher/self camera PiP. */
export function LiveClassDrawing({ open, onClose }: { open: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(TEAL);
  const [width, setWidth] = useState(4);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [redo, setRedo] = useState<Stroke[]>([]);
  const [showPip, setShowPip] = useState(true);
  const current = useRef("");

  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false });
  const { localParticipant } = useLocalParticipant();

  const pipTrack = useMemo(() => {
    const teacher = tracks.find(
      (t) =>
        isTrackReference(t) &&
        isTeacher(t.participant.identity, t.participant.metadata) &&
        t.participant.identity !== localParticipant.identity,
    );
    if (teacher) return teacher;
    return tracks.find((t) => t.participant.identity === localParticipant.identity) || tracks[0] || null;
  }, [tracks, localParticipant.identity]);

  const strokeColor = tool === "eraser" ? "#F7FBFC" : color;
  const strokeWidth = tool === "highlighter" ? width * 2.2 : width;
  const opacity = tool === "highlighter" ? 0.35 : tool === "laser" ? 0.7 : 1;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          current.current = `M ${x} ${y}`;
          setRedo([]);
          setStrokes((prev) => [
            ...prev,
            { d: current.current, color: strokeColor, width: strokeWidth, opacity },
          ]);
        },
        onPanResponderMove: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          current.current += ` L ${x} ${y}`;
          const d = current.current;
          setStrokes((prev) => {
            if (!prev.length) return prev;
            const next = prev.slice();
            next[next.length - 1] = { ...next[next.length - 1], d };
            return next;
          });
        },
      }),
    [strokeColor, strokeWidth, opacity],
  );

  const undo = () => {
    setStrokes((prev) => {
      if (!prev.length) return prev;
      const next = prev.slice(0, -1);
      setRedo((r) => [...r, prev[prev.length - 1]]);
      return next;
    });
  };

  const doRedo = () => {
    setRedo((prev) => {
      if (!prev.length) return prev;
      const last = prev[prev.length - 1];
      setStrokes((s) => [...s, last]);
      return prev.slice(0, -1);
    });
  };

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.top}>
          <Pressable style={styles.iconBtn} onPress={onClose}>
            <X size={18} color="#fff" />
          </Pressable>
          <Text style={styles.title}>Whiteboard</Text>
          <Pressable
            style={[styles.iconBtn, showPip && styles.iconBtnOn]}
            onPress={() => setShowPip((v) => !v)}
            accessibilityLabel="Toggle camera box"
          >
            {showPip ? <Video size={18} color="#fff" /> : <VideoOff size={18} color="#fff" />}
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={undo}>
            <Undo2 size={18} color="#fff" />
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={doRedo}>
            <Redo2 size={18} color="#fff" />
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            onPress={() => {
              setStrokes([]);
              setRedo([]);
            }}
          >
            <Trash2 size={18} color="#fff" />
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tools}>
          {TOOLS.map(({ id, label, Icon }) => {
            const on = tool === id;
            return (
              <Pressable key={id} style={[styles.tool, on && styles.toolOn]} onPress={() => setTool(id)}>
                <Icon size={18} color={on ? "#fff" : TEAL} />
                <Text style={[styles.toolLabel, on && styles.toolLabelOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.palette}>
          {COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchOn]}
            />
          ))}
          <View style={styles.widths}>
            {WIDTHS.map((w) => (
              <Pressable key={w} onPress={() => setWidth(w)} style={styles.widthHit}>
                <View
                  style={[
                    styles.widthDot,
                    { width: w + 4, height: w + 4, borderRadius: (w + 4) / 2 },
                    width === w && { backgroundColor: TEAL },
                  ]}
                />
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.canvasWrap}>
          <View style={styles.canvas} {...pan.panHandlers}>
            <View style={styles.gridBg} pointerEvents="none" />
            <Svg style={StyleSheet.absoluteFill}>
              {strokes.map((s, i) => (
                <Path
                  key={i}
                  d={s.d}
                  stroke={s.color}
                  strokeWidth={s.width}
                  strokeOpacity={s.opacity}
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </Svg>
          </View>

          {showPip && pipTrack && isTrackReference(pipTrack) ? (
            <View style={[styles.pip, { top: 12 + insets.top > 40 ? 12 : 12 }]} pointerEvents="box-none">
              <VideoTrack trackRef={pipTrack} style={StyleSheet.absoluteFill} objectFit="cover" />
              <Text style={styles.pipLabel} numberOfLines={1}>
                {pipTrack.participant.name ||
                  (isTeacher(pipTrack.participant.identity, pipTrack.participant.metadata)
                    ? "Teacher"
                    : "You")}
              </Text>
              <Pressable style={styles.pipClose} onPress={() => setShowPip(false)}>
                <X size={12} color="#fff" />
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  top: {
    backgroundColor: TEAL,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  title: { flex: 1, color: "#fff", fontWeight: "700", fontSize: 17 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  iconBtnOn: { backgroundColor: "rgba(255,255,255,0.32)" },
  tools: { paddingHorizontal: 10, paddingVertical: 10, gap: 8 },
  tool: {
    width: 72,
    alignItems: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D7EBEE",
    backgroundColor: "#fff",
  },
  toolOn: { backgroundColor: TEAL, borderColor: TEAL },
  toolLabel: { fontSize: 10, fontWeight: "700", color: TEAL },
  toolLabelOn: { color: "#fff" },
  palette: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  swatch: { width: 22, height: 22, borderRadius: 11 },
  swatchOn: { borderWidth: 2, borderColor: "#111" },
  widths: { flexDirection: "row", alignItems: "center", marginLeft: 8, gap: 6 },
  widthHit: { padding: 4 },
  widthDot: { backgroundColor: "#9CA3AF" },
  canvasWrap: { flex: 1, margin: 12, borderRadius: 16, overflow: "hidden" },
  canvas: { flex: 1, backgroundColor: "#F7FBFC" },
  gridBg: {
    ...StyleSheet.absoluteFill,
    opacity: 0.35,
    backgroundColor: "#F7FBFC",
    borderWidth: 1,
    borderColor: "#E5EEF0",
  },
  pip: {
    position: "absolute",
    right: 12,
    top: 12,
    width: 112,
    height: 150,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: TEAL,
    borderWidth: 2,
    borderColor: "#fff",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  pipLabel: {
    position: "absolute",
    left: 6,
    bottom: 6,
    right: 28,
    color: "#fff",
    fontSize: 11,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowRadius: 4,
  },
  pipClose: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
});
