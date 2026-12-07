import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, type RemoteParticipant, type Room } from "livekit-client";
import {
  boardSnapshots,
  mayDraw,
  packets,
  receiver,
  teacher,
  TOPIC,
  updateBoard,
  type Mark,
  type Message,
} from "./classroomProtocol";

type Page = { text?: string; images?: string[] };
type Lesson = { name: string; pages: Page[] };
export function useClassroomEvents(room: Room) {
  const [marks, setMarks] = useState<Mark[]>([]);
  const state = useRef<Mark[]>([]);
  const [raised, setRaised] = useState(false);
  const [hands, setHands] = useState<string[]>([]);
  const hand = useRef(false);
  const [notices, setNotices] = useState<string[]>([]);
  const [unread, setUnread] = useState(false);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [page, setPage] = useState(0);
  const [bg, setBg] = useState("plain");
  const bgRef = useRef("plain");
  const [laser, setLaser] = useState<{ x: number; y: number } | null>(null);
  const [policyVersion, setPolicyVersion] = useState(0);
  const local = room.localParticipant;
  const admin = teacher(local.metadata);
  const draw = mayDraw(local.metadata, local.attributes.drawing, room.metadata);
  const notice = useCallback((line: string) => {
    setNotices((prev) => [line, ...prev].slice(0, 60));
    setUnread(true);
  }, []);
  const send = useCallback(
    async (msg: Message, to?: string) => {
      for (const payload of packets(msg, crypto.randomUUID())) {
        await local.publishData(payload, {
          reliable: true,
          topic: TOPIC,
          destinationIdentities: to ? [to] : undefined,
        });
      }
    },
    [local],
  );
  const apply = useCallback(
    (msg: Message, identity: string, isAdmin: boolean, canDraw: boolean) => {
      const next = updateBoard(state.current, msg, identity, isAdmin, canDraw);
      if (next !== state.current) {
        state.current = next;
        setMarks(next);
      }
    },
    [],
  );
  const edit = useCallback(
    async (msg: Message) => {
      if (!mayDraw(local.metadata, local.attributes.drawing, room.metadata))
        throw new Error("Drawing is disabled by the teacher.");
      const op = { ...msg, board: "main" };
      await send(op);
      if (
        msg.type === "wb-laser" &&
        typeof msg.x === "number" &&
        typeof msg.y === "number"
      )
        setLaser({ x: msg.x, y: msg.y });
      apply(op, local.identity, teacher(local.metadata), true);
    },
    [apply, local, room, send],
  );
  const toggleHand = async () => {
    const next = !hand.current;
    await send({ type: "hand", raised: next });
    hand.current = next;
    setRaised(next);
  };
  useEffect(() => {
    if (!laser) return;
    const timer = setTimeout(() => setLaser(null), 1200);
    return () => clearTimeout(timer);
  }, [laser]);
  useEffect(() => {
    const receive = receiver();
    const backgroundSend = (m: Message, to?: string) => {
      void send(m, to).catch(() =>
        notice("Could not synchronize classroom data."),
      );
    };
    const onData = (
      bytes: Uint8Array,
      from?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      if (!from) return;
      const m = receive(bytes, from.identity, topic);
      if (!m) return;
      const host = teacher(from.metadata);
      const allowed = mayDraw(
        from.metadata,
        from.attributes.drawing,
        room.metadata,
      );
      const name = from.name || from.identity;
      if (m.type === "hand" && !host && typeof m.raised === "boolean") {
        notice(`${name} ${m.raised ? "raised" : "lowered"} their hand.`);
        setHands((previous) =>
          m.raised
            ? [...new Set([...previous, from.identity])]
            : previous.filter((id) => id !== from.identity),
        );
      }
      if (m.type === "media-invite" && host) {
        notice(
          `${name} invited you to turn on your ${m.source === "camera" ? "camera" : "microphone"}.`,
        );
        hand.current = false;
        setRaised(false);
      }
      if (host && m.type === "lesson") {
        const doc = m.document as Lesson | null;
        if (
          !doc ||
          (typeof doc.name === "string" && Array.isArray(doc.pages))
        ) {
          setLesson(doc);
          setPage(Math.max(0, Number(m.page) || 0));
        }
      }
      if (host && m.type === "lesson-page")
        setPage(Math.max(0, Number(m.page) || 0));
      if ((m.board ?? "main") !== "main") return;
      if (
        host &&
        (m.type === "wb-bg" || m.type === "wb-sync") &&
        ["plain", "grid", "lines", "dots"].includes(String(m.bg))
      ) {
        bgRef.current = String(m.bg);
        setBg(bgRef.current);
      }
      if (
        m.type === "wb-laser" &&
        allowed &&
        typeof m.x === "number" &&
        typeof m.y === "number" &&
        Number.isFinite(m.x) &&
        Number.isFinite(m.y)
      ) {
        setLaser({ x: m.x, y: m.y });
      }
      if (m.type === "wb-req") {
        const hostLocal = teacher(local.metadata);
        const els = state.current.filter(
          (el) => hostLocal || el.by === local.identity,
        );
        if (hostLocal || els.length) {
          void (async () => {
            for (const snapshot of boardSnapshots(els, bgRef.current))
              await send(snapshot, from.identity);
          })().catch(() => notice("Could not synchronize the whiteboard."));
        }
      } else {
        apply(m, from.identity, host, allowed);
      }
    };
    const sync = () => {
      backgroundSend({ type: "wb-req", board: "main" });
      backgroundSend({ type: "lesson-request" });
      if (hand.current) backgroundSend({ type: "hand", raised: true });
    };
    const joined = (p: RemoteParticipant) => {
      notice(`${p.name || p.identity} joined.`);
      if (hand.current && teacher(p.metadata))
        backgroundSend({ type: "hand", raised: true }, p.identity);
    };
    const left = (p: RemoteParticipant) => {
      notice(`${p.name || p.identity} left.`);
      setHands((previous) => previous.filter((id) => id !== p.identity));
    };
    const policy = () => setPolicyVersion((v) => v + 1);
    room
      .on(RoomEvent.DataReceived, onData)
      .on(RoomEvent.Connected, sync)
      .on(RoomEvent.Reconnected, sync)
      .on(RoomEvent.ParticipantConnected, joined)
      .on(RoomEvent.ParticipantDisconnected, left)
      .on(RoomEvent.RoomMetadataChanged, policy)
      .on(RoomEvent.ParticipantAttributesChanged, policy);
    if (room.state === "connected") sync();
    return () => {
      room
        .off(RoomEvent.DataReceived, onData)
        .off(RoomEvent.Connected, sync)
        .off(RoomEvent.Reconnected, sync)
        .off(RoomEvent.ParticipantConnected, joined)
        .off(RoomEvent.ParticipantDisconnected, left)
        .off(RoomEvent.RoomMetadataChanged, policy)
        .off(RoomEvent.ParticipantAttributesChanged, policy);
    };
  }, [room, local, send, apply, notice]);
  return {
    marks,
    raised,
    hands,
    notices,
    unread,
    markRead: () => setUnread(false),
    admin,
    draw,
    policyVersion,
    toggleHand,
    edit,
    lessonPage: lesson?.pages[page],
    pageKey: lesson ? `${lesson.name}#${page}` : "",
    bg,
    laser,
  };
}
export type ClassroomEvents = ReturnType<typeof useClassroomEvents>;
