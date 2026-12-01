"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useLocalParticipant, useParticipants, useRoomContext } from "@livekit/components-react";
import { RemoteParticipant, RoomEvent } from "livekit-client";

type ChatMsg = { id: string; from: string; text: string; at: number };
type Payload =
  | { type: "chat"; text: string; name: string }
  | { type: "hand"; raised: boolean; name: string }
  | { type: "mod"; action: "mute" | "lower"; target: string };

const enc = new TextEncoder();
const dec = new TextDecoder();

export function RoomSidebar({ role }: { role: string }) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [raised, setRaised] = useState(false);
  const [hands, setHands] = useState<Record<string, string>>({});
  const isTeacher = role === "teacher";

  const people = useMemo(
    () =>
      participants.map((p) => ({
        identity: p.identity,
        name: p.name || p.identity,
        isLocal: p.isLocal,
        micOn: p.isMicrophoneEnabled,
        camOn: p.isCameraEnabled,
      })),
    [participants],
  );

  useEffect(() => {
    const onData = (payload: Uint8Array, participant?: RemoteParticipant) => {
      try {
        const data = JSON.parse(dec.decode(payload)) as Payload;
        const from = participant?.name || participant?.identity || "Someone";
        const identity = participant?.identity || "unknown";
        if (data.type === "chat") {
          setMessages((m) => [
            ...m,
            { id: `${Date.now()}-${Math.random()}`, from: data.name || from, text: data.text, at: Date.now() },
          ]);
        } else if (data.type === "hand") {
          setHands((h) => {
            const next = { ...h };
            if (data.raised) next[identity] = data.name || from;
            else delete next[identity];
            return next;
          });
        } else if (data.type === "mod" && data.target === localParticipant.identity) {
          if (data.action === "mute") {
            void localParticipant.setMicrophoneEnabled(false);
          }
          if (data.action === "lower") {
            setRaised(false);
            setHands((h) => {
              const next = { ...h };
              delete next[localParticipant.identity];
              return next;
            });
          }
        }
      } catch {
        /* ignore bad packets */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, localParticipant]);

  const send = async (payload: Payload) => {
    await localParticipant.publishData(enc.encode(JSON.stringify(payload)), { reliable: true });
  };

  const onChat = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    const name = localParticipant.name || localParticipant.identity;
    setMessages((m) => [...m, { id: `${Date.now()}-local`, from: name, text: trimmed, at: Date.now() }]);
    setText("");
    await send({ type: "chat", text: trimmed, name });
  };

  const toggleHand = async () => {
    const next = !raised;
    setRaised(next);
    const name = localParticipant.name || localParticipant.identity;
    setHands((h) => {
      const copy = { ...h };
      if (next) copy[localParticipant.identity] = name;
      else delete copy[localParticipant.identity];
      return copy;
    });
    await send({ type: "hand", raised: next, name });
  };

  const muteTarget = async (identity: string) => {
    await send({ type: "mod", action: "mute", target: identity });
  };

  const lowerTarget = async (identity: string) => {
    setHands((h) => {
      const copy = { ...h };
      delete copy[identity];
      return copy;
    });
    await send({ type: "mod", action: "lower", target: identity });
  };

  return (
    <aside className="flex h-full min-h-[420px] w-full flex-col gap-3 border-t border-slate-800 bg-slate-950/80 p-3 lg:w-80 lg:border-l lg:border-t-0">
      <section className="rounded-xl border border-slate-800 p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Participants ({people.length})</h2>
        <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-sm">
          {people.map((p) => (
            <li key={p.identity} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-slate-900">
              <span className="truncate">
                {p.name}
                {p.isLocal ? " (you)" : ""}
                {hands[p.identity] ? " ✋" : ""}
              </span>
              {isTeacher && !p.isLocal ? (
                <button
                  type="button"
                  className="text-xs text-[#2aa8b8] hover:underline"
                  onClick={() => void muteTarget(p.identity)}
                >
                  Mute
                </button>
              ) : (
                <span className="text-[10px] text-slate-500">
                  {p.micOn ? "mic" : "muted"} · {p.camOn ? "cam" : "cam off"}
                </span>
              )}
            </li>
          ))}
        </ul>
        {isTeacher && Object.keys(hands).length > 0 ? (
          <div className="mt-2 border-t border-slate-800 pt-2">
            <p className="text-xs text-amber-300">Hands up</p>
            <ul className="mt-1 space-y-1 text-sm">
              {Object.entries(hands).map(([id, name]) => (
                <li key={id} className="flex justify-between gap-2">
                  <span>✋ {name}</span>
                  <button type="button" className="text-xs text-slate-400 hover:text-white" onClick={() => void lowerTarget(id)}>
                    Lower
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-slate-800 p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chat</h2>
        <div className="mt-2 flex-1 space-y-2 overflow-y-auto text-sm">
          {messages.length === 0 ? <p className="text-slate-500">No messages yet</p> : null}
          {messages.map((m) => (
            <div key={m.id}>
              <span className="font-medium text-[#2aa8b8]">{m.from}: </span>
              <span className="text-slate-200">{m.text}</span>
            </div>
          ))}
        </div>
        <form onSubmit={onChat} className="mt-2 flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-sm"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message the class"
          />
          <button type="submit" className="rounded-lg bg-[#2aa8b8] px-3 py-1.5 text-sm font-semibold text-slate-950">
            Send
          </button>
        </form>
      </section>

      <button
        type="button"
        onClick={() => void toggleHand()}
        className={`rounded-xl px-3 py-2 text-sm font-semibold ${raised ? "bg-amber-400 text-slate-950" : "border border-slate-700 text-slate-200"}`}
      >
        {raised ? "Lower hand" : "Raise hand"}
      </button>
    </aside>
  );
}
