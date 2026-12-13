import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Highlighter, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import { mediaUrl } from "@/lib/api";
import { Switch } from "@/components/ui/switch";
import { glossForOccurrence, type WordLookupBundle } from "@/lib/wordLookup";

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
  audioUrl?: string | null | undefined;
  wordTimings?: WordTiming[] | null | undefined;
  alignmentStatus?: string | null | undefined;
  audioApproved?: boolean | undefined;
  title?: string | undefined;
  className?: string | undefined;
  autoPlay?: boolean | undefined;
  /** Compact listen control without showing a passage body */
  listenOnly?: boolean | undefined;
  /**
   * Studio/admin only. Student lesson pages must never show sync/ops notes —
   * text + listen still work; highlight simply stays off until timings exist.
   */
  adminNotes?: boolean | undefined;
  /** Complete reviewed English word lookup; incomplete bundles are ignored. */
  wordLookup?: WordLookupBundle | null | undefined;
  /** Global lesson mute from player chrome. */
  muted?: boolean | undefined;
  /** Lesson-theme passage look (Noto 16px / 400) + bottom dock controls. */
  themePassage?: boolean | undefined;
  /** Extra icon tools (translation / mute) rendered inside the theme dock. */
  dockExtras?: ReactNode | undefined;
  /** Content between passage and dock (e.g. English translation). */
  belowText?: ReactNode | undefined;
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

function activeIndexAt(timings: WordTiming[], t: number): number {
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (!w || w.start == null || w.end == null) continue;
    if (t >= w.start && t < w.end) return i;
  }
  let best = -1;
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (!w || w.start == null || w.end == null) continue;
    if (w.start <= t) best = i;
  }
  return best;
}

/** Match API normalize_align_token — strip harakat/punct, fold alef variants. */
function normWord(s: string): string {
  let t = String(s || "")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[^\u0600-\u06FF0-9a-zA-Z]+/g, "");
  t = t
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
  return t.trim().toLowerCase();
}

function emitGapParts(gap: string, parts: TextPart[]) {
  if (!gap) return;
  const lines = gap.split("\n");
  lines.forEach((line, li) => {
    if (li > 0) parts.push({ kind: "break" });
    if (line) parts.push({ kind: "sep", text: line });
  });
}

/**
 * THE SYNC CONTRACT: one highlight span per audio timing entry (same index).
 * Display glyphs are sliced from the authored text when possible so spaces/punct stay;
 * the audio clock always follows word_timings[i] — never a re-tokenized word list.
 */
function buildPartsFromAudioTimings(
  authored: string,
  wordTimings: WordTiming[],
): { parts: TextPart[]; timings: WordTiming[] } {
  const src = String(authored || "").replace(/\r\n/g, "\n");
  const parts: TextPart[] = [];
  const timings: WordTiming[] = [];
  let cursor = 0;

  for (let i = 0; i < wordTimings.length; i++) {
    const tw = wordTimings[i];
    const needle = normWord(tw?.text || "");
    let foundStart = -1;
    let foundEnd = -1;

    if (needle) {
      const limit = Math.min(src.length, cursor + 120);
      for (let a = cursor; a < limit; a++) {
        let n = "";
        for (let b = a + 1; b <= Math.min(src.length, a + needle.length + 12); b++) {
          n = normWord(src.slice(a, b));
          if (!n) continue;
          if (n === needle) {
            foundStart = a;
            foundEnd = b;
            break;
          }
          if (!needle.startsWith(n)) break;
        }
        if (foundStart >= 0) break;
      }
    }

    if (foundStart >= 0) {
      emitGapParts(src.slice(cursor, foundStart), parts);
      const display = src.slice(foundStart, foundEnd);
      const idx = timings.length;
      parts.push({ kind: "word", text: display, wordIndex: idx });
      timings.push({
        index: idx,
        text: display,
        start: tw?.start ?? null,
        end: tw?.end ?? null,
        confidence: tw?.confidence,
        source: tw?.source,
      });
      cursor = foundEnd;
    } else {
      if (timings.length) parts.push({ kind: "sep", text: " " });
      const display = String(tw?.text || "").trim() || "…";
      const idx = timings.length;
      parts.push({ kind: "word", text: display, wordIndex: idx });
      timings.push({
        index: idx,
        text: display,
        start: tw?.start ?? null,
        end: tw?.end ?? null,
        confidence: tw?.confidence,
        source: tw?.source,
      });
    }
  }

  emitGapParts(src.slice(cursor), parts);
  return { parts, timings };
}

/**
 * Reusable narration + تلوين الكلمات أثناء القراءة.
 * Requires stored Deepgram-aligned timings — never fabricates pacing.
 * Optional complete wordLookup enables tap-to-hear + English meaning.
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
  wordLookup = null,
  muted = false,
  themePassage = false,
  dockExtras = null,
  belowText = null,
}: Props) {
  const parsed = useMemo(() => tokenizePreserving(text), [text]);

  // When audio timings exist: ONE span per timing (index-locked to the audio clock).
  // Re-tokenizing the page text independently was the bug — 40 on-screen words vs 37
  // timing chunks made the yellow cover jump after the first mismatch.
  const synced = useMemo(() => {
    if (wordTimings?.length) return buildPartsFromAudioTimings(text, wordTimings);
    return {
      parts: parsed.parts,
      timings: parsed.words.map((w, i) => ({ index: i, text: w, start: null, end: null })),
    };
  }, [text, wordTimings, parsed]);

  const parts = synced.parts;
  const timings = synced.timings;

  const src = (audioApproved !== false && mediaUrl(String(audioUrl || ""))) || undefined;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clipRef = useRef<HTMLAudioElement | null>(null);
  const segmentEndRef = useRef<number | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState(-1);
  const [highlightOn, setHighlightOn] = useState(true);
  const [rate, setRate] = useState(1);
  const [openGloss, setOpenGloss] = useState<number | null>(null);
  const lookupEnabled = Boolean(wordLookup?.complete);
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

  const stopClip = () => {
    const clip = clipRef.current;
    if (clip) {
      clip.pause();
      clipRef.current = null;
    }
    segmentEndRef.current = null;
  };

  useEffect(() => {
    if (!src) return;
    const el = new Audio(src);
    el.preload = "auto";
    el.playbackRate = rate;
    el.muted = muted;
    audioRef.current = el;

    const syncActive = () => {
      const end = segmentEndRef.current;
      if (end != null && el.currentTime >= end) {
        el.pause();
        segmentEndRef.current = null;
        setActive(-1);
        setPlaying(false);
        return;
      }
      if (!highlightRef.current) {
        setActive(-1);
        return;
      }
      setActive(activeIndexAt(timingsRef.current, el.currentTime));
    };

    const stopRaf = () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    const tick = () => {
      syncActive();
      if (!el.paused && !el.ended) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };
    const onPlay = () => {
      setPlaying(true);
      stopRaf();
      rafRef.current = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      stopRaf();
      syncActive();
    };
    const onEnded = () => {
      setPlaying(false);
      setActive(-1);
      segmentEndRef.current = null;
      stopRaf();
    };
    el.addEventListener("timeupdate", syncActive);
    el.addEventListener("seeked", syncActive);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    if (autoPlay) void el.play().catch(() => undefined);
    return () => {
      stopRaf();
      el.pause();
      el.removeEventListener("timeupdate", syncActive);
      el.removeEventListener("seeked", syncActive);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      audioRef.current = null;
      stopClip();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recreate only when audio URL changes
  }, [src, autoPlay]);

  // Keep the highlighted word visible inside the text box while audio plays
  useEffect(() => {
    if (active < 0) return;
    const root = textRef.current;
    if (!root) return;
    const el = root.querySelector(`[data-wi="${active}"]`) as HTMLElement | null;
    if (!el) return;
    const rootRect = root.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const pad = 12;
    if (elRect.top < rootRect.top + pad || elRect.bottom > rootRect.bottom - pad) {
      const top =
        el.offsetTop - root.clientHeight / 2 + el.offsetHeight / 2;
      root.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [active]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
    if (clipRef.current) clipRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    setOpenGloss(null);
    stopClip();
  }, [text, wordLookup]);

  const toggle = async () => {
    stopClip();
    setOpenGloss(null);
    const el = audioRef.current;
    if (!el) return;
    segmentEndRef.current = null;
    if (el.paused) {
      // After natural end, play must restart from 0 or highlight looks "stuck/wrong"
      if (el.ended || (el.duration > 0 && el.currentTime >= el.duration - 0.05)) {
        el.currentTime = 0;
      }
      setActive(highlightRef.current ? activeIndexAt(timingsRef.current, el.currentTime) : -1);
      await el.play();
    } else {
      el.pause();
    }
  };

  const replay = async () => {
    stopClip();
    setOpenGloss(null);
    const el = audioRef.current;
    if (!el) return;
    segmentEndRef.current = null;
    el.currentTime = 0;
    setActive(highlightRef.current ? activeIndexAt(timingsRef.current, 0) : -1);
    await el.play();
  };

  const playWord = async (wordIndex: number) => {
    const gloss = glossForOccurrence(wordLookup, wordIndex);
    if (!gloss) return;
    setOpenGloss(wordIndex);
    stopClip();
    const passage = audioRef.current;
    if (passage && !passage.paused) passage.pause();

    const clipUrl = gloss.audio_url ? mediaUrl(gloss.audio_url) : null;
    if (clipUrl) {
      const clip = new Audio(clipUrl);
      clipRef.current = clip;
      clip.playbackRate = rate;
      clip.muted = muted;
      clip.onended = () => {
        clipRef.current = null;
      };
      await clip.play().catch(() => undefined);
      return;
    }

    const start = gloss.start;
    const end = gloss.end;
    if (passage && start != null && end != null && end > start) {
      segmentEndRef.current = end;
      passage.currentTime = start;
      setActive(wordIndex);
      await passage.play().catch(() => undefined);
    }
  };

  const showText = !listenOnly && Boolean(String(text || "").trim());
  const showHighlightToggle = showText && Boolean(src) && hasTimedWords;
  const openMeaning =
    openGloss != null ? glossForOccurrence(wordLookup, openGloss)?.meaning_en || null : null;

  const hasAudioUi = Boolean(src && audioApproved !== false);
  const showDock = themePassage && (hasAudioUi || Boolean(dockExtras) || adminNotes);

  const legacyControls = (
    <div className={`whn-controls whn-controls-b ${listenOnly ? "is-listen-only" : ""}`}>
      {hasAudioUi ? (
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

  const themeDock = showDock ? (
    <div className={`lt-audio-dock ${listenOnly ? "is-listen-only" : ""}`} role="toolbar" aria-label={ui("مشغّل الصوت", "Audio player")}>
      {hasAudioUi ? (
        <>
          <button
            type="button"
            className={`lt-dock-play ${playing ? "is-playing" : ""}`}
            onClick={() => void toggle()}
            aria-label={playing ? "إيقاف" : "استمع"}
          >
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button type="button" className="lt-dock-ico" onClick={() => void replay()} aria-label="إعادة">
            <RotateCcw size={15} />
          </button>
          <span className="lt-dock-label">{playing ? "إيقاف" : "استمع"}</span>
          <span className="lt-dock-spacer" />
          <div className="lt-dock-rates" role="group" aria-label="السرعة">
            {[0.75, 1, 1.25].map((r) => (
              <button
                key={r}
                type="button"
                className={rate === r ? "on" : ""}
                aria-pressed={rate === r}
                onClick={() => setRate(r)}
              >
                {r}×
              </button>
            ))}
          </div>
          {showHighlightToggle ? (
            <button
              type="button"
              className={`lt-dock-ico ${highlightOn ? "on" : ""}`}
              aria-pressed={highlightOn}
              aria-label="تلوين الكلمات"
              onClick={() => setHighlightOn((v) => !v)}
            >
              <Highlighter size={15} />
            </button>
          ) : null}
        </>
      ) : adminNotes ? (
        <span className="whn-muted">
          <Volume2 size={15} /> لا يوجد صوت معتمد بعد
        </span>
      ) : null}
      {dockExtras}
    </div>
  ) : null;

  /** Keep Arabic spaces visible — normal spaces between inline word nodes collapse in CSS. */
  const renderSep = (raw: string) =>
    raw
      .replace(/ /g, "\u00A0")
      .replace(/\u00A0*\n\u00A0*/g, "\n");

  const passage = showText ? (
    <p
      ref={textRef}
      className="whn-text"
      aria-live="polite"
      style={
        themePassage
          ? {
              fontFamily: '"Noto Sans Arabic", "IBM Plex Sans Arabic", Tahoma, sans-serif',
              fontSize: 16,
              fontWeight: 400,
              lineHeight: 1.9,
              letterSpacing: 0,
              whiteSpace: "pre-wrap",
              wordBreak: "normal",
              overflowWrap: "break-word",
            }
          : undefined
      }
    >
      {parts.map((part, i) => {
        if (part.kind === "break") return <br key={`br-${i}`} />;
        if (part.kind === "sep") {
          return (
            <span key={`sep-${i}`} className="whn-sep" style={{ whiteSpace: "pre", fontWeight: "inherit", color: "inherit" }}>
              {renderSep(part.text)}
            </span>
          );
        }
        const timed = timings[part.wordIndex];
        const isActive = canHighlight && part.wordIndex === active;
        const unaligned = timed?.start == null;
        const gloss = lookupEnabled ? glossForOccurrence(wordLookup, part.wordIndex) : null;
        const wordStyle = themePassage
          ? { fontFamily: "inherit", fontSize: "inherit", fontWeight: 400 as const, letterSpacing: 0, padding: 0, margin: 0 }
          : undefined;
        if (gloss) {
          return (
            <button
              key={`w-${part.wordIndex}-${part.text}`}
              type="button"
              data-wi={part.wordIndex}
              className={`whn-word whn-word-tap ${isActive ? "whn-active" : ""} ${openGloss === part.wordIndex ? "whn-gloss-open" : ""}`}
              onClick={() => void playWord(part.wordIndex)}
              aria-label={ui(`استمع: ${part.text}`, `Listen: ${part.text}`)}
              aria-expanded={openGloss === part.wordIndex}
              style={wordStyle}
            >
              {part.text}
            </button>
          );
        }
        return (
          <span
            key={`w-${part.wordIndex}-${part.text}`}
            data-wi={part.wordIndex}
            className={`whn-word ${isActive ? "whn-active" : ""} ${unaligned && canHighlight ? "whn-untimed" : ""}`}
            style={wordStyle}
          >
            {part.text}
          </span>
        );
      })}
    </p>
  ) : null;

  return (
    <div
      className={`whn ${listenOnly ? "whn-listen-only" : ""} ${lookupEnabled ? "whn-lookup-on" : ""} ${themePassage ? "lt-passage lt-dock-mode" : ""} ${className || ""}`}
      dir="rtl"
      lang="ar"
      translate="no"
    >
      {title ? <div className="whn-title">{title}</div> : null}

      {themePassage ? null : hasAudioUi ? (
        legacyControls
      ) : adminNotes ? (
        <p className="whn-muted">
          <Volume2 size={15} /> لا يوجد صوت معتمد بعد
        </p>
      ) : null}

      {passage}

      {openMeaning ? (
        <div className="whn-gloss-popup" lang="en" dir="ltr" role="status">
          {openMeaning}
        </div>
      ) : null}

      {belowText}

      {adminNotes && src && showText && !hasTimedWords ? (
        <p className="whn-note">{ui("النص ظاهر — تلوين الكلمات يحتاج مزامنة صوتية معتمدة.", "Text shown — word highlighting needs approved audio sync.")}</p>
      ) : null}
      {adminNotes && src && alignmentStatus === "failed" ? (
        <p className="whn-warn">{ui("مزامنة الكلمات تحتاج مراجعة — لن يُعرض تمييز غير موثوق.", "Word sync needs review — unreliable highlighting will not be shown.")}</p>
      ) : null}
      {adminNotes && src && alignmentStatus === "review" && highlightOn && showHighlightToggle ? (
        <p className="whn-note">{ui("المزامنة جزئية — الكلمات غير المتطابقة لا تُلوَّن.", "Sync is partial — unmatched words are not highlighted.")}</p>
      ) : null}

      {themePassage ? themeDock : null}
    </div>
  );
}
