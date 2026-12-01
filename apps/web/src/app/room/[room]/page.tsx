"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ControlBar,
  GridLayout,
  LiveKitRoom,
  ParticipantTile,
  RoomAudioRenderer,
  useTracks,
} from "@livekit/components-react";
import "@livekit/components-styles";
import { Track } from "livekit-client";
import { RoomSidebar } from "@/components/classroom/RoomSidebar";

type Session = {
  token: string;
  url: string;
  room: string;
  name: string;
  role: string;
};

function Stage() {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  return (
    <GridLayout tracks={tracks} className="h-full min-h-[420px]">
      <ParticipantTile />
    </GridLayout>
  );
}

function RoomInner() {
  const params = useParams<{ room: string }>();
  const search = useSearchParams();
  const [session, setSession] = useState<Session | null>(null);
  const roomName = useMemo(() => decodeURIComponent(String(params.room || "")), [params.room]);

  useEffect(() => {
    const qToken = search.get("token");
    const qUrl = search.get("url");
    if (qToken && qUrl) {
      const next: Session = {
        token: qToken,
        url: qUrl,
        room: roomName,
        name: search.get("name") || "Guest",
        role: search.get("role") || "student",
      };
      sessionStorage.setItem("madrasti.livekit", JSON.stringify(next));
      setSession(next);
      return;
    }
    const raw = sessionStorage.getItem("madrasti.livekit");
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Session;
      if (parsed.room === roomName && parsed.token && parsed.url) setSession(parsed);
    } catch {
      /* ignore */
    }
  }, [roomName, search]);

  if (!session) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0b1214] px-6 text-slate-50">
        <h1 className="text-2xl font-semibold">No join token</h1>
        <p className="text-slate-400">Start from the classroom lobby or hub Live classes to enter {roomName}.</p>
        <Link href="/" className="rounded-lg bg-[#2aa8b8] px-4 py-2 text-sm font-semibold text-slate-950">
          Back to join
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b1214] text-slate-50">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#2aa8b8]">Live class</p>
            <h1 className="text-2xl font-semibold">{session.room}</h1>
            <p className="text-sm text-slate-400">
              {session.name} · {session.role}
            </p>
          </div>
          <Link href="/" className="rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200">
            Leave lobby
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
          <LiveKitRoom
            token={session.token}
            serverUrl={session.url}
            connect
            video
            audio
            className="lk-madrasti flex min-h-[70vh] flex-col"
            onDisconnected={() => sessionStorage.removeItem("madrasti.livekit")}
          >
            <div className="flex flex-1 flex-col lg:flex-row">
              <div className="min-w-0 flex-1 p-2">
                <Stage />
              </div>
              <RoomSidebar role={session.role} />
            </div>
            <RoomAudioRenderer />
            <ControlBar variation="minimal" />
          </LiveKitRoom>
        </div>
      </div>
    </main>
  );
}

export default function RoomPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[#0b1214] text-slate-300">Loading room…</main>}>
      <RoomInner />
    </Suspense>
  );
}
