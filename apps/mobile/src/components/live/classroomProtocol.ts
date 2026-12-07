// Wire-compatible with the browser classroom's `cls` topic (bus.ts).
export const TOPIC = "cls";
export type Message = { type: string; [key: string]: unknown };
const MAX_JSON = 8_000_000;
const senderChunk = 2000; // stays below LiveKit's reliable packet limit after JSON escaping
export function* packets(message: Message, id: string) {
  const json = JSON.stringify(message);
  if (json.length > MAX_JSON) throw new Error("Shared content is too large.");
  const n = Math.ceil(json.length / senderChunk);
  if (n > 2200) throw new Error("Shared content is too large.");
  for (let i = 0; i < n; i++)
    yield new TextEncoder().encode(
      JSON.stringify({
        id,
        i,
        n,
        d: json.slice(i * senderChunk, (i + 1) * senderChunk),
      }),
    );
}

export function receiver() {
  const buffered = new Map<
    string,
    { parts: Map<number, string>; n: number; at: number; size: number }
  >();
  let total = 0;
  const remove = (key: string) => {
    total -= buffered.get(key)?.size || 0;
    buffered.delete(key);
  };
  const decoder = new TextDecoder();
  return (
    payload: Uint8Array,
    identity: string,
    topic?: string,
  ): Message | undefined => {
    if (topic !== TOPIC || !identity || payload.byteLength > 65000) return;
    try {
      const { id, i, n, d } = JSON.parse(decoder.decode(payload));
      if (
        typeof id !== "string" ||
        id.length > 100 ||
        typeof d !== "string" ||
        d.length > 10000 ||
        !Number.isInteger(n) ||
        !Number.isInteger(i) ||
        i < 0 ||
        i >= n ||
        n > 2200
      )
        return;
      const now = Date.now();
      for (const [k, v] of buffered) if (now - v.at > 120000) remove(k);
      const key = JSON.stringify([identity, id]);
      if (!buffered.has(key) && buffered.size >= 20) return;
      const batch = buffered.get(key) ?? {
        parts: new Map<number, string>(),
        n,
        at: now,
        size: 0,
      };
      if (batch.n !== n || batch.parts.has(i)) return;
      if (total + d.length > MAX_JSON) {
        remove(key);
        return;
      }
      batch.parts.set(i, d);
      batch.size += d.length;
      total += d.length;
      buffered.set(key, batch);
      if (batch.parts.size !== n) return;
      remove(key);
      const msg = JSON.parse(
        Array.from({ length: n }, (_, j) => batch.parts.get(j)).join(""),
      );
      if (msg && typeof msg.type === "string") return msg as Message;
    } catch {
      /* malformed or unknown version */
    }
  };
}

export function teacher(metadata?: string) {
  try {
    return ["admin", "teacher"].includes(JSON.parse(metadata || "{}").role);
  } catch {
    return false;
  }
}
export function mayDraw(
  metadata?: string,
  drawing?: string,
  roomMetadata?: string,
) {
  if (teacher(metadata)) return true;
  if (drawing !== undefined) return drawing === "true";
  try {
    return JSON.parse(roomMetadata || "{}").allowDraw === true;
  } catch {
    return false;
  }
}

export type MarkType =
  | "pen"
  | "highlighter"
  | "line"
  | "arrow"
  | "rect"
  | "ellipse"
  | "text"
  | "image";
export type Mark = {
  id: string;
  by: string;
  t: MarkType;
  c: string;
  s: number;
  pg?: string;
  p?: number[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  text?: string;
  src?: string;
};
/** Keep large, image-heavy boards joinable without a single giant packet assembly. */
export function* boardSnapshots(marks: Mark[], bg: string) {
  let batch: Mark[] = [];
  let size = 0;
  for (const mark of marks) {
    const bytes = JSON.stringify(mark).length;
    if (batch.length && size + bytes > 200_000) {
      yield { type: "wb-sync", board: "main", els: batch, bg };
      batch = [];
      size = 0;
    }
    batch.push(mark);
    size += bytes;
  }
  yield { type: "wb-sync", board: "main", els: batch, bg };
}
const coord = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 32000;
export function validMark(v: unknown): v is Mark {
  if (!v || typeof v !== "object") return false;
  const m = v as Mark;
  if (
    typeof m.id !== "string" ||
    !m.id ||
    m.id.length > 128 ||
    typeof m.by !== "string" ||
    (m.pg !== undefined && typeof m.pg !== "string")
  )
    return false;
  if (m.t === "image")
    return (
      coord(m.x) &&
      coord(m.y) &&
      coord(m.w) &&
      coord(m.h) &&
      typeof m.src === "string" &&
      /^data:image\/(?:jpeg|png|webp);base64,/i.test(m.src) &&
      m.src.length < 2_000_000
    );
  if (!/^#[0-9a-f]{3,8}$/i.test(m.c) || !coord(m.s) || m.s < 1 || m.s > 100)
    return false;
  if (m.t === "text")
    return (
      coord(m.x) &&
      coord(m.y) &&
      typeof m.text === "string" &&
      m.text.length <= 16000
    );
  if (!Array.isArray(m.p) || m.p.length % 2 !== 0 || !m.p.every(coord))
    return false;
  if (["pen", "highlighter"].includes(m.t))
    return m.p.length >= 2 && m.p.length <= 32000;
  return ["line", "arrow", "rect", "ellipse"].includes(m.t) && m.p.length === 4;
}

/** Sender comes from LiveKit, never from a self-declared role or identity in the packet. */
export function updateBoard(
  marks: Mark[],
  msg: Message,
  from: string,
  admin: boolean,
  draw: boolean,
): Mark[] {
  if ((msg.board ?? "main") !== "main") return marks;
  if (msg.type === "wb-clear" && admin)
    return marks.filter((m) => (m.pg ?? "") !== (msg.pg ?? ""));
  if (msg.type === "wb-del" && Array.isArray(msg.ids) && draw) {
    const ids = new Set(msg.ids);
    return marks.filter((m) => !ids.has(m.id) || (!admin && m.by !== from));
  }
  const incoming =
    msg.type === "wb-add" && draw
      ? [msg.el]
      : msg.type === "wb-sync" && (admin || draw) && Array.isArray(msg.els)
        ? msg.els
        : [];
  if (!incoming.length) return marks;
  const byId = new Map(marks.map((m) => [m.id, m]));
  for (const m of incoming) {
    if (
      !validMark(m) ||
      (!admin &&
        (m.by !== from || (byId.has(m.id) && byId.get(m.id)?.by !== from)))
    )
      continue;
    byId.set(m.id, m);
  }
  return [...byId.values()];
}
