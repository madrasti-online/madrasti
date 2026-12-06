import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Brain,
  CheckCircle2,
  ClipboardCheck,
  GitCompare,
  Headphones,
  CircleDot,
  RefreshCcw,
  Repeat2,
} from "lucide-react";
import { QuranPlayer, type PlayerAction, type PlayerPayload } from "@/components/quran/QuranPlayer";
import { QuranFontPicker } from "@/components/quran/QuranFontPicker";
import { API_BASE } from "@/lib/api";
import { getAccessToken } from "@/lib/api-auth";
import { quranApi } from "@/lib/quran-api";

const STEPS = [
  {
    id: "revision",
    label: "Revision",
    title: "Warm up — play and follow",
    how: "Audio starts now. Follow the words. Tap any word to hear it again.",
    action: "restart" as const,
    Icon: RefreshCcw,
  },
  {
    id: "listen",
    label: "Listen",
    title: "Listen carefully",
    how: "Audio restarts from the beginning. Listen without speaking yet.",
    action: "restart" as const,
    Icon: Headphones,
  },
  {
    id: "repeat",
    label: "Repeat",
    title: "Talqeen — repeat the maqta (تلقين)",
    how: "Splits at the reciter’s natural pauses (وقف), not by word count or a fixed timer. Each maqta ×3, then the full ayah.",
    action: "restart" as const,
    Icon: Repeat2,
  },
  {
    id: "memorise",
    label: "Memorise",
    title: "From memory",
    how: "Text is hidden and audio pauses. Recite from memory. Switch to Listen if stuck.",
    action: "pause" as const,
    Icon: Brain,
  },
  {
    id: "record",
    label: "Record",
    title: "Record your voice",
    how: "Audio pauses. Use the red mic on the right — tap once to start, tap again to stop.",
    action: "pause" as const,
    Icon: CircleDot,
  },
  {
    id: "compare",
    label: "Compare",
    title: "Compare and finish",
    how: "Play your recording on the right, then choose Mastered / Revise / Relearn below.",
    action: "pause" as const,
    Icon: GitCompare,
  },
] as const;

type StepId = (typeof STEPS)[number]["id"];

const TOOLBAR: Array<{
  id: string;
  label: string;
  stepId?: StepId;
  kind: "step" | "assess" | "done";
  Icon: LucideIcon;
  how: string;
}> = [
  ...STEPS.map((s) => ({
    id: s.id,
    label: s.label,
    stepId: s.id as StepId,
    kind: "step" as const,
    Icon: s.Icon,
    how: s.how,
  })),
  {
    id: "self-assess",
    label: "Self-assess",
    stepId: "compare" as StepId,
    kind: "assess",
    Icon: ClipboardCheck,
    how: "Open How did I do? and mark Mastered / Revise / Relearn.",
  },
  {
    id: "done",
    label: "Done",
    kind: "done",
    Icon: CheckCircle2,
    how: "Finish self-assessment to complete the session.",
  },
];

function hideTextForStep(step: string): boolean {
  return step === "memorise";
}

function scrollToId(id: string) {
  if (typeof document === "undefined") return;
  window.requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
}

export function QuranSessionView({
  sessionId,
  onClose,
}: {
  sessionId: number;
  onClose?: () => void;
}) {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [localStep, setLocalStep] = useState<string>("revision");
  const [localHideText, setLocalHideText] = useState(false);
  const [playerAction, setPlayerAction] = useState<PlayerAction | null>(null);
  const [recording, setRecording] = useState(false);
  const [recUrl, setRecUrl] = useState<string | null>(null);
  const [assessBusy, setAssessBusy] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef(0);
  const actionKeyRef = useRef(0);

  const refresh = async () => {
    const row = await quranApi.me.getSession(sessionId);
    setData(row);
    const sess = (row.session || {}) as Record<string, unknown>;
    const remoteStep = String(sess.current_step || "revision");
    setLocalStep(remoteStep);
    setLocalHideText(Boolean(sess.hide_text) || hideTextForStep(remoteStep));
    return row;
  };

  useEffect(() => {
    setError("");
    setNotice("");
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
    void quranApi.me
      .reciters()
      .then((r) => setReciters(r.reciters || []))
      .catch(() => setReciters([]));
  }, [sessionId]);

  const session = (data?.session || {}) as Record<string, unknown>;
  const programme = (data?.programme || {}) as Record<string, unknown>;
  const player = data?.player as PlayerPayload | undefined;
  const lessonInfo = data?.lesson as { number?: number; total?: number } | undefined;
  const lessonNumber = Number(lessonInfo?.number || 1);
  const lessonTotal = Number(lessonInfo?.total || 0);
  const rec = data?.recording as { id?: number } | null;
  const step = localStep || String(session.current_step || "revision");
  const stepIndex = Math.max(
    0,
    STEPS.findIndex((s) => s.id === step),
  );
  const stepMeta = STEPS[stepIndex] || STEPS[0];
  const nextStep = STEPS[stepIndex + 1];
  const hideText = localHideText || hideTextForStep(step);
  const done = String(session.status) === "completed" || step === "done";
  const currentReciterId = Number(programme.reciter_id || player?.reciter?.id || "") || "";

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

  const firePlayerAction = (kind: PlayerAction["kind"]) => {
    actionKeyRef.current += 1;
    setPlayerAction({ key: actionKeyRef.current, kind });
  };

  const [nextBusy, setNextBusy] = useState(false);
  const startNextLesson = async () => {
    setNextBusy(true);
    setError("");
    try {
      await quranApi.me.nextLesson();
      await refresh();
      setLocalStep("revision");
      setLocalHideText(false);
      setRecUrl(null);
      setNotice("Next lesson ready. Revision started.");
      firePlayerAction("restart");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setNextBusy(false);
    }
  };

  const applyStepLocally = (next: string) => {
    const meta = STEPS.find((s) => s.id === next);
    setLocalStep(next);
    setLocalHideText(hideTextForStep(next));
    if (meta) firePlayerAction(meta.action);
    if (next === "record") scrollToId("session-record");
    if (next === "compare") scrollToId("session-finish");
    setNotice(
      meta
        ? `${meta.label}: ${meta.how}`
        : `Moved to ${next}`,
    );
  };

  const changeReciter = async (reciterId: number) => {
    setError("");
    setNotice("Updating voice…");
    try {
      await quranApi.me.adjust({ reciter_id: reciterId });
      const row = await refresh();
      const nextPlayer = row.player as PlayerPayload | undefined;
      if (nextPlayer && !(nextPlayer as { error?: string }).error) {
        setNotice(`Voice updated: ${nextPlayer.reciter?.name_en || "new reciter"}.`);
        // Restart with the new audio once loaded.
        actionKeyRef.current += 1;
        setPlayerAction({ key: actionKeyRef.current, kind: "restart" });
      } else {
        setError(
          (nextPlayer as { error?: string } | undefined)?.error ||
            "Voice saved, but audio could not reload. Refresh the page.",
        );
      }
    } catch (e) {
      setError(e instanceof Error ? `Voice change failed: ${e.message}` : `Voice change failed: ${String(e)}`);
    }
  };

  /** Instant UI change first; sync to server in background (never blocks the buttons). */
  const goStep = (next: string) => {
    if (done) {
      setError("This session is already finished. Start a new one from Today.");
      return;
    }
    if (next === step) {
      // Re-trigger the same step action so the button still "does something".
      applyStepLocally(next);
      setNotice(`Again: ${STEPS.find((s) => s.id === next)?.label || next}`);
      return;
    }

    applyStepLocally(next);
    setError("");
    setSyncing(true);

    void (async () => {
      try {
        const out = await quranApi.me.setStep(sessionId, {
          step: next,
          hide_text: next === "memorise" ? true : next === "record" ? undefined : false,
        });
        const remote = (out.session || {}) as Record<string, unknown>;
        setData((prev) =>
          prev
            ? {
                ...prev,
                session: { ...(prev.session as object), ...remote },
              }
            : prev,
        );
      } catch (e) {
        setError(
          e instanceof Error
            ? `Step shown, but save failed: ${e.message}`
            : `Step shown, but save failed: ${String(e)}`,
        );
      } finally {
        setSyncing(false);
      }
    })();
  };

  const startRec = async () => {
    setError("");
    goStep("record");
    try {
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
      setNotice("Recording… tap the mic again to stop and save.");
    } catch (e) {
      setError(
        e instanceof Error
          ? `Microphone failed: ${e.message}`
          : `Microphone failed: ${String(e)}`,
      );
    }
  };

  const stopRec = async () => {
    const mr = mediaRef.current;
    if (!mr) {
      setError("No active recording to stop.");
      return;
    }
    setNotice("Saving recording…");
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
      await quranApi.me.uploadRecording(sessionId, blob, Date.now() - startedAtRef.current);
      goStep("compare");
      await refresh();
      setNotice("Recording saved. Compare, then finish below.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const assess = async (result: string) => {
    setAssessBusy(true);
    setError("");
    setNotice("Saving your result…");
    try {
      await quranApi.me.selfAssess(sessionId, result);
      await refresh();
      setNotice("Session complete.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAssessBusy(false);
    }
  };

  return (
    <div className="quran-session quran-session-compact">
      <div className="quran-session-top">
        <button type="button" className="btn soft" onClick={() => onClose?.()}>
          ← Back
        </button>
        {lessonTotal > 0 ? (
          <span className="lesson-chip" dir="ltr" title="Lesson number in your surah plan">
            Lesson {lessonNumber} / {lessonTotal}
          </span>
        ) : null}
        <select
          className="self-reciter"
          disabled={done || !reciters.length}
          value={currentReciterId}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (v) void changeReciter(v);
          }}
          aria-label="Reciter"
        >
          {!currentReciterId ? <option value="">Reciter</option> : null}
          {reciters.map((r) => (
            <option key={String(r.id)} value={Number(r.id)}>
              {String(r.name_en)}
            </option>
          ))}
        </select>
        <QuranFontPicker />
        <p className="session-hint-inline" aria-live="polite" title={stepMeta.how}>
          <b>
            {stepIndex + 1}/{STEPS.length} {stepMeta.label}
          </b>
          <span>{stepMeta.title}</span>
        </p>
        {!done && nextStep ? (
          <button type="button" className="btn primary session-next" onClick={() => goStep(nextStep.id)}>
            Next →
          </button>
        ) : null}
      </div>

      <div className="step-icon-strip" role="group" aria-label="Session steps">
        {TOOLBAR.map((item) => {
          const active =
            item.kind === "done"
              ? done
              : item.kind === "assess"
                ? step === "compare"
                : step === item.stepId;
          return (
            <button
              key={item.id}
              type="button"
              className={`step-icon-btn ${active ? "on" : ""}`}
              disabled={item.kind === "done" ? false : done && item.kind !== "done"}
              title={item.how}
              aria-current={active ? "step" : undefined}
              onClick={() => {
                if (item.kind === "done") {
                  if (done) onClose?.();
                  else {
                    goStep("compare");
                    scrollToId("session-finish");
                    setNotice("Mark Mastered / Revise / Relearn to finish.");
                  }
                  return;
                }
                if (item.kind === "assess") {
                  goStep("compare");
                  scrollToId("session-finish");
                  return;
                }
                if (item.stepId) goStep(item.stepId);
              }}
            >
              <span className="step-icon-circle" aria-hidden>
                <item.Icon className="step-icon-svg" strokeWidth={1.75} />
              </span>
              <span className="step-icon-label">{item.label}</span>
            </button>
          );
        })}
      </div>

      {syncing ? <div className="session-banner info">Saving step…</div> : null}
      {error ? (
        <div className="session-banner bad" role="alert">
          <div>
            <b>Something went wrong</b>
            <p>{error}</p>
          </div>
          <button
            type="button"
            className="btn soft"
            onClick={() => {
              setError("");
              void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
            }}
          >
            Retry
          </button>
        </div>
      ) : null}
      {notice && !error ? <div className="session-banner ok session-banner-slim">{notice}</div> : null}

      {!data && !error ? <p className="muted">Loading session…</p> : null}

      <div className="quran-session-grid">
        <div className="quran-session-main">
          {player && !(player as { error?: string }).error ? (
            <QuranPlayer
              key={`player-${currentReciterId || "default"}-${player.audio?.audio_url || "none"}-L${lessonNumber}`}
              payload={player}
              hideText={hideText && step !== "compare"}
              variant="studio"
              action={playerAction}
              drillMode={step === "repeat" ? "echo" : "off"}
            />
          ) : data ? (
            <p className="muted">
              {(player as { error?: string } | undefined)?.error
                ? `Player error: ${(player as { error?: string }).error}`
                : "No player content for this session."}
            </p>
          ) : null}
        </div>

        <aside className="quran-session-side">
          {!done ? (
            <>
              <div
                className={`quran-side-card ${step === "record" ? "side-card-focus" : ""}`}
                id="session-record"
              >
                <div className="eyebrow">Your voice</div>
                <h3>Record</h3>
                <button
                  type="button"
                  className={`rec-fab ${recording ? "live" : ""}`}
                  onClick={() => void (recording ? stopRec() : startRec())}
                  aria-label={recording ? "Stop and save" : "Record"}
                >
                  {recording ? (
                    <svg viewBox="0 0 24 24">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24">
                      <rect x="9" y="3" width="6" height="11" rx="3" />
                      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                    </svg>
                  )}
                </button>
                <p className="rec-label">{recording ? "Recording… tap to stop" : "Tap mic to record"}</p>
                {recUrl ? <audio controls src={recUrl} className="rec-audio" /> : null}
              </div>

              <div
                className={`quran-side-card ${step === "compare" ? "side-card-focus" : ""}`}
                id="session-finish"
              >
                <div className="eyebrow">How did I do?</div>
                <h3>Finish</h3>
                <p className="side-hint">After Compare — next revision day only.</p>
                <div className="assess-icons">
                  <button
                    type="button"
                    className="assess-icon good"
                    disabled={assessBusy}
                    onClick={() => void assess("mastered")}
                  >
                    <span className="assess-glyph">
                      <svg viewBox="0 0 24 24">
                        <path d="m5 12 4 4L19 6" />
                      </svg>
                    </span>
                    <b>Mastered</b>
                    <small>I know it</small>
                  </button>
                  <button
                    type="button"
                    className="assess-icon warm"
                    disabled={assessBusy}
                    onClick={() => void assess("needs_revision")}
                  >
                    <span className="assess-glyph">
                      <svg viewBox="0 0 24 24">
                        <path d="M17 1v4M7 1v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
                      </svg>
                    </span>
                    <b>Revise</b>
                    <small>Need practice</small>
                  </button>
                  <button
                    type="button"
                    className="assess-icon rose"
                    disabled={assessBusy}
                    onClick={() => void assess("needs_relearning")}
                  >
                    <span className="assess-glyph">
                      <svg viewBox="0 0 24 24">
                        <path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
                      </svg>
                    </span>
                    <b>Relearn</b>
                    <small>Start again</small>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="quran-side-card side-card-focus">
              <div className="eyebrow">Done</div>
              <h3>Session complete</h3>
              <p className="side-hint">Result: {String(session.self_assessment || "saved")}</p>
              <button
                type="button"
                className="btn primary"
                style={{ width: "100%", marginBottom: 8 }}
                disabled={nextBusy}
                onClick={() => void startNextLesson()}
              >
                {nextBusy ? "Preparing…" : "Next lesson ▶"}
              </button>
              <button type="button" className="btn soft" style={{ width: "100%" }} onClick={() => onClose?.()}>
                Back to Today
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
