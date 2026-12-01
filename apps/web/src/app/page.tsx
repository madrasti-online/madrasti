"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [room, setRoom] = useState("demo-class");
  const [role, setRole] = useState<"teacher" | "student">("student");
  const [teacherCode, setTeacherCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Enter your name");
      return;
    }
    setBusy(true);
    try {
      const identity = `${role}-${name.trim().toLowerCase().replace(/\s+/g, "-")}`.slice(0, 64);
      const res = await fetch(`${API}/api/v1/modules/classroom/livekit/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room: room.trim() || "demo-class",
          identity,
          name: name.trim(),
          role,
          teacher_code: role === "teacher" ? teacherCode : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Join failed (${res.status})`);
      sessionStorage.setItem(
        "madrasti.livekit",
        JSON.stringify({
          token: data.token,
          url: data.url,
          room: data.room,
          name: data.name,
          role: data.role,
        }),
      );
      router.push(`/room/${encodeURIComponent(data.room)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Join failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0b1214] text-slate-50">
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 px-6 py-16">
        <div className="inline-flex w-fit rounded-2xl bg-black/60 px-3 py-2 ring-1 ring-white/10">
          <Image
            src="/madrasti-logo-white.png?v=2"
            alt="مدرستي — Madrasti"
            width={200}
            height={64}
            className="h-14 w-auto object-contain"
            priority
          />
        </div>
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-[#2aa8b8]">Madrasti Classroom</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight">Join a live class</h1>
          <p className="mt-2 text-slate-400">Webcam, mic, and screen share powered by LiveKit Cloud.</p>
        </div>

        <form onSubmit={onSubmit} className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <label className="block text-sm">
            <span className="text-slate-400">Your name</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ustadh Bilal"
              autoFocus
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-400">Room</span>
            <input
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              placeholder="demo-class"
            />
          </label>
          <fieldset className="flex gap-4 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="radio" checked={role === "student"} onChange={() => setRole("student")} />
              Student
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="radio" checked={role === "teacher"} onChange={() => setRole("teacher")} />
              Teacher
            </label>
          </fieldset>
          {role === "teacher" ? (
            <label className="block text-sm">
              <span className="text-slate-400">Teacher code</span>
              <input
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
                value={teacherCode}
                onChange={(e) => setTeacherCode(e.target.value)}
                placeholder="CLASSROOM_TEACHER_CODE"
                type="password"
              />
            </label>
          ) : null}
          {error ? <p className="text-sm text-rose-400">{error}</p> : null}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#2aa8b8] px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {busy ? "Connecting…" : "Enter class"}
          </button>
        </form>
      </div>
    </main>
  );
}
