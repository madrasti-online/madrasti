import React, { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewProps,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Image as SvgImage,
  Path,
  Pattern,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { launchImageLibraryAsync } from "expo-image-picker";
import type { ClassroomEvents } from "./live/useClassroomEvents";
import type { Mark, MarkType } from "./live/classroomProtocol";

const W = 1600,
  H = 1000,
  TEAL = "#11818F";
type Tool = Exclude<MarkType, "image"> | "eraser" | "laser";
const tools: Tool[] = [
  "pen",
  "highlighter",
  "line",
  "arrow",
  "rect",
  "ellipse",
  "text",
  "eraser",
  "laser",
];
const colors = [TEAL, "#111827", "#e11d48", "#16a34a", "#eab308"];
function MarkView({ m }: { m: Mark }) {
  const [x = 0, y = 0, ex = x, ey = y] = m.p || [];
  const shared = { fill: "none", stroke: m.c, strokeWidth: m.s };
  if (m.t === "image")
    return (
      <SvgImage
        href={{ uri: m.src }}
        x={m.x}
        y={m.y}
        width={m.w}
        height={m.h}
      />
    );
  if (m.t === "text")
    return (
      <>
        {m.text?.split("\n").map((line, i) => (
          <SvgText
            key={i}
            x={m.x}
            y={(m.y || 0) + 12 + m.s * 4 + i * (16 + m.s * 4.5)}
            fill={m.c}
            fontSize={12 + m.s * 4}
          >
            {line}
          </SvgText>
        ))}
      </>
    );
  if (m.t === "rect")
    return (
      <Rect
        x={Math.min(x, ex)}
        y={Math.min(y, ey)}
        width={Math.abs(x - ex)}
        height={Math.abs(y - ey)}
        {...shared}
      />
    );
  if (m.t === "ellipse")
    return (
      <Ellipse
        cx={(x + ex) / 2}
        cy={(y + ey) / 2}
        rx={Math.abs(x - ex) / 2}
        ry={Math.abs(y - ey) / 2}
        {...shared}
      />
    );
  const path = `M${(m.p || []).join(" ")}`;
  if (m.t === "arrow") {
    const a = Math.atan2(ey - y, ex - x),
      len = 14 + m.s * 2;
    return (
      <>
        <Path d={path} {...shared} />
        <Path
          d={`M${ex} ${ey} L${ex - len * Math.cos(a - 0.45)} ${ey - len * Math.sin(a - 0.45)} L${ex - len * Math.cos(a + 0.45)} ${ey - len * Math.sin(a + 0.45)} Z`}
          fill={m.c}
        />
      </>
    );
  }
  return (
    <Path
      d={path}
      {...shared}
      strokeOpacity={m.t === "highlighter" ? 0.35 : 1}
      strokeWidth={m.s * (m.t === "highlighter" ? 3 : 1)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}
function Action({
  label,
  press,
  active = false,
  disabled = false,
}: {
  label: string;
  press: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={[s.action, active && s.selected, disabled && { opacity: 0.4 }]}
    >
      <Text style={{ color: active ? "white" : TEAL, fontWeight: "600" }}>
        {label}
      </Text>
    </Pressable>
  );
}
function hit(m: Mark, x: number, y: number) {
  if (m.t === "image" || m.t === "text")
    return (
      x >= (m.x || 0) &&
      x <= (m.x || 0) + (m.w || (m.text?.length || 1) * (8 + m.s * 2)) &&
      y >= (m.y || 0) &&
      y <= (m.y || 0) + (m.h || 18 + m.s * 4)
    );
  const p = m.p || [];
  if (m.t === "rect" || m.t === "ellipse")
    return (
      x >= Math.min(p[0], p[2]) - 12 &&
      x <= Math.max(p[0], p[2]) + 12 &&
      y >= Math.min(p[1], p[3]) - 12 &&
      y <= Math.max(p[1], p[3]) + 12
    );
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2],
      dy = p[i + 1] - p[i - 1];
    const k = Math.max(
      0,
      Math.min(
        1,
        ((x - p[i - 2]) * dx + (y - p[i - 1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    if (Math.hypot(x - p[i - 2] - k * dx, y - p[i - 1] - k * dy) < 20 + m.s)
      return true;
  }
  return false;
}

export function LiveClassDrawing({
  events,
  me,
  onClose,
  pip,
}: {
  events: ClassroomEvents;
  me: string;
  onClose: () => void;
  pip?: React.ReactNode;
}) {
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(TEAL),
    [size, setSize] = useState(6);
  const [text, setText] = useState(""),
    [showPip, setShowPip] = useState(false);
  const [draft, setDraft] = useState<Mark | null>(null),
    [error, setError] = useState("");
  const [redo, setRedo] = useState<Mark[]>([]);
  const active = useRef<Mark | null>(null),
    bounds = useRef({ width: 1, height: 1 });
  const sending = useRef(false);
  const lastLaser = useRef(0);
  const marks = events.marks.filter((m) => (m.pg ?? "") === events.pageKey);
  const own = marks.filter((m) => m.by === me);
  const run = async (fn: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    try {
      setError("");
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share this edit.");
    } finally {
      sending.current = false;
    }
  };
  const point = (x: number, y: number) => [
    Math.round(Math.max(0, Math.min(W, (x / bounds.current.width) * W))),
    Math.round(Math.max(0, Math.min(H, (y / bounds.current.height) * H))),
  ];
  const pointTool = (x: number, y: number, at: number) => {
    if (tool === "eraser") {
      const target = [...marks]
        .reverse()
        .find((m) => (events.admin || m.by === me) && hit(m, x, y));
      if (target)
        void run(async () => {
          await events.edit({ type: "wb-del", ids: [target.id] });
          setRedo([]);
        });
      return true;
    }
    if (tool === "laser") {
      if (at - lastLaser.current > 65) {
        lastLaser.current = at;
        void run(() => events.edit({ type: "wb-laser", x, y }));
      }
      return true;
    }
    return false;
  };
  const responders: ViewProps = {
    onStartShouldSetResponder: () => events.draw && !sending.current,
    onResponderGrant: (e) => {
      const [x, y] = point(e.nativeEvent.locationX, e.nativeEvent.locationY);
      if (tool === "eraser" || tool === "laser") {
        pointTool(x, y, e.timeStamp);
        return;
      }
      const id = crypto.randomUUID();
      if (tool === "text") {
        if (!text.trim()) {
          setError("Enter text, then tap the board.");
          return;
        }
        void run(async () => {
          await events.edit({
            type: "wb-add",
            el: {
              id,
              by: me,
              t: tool,
              c: color,
              s: size,
              pg: events.pageKey,
              x,
              y,
              text,
            },
          });
          setRedo([]);
        });
      } else {
        active.current = {
          id,
          by: me,
          t: tool,
          c: color,
          s: size,
          pg: events.pageKey,
          p: [x, y, x + 0.1, y + 0.1],
        };
        setDraft(active.current);
      }
    },
    onResponderMove: (e) => {
      if (!events.draw) return;
      const xy = point(e.nativeEvent.locationX, e.nativeEvent.locationY);
      if (pointTool(xy[0], xy[1], e.timeStamp)) return;
      const d = active.current;
      if (!d || !d.p) return;
      const p =
        d.t === "pen" || d.t === "highlighter"
          ? d.p.length < 32000
            ? [...d.p, ...xy]
            : d.p
          : [...d.p.slice(0, 2), ...xy];
      active.current = { ...d, p };
      setDraft(active.current);
    },
    onResponderRelease: () => {
      const el = active.current;
      active.current = null;
      setDraft(null);
      if (el)
        void run(async () => {
          await events.edit({ type: "wb-add", el });
          setRedo([]);
        });
    },
    onResponderTerminate: () => {
      active.current = null;
      setDraft(null);
    },
  };
  const image = async () => {
    const result = await launchImageLibraryAsync({
      mediaTypes: ["images"],
      base64: true,
      quality: 0.55,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset.base64 || asset.base64.length > 1_900_000)
      throw new Error("Choose a smaller board image.");
    const factor = Math.min(
      1,
      960 / (asset.width || 1),
      600 / (asset.height || 1),
    );
    const w = asset.width * factor,
      h = asset.height * factor;
    await events.edit({
      type: "wb-add",
      el: {
        id: crypto.randomUUID(),
        by: me,
        pg: events.pageKey,
        t: "image",
        c: "",
        s: 0,
        x: (W - w) / 2,
        y: (H - h) / 2,
        w,
        h,
        src: `data:image/jpeg;base64,${asset.base64}`,
      },
    });
    setRedo([]);
  };
  return (
    <View style={s.root}>
      <View style={s.bar}>
        <Text style={s.title}>Whiteboard</Text>
        {pip && (
          <Action
            label="Camera"
            active={showPip}
            press={() => setShowPip(!showPip)}
          />
        )}
        <Action label="Close" press={onClose} />
      </View>
      {!events.draw ? (
        <Text>View only · drawing is controlled by the teacher.</Text>
      ) : (
        <>
          <ScrollView
            horizontal
            style={{ flexGrow: 0 }}
            contentContainerStyle={s.bar}
          >
            {tools.map((t) => (
              <Action
                key={t}
                label={t}
                active={tool === t}
                press={() => setTool(t)}
              />
            ))}
            <Action label="Image" press={() => void run(image)} />
          </ScrollView>
          {tool === "text" && (
            <TextInput
              value={text}
              onChangeText={setText}
              maxLength={500}
              placeholder="Text to place on the board"
              style={s.action}
            />
          )}
          <View style={s.bar}>
            {colors.map((c) => (
              <Pressable
                key={c}
                accessibilityLabel={`Ink ${c}`}
                onPress={() => setColor(c)}
                style={{
                  backgroundColor: c,
                  borderColor: c === color ? "#a3a3a3" : "transparent",
                  borderWidth: 3,
                  width: 30,
                  height: 30,
                  borderRadius: 16,
                }}
              />
            ))}
            <Action
              label={`Width ${size}`}
              press={() => setSize(size === 3 ? 6 : size === 6 ? 12 : 3)}
            />
          </View>
          <View style={s.bar}>
            <Action
              label="Undo"
              disabled={!own.length}
              press={() =>
                void run(async () => {
                  const last = own[own.length - 1];
                  await events.edit({ type: "wb-del", ids: [last.id] });
                  setRedo((prev) => [...prev, last]);
                })
              }
            />
            <Action
              label="Redo"
              disabled={!redo.length}
              press={() =>
                void run(async () => {
                  await events.edit({
                    type: "wb-add",
                    el: redo[redo.length - 1],
                  });
                  setRedo((prev) => prev.slice(0, -1));
                })
              }
            />
            {events.admin && (
              <Action
                label="Clear page"
                disabled={!marks.length}
                press={() =>
                  void run(async () => {
                    await events.edit({ type: "wb-clear", pg: events.pageKey });
                    setRedo([]);
                  })
                }
              />
            )}
          </View>
        </>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: "#b91c1c" }}>
          {error}
        </Text>
      ) : null}
      <View
        style={s.canvas}
        onLayout={(e) => {
          bounds.current = e.nativeEvent.layout;
        }}
        {...responders}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg
            height="100%"
            width="100%"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
          >
            <Defs>
              <Pattern
                id="board"
                width={40}
                height={40}
                patternUnits="userSpaceOnUse"
              >
                {events.bg === "dots" ? (
                  <Circle cx={3} cy={3} r={2} fill="#cbd5e1" />
                ) : (
                  <Path
                    d={events.bg === "grid" ? "M40 0 H0 V40" : "M0 0 H40"}
                    fill="none"
                    stroke="#baced5"
                    strokeWidth={2}
                  />
                )}
              </Pattern>
            </Defs>
            {events.bg !== "plain" && (
              <Rect width={W} height={H} fill="url(#board)" />
            )}
            {events.lessonPage?.images
              ?.filter(
                (src) => typeof src === "string" && /^data:image\//.test(src),
              )
              .map((src, i, imgs) => (
                <SvgImage
                  key={i}
                  href={{ uri: src }}
                  x={0}
                  y={
                    (events.lessonPage?.text ? 220 : 0) +
                    (i * (events.lessonPage?.text ? 780 : H)) / imgs.length
                  }
                  width={W}
                  height={(events.lessonPage?.text ? 780 : H) / imgs.length}
                />
              ))}
            {typeof events.lessonPage?.text === "string" &&
              events.lessonPage.text.split("\n").map((ln, i) => (
                <SvgText
                  key={i}
                  x={60}
                  y={80 + i * 42}
                  fontSize={30}
                  fill="#1f2937"
                >
                  {ln}
                </SvgText>
              ))}
            {marks.map((m) => (
              <MarkView key={m.id} m={m} />
            ))}
            {draft && <MarkView m={draft} />}
            {events.laser && (
              <Circle
                cx={events.laser.x}
                cy={events.laser.y}
                r={12}
                fill="red"
              />
            )}
          </Svg>
        </View>
      </View>
      {showPip ? (
        <View
          style={{
            width: 116,
            height: 96,
            overflow: "hidden",
            borderRadius: 12,
          }}
        >
          {pip}
        </View>
      ) : null}
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, gap: 8, padding: 12, backgroundColor: "#f7fbfc" },
  title: { flex: 1, fontSize: 20, fontWeight: "700", color: TEAL },
  bar: { flexDirection: "row", alignItems: "center", gap: 7 },
  action: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#afcdd0",
    borderRadius: 10,
    backgroundColor: "white",
  },
  selected: { backgroundColor: TEAL },
  canvas: {
    marginVertical: 10,
    width: "100%",
    aspectRatio: W / H,
    backgroundColor: "white",
    borderWidth: 1,
    borderColor: "#c5d6d7",
    overflow: "hidden",
  },
});
