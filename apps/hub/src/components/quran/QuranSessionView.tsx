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
import { tx, useLang } from "@/lib/i18n";

const STEP_AR: Record<string, string> = {
  "Revision": "مراجعة",
  "Warm up — play and follow": "تهيئة — شغّل وتابع",
  "Audio starts now. Follow the words. Tap any word to hear it again.": "يبدأ الصوت الآن. تابع الكلمات. اضغط أي كلمة لتسمعها مجددًا.",
  "Listen": "استماع",
  "Listen carefully": "استمع بانتباه",
  "Audio restarts from the beginning. Listen without speaking yet.": "يعود الصوت من البداية. استمع دون أن تقرأ بعد.",
  "Repeat": "ترديد",
  "Talqeen — repeat the maqta (تلقين)": "التلقين — ردّد المقطع",
  "Splits at the reciter’s natural pauses (وقف), not by word count or a fixed timer. Each maqta ×3, then the full ayah.": "يُقسَّم عند وقفات القارئ الطبيعية، لا بعدد الكلمات ولا بمؤقت ثابت. كل مقطع ×٣ ثم الآية كاملة.",
  "Memorise": "حفظ",
  "From memory": "من الذاكرة",
  "Text is hidden and audio pauses. Recite from memory. Switch to Listen if stuck.": "يُخفى النص ويتوقف الصوت. اقرأ من حفظك. انتقل إلى الاستماع إن تعثّرت.",
  "Record": "تسجيل",
  "Record your voice": "سجّل صوتك",
  "Audio pauses. Use the red mic on the right — tap once to start, tap again to stop.": "يتوقف الصوت. استخدم الميكروفون الأحمر — اضغط مرة للبدء ومرة للإيقاف.",
  "Compare": "مقارنة",
  "Compare and finish": "قارن وأنهِ",
  "Play your recording on the right, then choose Mastered / Revise / Relearn below.": "شغّل تسجيلك ثم اختر: متقن / مراجعة / إعادة تعلم.",
  "Self-assess": "تقييم ذاتي",
  "Open How did I do? and mark Mastered / Revise / Relearn.": "افتح «كيف كان أدائي؟» واختر: متقن / مراجعة / إعادة تعلم.",
  "Done": "تم",
  "Finish self-assessment to complete the session.": "أكمل التقييم الذاتي لإنهاء الجلسة.",
};
/** Step copy is authored in English; show Arabic when the UI is Arabic. */
const L = (s: string) => tx(s, STEP_AR[s] ?? s);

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

const RESULT_AR: Record<string, string> = { mastered: "متقن", needs_revision: "يحتاج مراجعة", needs_relearning: "يحتاج إعادة تعلم", saved: "محفوظة" };
const statusTx = (s: string) => tx(s.replaceAll("_", " "), RESULT_AR[s] ?? s);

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
  useLang();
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
      setNotice(tx("Next lesson ready. Revision started.", "الدرس التالي جاهز. بدأت المراجعة."));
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
        ? `${L(meta.label)}: ${L(meta.how)}`
        : `${tx("Moved to", "انتقلت إلى")} ${next}`,
    );
  };

  const changeReciter = async (reciterId: number) => {
    setError("");
    setNotice(tx("Updating voice…", "جارٍ تحديث الصوت…"));
    try {
      await quranApi.me.adjust({ reciter_id: reciterId });
      const row = await refresh();
      const nextPlayer = row.player as PlayerPayload | undefined;
      if (nextPlayer && !(nextPlayer as { error?: string }).error) {
        setNotice(`${tx("Voice updated:", "تم تحديث الصوت:")} ${nextPlayer.reciter?.name_en || tx("new reciter", "قارئ جديد")}.`);
        // Restart with the new audio once loaded.
        actionKeyRef.current += 1;
        setPlayerAction({ key: actionKeyRef.current, kind: "restart" });
      } else {
        setError(
          (nextPlayer as { error?: string } | undefined)?.error ||
            tx("Voice saved, but audio could not reload. Refresh the page.", "حُفظ الصوت لكن تعذّر إعادة تحميله. حدّث الصفحة."),
        );
      }
    } catch (e) {
      setError(`${tx("Voice change failed:", "تعذّر تغيير الصوت:")} ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** Instant UI change first; sync to server in background (never blocks the buttons). */
  const goStep = (next: string) => {
    if (done) {
      setError(tx("This session is already finished. Start a new one from Today.", "انتهت هذه الجلسة. ابدأ جلسة جديدة من تبويب اليوم."));
      return;
    }
    if (next === step) {
      // Re-trigger the same step action so the button still "does something".
      applyStepLocally(next);
      setNotice(`${tx("Again:", "مرة أخرى:")} ${L(STEPS.find((s) => s.id === next)?.label || next)}`);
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
            ? `${tx("Step shown, but save failed:", "ظهرت الخطوة لكن تعذّر الحفظ:")} ${e.message}`
            : `${tx("Step shown, but save failed:", "ظهرت الخطوة لكن تعذّر الحفظ:")} ${String(e)}`,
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
      setNotice(tx("Recording… tap the mic again to stop and save.", "جارٍ التسجيل… اضغط الميكروفون مرة أخرى للإيقاف والحفظ."));
    } catch (e) {
      setError(
        e instanceof Error
          ? `${tx("Microphone failed:", "تعذّر تشغيل الميكروفون:")} ${e.message}`
          : `${tx("Microphone failed:", "تعذّر تشغيل الميكروفون:")} ${String(e)}`,
      );
    }
  };

  const stopRec = async () => {
    const mr = mediaRef.current;
    if (!mr) {
      setError(tx("No active recording to stop.", "لا يوجد تسجيل نشط لإيقافه."));
      return;
    }
    setNotice(tx("Saving recording…", "جارٍ حفظ التسجيل…"));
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
      setNotice(tx("Recording saved. Compare, then finish below.", "حُفظ التسجيل. قارن ثم أنهِ بالأسفل."));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const assess = async (result: string) => {
    setAssessBusy(true);
    setError("");
    setNotice(tx("Saving your result…", "جارٍ حفظ نتيجتك…"));
    try {
      await quranApi.me.selfAssess(sessionId, result);
      await refresh();
      setNotice(tx("Session complete.", "اكتملت الجلسة."));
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
          {tx("← Back", "→ رجوع")}
        </button>
        {lessonTotal > 0 ? (
          <span className="lesson-chip" dir="ltr" title={tx("Lesson number in your surah plan", "رقم الدرس في خطة السورة")}>
            {tx("Lesson", "الدرس")} {lessonNumber} / {lessonTotal}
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
          aria-label={tx("Reciter", "القارئ")}
        >
          {!currentReciterId ? <option value="">{tx("Reciter", "القارئ")}</option> : null}
          {reciters.map((r) => (
            <option key={String(r.id)} value={Number(r.id)}>
              {String(r.name_en)}
            </option>
          ))}
        </select>
        <QuranFontPicker />
        <p className="session-hint-inline" aria-live="polite" title={L(stepMeta.how)}>
          <b>
            {stepIndex + 1}/{STEPS.length} {L(stepMeta.label)}
          </b>
          <span>{L(stepMeta.title)}</span>
        </p>
        {!done && nextStep ? (
          <button type="button" className="btn primary session-next" onClick={() => goStep(nextStep.id)}>
            {tx("Next →", "التالي ←")}
          </button>
        ) : null}
      </div>

      <div className="step-icon-strip" role="group" aria-label={tx("Session steps", "خطوات الجلسة")}>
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
              title={L(item.how)}
              aria-current={active ? "step" : undefined}
              onClick={() => {
                if (item.kind === "done") {
                  if (done) onClose?.();
                  else {
                    goStep("compare");
                    scrollToId("session-finish");
                    setNotice(tx("Mark Mastered / Revise / Relearn to finish.", "اختر: متقن / مراجعة / إعادة تعلم للإنهاء."));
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
              <span className="step-icon-label">{L(item.label)}</span>
            </button>
          );
        })}
      </div>

      {syncing ? <div className="session-banner info">{tx("Saving step…", "جارٍ حفظ الخطوة…")}</div> : null}
      {error ? (
        <div className="session-banner bad" role="alert">
          <div>
            <b>{tx("Something went wrong", "حدث خطأ")}</b>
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
            {tx("Retry", "إعادة المحاولة")}
          </button>
        </div>
      ) : null}
      {notice && !error ? <div className="session-banner ok session-banner-slim">{notice}</div> : null}

      {!data && !error ? <p className="muted">{tx("Loading session…", "جارٍ تحميل الجلسة…")}</p> : null}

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
                ? `${tx("Player error:", "خطأ في المشغّل:")} ${(player as { error?: string }).error}`
                : tx("No player content for this session.", "لا يوجد محتوى للمشغّل في هذه الجلسة.")}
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
                <div className="eyebrow">{tx("Your voice", "صوتك")}</div>
                <h3>{tx("Record", "تسجيل")}</h3>
                <button
                  type="button"
                  className={`rec-fab ${recording ? "live" : ""}`}
                  onClick={() => void (recording ? stopRec() : startRec())}
                  aria-label={recording ? tx("Stop and save", "أوقف واحفظ") : tx("Record", "سجّل")}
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
                <p className="rec-label">{recording ? tx("Recording… tap to stop", "جارٍ التسجيل… اضغط للإيقاف") : tx("Tap mic to record", "اضغط الميكروفون للتسجيل")}</p>
                {recUrl ? <audio controls src={recUrl} className="rec-audio" /> : null}
              </div>

              <div
                className={`quran-side-card ${step === "compare" ? "side-card-focus" : ""}`}
                id="session-finish"
              >
                <div className="eyebrow">{tx("How did I do?", "كيف كان أدائي؟")}</div>
                <h3>{tx("Finish", "إنهاء")}</h3>
                <p className="side-hint">{tx("After Compare — next revision day only.", "بعد المقارنة — يحدد يوم المراجعة القادم فقط.")}</p>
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
                    <b>{tx("Mastered", "متقن")}</b>
                    <small>{tx("I know it", "أحفظها")}</small>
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
                    <b>{tx("Revise", "مراجعة")}</b>
                    <small>{tx("Need practice", "أحتاج تدريبًا")}</small>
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
                    <b>{tx("Relearn", "إعادة تعلم")}</b>
                    <small>{tx("Start again", "من جديد")}</small>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="quran-side-card side-card-focus">
              <div className="eyebrow">{tx("Done", "تم")}</div>
              <h3>{tx("Session complete", "اكتملت الجلسة")}</h3>
              <p className="side-hint">{tx("Result:", "النتيجة:")} {statusTx(String(session.self_assessment || "saved"))}</p>
              <button
                type="button"
                className="btn primary"
                style={{ width: "100%", marginBottom: 8 }}
                disabled={nextBusy}
                onClick={() => void startNextLesson()}
              >
                {nextBusy ? tx("Preparing…", "جارٍ التحضير…") : tx("Next lesson ▶", "الدرس التالي ◀")}
              </button>
              <button type="button" className="btn soft" style={{ width: "100%" }} onClick={() => onClose?.()}>
                {tx("Back to Today", "العودة إلى اليوم")}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
