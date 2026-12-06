import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { QuranPlayer, type PlayerAction, type PlayerPayload } from "@/components/quran/QuranPlayer";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { quranApi } from "@/lib/quran-api";
import { tx, useLang } from "@/lib/i18n";

export const Route = createFileRoute("/study/quran/homework/$id")({
  component: QuranSessionPage,
});

const STEPS: { id: string; label: string; ar: string; action: PlayerAction["kind"] }[] = [
  { id: "revision", label: "Revision", ar: "مراجعة", action: "restart" },
  { id: "listen", label: "Listen", ar: "استماع", action: "restart" },
  { id: "repeat", label: "Repeat", ar: "تكرار", action: "restart" },
  { id: "memorise", label: "Memorise", ar: "حفظ", action: "pause" },
  { id: "record", label: "Record", ar: "تسجيل", action: "pause" },
  { id: "compare", label: "Compare", ar: "مقارنة", action: "pause" },
  { id: "submit", label: "Submit", ar: "إرسال", action: "pause" },
  { id: "done", label: "Done", ar: "تم", action: "pause" },
];

function QuranSessionPage() {
  const { id } = Route.useParams();
  const { lang } = useLang();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [localStep, setLocalStep] = useState<string>("revision");
  const [playerAction, setPlayerAction] = useState<PlayerAction | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const actionKeyRef = useRef(0);

  const refresh = async () => {
    const row = await quranApi.student.get(Number(id));
    setData(row);
    const sess = (row.session || null) as Record<string, unknown> | null;
    if (sess?.current_step) setLocalStep(String(sess.current_step));
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  const assignment = (data?.assignment || {}) as Record<string, unknown>;
  const session = (data?.session || null) as Record<string, unknown> | null;
  const player = data?.player as PlayerPayload | undefined;
  const rec = (data?.recording || null) as Record<string, unknown> | null;
  const assessment = (data?.assessment || null) as Record<string, unknown> | null;
  const readOnly = Boolean(data?.read_only);
  const step = localStep || String(session?.current_step || "revision");
  const hideText = Boolean(session?.hide_text) || step === "memorise";

  const firePlayerAction = (kind: PlayerAction["kind"]) => {
    actionKeyRef.current += 1;
    setPlayerAction({ key: actionKeyRef.current, kind });
  };

  const ensureSession = async () => {
    if (session?.id) return Number(session.id);
    const out = await quranApi.student.startSession(Number(id));
    await refresh();
    return Number((out.session as { id: number }).id);
  };

  const goStep = (next: string) => {
    if (readOnly || String(session?.status) === "submitted" || String(session?.status) === "assessed") return;
    const meta = STEPS.find((s) => s.id === next);
    // Instant UI + audio (needed for mobile WebView autoplay / talqeen).
    setLocalStep(next);
    if (meta) firePlayerAction(meta.action);
    setError("");
    setBusy(true);
    void (async () => {
      try {
        const sid = await ensureSession();
        await quranApi.student.setStep(sid, {
          step: next,
          hide_text: next === "memorise" ? true : next === "record" || next === "compare" ? undefined : false,
        });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    })();
  };

  const startRec = async () => {
    setError("");
    try {
      const sid = await ensureSession();
      await quranApi.student.setStep(sid, { step: "record" });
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
        const stream = (mr as MediaRecorder & { _stream?: MediaStream })._stream;
        stream?.getTracks().forEach((t) => t.stop());
        resolve();
      };
      mr.stop();
    });
    setRecording(false);
    try {
      const sid = await ensureSession();
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      const durationMs = Date.now() - startedAtRef.current;
      await quranApi.student.uploadRecording(sid, blob, durationMs);
      await quranApi.student.setStep(sid, { step: "compare" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const sid = await ensureSession();
      await quranApi.student.submit(sid);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // Auth-gated audio: fetch with Authorization, play via object URL
  const [recObjectUrl, setRecObjectUrl] = useState<string | null>(null);
  useEffect(() => {
    let revoked: string | null = null;
    const load = async () => {
      if (!rec?.id) {
        setRecObjectUrl(null);
        return;
      }
      const t = getAccessToken();
      const res = await fetch(`${API_BASE}/modules/quran/recordings/${rec.id}/audio`, {
        headers: t ? { Authorization: `Bearer ${t}` } : {},
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      revoked = url;
      setRecObjectUrl(url);
    };
    void load();
    return () => {
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [rec?.id]);

  if (!data && !error) {
    return <div className="p-6 text-sm text-muted-foreground">{tx("Loading…", "جارٍ التحميل…")}</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir={lang === "ar" ? "rtl" : "ltr"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Button asChild variant="outline" size="sm">
            <Link to="/study/quran/homework">{tx("Back", "رجوع")}</Link>
          </Button>
          <h1 className="mt-3 text-2xl font-extrabold">{String(assignment.title || tx("Quran homework", "واجب قرآن"))}</h1>
          <p className="text-sm text-muted-foreground">
            {tx("Surah", "سورة")} {String(assignment.chapter_number)} · {tx("ayah", "الآيات")} {String(assignment.ayah_from)}–
            {String(assignment.ayah_to)}
          </p>
        </div>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {readOnly ? (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">{tx("Parent view — recording and submitting are disabled.", "عرض ولي الأمر — لا يمكن التسجيل أو الإرسال.")}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {STEPS.map((s) => (
          <Button
            key={s.id}
            size="sm"
            variant={step === s.id ? "default" : "outline"}
            disabled={busy || readOnly || String(session?.status) === "submitted" || String(session?.status) === "assessed"}
            onClick={() => goStep(s.id)}
          >
            {tx(s.label, s.ar)}
          </Button>
        ))}
      </div>

      {step === "repeat" ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {tx("Talqeen: the reciter pauses at each maqta → your turn, repeat ×3 → then the full ayah.", "تلقين: مقطع عند وقف المقرئ → دورك تعيد ×٣ → ثم الآية كاملة.")}
        </p>
      ) : null}

      {player && !("error" in player && player.error) ? (
        <QuranPlayer
          payload={player}
          hideText={hideText && step !== "compare"}
          ayahFrom={Number(assignment.ayah_from)}
          ayahTo={Number(assignment.ayah_to)}
          variant="studio"
          action={playerAction}
          drillMode={step === "repeat" ? "echo" : "off"}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{tx("Player unavailable for this assignment.", "المشغّل غير متاح لهذا الواجب.")}</p>
      )}

      {!readOnly && (step === "record" || step === "compare" || step === "submit") ? (
        <div className="space-y-3 rounded-xl border p-4">
          <h2 className="font-semibold">{tx("Recording", "التسجيل")}</h2>
          <div className="flex flex-wrap gap-2">
            {!recording ? (
              <Button disabled={busy} onClick={() => void startRec()}>
                {tx("Start recording", "ابدأ التسجيل")}
              </Button>
            ) : (
              <Button disabled={busy} variant="destructive" onClick={() => void stopRec()}>
                {tx("Stop & save", "أوقف واحفظ")}
              </Button>
            )}
            <Button
              disabled={busy || !rec}
              variant="outline"
              onClick={() => void goStep("compare")}
            >
              {tx("Compare", "قارن")}
            </Button>
            <Button disabled={busy || !rec} onClick={() => void submit()}>
              {tx("Submit to teacher", "أرسل إلى المعلم")}
            </Button>
          </div>
          {recObjectUrl ? (
            <div>
              <p className="mb-1 text-xs text-muted-foreground">{tx("Your recording (private)", "تسجيلك (خاص)")}</p>
              <audio controls src={recObjectUrl} className="w-full" />
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {tx("Compare plays your recording and the reciter separately — no automatic Tajweed scoring.", "المقارنة تشغّل تسجيلك وصوت القارئ كلًّا على حدة — دون تقييم آلي للتجويد.")}
          </p>
        </div>
      ) : null}

      {assessment ? (
        <div className="rounded-xl border p-4 text-sm">
          <div className="font-semibold">{tx("Assessment:", "التقييم:")} {String(assessment.status)}</div>
          {assessment.feedback ? <p className="mt-2">{String(assessment.feedback)}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
