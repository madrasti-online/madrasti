import { useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { tx } from "@/lib/i18n";

type Recitation = {
  id: number;
  surah: number;
  ayah_from: number;
  ayah_to: number;
  status: string;
  student_audio_url?: string | null;
  muhaffiz_audio_url?: string | null;
  tajweed_notes?: string | null;
  track?: string;
};

async function quranJson<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE}/modules/quran${path}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as { detail?: string }).detail || `HTTP ${res.status}`;
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return data as T;
}

async function playPrivate(path: string | null | undefined) {
  if (!path) return;
  const token = getAccessToken();
  const res = await fetch(path.startsWith("http") ? path : `${API_BASE.replace(/\/api\/v1$/, "")}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Could not play recording");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.onended = () => URL.revokeObjectURL(url);
  await audio.play();
}

export function StudentRecitationPanel() {
  const [rows, setRows] = useState<Recitation[]>([]);
  const [credits, setCredits] = useState(0);
  const [track, setTrack] = useState("self_study");
  const [muhaffiz, setMuhaffiz] = useState<Array<{ id: number; display_name: string }>>([]);
  const [muhaffizId, setMuhaffizId] = useState("");
  const [surah, setSurah] = useState(1);
  const [ayahFrom, setAyahFrom] = useState(1);
  const [ayahTo, setAyahTo] = useState(1);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);

  const load = async () => {
    const mine = await quranJson<{
      recitations: Recitation[];
      remaining_recitation_reviews: number;
      track: string;
    }>("/recitations/mine");
    setRows(mine.recitations || []);
    setCredits(Number(mine.remaining_recitation_reviews || 0));
    setTrack(mine.track || "self_study");
    const list = await quranJson<{ muhaffiz: Array<{ id: number; display_name: string }> }>("/muhaffiz");
    setMuhaffiz(list.muhaffiz || []);
  };

  useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const start = async () => {
    setError("");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mr = new MediaRecorder(stream);
    chunks.current = [];
    mr.ondataavailable = (ev) => {
      if (ev.data.size) chunks.current.push(ev.data);
    };
    mediaRef.current = mr;
    (mr as MediaRecorder & { _stream?: MediaStream })._stream = stream;
    mr.start();
    setRecording(true);
  };

  const stopAndSend = async () => {
    const mr = mediaRef.current;
    if (!mr) return;
    await new Promise<void>((resolve) => {
      mr.onstop = () => {
        (mr as MediaRecorder & { _stream?: MediaStream })._stream?.getTracks().forEach((t) => t.stop());
        resolve();
      };
      mr.stop();
    });
    setRecording(false);
    const fd = new FormData();
    fd.append("file", new Blob(chunks.current, { type: "audio/webm" }), "recitation.webm");
    fd.append("surah", String(surah));
    fd.append("ayah_from", String(ayahFrom));
    fd.append("ayah_to", String(ayahTo));
    if (muhaffizId) fd.append("muhaffiz_id", muhaffizId);
    try {
      await quranJson("/recitations", { method: "POST", body: fd });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-3xl border border-[#dce7e3] bg-white p-5">
        <h2 className="text-xl font-extrabold">{tx("Send a recitation", "أرسل تلاوة")}</h2>
        <p className="mt-1 text-sm text-[#5d746c]">
          {tx("Track", "المسار")}: {track.replaceAll("_", " ")} · {tx("Review credits", "رصيد المراجعات")}: {credits}
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <label className="text-sm font-semibold">
            {tx("Surah", "السورة")}
            <input className="mt-1 w-full rounded-xl border p-2" type="number" min={1} max={114} value={surah} onChange={(e) => setSurah(Number(e.target.value))} />
          </label>
          <label className="text-sm font-semibold">
            {tx("From", "من")}
            <input className="mt-1 w-full rounded-xl border p-2" type="number" min={1} value={ayahFrom} onChange={(e) => setAyahFrom(Number(e.target.value))} />
          </label>
          <label className="text-sm font-semibold">
            {tx("To", "إلى")}
            <input className="mt-1 w-full rounded-xl border p-2" type="number" min={1} value={ayahTo} onChange={(e) => setAyahTo(Number(e.target.value))} />
          </label>
          <label className="text-sm font-semibold">
            {tx("Muhaffiz", "المحفّظ")}
            <select className="mt-1 w-full rounded-xl border p-2" value={muhaffizId} onChange={(e) => setMuhaffizId(e.target.value)}>
              <option value="">{tx("Optional", "اختياري")}</option>
              {muhaffiz.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="button"
          className="mt-4 rounded-xl px-4 py-2 font-bold text-white"
          style={{ background: "#11818f" }}
          onClick={() => void (recording ? stopAndSend() : start())}
        >
          {recording ? tx("Stop and send", "أوقف وأرسل") : tx("Record", "سجّل")}
        </button>
        {error ? <p className="mt-2 text-sm font-semibold text-[#b33b3b]">{error}</p> : null}
      </div>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl border border-[#dce7e3] bg-white p-4 text-sm">
            <b>
              {tx("Surah", "سورة")} {r.surah} · {r.ayah_from}–{r.ayah_to}
            </b>
            <span className="ms-2 text-[#5d746c]">{r.status.replaceAll("_", " ")}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className="rounded-lg border px-3 py-1" onClick={() => void playPrivate(r.student_audio_url)}>
                {tx("My recording", "تسجيلي")}
              </button>
              {r.muhaffiz_audio_url ? (
                <button type="button" className="rounded-lg border px-3 py-1" onClick={() => void playPrivate(r.muhaffiz_audio_url)}>
                  {tx("Muhaffiz feedback", "ملاحظات المحفّظ")}
                </button>
              ) : null}
            </div>
            {r.tajweed_notes ? <p className="mt-2">{r.tajweed_notes}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MuhaffizInbox() {
  const [rows, setRows] = useState<Recitation[]>([]);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const fileRef = useRef<Record<number, File | null>>({});

  const load = async () => {
    const data = await quranJson<{ recitations: Recitation[] }>("/muhaffiz/inbox");
    setRows(data.recitations || []);
  };
  useEffect(() => {
    void load().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const review = async (id: number, status: "approved" | "needs_redo") => {
    setError("");
    const fd = new FormData();
    fd.append("status", status);
    if (notes[id]) fd.append("tajweed_notes", notes[id]);
    const file = fileRef.current[id];
    if (file) fd.append("file", file);
    try {
      await quranJson(`/muhaffiz/recitations/${id}/review`, { method: "POST", body: fd });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-extrabold">{tx("Recitation inbox", "صندوق التلاوات")}</h1>
      {error ? <p className="text-sm font-semibold text-[#b33b3b]">{error}</p> : null}
      {rows.map((r) => (
        <div key={r.id} className="rounded-2xl border bg-white p-4">
          <b>
            {tx("Surah", "سورة")} {r.surah} · {r.ayah_from}–{r.ayah_to}
          </b>
          <span className="ms-2 text-sm text-muted-foreground">{r.status}</span>
          <div className="mt-2">
            <button type="button" className="rounded-lg border px-3 py-1 text-sm" onClick={() => void playPrivate(r.student_audio_url)}>
              {tx("Play student", "تشغيل الطالب")}
            </button>
          </div>
          {r.status === "pending" ? (
            <div className="mt-3 space-y-2">
              <textarea
                className="w-full rounded-xl border p-2 text-sm"
                placeholder={tx("Tajweed notes", "ملاحظات التجويد")}
                value={notes[r.id] || ""}
                onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
              />
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  fileRef.current[r.id] = e.target.files?.[0] || null;
                }}
              />
              <div className="flex gap-2">
                <button type="button" className="rounded-xl bg-[#11818f] px-3 py-2 text-sm font-bold text-white" onClick={() => void review(r.id, "approved")}>
                  {tx("Approve", "اعتماد")}
                </button>
                <button type="button" className="rounded-xl border px-3 py-2 text-sm font-bold" onClick={() => void review(r.id, "needs_redo")}>
                  {tx("Needs redo", "يحتاج إعادة")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
