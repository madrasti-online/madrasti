import { useEffect, useRef, useState } from "react";
import type { Participant, Room } from "livekit-client";
import { Headphones, MessageSquare, Mic, Plus, Send, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { onMsg, sendMsg } from "./bus";
import { groupForStudent, type BreakoutGroup, type GroupMessage } from "./collaboration";
import { isTeacher } from "./policy";
import { t, type Lang } from "./templates";

export function useBreakoutGroups(room: Room, isAdmin: boolean, panelOpen: boolean) {
  const [groups, setGroups] = useState<BreakoutGroup[]>([]);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [active, setActive] = useState("");
  const [notice, setNotice] = useState("");
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const openRef = useRef({ panelOpen, active });
  openRef.current = { panelOpen, active };

  useEffect(
    () =>
      onMsg(room, (message, from) => {
        if (!from) return;
        const teacher = isTeacher(from.metadata);
        if (message.type === "groups-request" && isAdmin) {
          void sendMsg(room, { type: "groups", groups: groupsRef.current }, [from.identity]);
          return;
        }
        if (message.type === "groups" && teacher && Array.isArray(message["groups"])) {
          setGroups((message["groups"] as BreakoutGroup[]).slice(0, 20));
          return;
        }
        if (message.type === "group-notice" && teacher && typeof message["text"] === "string") {
          const group = groupsRef.current.find((item) => item.id === message["groupId"]);
          if (
            isAdmin ||
            (group &&
              groupForStudent(groupsRef.current, room.localParticipant.identity)?.id === group.id)
          )
            setNotice(String(message["text"]).slice(0, 300));
          return;
        }
        if (
          message.type !== "group-chat" ||
          typeof message["text"] !== "string" ||
          message["text"].length > 2000
        )
          return;
        const group = groupsRef.current.find((item) => item.id === message["groupId"] && item.open);
        if (!group) return;
        const me = room.localParticipant.identity;
        const allowed =
          isAdmin ||
          (group.members.includes(me) && (teacher || group.members.includes(from.identity)));
        if (!allowed) return;
        const item: GroupMessage = {
          id: String(message["id"]),
          groupId: group.id,
          from: from.identity,
          name: from.name || from.identity,
          text: String(message["text"]),
          time: Date.now(),
        };
        setMessages((current) => [...current.filter((old) => old.id !== item.id), item]);
        const { panelOpen: open, active: current } = openRef.current;
        if (!open || current !== group.id)
          setUnread((value) => ({ ...value, [group.id]: (value[group.id] || 0) + 1 }));
      }),
    [room, isAdmin],
  );

  useEffect(() => {
    const request = () => {
      if (!isAdmin) void sendMsg(room, { type: "groups-request" }).catch(() => undefined);
    };
    if (room.state === "connected") request();
    room.on("connected", request);
    return () => {
      room.off("connected", request);
    };
  }, [room, isAdmin]);

  const publish = (next: BreakoutGroup[]) => {
    if (!isAdmin) return;
    setGroups(next);
    void sendMsg(room, { type: "groups", groups: next }).catch(() => undefined);
  };
  const select = (id: string) => {
    setActive(id);
    setUnread((value) => {
      const next = { ...value };
      delete next[id];
      return next;
    });
  };
  const send = async (groupId: string, text: string) => {
    const group = groups.find((item) => item.id === groupId && item.open);
    if (!group || !text.trim()) return;
    const me = room.localParticipant;
    const recipients = new Set(group.members);
    for (const participant of room.remoteParticipants.values())
      if (isTeacher(participant.metadata)) recipients.add(participant.identity);
    recipients.delete(me.identity);
    const item: GroupMessage = {
      id: crypto.randomUUID(),
      groupId,
      from: me.identity,
      name: me.name || "You",
      text: text.trim(),
      time: Date.now(),
    };
    await sendMsg(room, { type: "group-chat", ...item }, [...recipients]);
    setMessages((current) => [...current, item]);
  };
  return {
    groups,
    messages,
    unread,
    total: Object.values(unread).reduce((a, b) => a + b, 0),
    active,
    select,
    publish,
    send,
    notice,
    clearNotice: () => setNotice(""),
  };
}
export type BreakoutState = ReturnType<typeof useBreakoutGroups>;

type PanelProps = {
  room: Room;
  isAdmin: boolean;
  lang: Lang;
  students: Participant[];
  breakout: BreakoutState;
  busy: boolean;
  monitorGroup: string;
  onMonitor: (id: string) => void;
  onInterrupt: (group: BreakoutGroup) => void;
  onActivate: (group: BreakoutGroup) => void;
};

export function GroupsPanel({
  room,
  isAdmin,
  lang,
  students,
  breakout,
  busy,
  monitorGroup,
  onMonitor,
  onInterrupt,
  onActivate,
}: PanelProps) {
  const me = room.localParticipant.identity;
  const visible = isAdmin
    ? breakout.groups
    : breakout.groups.filter((group) => group.open && group.members.includes(me));
  const active = visible.find((group) => group.id === breakout.active);
  const [name, setName] = useState("Group A");
  const [members, setMembers] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const L = (en: string, ar: string) => (lang === "en" ? en : ar);

  const create = () => {
    if (members.length < 2) {
      setError(L("Choose at least two students.", "اختر طالبين على الأقل."));
      return;
    }
    const id = crypto.randomUUID();
    const group = {
      id,
      name: name.trim() || `Group ${breakout.groups.length + 1}`,
      members,
      open: true,
    };
    breakout.publish([...breakout.groups, group]);
    onActivate(group);
    setMembers([]);
    setName(`Group ${String.fromCharCode(65 + breakout.groups.length + 1)}`);
    setError("");
    breakout.select(id);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!active || !text.trim()) return;
    try {
      await breakout.send(active.id, text);
      setText("");
    } catch {
      setError(t(lang, "messageFailed"));
    }
  };

  return (
    <div className="collab-layout">
      {isAdmin && (
        <section className="settings-card">
          <h3>
            <Plus size={16} />
            {L("Create a breakout group", "إنشاء مجموعة")}
          </h3>
          <input
            className="collab-input"
            aria-label={L("Group name", "اسم المجموعة")}
            maxLength={40}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="student-picker">
            {students.map((student) => (
              <label key={student.identity}>
                <input
                  type="checkbox"
                  checked={members.includes(student.identity)}
                  onChange={(event) =>
                    setMembers((current) =>
                      event.target.checked
                        ? [...current, student.identity]
                        : current.filter((id) => id !== student.identity),
                    )
                  }
                />
                <span>{student.name || student.identity}</span>
              </label>
            ))}
          </div>
          {!students.length && <p className="empty-note">{t(lang, "noStudents")}</p>}
          <Button disabled={!students.length} onClick={create}>
            <Plus />
            {L("Create group", "إنشاء المجموعة")}
          </Button>
        </section>
      )}
      {error && (
        <p role="alert" className="lobby-err">
          {error}
        </p>
      )}
      {!visible.length && (
        <p className="empty-note">{L("No breakout groups yet.", "لا توجد مجموعات بعد.")}</p>
      )}
      <div className="group-list">
        {visible.map((group) => (
          <section className="group-card" data-open={group.open} key={group.id}>
            <div className="group-title">
              <span className="avatar">
                <Users size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate">{group.name}</strong>
                <small>
                  {group.members.length} {t(lang, "students")} ·{" "}
                  {group.open ? L("Open", "مفتوحة") : L("Closed", "مغلقة")}
                </small>
              </span>
              {(breakout.unread[group.id] || 0) > 0 && (
                <span className="count-badge">{breakout.unread[group.id]}</span>
              )}
            </div>
            <div className="member-chips">
              {group.members.map((id) => {
                const student = students.find((item) => item.identity === id);
                return (
                  <span key={id}>{student?.name || id.replace(/^student-/, "").slice(0, 18)}</span>
                );
              })}
            </div>
            <div className="group-actions">
              <Button size="sm" variant="outline" onClick={() => breakout.select(group.id)}>
                <MessageSquare />
                {t(lang, "chat")}
              </Button>
              {isAdmin && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    data-active={monitorGroup === group.id}
                    onClick={() => onMonitor(monitorGroup === group.id ? "" : group.id)}
                  >
                    <Headphones />
                    {monitorGroup === group.id ? L("Listening", "أستمع") : L("Listen", "استماع")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !group.open}
                    onClick={() => onInterrupt(group)}
                  >
                    <Mic />
                    {L("Interrupt & talk", "مقاطعة والتحدث")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      breakout.publish(
                        breakout.groups.map((item) =>
                          item.id === group.id ? { ...item, open: !item.open } : item,
                        ),
                      )
                    }
                  >
                    {group.open ? <X /> : <Users />}
                    {group.open ? L("Close", "إغلاق") : L("Reopen", "إعادة فتح")}
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`${L("Delete", "حذف")} ${group.name}`}
                    onClick={() =>
                      breakout.publish(breakout.groups.filter((item) => item.id !== group.id))
                    }
                  >
                    <Trash2 />
                  </Button>
                </>
              )}
            </div>
            {active?.id === group.id && (
              <div className="group-chat">
                <div className="group-messages">
                  {breakout.messages
                    .filter((message) => message.groupId === group.id)
                    .map((message) => (
                      <div className="chat-message" data-own={message.from === me} key={message.id}>
                        <span className="chat-meta">
                          {message.from === me ? t(lang, "you") : message.name}
                        </span>
                        <p dir="auto">{message.text}</p>
                      </div>
                    ))}
                  {!breakout.messages.some((message) => message.groupId === group.id) && (
                    <p className="empty-note">{t(lang, "noChat")}</p>
                  )}
                </div>
                <form className="chat-compose" onSubmit={submit}>
                  <textarea
                    aria-label={L("Group message", "رسالة المجموعة")}
                    dir="auto"
                    rows={1}
                    maxLength={2000}
                    value={text}
                    disabled={!group.open}
                    onChange={(event) => setText(event.target.value)}
                    placeholder={t(lang, "message")}
                  />
                  <Button
                    size="icon"
                    aria-label={t(lang, "sendMessage")}
                    disabled={!text.trim() || !group.open}
                  >
                    <Send />
                  </Button>
                </form>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
