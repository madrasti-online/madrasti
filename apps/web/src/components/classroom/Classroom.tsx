import { useEffect, useMemo, useRef, useState } from "react";
import "@livekit/components-styles";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  ParticipantTile,
  useTrackToggle,
  useTracks,
  useRoomContext,
  useLocalParticipant,
  useParticipants,
  useConnectionState,
} from "@livekit/components-react";
import { Track, RoomEvent, type LocalVideoTrack, type Participant } from "livekit-client";
import { useServerFn } from "@tanstack/react-start";
import {
  LogOut,
  Sparkles,
  LayoutTemplate,
  Unlock,
  Users,
  Settings2,
  MessageSquare,
  FileUp,
  Hand,
  MicOff,
  VideoOff,
  Video,
  Mic,
  X,
  Square,
  Circle,
  Shield,
  ScreenShare,
  UserX,
  Check,
  UsersRound,
  BookOpenCheck,
  PenTool,
  Download,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { controlClass } from "@/lib/classroom.functions";
import { Whiteboard } from "./Whiteboard";
import { sendMsg, onMsg } from "./bus";
import { TEMPLATES, t, type TemplateId, type Lang } from "./templates";
import { DEFAULT_CLASS, type ClassState, parseState, isTeacher, formatTime } from "./policy";
import { readLesson, type LessonDocument } from "./documents";
import { LessonViewer } from "./LessonViewer";
import { ChatPanel, useChat } from "./ChatPanel";
import { GroupsPanel, useBreakoutGroups } from "./GroupsPanel";
import { AssignmentsPanel, useAssignments } from "./AssignmentsPanel";
import {
  assignmentBoardId,
  canHearParticipant,
  type Assignment,
  type BreakoutGroup,
} from "./collaboration";
import { drawingAllowed } from "./policy";
type Action =
  | "init"
  | "state"
  | "sync-student"
  | "mute-all"
  | "cameras-off"
  | "microphones"
  | "cameras"
  | "screen-share"
  | "allow-talk"
  | "mute"
  | "camera-off"
  | "invite-camera"
  | "student-controls"
  | "remove"
  | "end"
  | "record-start"
  | "record-stop";
type Extra = {
  identity?: string;
  enabled?: boolean;
  template?: TemplateId;
  lang?: Lang;
  allowDraw?: boolean;
  microphone?: boolean;
  camera?: boolean;
  drawing?: boolean;
};
const allowed = (sources: number[] | undefined, source: number) =>
  Boolean(sources?.includes(source));
type Props = {
  token: string;
  url: string;
  name: string;
  isAdmin: boolean;
  lang: Lang;
  onLeave: () => void;
};
export default function Classroom(p: Props) {
  return (
    <LiveKitRoom
      token={p.token}
      serverUrl={p.url}
      connect
      video={p.isAdmin}
      audio={p.isAdmin}
      onDisconnected={p.onLeave}
      data-lk-theme="none"
      className="contents"
    >
      <TooltipProvider delayDuration={200}>
        <Inner {...p} />
      </TooltipProvider>
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}
function DockBtn({
  label,
  onClick,
  active,
  badge,
  danger,
  disabled,
  children,
}: {
  label: string;
  onClick?: () => void;
  active?: boolean;
  badge?: number;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="dock-btn"
          data-active={active}
          data-danger={danger}
          disabled={disabled}
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
        >
          {children}
          <span className="dock-label">{label}</span>
          {!!badge && <span className="count-badge dock-badge">{badge}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}
function Inner({ token, name, isAdmin, onLeave, lang: initialLang }: Props) {
  const room = useRoomContext();
  const participants = useParticipants();
  const control = useServerFn(controlClass);
  const { localParticipant } = useLocalParticipant();
  const connection = useConnectionState();
  const [state, setState] = useState<ClassState>(() => ({ ...DEFAULT_CLASS, startedAt: 0 }));
  const [lang, setLang] = useState<Lang>(initialLang);
  const [side, setSide] = useState<"people" | "chat" | null>("people");
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState("students");
  const [now, setNow] = useState(0);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hands, setHands] = useState<string[]>([]);
  const [raised, setRaised] = useState(false);
  const [invitation, setInvitation] = useState<"mic" | "camera" | null>(null);
  const [document, setDocument] = useState<LessonDocument | null>(null);
  const [page, setPage] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [groupSheet, setGroupSheet] = useState(false);
  const [assignmentSheet, setAssignmentSheet] = useState(false);
  const [monitorGroup, setMonitorGroup] = useState("");
  const [workspace, setWorkspace] = useState<{ assignment: Assignment; boardId: string } | null>(
    null,
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const documentRef = useRef(document);
  documentRef.current = document;
  const pageRef = useRef(page);
  pageRef.current = page;
  const chat = useChat(isAdmin, side === "chat");
  const breakout = useBreakoutGroups(room, isAdmin, groupSheet);
  const assignments = useAssignments(room, isAdmin, breakout.groups, assignmentSheet);
  const students = participants.filter((p) => !isTeacher(p.metadata));
  const activeHands = hands.filter((id) => students.some((p) => p.identity === id));
  const perms = localParticipant.permissions?.canPublishSources;
  const micAllowed = isAdmin || allowed(perms, 2);
  const camAllowed = isAdmin || allowed(perms, 1);
  const screenAllowed = isAdmin || allowed(perms, 3);
  const mainDrawAllowed = isAdmin || drawingAllowed(localParticipant.attributes, state.allowDraw);
  const assignmentDrawAllowed =
    isAdmin || drawingAllowed(localParticipant.attributes, state.allowDraw, true);
  const syncedStudents = useRef(new Set<string>());
  const run = async (action: Action, extra: Extra = {}) => {
    setBusy(true);
    setError("");
    try {
      const result = await control({ data: { token, room: room.name, action, ...extra } });
      setState(result.state);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Room action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!chat.last) return;
    const id = setTimeout(chat.clearLast, 6000);
    return () => clearTimeout(id);
  }, [chat.last]);
  useEffect(() => {
    const sync = () => {
      setState(parseState(room.metadata));
      setRecording(room.isRecording);
    };
    sync();
    room.on(RoomEvent.RoomMetadataChanged, sync);
    room.on(RoomEvent.RecordingStatusChanged, sync);
    const init = () => {
      sync();
      if (isAdmin) void run("init");
      else void sendMsg(room, { type: "lesson-request" });
    };
    if (room.state === "connected") init();
    room.on(RoomEvent.Connected, init);
    return () => {
      room.off(RoomEvent.RoomMetadataChanged, sync);
      room.off(RoomEvent.RecordingStatusChanged, sync);
      room.off(RoomEvent.Connected, init);
    };
  }, [room, isAdmin]);
  useEffect(() => {
    if (!isAdmin || connection !== "connected") return;
    const joining = participants.filter((p) => !isTeacher(p.metadata));
    const current = new Set(joining.map((p) => p.identity));
    for (const id of syncedStudents.current)
      if (!current.has(id)) syncedStudents.current.delete(id);
    for (const p of joining) {
      if (syncedStudents.current.has(p.identity)) continue;
      syncedStudents.current.add(p.identity);
      void control({
        data: { token, room: room.name, action: "sync-student", identity: p.identity },
      }).catch((e) => {
        syncedStudents.current.delete(p.identity);
        setError(e instanceof Error ? e.message : "Could not sync student permissions.");
      });
    }
  }, [isAdmin, room, participants, control, token, connection]);
  useEffect(() => {
    const applySubscriptions = () => {
      const viewer = isAdmin ? "teacher" : room.localParticipant.identity;
      for (const participant of room.remoteParticipants.values()) {
        const subscribe = canHearParticipant(
          breakout.groups,
          viewer,
          participant.identity,
          isTeacher(participant.metadata),
          monitorGroup,
        );
        for (const publication of participant.trackPublications.values()) {
          const media =
            publication.source === Track.Source.Microphone ||
            publication.source === Track.Source.Camera ||
            publication.source === Track.Source.ScreenShare ||
            publication.source === Track.Source.ScreenShareAudio;
          if (media) publication.setSubscribed(subscribe);
        }
      }
    };
    applySubscriptions();
    room.on(RoomEvent.TrackPublished, applySubscriptions);
    room.on(RoomEvent.ParticipantConnected, applySubscriptions);
    room.on(RoomEvent.ParticipantDisconnected, applySubscriptions);
    return () => {
      room.off(RoomEvent.TrackPublished, applySubscriptions);
      room.off(RoomEvent.ParticipantConnected, applySubscriptions);
      room.off(RoomEvent.ParticipantDisconnected, applySubscriptions);
    };
  }, [room, isAdmin, breakout.groups, monitorGroup, participants]);
  useEffect(
    () =>
      onMsg(room, (m, from) => {
        if (!from) return;
        const teacher = isTeacher(from.metadata);
        if (m.type === "hand" && isAdmin && !teacher)
          setHands((s) =>
            m["raised"]
              ? [...new Set([...s, from.identity])]
              : s.filter((id) => id !== from.identity),
          );
        if (m.type === "media-invite" && teacher) {
          setInvitation(m["source"] === "camera" ? "camera" : "mic");
          setRaised(false);
        }
        if (m.type === "lesson" && teacher) {
          setDocument(m["document"] as LessonDocument | null);
          setPage(Number(m["page"]) || 0);
        }
        if (m.type === "lesson-page" && teacher) setPage(Number(m["page"]) || 0);
        if (m.type === "lesson-request" && isAdmin && documentRef.current)
          void sendMsg(
            room,
            { type: "lesson", document: documentRef.current, page: pageRef.current },
            [from.identity],
          );
      }),
    [room, isAdmin],
  );
  const upload = async (file?: File) => {
    if (!file || !isAdmin) return;
    setUploading(true);
    setError("");
    try {
      const doc = await readLesson(file);
      await sendMsg(room, { type: "lesson", document: doc, page: 0 });
      setDocument(doc);
      setPage(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };
  const invite = async (identity: string, source: "mic" | "camera") => {
    if (await run(source === "mic" ? "allow-talk" : "invite-camera", { identity })) {
      await sendMsg(room, { type: "media-invite", source }, [identity]);
      setHands((s) => s.filter((id) => id !== identity));
    }
  };
  const toggleHand = async () => {
    await sendMsg(room, { type: "hand", raised: !raised });
    setRaised(!raised);
  };
  const openSide = (v: "people" | "chat") => setSide((s) => (s === v ? null : v));
  const openChatWith = (id: string) => {
    chat.setActive(id);
    setSide("chat");
    chat.clearLast();
  };
  const interruptGroup = async (group: BreakoutGroup) => {
    setMonitorGroup(group.id);
    for (const identity of group.members)
      await run("student-controls", { identity, microphone: false });
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
    } catch {
      setError(
        L(
          "Allow microphone access to speak to the group.",
          "اسمح بالوصول إلى الميكروفون للتحدث إلى المجموعة.",
        ),
      );
      return;
    }
    await sendMsg(
      room,
      {
        type: "group-notice",
        groupId: group.id,
        text: L("Your teacher is speaking to this group.", "المعلم يتحدث إلى هذه المجموعة."),
      },
      group.members,
    );
  };
  const studentRow = (p: Participant) => (
    <StudentRow
      key={p.identity}
      participant={p}
      lang={lang}
      raised={activeHands.includes(p.identity)}
      unread={chat.unread[p.identity] || 0}
      busy={busy}
      drawAllowed={drawingAllowed(p.attributes, state.allowDraw)}
      onChat={() => {
        setSettings(false);
        openChatWith(p.identity);
      }}
      onMedia={(source, enabled) => {
        if (enabled) void invite(p.identity, source);
        else void run(source === "mic" ? "mute" : "camera-off", { identity: p.identity });
      }}
      onDrawing={(enabled) =>
        void run("student-controls", { identity: p.identity, drawing: enabled })
      }
      onRemove={() => {
        if (window.confirm(L(`Remove ${p.name} from class?`, `إخراج ${p.name} من الفصل؟`)))
          void run("remove", { identity: p.identity });
      }}
    />
  );
  const L = (en: string, ar: string) => (lang === "en" ? en : ar);
  return (
    <div
      data-template={state.template}
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang}
      className="classroom"
    >
      <header className="session-header">
        <span className="session-name">
          <Shield size={18} />
          <span className="truncate">{L("Live Classroom", "الفصل المباشر")}</span>
        </span>
        <span className="live-pill">
          <span className="live-dot" />
          {connection === "connected"
            ? `${t(lang, "live")} · ${formatTime(state.startedAt || now, now)}`
            : connection === "reconnecting"
              ? t(lang, "reconnecting")
              : t(lang, "connecting")}
        </span>
        {(recording || state.recordingWanted) && (
          <span className="recording-status" data-recording={recording}>
            <Circle size={9} />
            {recording ? t(lang, "recording") : t(lang, "notRecording")}
          </span>
        )}
        <span className="flex-1" />
        <span className="hidden sm:inline text-sm opacity-80 truncate">
          {name} · {isAdmin ? t(lang, "teacher") : t(lang, "student")}
        </span>
        <div className="lang-toggle" role="group" aria-label={t(lang, "language")}>
          <button type="button" data-active={lang === "en"} onClick={() => setLang("en")}>
            EN
          </button>
          <button type="button" data-active={lang === "ar"} onClick={() => setLang("ar")}>
            ع
          </button>
        </div>
      </header>
      <input
        type="file"
        hidden
        ref={fileRef}
        accept=".ppt,.pptx,.doc,.docx,.pdf,.txt,image/*"
        onChange={(e) => {
          void upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="notice-stack">
        {error && (
          <div role="alert" className="class-notice" data-tone="error">
            {error}
            <Button
              size="icon"
              variant="ghost"
              aria-label="Dismiss error"
              onClick={() => setError("")}
            >
              <X />
            </Button>
          </div>
        )}
        {invitation && (
          <div className="class-notice">
            {invitation === "mic"
              ? L("Your teacher allowed you to speak.", "سمح لك المعلم بالكلام.")
              : L(
                  "Your teacher invited you to turn on your camera.",
                  "دعاك المعلم لتشغيل الكاميرا.",
                )}
            <Button
              size="sm"
              onClick={async () => {
                try {
                  if (invitation === "mic") await room.localParticipant.setMicrophoneEnabled(true);
                  else await room.localParticipant.setCameraEnabled(true);
                  setInvitation(null);
                } catch {
                  setError(
                    L(
                      "Device permission denied. Check your browser settings.",
                      "تم رفض الإذن. تحقق من إعدادات المتصفح.",
                    ),
                  );
                }
              }}
            >
              {invitation === "mic" ? t(lang, "mic") : t(lang, "cam")}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Decline invitation"
              onClick={() => setInvitation(null)}
            >
              <X />
            </Button>
          </div>
        )}
        {!isAdmin && raised && (
          <div className="class-notice" data-tone="hand" role="status">
            <Hand size={17} />
            <span className="flex-1">{t(lang, "handRaised")}</span>
            <Button size="sm" variant="outline" onClick={() => void toggleHand()}>
              {t(lang, "lower")}
            </Button>
          </div>
        )}
        {chat.last && (
          <div className="class-notice" data-tone="chat">
            <MessageSquare size={16} />
            <span className="min-w-0 truncate">
              <strong>
                {t(lang, "newMsg")} {chat.last.name}:
              </strong>{" "}
              {chat.last.text}
            </span>
            <Button size="sm" onClick={() => openChatWith(chat.last!.from)}>
              {t(lang, "open")}
            </Button>
            <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={chat.clearLast}>
              <X />
            </Button>
          </div>
        )}
        {breakout.notice && (
          <div className="class-notice" data-tone="hand">
            <UsersRound size={16} />
            <span className="flex-1">{breakout.notice}</span>
            <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={breakout.clearNotice}>
              <X />
            </Button>
          </div>
        )}
        {assignments.last && (
          <div className="class-notice" data-tone="chat">
            <BookOpenCheck size={16} />
            <span className="min-w-0 flex-1 truncate">
              <strong>{t(lang, "newAssignment")}:</strong> {assignments.last.title}
            </span>
            <Button
              size="sm"
              onClick={() => {
                const item = assignments.last!;
                setWorkspace({
                  assignment: item,
                  boardId: assignmentBoardId(item, room.localParticipant.identity),
                });
                assignments.clearLast();
              }}
            >
              {t(lang, "open")}
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Dismiss"
              onClick={assignments.clearLast}
            >
              <X />
            </Button>
          </div>
        )}
      </div>
      <main className="classroom-grid" data-side={!!side}>
        <section className="panel board-panel">
          {workspace ? (
            (() => {
              const item = workspace.assignment;
              const boardId = workspace.boardId;
              const currentPage = assignments.pageFor(boardId);
              return (
                <LessonViewer
                  document={item.document}
                  page={currentPage}
                  lang={lang}
                  isAdmin={isAdmin}
                  canNavigate
                  canClose
                  onPage={(n) => assignments.setPage(boardId, n)}
                  onClose={() => setWorkspace(null)}
                >
                  <Whiteboard
                    key={boardId}
                    room={room}
                    me={room.localParticipant.identity}
                    isAdmin={isAdmin}
                    canDraw={assignmentDrawAllowed}
                    studentDraw={assignmentDrawAllowed}
                    lang={lang}
                    canDownload={isAdmin || state.allowDownload}
                    boardId={boardId}
                    syncOwner={!isAdmin}
                    page={{
                      key: `${item.document.name}#${currentPage}`,
                      text: item.document.pages[currentPage]?.text ?? "",
                      images: item.document.pages[currentPage]?.images ?? [],
                    }}
                  />
                </LessonViewer>
              );
            })()
          ) : document ? (
            <LessonViewer
              document={document}
              page={page}
              lang={lang}
              isAdmin={isAdmin}
              onPage={(n) => {
                setPage(n);
                void sendMsg(room, { type: "lesson-page", page: n });
              }}
              onClose={() => {
                setDocument(null);
                void sendMsg(room, { type: "lesson", document: null, page: 0 });
              }}
            >
              <Whiteboard
                room={room}
                me={room.localParticipant.identity}
                isAdmin={isAdmin}
                canDraw={mainDrawAllowed}
                studentDraw={mainDrawAllowed}
                lang={lang}
                canDownload={isAdmin || state.allowDownload}
                page={{
                  key: `${document.name}#${page}`,
                  text: document.pages[page]?.text ?? "",
                  images: document.pages[page]?.images ?? [],
                }}
              />
            </LessonViewer>
          ) : (
            <Whiteboard
              room={room}
              me={room.localParticipant.identity}
              isAdmin={isAdmin}
              canDraw={mainDrawAllowed}
              studentDraw={mainDrawAllowed}
              lang={lang}
              canDownload={isAdmin || state.allowDownload}
            />
          )}
        </section>
        {side && (
          <aside className="panel side-panel">
            <div className="side-tabs">
              <button
                type="button"
                data-active={side === "people"}
                onClick={() => setSide("people")}
              >
                <Users size={15} />
                {t(lang, "people")} <span className="tab-count">{participants.length}</span>
              </button>
              <button type="button" data-active={side === "chat"} onClick={() => setSide("chat")}>
                <MessageSquare size={15} />
                {t(lang, "chat")}
                {chat.total > 0 && <span className="count-badge">{chat.total}</span>}
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="ms-auto"
                aria-label={t(lang, "close")}
                onClick={() => setSide(null)}
              >
                <X />
              </Button>
            </div>
            <div className="side-body" hidden={side !== "people"}>
              <div className="people-body">
                {isAdmin && (
                  <>
                    {activeHands.length > 0 && (
                      <div className="settings-card" data-tone="gold">
                        <h3>
                          <Hand size={15} />
                          {t(lang, "handsUp")} · {activeHands.length}
                        </h3>
                        {activeHands.map((id) => {
                          const student = students.find((p) => p.identity === id);
                          if (!student) return null;
                          return (
                            <div className="hand-request" key={id}>
                              <span className="avatar">
                                {initials(student.name || student.identity)}
                              </span>
                              <strong className="min-w-0 flex-1 truncate">
                                {student.name || student.identity}
                              </strong>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openChatWith(student.identity)}
                              >
                                <MessageSquare />
                                {t(lang, "chat")}
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => void invite(id, "mic")}
                              >
                                <Mic />
                                {t(lang, "allowMic")}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="settings-card">
                      <h3>
                        <Users size={15} />
                        {t(lang, "students")} · {students.length}
                      </h3>
                      {!students.length && <p className="empty-note">{t(lang, "noStudents")}</p>}
                      {students.map(studentRow)}
                    </div>
                  </>
                )}
                <VideoGrid lang={lang} />
              </div>
            </div>
            <div className="side-body" hidden={side !== "chat"}>
              <ChatPanel lang={lang} isAdmin={isAdmin} chat={chat} />
            </div>
          </aside>
        )}
      </main>
      <footer className="dock" aria-label="Classroom controls">
        <div className="dock-group">
          <MediaToggle
            source={Track.Source.Microphone}
            locked={!micAllowed}
            label={t(lang, "mic")}
            offReason={t(lang, "mediaOff")}
          />
          <MediaToggle
            source={Track.Source.Camera}
            locked={!camAllowed}
            label={t(lang, "cam")}
            offReason={t(lang, "mediaOff")}
          />
          <BackgroundPicker lang={lang} />
          <MediaToggle
            source={Track.Source.ScreenShare}
            locked={!screenAllowed}
            label={t(lang, "screen")}
            offReason={t(lang, "mediaOff")}
          />
        </div>
        <div className="dock-group">
          {!isAdmin && (
            <DockBtn
              label={raised ? t(lang, "lower") : t(lang, "raise")}
              active={raised}
              onClick={() => void toggleHand()}
            >
              <Hand />
            </DockBtn>
          )}
          {isAdmin && (
            <DockBtn
              label={uploading ? "…" : t(lang, "uploadLesson")}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <FileUp />
            </DockBtn>
          )}
          <DockBtn
            label={t(lang, "people")}
            active={side === "people"}
            badge={isAdmin ? activeHands.length : 0}
            onClick={() => openSide("people")}
          >
            <Users />
          </DockBtn>
          <DockBtn
            label={t(lang, "chat")}
            active={side === "chat"}
            badge={chat.total}
            onClick={() => openSide("chat")}
          >
            <MessageSquare />
          </DockBtn>
          <DockBtn
            label={t(lang, "groups")}
            active={groupSheet}
            badge={breakout.total}
            onClick={() => setGroupSheet(true)}
          >
            <UsersRound />
          </DockBtn>
          <DockBtn
            label={t(lang, "assignments")}
            active={assignmentSheet}
            badge={assignments.unread}
            onClick={() => {
              setAssignmentSheet(true);
              assignments.clearUnread();
            }}
          >
            <BookOpenCheck />
          </DockBtn>
          {isAdmin && (
            <DockBtn
              label={t(lang, "settings")}
              active={settings}
              badge={activeHands.length}
              onClick={() => setSettings(true)}
            >
              <Settings2 />
            </DockBtn>
          )}
        </div>
        <div className="dock-group">
          <DockBtn
            label={t(lang, "leave")}
            danger
            onClick={() => {
              void room.disconnect();
              onLeave();
            }}
          >
            <LogOut />
          </DockBtn>
        </div>
      </footer>
      <Sheet open={groupSheet} onOpenChange={setGroupSheet}>
        <SheetContent
          side={lang === "ar" ? "left" : "right"}
          className="settings-sheet collab-sheet"
          dir={lang === "ar" ? "rtl" : "ltr"}
          data-template={state.template}
        >
          <SheetHeader>
            <SheetTitle className="settings-title">
              <UsersRound size={18} />
              {t(lang, "groups")}
            </SheetTitle>
          </SheetHeader>
          <div className="settings-body">
            <GroupsPanel
              room={room}
              isAdmin={isAdmin}
              lang={lang}
              students={students}
              breakout={breakout}
              busy={busy}
              monitorGroup={monitorGroup}
              onMonitor={setMonitorGroup}
              onInterrupt={(group) => void interruptGroup(group)}
              onActivate={(group) => {
                for (const identity of group.members)
                  void run("student-controls", { identity, microphone: true, camera: true });
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
      <Sheet open={assignmentSheet} onOpenChange={setAssignmentSheet}>
        <SheetContent
          side={lang === "ar" ? "left" : "right"}
          className="settings-sheet collab-sheet"
          dir={lang === "ar" ? "rtl" : "ltr"}
          data-template={state.template}
        >
          <SheetHeader>
            <SheetTitle className="settings-title">
              <BookOpenCheck size={18} />
              {t(lang, "assignments")}
            </SheetTitle>
          </SheetHeader>
          <div className="settings-body">
            <AssignmentsPanel
              room={room}
              isAdmin={isAdmin}
              lang={lang}
              students={students}
              groups={breakout.groups}
              assignments={assignments}
              onOpen={(assignment, boardId) => {
                setWorkspace({ assignment, boardId });
                setAssignmentSheet(false);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
      {isAdmin && (
        <Sheet open={settings} onOpenChange={setSettings}>
          <SheetContent
            side={lang === "ar" ? "left" : "right"}
            className="settings-sheet"
            dir={lang === "ar" ? "rtl" : "ltr"}
            data-template={state.template}
          >
            <SheetHeader>
              <SheetTitle className="settings-title">
                <Settings2 size={18} />
                {t(lang, "settings")}
              </SheetTitle>
            </SheetHeader>
            <Tabs value={tab} onValueChange={setTab} className="flex-1 min-h-0 flex flex-col">
              <TabsList className="grid grid-cols-3 w-full">
                <TabsTrigger value="students">
                  {t(lang, "students")}
                  {activeHands.length > 0 && (
                    <span className="count-badge ms-1">{activeHands.length}</span>
                  )}
                </TabsTrigger>
                <TabsTrigger value="perms">{t(lang, "permissions")}</TabsTrigger>
                <TabsTrigger value="class">{t(lang, "classTab")}</TabsTrigger>
              </TabsList>
              <TabsContent value="students" className="settings-body">
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" disabled={busy} onClick={() => void run("mute-all")}>
                    <MicOff />
                    {t(lang, "muteAll")}
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void run("cameras-off")}>
                    <VideoOff />
                    {t(lang, "camsOff")}
                  </Button>
                </div>
                {activeHands.length > 0 && (
                  <div className="settings-card" data-tone="gold">
                    <h3>
                      <Hand size={15} />
                      {t(lang, "handsUp")} · {activeHands.length}
                    </h3>
                    {activeHands.map((id) => {
                      const student = students.find((p) => p.identity === id);
                      if (!student) return null;
                      return (
                        <div className="hand-request" key={id}>
                          <span className="avatar">
                            {initials(student.name || student.identity)}
                          </span>
                          <strong className="min-w-0 flex-1 truncate">
                            {student.name || student.identity}
                          </strong>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSettings(false);
                              openChatWith(id);
                            }}
                          >
                            <MessageSquare />
                            {t(lang, "chat")}
                          </Button>
                          <Button size="sm" disabled={busy} onClick={() => void invite(id, "mic")}>
                            <Mic />
                            {t(lang, "allowMic")}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Dismiss speaking request"
                            onClick={() => setHands((s) => s.filter((x) => x !== id))}
                          >
                            <X />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="settings-card">
                  <h3>
                    <Users size={15} />
                    {t(lang, "students")} · {students.length}
                  </h3>
                  {!students.length && <p className="empty-note">{t(lang, "noStudents")}</p>}
                  {students.map(studentRow)}
                </div>
              </TabsContent>
              <TabsContent value="perms" className="settings-body">
                <div className="settings-card">
                  {(
                    [
                      { key: "microphones", label: t(lang, "studentMics"), icon: Mic },
                      { key: "cameras", label: t(lang, "studentCams"), icon: Video },
                      { key: "screenShare", label: t(lang, "studentScreens"), icon: ScreenShare },
                      { key: "allowDraw", label: t(lang, "studentDraw"), icon: Unlock },
                      { key: "allowDownload", label: t(lang, "studentDownload"), icon: Download },
                    ] as const
                  ).map((item) => (
                    <label className="perm-row" key={item.key}>
                      <item.icon size={17} />
                      <span className="flex-1">{item.label}</span>
                      <Switch
                        checked={state[item.key]}
                        disabled={busy}
                        onCheckedChange={(v) =>
                          void (item.key === "allowDraw" || item.key === "allowDownload"
                            ? run("state", { [item.key]: v })
                            : run(item.key === "screenShare" ? "screen-share" : item.key, {
                                enabled: v,
                              }))
                        }
                      />
                    </label>
                  ))}
                </div>
              </TabsContent>
              <TabsContent value="class" className="settings-body">
                <div className="settings-card">
                  <h3>
                    <LayoutTemplate size={15} />
                    {t(lang, "look")}
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {Object.entries(TEMPLATES).map(([id, tpl]) => (
                      <button
                        key={id}
                        type="button"
                        className="look-opt"
                        data-template={id}
                        data-active={state.template === id}
                        onClick={() => void run("state", { template: id as TemplateId })}
                      >
                        <span className="look-swatch" />
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="settings-card">
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    <FileUp />
                    {uploading ? "…" : t(lang, "uploadLesson")}
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void run(state.recordingWanted ? "record-stop" : "record-start")}
                  >
                    {state.recordingWanted ? <Square /> : <Circle />}
                    {state.recordingWanted ? t(lang, "stopRec") : t(lang, "startRec")}
                  </Button>
                </div>
                <Button
                  variant="destructive"
                  className="w-full"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(L("End this class for everyone?", "إنهاء الفصل للجميع؟")))
                      void run("end");
                  }}
                >
                  <LogOut />
                  {t(lang, "endClass")}
                </Button>
              </TabsContent>
            </Tabs>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";
function StudentRow({
  participant: p,
  lang,
  raised,
  unread,
  busy,
  drawAllowed,
  onChat,
  onMedia,
  onDrawing,
  onRemove,
}: {
  participant: Participant;
  lang: Lang;
  raised: boolean;
  unread: number;
  busy: boolean;
  drawAllowed: boolean;
  onChat: () => void;
  onMedia: (source: "mic" | "camera", enabled: boolean) => void;
  onDrawing: (enabled: boolean) => void;
  onRemove: () => void;
}) {
  const micAllowed = p.attributes["microphones"] !== "false";
  const camAllowed = p.attributes["cameras"] !== "false";
  return (
    <div className="student-row" data-hand={raised}>
      <div className="student-main">
        <span className="avatar">{initials(p.name || p.identity)}</span>
        <strong className="min-w-0 flex-1 truncate">{p.name || p.identity}</strong>
        {raised && (
          <span className="hand-chip">
            <Hand size={13} />
            {t(lang, "raise")}
          </span>
        )}
      </div>
      <div className="student-actions">
        <Button size="sm" variant="outline" className="relative" onClick={onChat}>
          <MessageSquare />
          {t(lang, "chat")}
          {unread > 0 && <span className="count-badge">{unread}</span>}
        </Button>
        <IconAct
          label={`${t(lang, "leave")} ${p.name || p.identity}`}
          danger
          disabled={busy}
          onClick={onRemove}
        >
          <UserX />
        </IconAct>
      </div>
      <div className="student-permissions" aria-label={`${p.name || p.identity} permissions`}>
        <button
          type="button"
          className="student-toggle"
          data-enabled={micAllowed}
          aria-pressed={micAllowed}
          aria-label={t(lang, "mic")}
          title={t(lang, "mic")}
          disabled={busy}
          onClick={() => onMedia("mic", !micAllowed)}
        >
          {micAllowed ? <Mic /> : <MicOff />}
          <strong>{micAllowed ? t(lang, "enabled") : t(lang, "disabled")}</strong>
        </button>
        <button
          type="button"
          className="student-toggle"
          data-enabled={camAllowed}
          aria-pressed={camAllowed}
          aria-label={t(lang, "cam")}
          title={t(lang, "cam")}
          disabled={busy}
          onClick={() => onMedia("camera", !camAllowed)}
        >
          {camAllowed ? <Video /> : <VideoOff />}
          <strong>{camAllowed ? t(lang, "enabled") : t(lang, "disabled")}</strong>
        </button>
        <button
          type="button"
          className="student-toggle"
          data-enabled={drawAllowed}
          aria-pressed={drawAllowed}
          aria-label={t(lang, "drawing")}
          title={t(lang, "drawing")}
          disabled={busy}
          onClick={() => onDrawing(!drawAllowed)}
        >
          <PenTool />
          <strong>{drawAllowed ? t(lang, "enabled") : t(lang, "disabled")}</strong>
        </button>
      </div>
    </div>
  );
}
function IconAct({
  label,
  onClick,
  disabled,
  danger,
  badge,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  badge?: number;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className="relative h-8 w-8"
          data-danger={danger}
          disabled={disabled}
          aria-label={label}
          onClick={onClick}
        >
          {children}
          {!!badge && <span className="count-badge dock-badge">{badge}</span>}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
type MediaSource = Track.Source.Microphone | Track.Source.Camera | Track.Source.ScreenShare;
function MediaToggle({
  source,
  locked,
  label,
  offReason,
}: {
  source: MediaSource;
  locked: boolean;
  label: string;
  offReason: string;
}) {
  const { buttonProps, enabled, pending } = useTrackToggle({ source });
  const Icon =
    source === Track.Source.Microphone
      ? enabled
        ? Mic
        : MicOff
      : source === Track.Source.Camera
        ? enabled
          ? Video
          : VideoOff
        : ScreenShare;
  return (
    <button
      {...buttonProps}
      type="button"
      className="dock-btn lk-button"
      aria-label={label}
      disabled={locked || pending}
      title={locked ? offReason : label}
      data-blocked={locked}
    >
      <Icon />
      <span className="dock-label">{label}</span>
    </button>
  );
}
function VideoGrid({ lang }: { lang: Lang }) {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const sorted = useMemo(
    () =>
      [...tracks].sort((a, b) => {
        const rank = (x: typeof a) =>
          x.source === Track.Source.ScreenShare ? 0 : isTeacher(x.participant.metadata) ? 1 : 2;
        return rank(a) - rank(b);
      }),
    [tracks],
  );
  return (
    <div className="video-list">
      {sorted.map((tr) => (
        <div
          key={`${tr.participant.identity}-${tr.source}`}
          className="video-tile"
          data-admin={isTeacher(tr.participant.metadata)}
        >
          <ParticipantTile trackRef={tr} />
          {isTeacher(tr.participant.metadata) && (
            <span className="tile-badge">{t(lang, "teacher")}</span>
          )}
        </div>
      ))}
    </div>
  );
}
const BGS = [
  { id: "none" },
  { id: "blurLight", blur: 6 },
  { id: "blurStrong", blur: 18 },
  { id: "mosque", img: `${import.meta.env.BASE_URL}images/bg-mosque.jpg` },
  { id: "library", img: `${import.meta.env.BASE_URL}images/bg-library.jpg` },
  { id: "classroom", img: `${import.meta.env.BASE_URL}images/bg-classroom.jpg` },
] as const;

function BackgroundPicker({ lang }: { lang: Lang }) {
  const { localParticipant, isCameraEnabled } = useLocalParticipant();
  const [active, setActive] = useState("none");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const apply = async (opt: { id: string; blur?: number; img?: string }) => {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track as
      LocalVideoTrack | undefined;
    if (!track) return;
    setBusy(true);
    try {
      const mod = await import("@livekit/track-processors");
      if (!mod.supportsBackgroundProcessors()) {
        alert(t(lang, "noCamSupport"));
        return;
      }
      await track.stopProcessor();
      if (opt.blur) await track.setProcessor(mod.BackgroundBlur(opt.blur));
      else if (opt.img) await track.setProcessor(mod.VirtualBackground(opt.img));
      setActive(opt.id);
    } catch (e) {
      console.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="dock-btn"
          disabled={!isCameraEnabled || busy}
          aria-label={t(lang, "bg")}
          title={
            !isCameraEnabled
              ? lang === "en"
                ? "Turn on your camera first"
                : "شغّل الكاميرا أولًا"
              : undefined
          }
        >
          <Sparkles />
          <span className="dock-label">{t(lang, "bg")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        collisionPadding={12}
        className="bg-pop"
        style={{
          width: "min(36rem, calc(100vw - 1.5rem))",
          maxHeight: "min(75vh, 36rem)",
          overflowY: "auto",
        }}
      >
        <p className="bg-pop-title">{t(lang, "bg")}</p>
        <div className="grid grid-cols-2 gap-3">
          {BGS.map((b) => (
            <button
              type="button"
              key={b.id}
              className="bg-opt"
              data-active={active === b.id}
              onClick={() => void apply(b)}
            >
              {"img" in b ? (
                <img src={b.img} alt={b.id} loading="lazy" width={1280} height={720} />
              ) : (
                <span>{b.id === "none" ? t(lang, "none") : t(lang, b.id)}</span>
              )}
              {active === b.id && <Check className="bg-check" />}
            </button>
          ))}
          <button type="button" className="bg-opt" onClick={() => fileRef.current?.click()}>
            <span>{t(lang, "upload")}</span>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void apply({ id: "custom", img: URL.createObjectURL(f) });
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
