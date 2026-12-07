import { useEffect, useMemo, useRef, useState } from "react";
import { Gauge, Highlighter, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { Switch } from "@/components/ui/switch";

export type WordTiming = {
  index?: number;
  text: string;
  start: number | null;
  end: number | null;
  confidence?: number | null;
  source?: string;
};

type Props = {
  text: string;
  audioUrl?: string | null;
  wordTimings?: WordTiming[] | null;
  alignmentStatus?: string | null;
  audioApproved?: boolean;
  title?: string;
  className?: string;
  autoPlay?: boolean;
  /** Compact listen control without showing a passage body */
  listenOnly?: boolean;
  /**
   * Studio/admin only. Student lesson pages must never show sync/ops notes —
   * text + listen still work; highlight simply stays off until timings exist.
   */
  adminNotes?: boolean;
};

const AR_WORD = /[\u0600-\u06FF0-9]+(?:[ـ\u064B-\u0652\u0670]*[\u0600-\u06FF0-9]+)*/g;

type TextPart =
  | { kind: "word"; text: string; wordIndex: number }
  | { kind: "break" }
  | { kind: "sep"; text: string };

/** Keep punctuation / line breaks so structured cards stay readable (not one mashed line). */
function tokenizePreserving(text: string): { words: string[]; parts: TextPart[] } {
  const words: string[] = [];
  const parts: TextPart[] = [];
  const normalized = String(text || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  lines.forEach((line, lineIdx) => {
    if (lineIdx > 0) parts.push({ kind: "break" });
    let last = 0;
    const re = new RegExp(AR_WORD.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(line))) {
      // A lone ؟ ، ؛ is punctuation, not a spoken word: keep it as a separator so word indexes match the timings.
      if (/^[\u060C\u061B\u061F]+$/.test(m[0])) continue;
      const before = line.slice(last, m.index);
      if (before) parts.push({ kind: "sep", text: before });
      words.push(m[0]);
      parts.push({ kind: "word", text: m[0], wordIndex: words.length - 1 });
      last = m.index + m[0].length;
    }
    const tail = line.slice(last);
    if (tail) parts.push({ kind: "sep", text: tail });
  });
  return { words, parts };
}

function activeIndexAt(timings: WordTiming[], t: number): number {
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (w.start == null || w.end == null) continue;
    if (t >= w.start && t < w.end) return i;
  }
  let best = -1;
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (w.start == null || w.end == null) continue;
    if (w.start <= t) best = i;
  }
  return best;
}

/**
 * Reusable narration + تلوين الكلمات أثناء القراءة.
 * Requires stored Deepgram-aligned timings — never fabricates pacing.
 */
export function WordHighlightNarration({
  text,
  audioUrl,
  wordTimings,
  alignmentStatus,
  audioApproved = true,
  title,
  className,
  autoPlay = false,
  listenOnly = false,
  adminNotes = false,
}: Props) {
  const parsed = useMemo(() => tokenizePreserving(text), [text]);

  const words = useMemo(() => {
    if (wordTimings?.length) return wordTimings.map((w) => w.text);
    return parsed.words;
  }, [text, wordTimings, parsed.words]);

  const parts = useMemo((): TextPart[] => {
    if (wordTimings?.length) {
      if (wordTimings.length === parsed.words.length) return parsed.parts;
      // Counts differ: show the timed words with spaces so the text still wraps inside its box.
      const out: TextPart[] = [];
      wordTimings.forEach((w, i) => {
        if (i > 0) out.push({ kind: "sep", text: " " });
        out.push({ kind: "word", text: w.text, wordIndex: i });
      });
      return out;
    }
    return parsed.parts;
  }, [wordTimings, parsed]);

  const timings = useMemo(() => {
    if (wordTimings?.length) return wordTimings;
    return words.map((w, i) => ({ index: i, text: w, start: null, end: null }));
  }, [wordTimings, words]);

  const src = (audioApproved !== false && mediaUrl(String(audioUrl || ""))) || undefined;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState(-1);
  const [highlightOn, setHighlightOn] = useState(true);
  const [rate, setRate] = useState(1);
  const hasTimedWords = timings.some((w) => w.start != null && w.end != null);
  const canHighlight =
    !listenOnly &&
    highlightOn &&
    Boolean(src) &&
    Boolean(String(text || "").trim()) &&
    audioApproved !== false &&
    (alignmentStatus === "aligned" || alignmentStatus === "review") &&
    hasTimedWords;

  const highlightRef = useRef(canHighlight);
  highlightRef.current = canHighlight;
  const timingsRef = useRef(timings);
  timingsRef.current = timings;

  useEffect(() => {
    if (!src) return;
    const el = new Audio(src);
    el.preload = "auto";
    el.playbackRate = rate;
    audioRef.current = el;
    const onTime = () => {
      if (!highlightRef.current) {
        setActive(-1);
        return;
      }
      setActive(activeIndexAt(timingsRef.current, el.currentTime));
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setActive(-1);
    };
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("seeked", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    if (autoPlay) void el.play().catch(() => undefined);
    return () => {
      el.pause();
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("seeked", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recreate only when audio URL changes
  }, [src, autoPlay]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) await el.play();
    else el.pause();
  };

  const replay = async () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    setActive(-1);
    await el.play();
  };

  const showText = !listenOnly && Boolean(String(text || "").trim());
  const showHighlightToggle = showText && Boolean(src) && hasTimedWords;

  const audioControls = (
    <div className={`whn-controls whn-controls-b ${listenOnly ? "is-listen-only" : ""}`}>
      {src && audioApproved !== false ? (
        <>
          <div className="whn-row whn-row-main">
            <button
              type="button"
              className={`whn-b-play ${playing ? "is-playing" : ""}`}
              onClick={() => void toggle()}
              aria-label={playing ? "إيقاف" : "استمع"}
            >
              {playing ? <Pause size={22} /> : <Play size={22} />}
            </button>
            <div className="whn-b-meta">
              <strong>{playing ? "إيقاف" : "استمع للنص"}</strong>
              <span>مرة أو مرتين ثم تابع</span>
            </div>
            <button type="button" className="whn-chip whn-replay" onClick={() => void replay()} aria-label="إعادة">
              <RotateCcw size={16} />
              <span>إعادة</span>
            </button>
          </div>
          <div className="whn-row whn-row-tools">
            <div className="whn-chip whn-speed" role="group" aria-label="السرعة">
              <Gauge size={16} />
              <span className="whn-chip-label">السرعة</span>
              {[0.75, 1, 1.25].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`whn-speed-opt ${rate === r ? "on" : ""}`}
                  aria-pressed={rate === r}
                  onClick={() => setRate(r)}
                >
                  {r}×
                </button>
              ))}
            </div>
            {showHighlightToggle ? (
              <label className={`whn-chip whn-toggle ${highlightOn ? "on" : ""}`}>
                <Highlighter size={16} />
                <span>تلوين الكلمات</span>
                <Switch checked={highlightOn} onCheckedChange={setHighlightOn} />
              </label>
            ) : null}
          </div>
        </>
      ) : adminNotes ? (
        <span className="whn-muted">
          <Volume2 size={15} /> لا يوجد صوت معتمد بعد
        </span>
      ) : null}
    </div>
  );

  return (
    <div
      className={`whn ${listenOnly ? "whn-listen-only" : ""} ${className || ""}`}
      dir="rtl"
      lang="ar"
      translate="no"
    >
      {title ? <div className="whn-title">{title}</div> : null}

      {/* Speaker first — listen before reading. No empty box when there is no approved audio. */}
      {src && audioApproved !== false ? (
        audioControls
      ) : adminNotes ? (
        <p className="whn-muted">
          <Volume2 size={15} /> لا يوجد صوت معتمد بعد
        </p>
      ) : null}

      {showText ? (
        <p className="whn-text" aria-live="polite">
          {parts.map((part, i) => {
            if (part.kind === "break") return <br key={`br-${i}`} />;
            if (part.kind === "sep") {
              return (
                <span key={`sep-${i}`} className="whn-sep">
                  {part.text}
                </span>
              );
            }
            const timed = timings[part.wordIndex];
            const isActive = canHighlight && part.wordIndex === active;
            const unaligned = timed?.start == null;
            return (
              <span
                key={`w-${part.wordIndex}-${part.text}`}
                className={`whn-word ${isActive ? "whn-active" : ""} ${unaligned && canHighlight ? "whn-untimed" : ""}`}
              >
                {part.text}
              </span>
            );
          })}
        </p>
      ) : null}

      {adminNotes && src && showText && !hasTimedWords ? (
        <p className="whn-note">النص ظاهر — تلوين الكلمات يحتاج مزامنة صوتية معتمدة.</p>
      ) : null}
      {adminNotes && src && alignmentStatus === "failed" ? (
        <p className="whn-warn">مزامنة الكلمات تحتاج مراجعة — لن يُعرض تمييز غير موثوق.</p>
      ) : null}
      {adminNotes && src && alignmentStatus === "review" && highlightOn && showHighlightToggle ? (
        <p className="whn-note">المزامنة جزئية — الكلمات غير المتطابقة لا تُلوَّن.</p>
      ) : null}
    </div>
  );
}
