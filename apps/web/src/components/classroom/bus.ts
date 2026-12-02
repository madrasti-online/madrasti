import { RoomEvent, type Room, type RemoteParticipant } from "livekit-client";
const enc = new TextEncoder();
const dec = new TextDecoder();
const CHUNK = 10000;
const MAX_CHUNKS = 2200;
export type Msg = { type: string; [k: string]: unknown };
export async function sendMsg(room: Room, msg: Msg, to?: string[]) {
  const json = JSON.stringify(msg);
  const id = crypto.randomUUID();
  const n = Math.max(1, Math.ceil(json.length / CHUNK));
  if (n > MAX_CHUNKS) throw new Error("Shared content is too large.");
  for (let i = 0; i < n; i++)
    await room.localParticipant.publishData(
      enc.encode(JSON.stringify({ id, i, n, d: json.slice(i * CHUNK, (i + 1) * CHUNK) })),
      { reliable: true, topic: "cls", ...(to ? { destinationIdentities: to } : {}) },
    );
}
export function onMsg(room: Room, cb: (m: Msg, from?: RemoteParticipant) => void) {
  const buf = new Map<string, { parts: Map<number, string>; n: number; at: number }>();
  const h = (payload: Uint8Array, p?: RemoteParticipant, _k?: unknown, topic?: string) => {
    if (topic !== "cls" || !p) return;
    try {
      const part = JSON.parse(dec.decode(payload)) as {
        id: string;
        i: number;
        n: number;
        d: string;
      };
      if (
        typeof part.id !== "string" ||
        typeof part.d !== "string" ||
        part.d.length > CHUNK ||
        !Number.isInteger(part.n) ||
        part.n < 1 ||
        part.n > MAX_CHUNKS ||
        !Number.isInteger(part.i) ||
        part.i < 0 ||
        part.i >= part.n
      )
        return;
      const now = Date.now();
      for (const [key, entry] of buf) if (now - entry.at > 120000) buf.delete(key);
      const key = `${p.identity}:${part.id}`;
      if (!buf.has(key) && buf.size >= 20) return;
      const entry = buf.get(key) ?? { parts: new Map<number, string>(), n: part.n, at: now };
      if (entry.n !== part.n) return;
      entry.parts.set(part.i, part.d);
      buf.set(key, entry);
      if (entry.parts.size === entry.n) {
        buf.delete(key);
        const json = Array.from({ length: entry.n }, (_, i) => entry.parts.get(i) || "").join("");
        cb(JSON.parse(json) as Msg, p);
      }
    } catch {
      /* malformed packets are ignored */
    }
  };
  room.on(RoomEvent.DataReceived, h);
  return () => {
    room.off(RoomEvent.DataReceived, h);
    buf.clear();
  };
}
