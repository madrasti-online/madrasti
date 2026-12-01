import { useState } from "react";
import { Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { API_BASE } from "@/lib/api";

const CLASSROOM_URL = (import.meta.env["VITE_CLASSROOM_URL"] as string | undefined) ?? "http://127.0.0.1:3000";

export function TutorLive() {
  const [name, setName] = useState("Demo Tutor");
  const [room, setRoom] = useState("demo-class");
  const [teacherCode, setTeacherCode] = useState("");
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const identity = `teacher-${name.trim().toLowerCase().replace(/\s+/g, "-")}`.slice(0, 64);
      const res = await fetch(`${API_BASE}/modules/classroom/livekit/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          room: room.trim() || "demo-class",
          identity,
          name: name.trim() || "Tutor",
          role: "teacher",
          teacher_code: teacherCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || `Start failed (${res.status})`);
      const url = (data.classroom_url as string) || `${CLASSROOM_URL}/room/${encodeURIComponent(data.room)}`;
      window.open(url, "_blank", "noopener,noreferrer");
      toast.success("Opening classroom…");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Start failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Live classroom</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Start a LiveKit room with your teacher code, or open the classroom lobby.
        </p>
      </div>
      <div className="max-w-lg space-y-3 rounded-2xl border bg-card p-4">
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Display name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Room" value={room} onChange={(e) => setRoom(e.target.value)} />
        <input className="w-full rounded-md border px-3 py-2 text-sm" placeholder="Teacher code" type="password" value={teacherCode} onChange={(e) => setTeacherCode(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void start()}>
            <Radio className="h-4 w-4" /> Start live class
          </Button>
          <Button variant="outline" asChild>
            <a href={CLASSROOM_URL} target="_blank" rel="noreferrer">
              Open lobby
            </a>
          </Button>
        </div>
      </div>
    </div>
  );
}
