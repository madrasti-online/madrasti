import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { Switch } from "@/components/ui/switch";

import { ui } from "@/lib/i18n";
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

function tokenize(text: string): string[] {
  return tokenizePreserving(text).words;
}

function activeIndexAt(timings: WordTiming[], t: number): number {
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (w.start == null || w.end == null) continue;
    if (t >= w.start && t < w.end) return i;
  }
  // nearest previous timed word if between gaps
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
}: Props) {
  const parsed = useMemo(() => tokenizePreserving(text), [text]);

  const words = useMemo(() => {
    if (wordTimings?.length) return wordTimings.map((w) => w.text);
    return parsed.words;
  }, [text, wordTimings, parsed.words]);

  const parts = useMemo((): TextPart[] => {
    if (wordTimings?.length) {
      // Timed mode: keep original separators when word count still matches source tokens
      if (wordTimings.length === parsed.words.length) return parsed.parts;
      return wordTimings.map((w, i) => ({ kind: "word" as const, text: w.text, wordIndex: i }));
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
  const canHighlight =
    highlightOn &&
    Boolean(src) &&
    audioApproved !== false &&
    (alignmentStatus === "aligned" || alignmentStatus === "review") &&
    timings.some((w) => w.start != null && w.end != null);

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

  return (
    <div className={`whn ${className || ""}`} dir="rtl">
      {title ? <div className="whn-title">{title}</div> : null}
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

      <div className="whn-controls">
        {src && audioApproved !== false ? (
          <>
            <button type="button" className="whn-btn primary" onClick={() => void toggle()}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
              {playing ? ui("إيقاف مؤقت", "Pause") : ui("استمع إلى القراءة الصحيحة", "Listen to the correct reading")}
            </button>
            <button type="button" className="whn-btn" onClick={() => void replay()}>
              <RotateCcw size={16} /> {ui("إعادة", "Replay")}
            </button>
            <label className="whn-rate">
              {ui("السرعة", "Speed")}
              <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
                <option value={0.75}>0.75×</option>
                <option value={1}>1×</option>
                <option value={1.25}>1.25×</option>
              </select>
            </label>
            <label className="whn-toggle">
              <Switch checked={highlightOn} onCheckedChange={setHighlightOn} />
              {ui("تلوين الكلمات أثناء القراءة", "Highlight words while reading")}
            </label>
          </>
        ) : (
          <span className="whn-muted">
            <Volume2 size={16} /> {ui("لا يوجد صوت سرد معتمد بعد", "No approved narration audio yet")}
          </span>
        )}
      </div>

      {src && alignmentStatus === "failed" ? (
        <p className="whn-warn">{ui("مزامنة الكلمات تحتاج مراجعة — لن يُعرض تمييز غير موثوق.", "Word sync needs review — unreliable highlighting will not be shown.")}</p>
      ) : null}
      {src && alignmentStatus === "review" && highlightOn ? (
        <p className="whn-note">{ui("المزامنة جزئية — الكلمات غير المتطابقة لا تُلوَّن.", "Sync is partial — unmatched words are not highlighted.")}</p>
      ) : null}
    </div>
  );
}
