import { useEffect, useRef, useState } from "react";
import type { Participant, Room } from "livekit-client";
import { BookOpenCheck, FileUp, Monitor, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { onMsg, sendMsg } from "./bus";
import {
  assignmentBoards,
  assignmentRecipients,
  canOpenAssignment,
  type Assignment,
  type BreakoutGroup,
} from "./collaboration";
import { readLesson } from "./documents";
import { isTeacher } from "./policy";
import { t, type Lang } from "./templates";
import { Whiteboard } from "./Whiteboard";

export function useAssignments(
  room: Room,
  isAdmin: boolean,
  groups: BreakoutGroup[],
  panelOpen: boolean,
) {
  const [items, setItems] = useState<Assignment[]>([]);
  const [pages, setPages] = useState<Record<string, number>>({});
  const [unread, setUnread] = useState(0);
  const [last, setLast] = useState<Assignment | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  const openRef = useRef(panelOpen);
  openRef.current = panelOpen;

  useEffect(
    () =>
      onMsg(room, (message, from) => {
        if (!from) return;
        const teacher = isTeacher(from.metadata);
        const me = room.localParticipant.identity;
        if (message.type === "assignment-request" && isAdmin) {
          const relevant = itemsRef.current.filter((item) =>
            assignmentRecipients(item, groupsRef.current).includes(from.identity),
          );
          for (const item of relevant)
            void sendMsg(room, { type: "assignment", assignment: item }, [from.identity]);
          return;
        }
        if (message.type === "assignment" && teacher && message["assignment"]) {
          const item = message["assignment"] as Assignment;
          if (
            !item.id ||
            !item.document ||
            !canOpenAssignment(item, me, isAdmin, groupsRef.current)
          )
            return;
          const isNew = !itemsRef.current.some((old) => old.id === item.id);
          setItems((current) => [...current.filter((old) => old.id !== item.id), item]);
          if (!isAdmin && isNew) {
            if (!openRef.current) setUnread((value) => value + 1);
            setLast(item);
          }
          return;
        }
        if (message.type === "assignment-remove" && teacher) {
          setItems((current) => current.filter((item) => item.id !== message["id"]));
          return;
        }
        if (message.type === "assignment-page") {
          const boardId = String(message["boardId"] || "");
          const item = itemsRef.current.find((assignment) =>
            assignmentBoards(assignment).includes(boardId),
          );
          if (
            !item ||
            (!teacher && !assignmentRecipients(item, groupsRef.current).includes(from.identity))
          )
            return;
          const page = Number(message["page"]);
          if (Number.isInteger(page) && page >= 0 && page < item.document.pages.length)
            setPages((current) => ({ ...current, [boardId]: page }));
        }
      }),
    [room, isAdmin],
  );

  useEffect(() => {
    const request = () => {
      if (!isAdmin) void sendMsg(room, { type: "assignment-request" }).catch(() => undefined);
    };
    if (room.state === "connected") request();
    room.on("connected", request);
    return () => {
      room.off("connected", request);
    };
  }, [room, isAdmin]);

  useEffect(() => {
    if (!isAdmin && room.state === "connected")
      void sendMsg(room, { type: "assignment-request" }).catch(() => undefined);
  }, [room, isAdmin, groups]);

  const create = async (
    title: string,
    document: Assignment["document"],
    studentIds: string[],
    groupId?: string,
  ) => {
    if (!isAdmin || (!studentIds.length && !groupId)) return;
    const item: Assignment = {
      id: crypto.randomUUID(),
      title: title.trim() || document.name,
      document,
      studentIds,
      ...(groupId ? { groupId } : {}),
      createdAt: Date.now(),
    };
    const recipients = assignmentRecipients(item, groups);
    await sendMsg(room, { type: "assignment", assignment: item }, recipients);
    setItems((current) => [...current, item]);
  };
  const remove = (id: string) => {
    if (!isAdmin) return;
    setItems((current) => current.filter((item) => item.id !== id));
    void sendMsg(room, { type: "assignment-remove", id });
  };
  const setPage = (boardId: string, page: number) => {
    setPages((current) => ({ ...current, [boardId]: page }));
    void sendMsg(room, { type: "assignment-page", boardId, page });
  };
  const clearUnread = () => setUnread(0);
  return {
    items,
    pages,
    pageFor: (boardId: string) => pages[boardId] || 0,
    setPage,
    create,
    remove,
    unread,
    clearUnread,
    last,
    clearLast: () => setLast(null),
  };
}
export type AssignmentState = ReturnType<typeof useAssignments>;

type PanelProps = {
  room: Room;
  isAdmin: boolean;
  lang: Lang;
  students: Participant[];
  groups: BreakoutGroup[];
  assignments: AssignmentState;
  onOpen: (assignment: Assignment, boardId: string) => void;
};

export function AssignmentsPanel({
  room,
  isAdmin,
  lang,
  students,
  groups,
  assignments,
  onOpen,
}: PanelProps) {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File>();
  const [selected, setSelected] = useState<string[]>([]);
  const [groupId, setGroupId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const L = (en: string, ar: string) => (lang === "en" ? en : ar);
  const me = room.localParticipant.identity;

  const create = async () => {
    if (!file || (!selected.length && !groupId)) {
      setError(
        L(
          "Choose a file and at least one student or group.",
          "اختر ملفًا وطالبًا واحدًا أو مجموعة على الأقل.",
        ),
      );
      return;
    }
    setBusy(true);
    setError("");
    try {
      const document = await readLesson(file);
      const group = groups.find((item) => item.id === groupId);
      await assignments.create(title, document, group ? [] : selected, group?.id);
      setTitle("");
      setFile(undefined);
      setSelected([]);
      setGroupId("");
      const input = window.document.getElementById("assignment-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : L("Could not create the assignment.", "تعذر إنشاء المهمة."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="collab-layout">
      {isAdmin && (
        <section className="settings-card">
          <h3>
            <FileUp size={16} />
            {L("Create an assignment", "إنشاء مهمة")}
          </h3>
          <input
            className="collab-input"
            aria-label={L("Assignment title", "عنوان المهمة")}
            maxLength={80}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={L("Assignment title", "عنوان المهمة")}
          />
          <label className="assignment-file">
            <FileUp size={18} />
            <span className="min-w-0 flex-1 truncate">
              {file?.name ||
                L("Choose PDF, document, slide or image", "اختر PDF أو مستندًا أو شريحة أو صورة")}
            </span>
            <input
              id="assignment-file"
              type="file"
              accept=".ppt,.pptx,.doc,.docx,.pdf,.txt,image/*"
              onChange={(event) => setFile(event.target.files?.[0])}
            />
          </label>
          <select
            className="collab-input"
            aria-label={L("Share one group board", "مشاركة سبورة مجموعة")}
            value={groupId}
            onChange={(event) => setGroupId(event.target.value)}
          >
            <option value="">{L("Individual student boards", "سبورات فردية للطلاب")}</option>
            {groups
              .filter((group) => group.open)
              .map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name} · {L("shared board", "سبورة مشتركة")}
                </option>
              ))}
          </select>
          {!groupId && (
            <div className="student-picker">
              {students.map((student) => (
                <label key={student.identity}>
                  <input
                    type="checkbox"
                    checked={selected.includes(student.identity)}
                    onChange={(event) =>
                      setSelected((current) =>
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
          )}
          <Button disabled={busy} onClick={() => void create()}>
            <BookOpenCheck />
            {busy ? L("Preparing…", "جارٍ التحضير…") : L("Send assignment", "إرسال المهمة")}
          </Button>
        </section>
      )}
      {error && (
        <p role="alert" className="lobby-err">
          {error}
        </p>
      )}
      {!assignments.items.length && (
        <p className="empty-note">{L("No assignments yet.", "لا توجد مهام بعد.")}</p>
      )}
      {assignments.items.map((item) => (
        <section className="assignment-card" key={item.id}>
          <div className="group-title">
            <span className="avatar">
              <BookOpenCheck size={15} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate">{item.title}</strong>
              <small className="block truncate">{item.document.name}</small>
            </span>
            {isAdmin && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={`${L("Delete", "حذف")} ${item.title}`}
                onClick={() => assignments.remove(item.id)}
              >
                <Trash2 />
              </Button>
            )}
          </div>
          {!isAdmin && (
            <Button
              variant="outline"
              onClick={() =>
                onOpen(
                  item,
                  assignmentBoards(item).find((id) => id.includes(me)) ||
                    assignmentBoards(item)[0]!,
                )
              }
            >
              <Monitor />
              {L("Open my workspace", "فتح مساحة العمل")}
            </Button>
          )}
          {isAdmin && (
            <div className="assignment-monitors">
              {assignmentBoards(item).map((boardId) => {
                const studentId = boardId.split(":student:")[1];
                const student = students.find((person) => person.identity === studentId);
                const page = assignments.pageFor(boardId);
                return (
                  <article className="assignment-monitor" key={boardId}>
                    <div>
                      <strong className="min-w-0 flex-1 truncate">
                        {student?.name ||
                          (item.groupId
                            ? groups.find((group) => group.id === item.groupId)?.name
                            : studentId)}
                      </strong>
                      <Button size="sm" variant="outline" onClick={() => onOpen(item, boardId)}>
                        <Monitor />
                        {t(lang, "open")}
                      </Button>
                    </div>
                    <Whiteboard
                      room={room}
                      me={me}
                      isAdmin
                      canDraw={false}
                      studentDraw={false}
                      lang={lang}
                      preview
                      boardId={boardId}
                      syncOwner={false}
                      page={{
                        key: `${item.document.name}#${page}`,
                        text: item.document.pages[page]?.text || "",
                        images: item.document.pages[page]?.images || [],
                      }}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
