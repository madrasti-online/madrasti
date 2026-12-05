import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { QuranPlayer, type PlayerPayload } from "@/components/quran/QuranPlayer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/session/$id")({
  component: PersonalSessionPage,
});

const STEPS = [
  { id: "revision", label: "Revision" },
  { id: "listen", label: "Listen" },
  { id: "repeat", label: "Repeat" },
  { id: "memorise", label: "Memorise" },
  { id: "record", label: "Record" },
  { id: "compare", label: "Compare" },
  { id: "submit", label: "Self-assess" },
  { id: "done", label: "Done" },
];

function PersonalSessionPage() {
  const { id } = Route.useParams();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recUrl, setRecUrl] = useState<string | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);

  const refresh = async () => {
    const row = await quranApi.me.getSession(Number(id));
    setData(row);
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
    void quranApi.me
      .reciters()
      .then((r) => setReciters(r.reciters || []))
      .catch(() => setReciters([]));
  }, [id]);

  const session = (data?.session || {}) as Record<string, unknown>;
  const programme = (data?.programme || {}) as Record<string, unknown>;
  const player = data?.player as PlayerPayload | undefined;
  const rec = data?.recording as { id?: number } | null;
  const step = String(session.current_step || "revision");
  const hideText = Boolean(session.hide_text) || step === "memorise";
  const done = String(session.status) === "completed";
  const currentReciterId = Number(programme.reciter_id || player?.reciter?.id || "") || "";

  const changeReciter = async (reciterId: number) => {
    setBusy(true);
    setError("");
    try {
      await quranApi.me.adjust({ reciter_id: reciterId });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let revoked: string | null = null;
    const load = async () => {
      if (!rec?.id) {
        setRecUrl(null);
        return;
      }
      const t = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/quran/recordings/${rec.id}/audio`, {
        headers: t ? { Authorization: `Bearer ${t}` } : {},
      });
      if (!res.ok) return;
      const url = URL.createObjectURL(await res.blob());
      revoked = url;
      setRecUrl(url);
    };
    void load();
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [rec?.id]);

  const goStep = async (next: string) => {
    setBusy(true);
    setError("");
    try {
      await quranApi.me.setStep(Number(id), {
        step: next,
        hide_text: next === "memorise" ? true : next === "record" ? undefined : false,
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const startRec = async () => {
    try {
      await goStep("record");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size) chunksRef.current.push(ev.data);
      };
      mediaRef.current = mr;
      (mr as MediaRecorder & { _stream?: MediaStream })._stream = stream;
      startedAtRef.current = Date.now();
      mr.start();
      setRecording(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const stopRec = async () => {
    const mr = mediaRef.current;
    if (!mr) return;
    setBusy(true);
    await new Promise<void>((resolve) => {
      mr.onstop = () => {
        (mr as MediaRecorder & { _stream?: MediaStream })._stream?.getTracks().forEach((t) => t.stop());
        resolve();
      };
      mr.stop();
    });
    setRecording(false);
    try {
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      await quranApi.me.uploadRecording(Number(id), blob, Date.now() - startedAtRef.current);
      await quranApi.me.setStep(Number(id), { step: "compare" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const assess = async (result: string) => {
    setBusy(true);
    setError("");
    try {
      await quranApi.me.selfAssess(Number(id), result);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir="ltr">
      <Button asChild size="sm" variant="outline">
        <Link to="/study/quran/revision">Back</Link>
      </Button>
      <h1 className="text-2xl font-extrabold">Personal session #{id}</h1>
      <p className="text-sm text-muted-foreground">Self-assessment updates your revision schedule (not teacher grading).</p>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <label className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm">
        <span className="font-medium">Reciter</span>
        <select
          className="min-w-[14rem] flex-1 rounded-md border bg-background px-3 py-2"
          disabled={busy || done || !reciters.length}
          value={currentReciterId}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v) void changeReciter(v);
          }}
        >
          {!currentReciterId ? <option value="">Default</option> : null}
          {reciters.map((r) => (
            <option key={String(r.id)} value={Number(r.id)}>
              {String(r.name_en)}
              {r.enabled_sync_memorisation ? " · sync" : ""}
              {Number(r.id) === 10 || r.is_default ? " · default" : ""}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap gap-2">
        {STEPS.map((s) => (
          <Button
            key={s.id}
            size="sm"
            variant={step === s.id ? "default" : "outline"}
            disabled={busy || done}
            onClick={() => void goStep(s.id)}
          >
            {s.label}
          </Button>
        ))}
      </div>
      {player && !(player as { error?: string }).error ? (
        <QuranPlayer payload={player} hideText={hideText && step !== "compare"} />
      ) : (
        <p className="text-sm text-muted-foreground">Player loading or unavailable.</p>
      )}
      {!done ? (
        <div className="space-y-3 rounded-xl border p-4">
          <div className="flex flex-wrap gap-2">
            {!recording ? (
              <Button disabled={busy} onClick={() => void startRec()}>
                Start recording
              </Button>
            ) : (
              <Button disabled={busy} variant="destructive" onClick={() => void stopRec()}>
                Stop &amp; save
              </Button>
            )}
            <Button disabled={busy} variant="outline" onClick={() => void assess("mastered")}>
              Self: mastered
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => void assess("needs_revision")}>
              Self: needs revision
            </Button>
            <Button disabled={busy} variant="outline" onClick={() => void assess("needs_relearning")}>
              Self: needs relearning
            </Button>
          </div>
          {recUrl ? <audio controls className="w-full" src={recUrl} /> : null}
        </div>
      ) : (
        <p className="rounded-lg border px-3 py-2 text-sm">
          Completed — self-assessment: {String(session.self_assessment)}
        </p>
      )}
    </div>
  );
}
