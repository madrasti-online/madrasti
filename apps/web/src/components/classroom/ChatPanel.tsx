import { useEffect, useRef, useState } from "react";
import { useParticipants, useRoomContext } from "@livekit/components-react";
import { Send, ArrowLeft, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isTeacher } from "./policy";
import { onMsg, sendMsg } from "./bus";
import { t, type Lang } from "./templates";

export type Chat = {
  id: string;
  from: string;
  name: string;
  to: string;
  text: string;
  time: number;
};

/** Keeps all private messages and unread counts per person, even while the chat panel is closed. */
export function useChat(isAdmin: boolean, chatOpen: boolean) {
  const room = useRoomContext();
  const [messages, setMessages] = useState<Chat[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [active, setActive] = useState("");
  const [last, setLast] = useState<Chat | null>(null);
  const openRef = useRef({ chatOpen, active });
  openRef.current = { chatOpen, active };
  useEffect(
    () =>
      onMsg(room, (m, from) => {
        if (m.type !== "chat" || !from || (!isAdmin && !isTeacher(from.metadata))) return;
        if (
          typeof m["text"] !== "string" ||
          m["text"].length > 2000 ||
          m["to"] !== room.localParticipant.identity
        )
          return;
        const msg: Chat = {
          id: String(m["id"]),
          from: from.identity,
          name: from.name || from.identity,
          to: room.localParticipant.identity,
          text: String(m["text"]),
          time: Date.now(),
        };
        setMessages((s) => [...s, msg]);
        const { chatOpen: open, active: act } = openRef.current;
        const seen = open && (isAdmin ? act === from.identity : true);
        if (!seen) {
          setUnread((u) => ({ ...u, [from.identity]: (u[from.identity] || 0) + 1 }));
          setLast(msg);
        }
      }),
    [room, isAdmin],
  );
  const markRead = (id: string) =>
    setUnread((u) => {
      if (!u[id]) return u;
      const n = { ...u };
      delete n[id];
      return n;
    });
  const total = Object.values(unread).reduce((a, b) => a + b, 0);
  const send = async (to: string, text: string) => {
    const chat: Chat = {
      id: crypto.randomUUID(),
      from: room.localParticipant.identity,
      name: room.localParticipant.name || "You",
      to,
      text,
      time: Date.now(),
    };
    await sendMsg(room, { type: "chat", ...chat }, [to]);
    setMessages((s) => [...s, chat]);
  };
  return {
    messages,
    unread,
    total,
    active,
    setActive,
    markRead,
    send,
    last,
    clearLast: () => setLast(null),
  };
}
export type ChatState = ReturnType<typeof useChat>;

const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
const time = (n: number) =>
  new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function ChatPanel({
  isAdmin,
  lang,
  chat,
}: {
  isAdmin: boolean;
  lang: Lang;
  chat: ChatState;
}) {
  const room = useRoomContext();
  const participants = useParticipants();
  const me = room.localParticipant.identity;
  const people = participants.filter(
    (p) => p.identity !== me && (isAdmin ? !isTeacher(p.metadata) : isTeacher(p.metadata)),
  );
  const target = isAdmin ? people.find((p) => p.identity === chat.active) : people[0];
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const visible = target
    ? chat.messages.filter((m) => m.from === target.identity || m.to === target.identity)
    : [];
  useEffect(() => {
    if (target) chat.markRead(target.identity);
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [visible.length, target?.identity]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !target) return;
    setError("");
    try {
      await chat.send(target.identity, text.trim());
      setText("");
    } catch {
      setError(
        lang === "en" ? "Message not sent. Please retry." : "لم تُرسل الرسالة، حاول مجددًا.",
      );
    }
  };

  if (isAdmin && !target)
    return (
      <div className="chat-list">
        {!people.length && <p className="empty-note">{t(lang, "noStudents")}</p>}
        {people.map((p) => {
          const msgs = chat.messages.filter((m) => m.from === p.identity || m.to === p.identity);
          const lastMsg = msgs[msgs.length - 1];
          const n = chat.unread[p.identity] || 0;
          return (
            <button
              key={p.identity}
              className="chat-person"
              data-unread={n > 0}
              onClick={() => chat.setActive(p.identity)}
            >
              <span className="avatar">{initials(p.name || p.identity)}</span>
              <span className="min-w-0 flex-1 text-start">
                <strong className="block truncate">{p.name || p.identity}</strong>
                <span className="block truncate text-xs opacity-70">
                  {lastMsg ? lastMsg.text : t(lang, "noChat")}
                </span>
              </span>
              {n > 0 && <span className="count-badge">{n}</span>}
            </button>
          );
        })}
      </div>
    );

  return (
    <section className="chat-panel" aria-label="Chat">
      <div className="chat-head">
        {isAdmin && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Back to chat list"
            onClick={() => chat.setActive("")}
          >
            <ArrowLeft className="rtl:rotate-180" />
          </Button>
        )}
        <span className="avatar">
          {target ? initials(target.name || target.identity) : <MessageSquare size={14} />}
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate">
            {target ? target.name || target.identity : t(lang, "waitTeacher")}
          </strong>
          {!isAdmin && <small className="chat-privacy">{t(lang, "privateChat")}</small>}
        </span>
      </div>
      <div className="chat-messages">
        {!visible.length && <p className="empty-note">{t(lang, "noChat")}</p>}
        {visible.map((m) => {
          const own = m.from === me;
          return (
            <div className="chat-message" data-own={own} key={m.id}>
              <span className="chat-meta">
                {own ? t(lang, "you") : m.name} · {time(m.time)}
              </span>
              <p dir="auto">{m.text}</p>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {error && (
        <p role="alert" className="lobby-err">
          {error}
        </p>
      )}
      <form className="chat-compose" onSubmit={submit}>
        <textarea
          aria-label="Message"
          dir="auto"
          maxLength={2000}
          value={text}
          rows={1}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit(e);
            }
          }}
          placeholder={t(lang, "message")}
          disabled={!target}
        />
        <Button size="icon" aria-label="Send message" disabled={!text.trim() || !target}>
          <Send className="rtl:-scale-x-100" />
        </Button>
      </form>
    </section>
  );
}
