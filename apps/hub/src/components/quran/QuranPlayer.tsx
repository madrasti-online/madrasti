import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { tx, useLang } from "@/lib/i18n";
import { translationDirection } from "./translation-languages";
import { useQuranTranslation } from "./useQuranTranslation";
import "./quran-translation-page.css";
export type PlayerWord = {
  position: number;
  text_uthmani: string;
  char_type_name?: string | null;
};

export type PlayerVerse = {
  verse_number: number;
  verse_key: string;
  text_uthmani: string;
  words: PlayerWord[];
};

export type PlayerTimestamp = {
  verse_number?: number | null;
  verse_key?: string | null;
  timestamp_from?: number | null;
  timestamp_to?: number | null;
  segments?: Array<[number, number, number] | number[]>;
};

export type PlayerPayload = {
  chapter: {
    chapter_number: number;
    name_arabic?: string;
    name_simple?: string;
    verses_count?: number;
  };
  verses: PlayerVerse[];
  reciter?: {
    id: number;
    name_en: string;
    name_ar?: string | null;
    enabled_sync_memorisation?: boolean;
  } | null;
  audio?: { audio_url?: string | null } | null;
  timestamps: PlayerTimestamp[];
  word_sync_ready: boolean;
  mode: string;
};

type Active = { verseKey: string; wordPos: number | null };

type FlatWord = {
  verseKey: string;
  verseNumber: number;
  position: number;
  text: string;
  isEndMarker?: boolean;
};

const MAX_LINES = 4;
const PAGE_LINE_EM = 2.1;
const CACHE_NAME = "madrasti-quran-audio-v1";
const blobUrlBySrc = new Map<string, string>();

const SPEED_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 0.25, label: "0.25×" },
  { value: 0.5, label: "0.50×" },
  { value: 0.75, label: "0.75×" },
  { value: 1, label: "1×" },
];

function msNow(audio: HTMLAudioElement | null) {
  return Math.floor((audio?.currentTime || 0) * 1000);
}

function formatClock(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

async function resolveCachedAudio(src: string): Promise<string> {
  if (!src) return src;
  const hit = blobUrlBySrc.get(src);
  if (hit) return hit;
  try {
    if (typeof caches !== "undefined") {
      const cache = await caches.open(CACHE_NAME);
      let res = await cache.match(src);
      if (!res) {
        const fetched = await fetch(src, { mode: "cors", credentials: "omit" });
        if (!fetched.ok) throw new Error(`audio ${fetched.status}`);
        await cache.put(src, fetched.clone());
        res = fetched;
      }
      const blob = await res.blob();
      const obj = URL.createObjectURL(blob);
      blobUrlBySrc.set(src, obj);
      return obj;
    }
  } catch {
    // CDN may block CORS cache; fall through to direct URL + browser buffer.
  }
  return src;
}

function wordStartMs(ts: PlayerTimestamp | undefined, wordPos: number): number | null {
  if (!ts) return null;
  for (const seg of ts.segments || []) {
    if (!Array.isArray(seg) || seg.length < 3) continue;
    if (Number(seg[0]) === Number(wordPos)) return Number(seg[1]);
  }
  return ts.timestamp_from != null ? Number(ts.timestamp_from) : null;
}

function wordEndMs(ts: PlayerTimestamp | undefined, wordPos: number): number | null {
  if (!ts) return null;
  for (const seg of ts.segments || []) {
    if (!Array.isArray(seg) || seg.length < 3) continue;
    if (Number(seg[0]) === Number(wordPos)) return Number(seg[2]);
  }
  return null;
}

/**
 * Tahfiz / talqeen (تلقين) unit is a مقطع at natural وقف — NOT a fixed word count
 * and NOT a fixed number of seconds.
 *
 * Primary split: silence gaps in the reciter’s word timings (proxy for waqf/ibtida’).
 * Short ayahs stay whole (آية آية). Long ayahs: مقطع → ×3 → then full ayah.
 */
const ECHO_SHORT_AYAH_MS = 9000; // ~ short ayah: teach as one unit
const ECHO_SHORT_AYAH_WORDS = 8;
const ECHO_GAP_BREAK_MS = 320; // reciter pause between words ≈ phrase boundary
const ECHO_FORCE_SPLIT_MS = 14000; // safety only if one continuous long stretch
const ECHO_PHRASE_REPS = 3;
const ECHO_FULL_AYAH_REPS = 1;
const ECHO_MIN_PAUSE_MS = 2500;

type EchoUnit = {
  kind: "phrase" | "ayah";
  verseKey: string;
  verseNumber: number;
  startMs: number;
  endMs: number;
  wordFrom: number | null;
  wordTo: number | null;
  label: string;
};

type TimedWord = { pos: number; start: number; end: number; waqf?: boolean };

/** Mushaf stop signs after a word: ۗ قف أولى (06D7), ۘ قف لازم (06D8), ۚ قف جائز (06DA). */
const WAQF_STOP_RE = /[\u06D7\u06D8\u06DA]/;
const WAQF_MIN_WORDS = 3;

/** Split at Mushaf waqf signs when the ayah has them; otherwise return null (use timing gaps). */
function splitByWaqfMarks(timed: TimedWord[]): TimedWord[][] | null {
  if (timed.length < 2 || !timed.some((w, i) => i < timed.length - 1 && w.waqf)) return null;
  const chunks: TimedWord[][] = [];
  let cur: TimedWord[] = [];
  for (let i = 0; i < timed.length; i += 1) {
    cur.push(timed[i]!);
    const isLast = i === timed.length - 1;
    if (isLast || (timed[i]!.waqf && cur.length >= WAQF_MIN_WORDS)) {
      chunks.push(cur);
      cur = [];
    }
  }
  if (cur.length) chunks.push(cur);
  // Only one piece means the marks gave no useful split — fall back to timing gaps.
  return chunks.length > 1 ? chunks : null;
}

function splitByReciterPauses(timed: TimedWord[]): TimedWord[][] {
  if (!timed.length) return [];
  if (timed.length === 1) return [timed];

  const byWaqf = splitByWaqfMarks(timed);
  if (byWaqf) return byWaqf;

  // Break where the reciter leaves a natural gap (approx. waqf / breath).
  const breakAfter = new Set<number>();
  for (let i = 0; i < timed.length - 1; i += 1) {
    const gap = timed[i + 1]!.start - timed[i]!.end;
    if (gap >= ECHO_GAP_BREAK_MS) breakAfter.add(i);
  }

  // If the ayah is one long continuous stretch, force splits at the largest gaps
  // (still gap-based — not fixed 5 words / 5 seconds).
  const totalMs = timed[timed.length - 1]!.end - timed[0]!.start;
  if (!breakAfter.size && totalMs > ECHO_FORCE_SPLIT_MS) {
    const gaps = timed.slice(0, -1).map((w, i) => ({
      i,
      gap: timed[i + 1]!.start - w.end,
    }));
    gaps.sort((a, b) => b.gap - a.gap);
    const parts = Math.max(2, Math.ceil(totalMs / ECHO_FORCE_SPLIT_MS));
    for (const g of gaps.slice(0, parts - 1)) breakAfter.add(g.i);
  }

  const chunks: TimedWord[][] = [];
  let cur: TimedWord[] = [];
  for (let i = 0; i < timed.length; i += 1) {
    cur.push(timed[i]!);
    if (breakAfter.has(i) || i === timed.length - 1) {
      chunks.push(cur);
      cur = [];
    }
  }
  return chunks.filter((c) => c.length);
}

function buildEchoUnits(
  verses: PlayerVerse[],
  byVerse: Map<string, PlayerTimestamp>,
): EchoUnit[] {
  const units: EchoUnit[] = [];
  for (const v of verses) {
    const ts = byVerse.get(v.verse_key);
    const ayahStart = ts?.timestamp_from != null ? Number(ts.timestamp_from) : null;
    const ayahEnd = ts?.timestamp_to != null ? Number(ts.timestamp_to) : null;
    const words = (v.words || []).filter((w) => (w.char_type_name || "word") !== "end");
    const timed = words
      .map((w) => {
        const pos = Number(w.position);
        const start = wordStartMs(ts, pos);
        const end = wordEndMs(ts, pos);
        return start != null && end != null
          ? { pos, start, end, waqf: WAQF_STOP_RE.test(String(w.text_uthmani || "")) }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (ayahStart == null || ayahEnd == null || ayahEnd <= ayahStart) continue;

    const ayahDur = ayahEnd - ayahStart;
    const shortAyah =
      ayahDur <= ECHO_SHORT_AYAH_MS || timed.length <= ECHO_SHORT_AYAH_WORDS || timed.length < 2;

    if (shortAyah) {
      // التلقين آية آية — whole ayah is the مقطع
      units.push({
        kind: "phrase",
        verseKey: v.verse_key,
        verseNumber: v.verse_number,
        startMs: ayahStart,
        endMs: ayahEnd,
        wordFrom: timed[0]?.pos ?? null,
        wordTo: timed[timed.length - 1]?.pos ?? null,
        label: `${tx("Ayah", "الآية")} ${v.verse_number}`,
      });
      continue;
    }

    // Long ayah: مقاطع at reciter pauses, then join as full ayah
    const chunks = splitByReciterPauses(timed);
    chunks.forEach((chunk, idx) => {
      const first = chunk[0]!;
      const last = chunk[chunk.length - 1]!;
      units.push({
        kind: "phrase",
        verseKey: v.verse_key,
        verseNumber: v.verse_number,
        startMs: first.start,
        endMs: last.end,
        wordFrom: first.pos,
        wordTo: last.pos,
        label: `${tx("Ayah", "الآية")} ${v.verse_number} · ${tx("maqta", "مقطع")} ${idx + 1}/${chunks.length}`,
      });
    });
    units.push({
      kind: "ayah",
      verseKey: v.verse_key,
      verseNumber: v.verse_number,
      startMs: ayahStart,
      endMs: ayahEnd,
      wordFrom: timed[0]?.pos ?? null,
      wordTo: timed[timed.length - 1]?.pos ?? null,
      label: `${tx("Ayah", "الآية")} ${v.verse_number} · ${tx("full", "كاملة")}`,
    });
  }
  return units;
}

export type PlayerAction = {
  /** Increment to re-trigger the same action. */
  key: number;
  kind: "play" | "pause" | "restart";
};

export function QuranPlayer({
  payload,
  hideText = false,
  ayahFrom,
  ayahTo,
  variant = "default",
  action = null,
  drillMode = "off",
}: {
  payload: PlayerPayload;
  hideText?: boolean;
  ayahFrom?: number;
  ayahTo?: number;
  variant?: "default" | "studio";
  /** Parent-driven play/pause/restart (session steps). */
  action?: PlayerAction | null;
  /** "echo" = Mu'allim tahfiz: phrase → pause → student repeats (×3) → full ayah. */
  drillMode?: "off" | "echo";
}) {
  const studio = variant === "studio";
  const { lang } = useLang();
  const translation = useQuranTranslation(payload.chapter.chapter_number, !hideText);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const pageBoxRef = useRef<HTMLDivElement | null>(null);
  const stopAtMsRef = useRef<number | null>(null);
  const clipDoneRef = useRef<(() => void) | null>(null);
  const echoCancelRef = useRef(false);
  const echoRunIdRef = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [phraseRange, setPhraseRange] = useState<{ verseKey: string; from: number; to: number } | null>(
    null,
  );
  const [echoStatus, setEchoStatus] = useState<{
    phase: "reciter" | "student" | "done" | "idle";
    title: string;
    detail: string;
  } | null>(null);
  const [cachedSrc, setCachedSrc] = useState("");
  const [cacheReady, setCacheReady] = useState(false);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<FlatWord[][]>([[]]);
  const [speed, setSpeed] = useState(1);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);

  const sourceUrl = payload.audio?.audio_url || "";

  useEffect(() => {
    const el = audioRef.current;
    if (el) el.playbackRate = speed;
  }, [speed, cachedSrc]);

  const verses = useMemo(() => {
    return (payload.verses || []).filter((v) => {
      if (ayahFrom != null && v.verse_number < ayahFrom) return false;
      if (ayahTo != null && v.verse_number > ayahTo) return false;
      return true;
    });
  }, [payload.verses, ayahFrom, ayahTo]);

  const byVerse = useMemo(() => {
    const map = new Map<string, PlayerTimestamp>();
    for (const t of payload.timestamps || []) {
      const key = t.verse_key || (t.verse_number != null ? `${payload.chapter.chapter_number}:${t.verse_number}` : "");
      if (key) map.set(key, t);
    }
    return map;
  }, [payload.timestamps, payload.chapter.chapter_number]);

  // Lesson window: play and time only the selected ayahs, not the whole surah audio file.
  const lessonWindow = useMemo(() => {
    let startMs: number | null = null;
    let endMs: number | null = null;
    for (const v of verses) {
      const ts = byVerse.get(v.verse_key);
      if (!ts || ts.timestamp_from == null || ts.timestamp_to == null) continue;
      const f = Number(ts.timestamp_from);
      const e = Number(ts.timestamp_to);
      startMs = startMs == null ? f : Math.min(startMs, f);
      endMs = endMs == null ? e : Math.max(endMs, e);
    }
    if (startMs == null || endMs == null || endMs <= startMs) return null;
    return { startMs, endMs, startSec: startMs / 1000, endSec: endMs / 1000 };
  }, [verses, byVerse]);

  const flatWords = useMemo(() => {
    const out: FlatWord[] = [];
    for (const v of verses) {
      const words = (v.words || []).filter((w) => (w.char_type_name || "word") !== "end");
      if (words.length) {
        for (const w of words) {
          out.push({
            verseKey: v.verse_key,
            verseNumber: v.verse_number,
            position: Number(w.position),
            text: w.text_uthmani,
          });
        }
        out.push({
          verseKey: v.verse_key,
          verseNumber: v.verse_number,
          position: -1,
          text: String(v.verse_number),
          isEndMarker: true,
        });
      } else if (v.text_uthmani) {
        out.push({
          verseKey: v.verse_key,
          verseNumber: v.verse_number,
          position: 1,
          text: v.text_uthmani,
        });
        out.push({
          verseKey: v.verse_key,
          verseNumber: v.verse_number,
          position: -1,
          text: String(v.verse_number),
          isEndMarker: true,
        });
      }
    }
    return out;
  }, [verses]);

  // Preload / cache surah audio on open.
  useEffect(() => {
    let cancelled = false;
    setCacheReady(false);
    setCachedSrc("");
    setCurrentSec(0);
    setDurationSec(0);
    setPlaying(false);
    if (!sourceUrl) return;
    void (async () => {
      const resolved = await resolveCachedAudio(sourceUrl);
      if (cancelled) return;
      setCachedSrc(resolved);
      setCacheReady(true);
      const el = audioRef.current;
      if (el) {
        el.preload = "auto";
        if (el.src !== resolved) {
          el.src = resolved;
          el.load();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sourceUrl]);

  // Continuous paragraph → pages of ~4 lines (measured).
  useLayoutEffect(() => {
    const box = pageBoxRef.current;
    const measure = measureRef.current;
    if (!box || !measure || hideText || !flatWords.length) {
      setPages([flatWords.length ? flatWords : []]);
      setPage(0);
      return;
    }

    const width = box.clientWidth;
    if (width < 40) {
      setPages([flatWords]);
      setPage(0);
      return;
    }

    measure.style.width = `${width}px`;
    const fontPx = Number.parseFloat(getComputedStyle(measure).fontSize) || 24;
    const maxH = PAGE_LINE_EM * MAX_LINES * fontPx;
    const built: FlatWord[][] = [];
    let current: FlatWord[] = [];
    measure.innerHTML = "";

    // Split into whole ayahs (each ends with its end marker) so a page never cuts an ayah.
    const units: FlatWord[][] = [];
    let unit: FlatWord[] = [];
    for (const w of flatWords) {
      unit.push(w);
      if (w.isEndMarker) {
        units.push(unit);
        unit = [];
      }
    }
    if (unit.length) units.push(unit);

    const appendSpans = (list: FlatWord[]) => {
      for (const w of list) {
        const span = document.createElement("span");
        span.className = w.isEndMarker
          ? "mx-1 inline align-super text-sm text-muted-foreground"
          : "mx-0.5 inline";
        span.textContent = w.text;
        measure.appendChild(span);
      }
    };

    for (const u of units) {
      appendSpans(u);
      if (measure.scrollHeight > maxH + 2 && current.length > 0) {
        // This ayah does not fit: start a new page with it.
        built.push(current);
        measure.innerHTML = "";
        appendSpans(u);
        current = [...u];
      } else {
        current.push(...u);
      }
    }
    if (current.length) built.push(current);
    setPages(built.length ? built : [[]]);
    setPage((p) => Math.min(p, Math.max(0, built.length - 1)));
  }, [flatWords, hideText, payload.chapter.chapter_number, ayahFrom, ayahTo]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const winStart = lessonWindow?.startSec ?? 0;
    const alignToWindow = () => {
      if (lessonWindow && el.readyState >= 1 && (el.currentTime || 0) < winStart - 0.05) {
        el.currentTime = winStart;
      }
    };
    const syncClock = () => {
      if (lessonWindow) {
        setCurrentSec(Math.max(0, (el.currentTime || 0) - winStart));
        setDurationSec(lessonWindow.endSec - winStart);
        return;
      }
      setCurrentSec(el.currentTime || 0);
      if (Number.isFinite(el.duration) && el.duration > 0) setDurationSec(el.duration);
    };

    const onTime = () => {
      syncClock();
      const t = msNow(el);
      const stopAt = stopAtMsRef.current;
      if (stopAt != null && t >= stopAt) {
        el.pause();
        stopAtMsRef.current = null;
        const done = clipDoneRef.current;
        clipDoneRef.current = null;
        done?.();
        return;
      }
      if (lessonWindow && t >= lessonWindow.endMs) {
        el.pause();
        el.currentTime = lessonWindow.startSec;
        setActive(null);
        syncClock();
        return;
      }
      if (!payload.word_sync_ready) return;
      let hit: Active | null = null;
      for (const verse of verses) {
        const ts = byVerse.get(verse.verse_key);
        if (!ts || ts.timestamp_from == null || ts.timestamp_to == null) continue;
        if (t < Number(ts.timestamp_from) || t > Number(ts.timestamp_to)) continue;
        let wordPos: number | null = null;
        for (const seg of ts.segments || []) {
          if (!Array.isArray(seg) || seg.length < 3) continue;
          const [idx, start, end] = seg;
          if (t >= Number(start) && t <= Number(end)) {
            wordPos = Number(idx);
            break;
          }
        }
        hit = { verseKey: verse.verse_key, wordPos };
        break;
      }
      setActive(hit);
    };

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      setActive(null);
      stopAtMsRef.current = null;
      syncClock();
    };
    const onMeta = () => {
      alignToWindow();
      syncClock();
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("durationchange", onMeta);
    alignToWindow();
    syncClock();
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("durationchange", onMeta);
    };
  }, [payload.word_sync_ready, byVerse, verses, cachedSrc, lessonWindow]);

  const seekTo = (sec: number) => {
    const el = audioRef.current;
    if (!el || !cachedSrc) return;
    stopAtMsRef.current = null;
    const base = lessonWindow?.startSec ?? 0;
    const max = lessonWindow ? lessonWindow.endSec - base : durationSec || el.duration || 0;
    const rel = Math.max(0, Math.min(sec, max));
    el.currentTime = base + rel;
    setCurrentSec(rel);
  };

  const playWord = useCallback(
    (verseKey: string, wordPos: number) => {
      const el = audioRef.current;
      if (!el || !cachedSrc) return;
      // Manual word tap cancels echo drill.
      echoCancelRef.current = true;
      echoRunIdRef.current += 1;
      setEchoStatus(null);
      setPhraseRange(null);
      const ts = byVerse.get(verseKey);
      const start = wordStartMs(ts, wordPos);
      if (start == null) return;
      const end = wordEndMs(ts, wordPos);
      stopAtMsRef.current = end != null ? end : null;
      clipDoneRef.current = null;
      setActive({ verseKey, wordPos });
      const seek = () => {
        el.currentTime = Math.max(0, start / 1000);
        void el.play().catch(() => undefined);
      };
      if (el.readyState >= 1) seek();
      else el.addEventListener("loadedmetadata", seek, { once: true });
    },
    [byVerse, cachedSrc],
  );

  const playClip = useCallback(
    (startMs: number, endMs: number, verseKey: string, wordPos: number | null) =>
      new Promise<void>((resolve) => {
        const el = audioRef.current;
        if (!el || !cachedSrc) {
          resolve();
          return;
        }
        const safeEnd = Math.max(endMs, startMs + 200);
        stopAtMsRef.current = safeEnd;
        clipDoneRef.current = () => resolve();
        setActive({ verseKey, wordPos });
        const seek = () => {
          el.currentTime = Math.max(0, startMs / 1000);
          void el.play().catch(() => {
            clipDoneRef.current = null;
            resolve();
          });
        };
        if (el.readyState >= 1) seek();
        else el.addEventListener("loadedmetadata", seek, { once: true });
      }),
    [cachedSrc],
  );

  const sleepMs = (ms: number, runId: number) =>
    new Promise<void>((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (echoCancelRef.current || echoRunIdRef.current !== runId) {
          resolve();
          return;
        }
        if (Date.now() - started >= ms) {
          resolve();
          return;
        }
        window.setTimeout(tick, 80);
      };
      tick();
    });

  const runEchoDrill = useCallback(async () => {
    const runId = ++echoRunIdRef.current;
    echoCancelRef.current = false;
    const units = buildEchoUnits(verses, byVerse);
    if (!units.length) {
      setEchoStatus({
        phase: "idle",
        title: tx("Repeat mode", "وضع الترديد"),
        detail: tx("Word timings unavailable for this voice — use Listen, or change reciter.", "توقيت الكلمات غير متاح لهذا الصوت — استخدم الاستماع أو غيّر القارئ."),
      });
      return;
    }

    // Group: phrases for an ayah, then the full-ayah unit that follows.
    let i = 0;
    while (i < units.length && !echoCancelRef.current && echoRunIdRef.current === runId) {
      const unit = units[i]!;
      if (unit.kind === "phrase") {
        for (let rep = 1; rep <= ECHO_PHRASE_REPS; rep += 1) {
          if (echoCancelRef.current || echoRunIdRef.current !== runId) break;
          if (unit.wordFrom != null && unit.wordTo != null) {
            setPhraseRange({ verseKey: unit.verseKey, from: unit.wordFrom, to: unit.wordTo });
          }
          setEchoStatus({
            phase: "reciter",
            title: tx("Reciter (talqeen)", "القارئ (تلقين)"),
            detail: `${unit.label} · ${rep}/${ECHO_PHRASE_REPS} — ${tx("listen to the maqta", "استمع إلى المقطع")}`,
          });
          await playClip(unit.startMs, unit.endMs, unit.verseKey, unit.wordFrom);
          if (echoCancelRef.current || echoRunIdRef.current !== runId) break;
          // Pause ≈ length of what was heard (Mu’allim style), not a fixed 5s.
          const pause = Math.max(ECHO_MIN_PAUSE_MS, unit.endMs - unit.startMs);
          setEchoStatus({
            phase: "student",
            title: tx("Your turn", "دورك"),
            detail: `${tx("Repeat the same maqta out loud", "ردّد المقطع نفسه بصوت مسموع")} · ${rep}/${ECHO_PHRASE_REPS}`,
          });
          await sleepMs(pause, runId);
        }
        i += 1;
        continue;
      }

      // Full ayah after its phrases.
      for (let rep = 1; rep <= ECHO_FULL_AYAH_REPS; rep += 1) {
        if (echoCancelRef.current || echoRunIdRef.current !== runId) break;
        if (unit.wordFrom != null && unit.wordTo != null) {
          setPhraseRange({ verseKey: unit.verseKey, from: unit.wordFrom, to: unit.wordTo });
        }
        setEchoStatus({
          phase: "reciter",
          title: tx("Reciter", "القارئ"),
          detail: `${unit.label} · ${tx("join the phrases · round", "اجمع المقاطع · الجولة")} ${rep}/${ECHO_FULL_AYAH_REPS}`,
        });
        await playClip(unit.startMs, unit.endMs, unit.verseKey, unit.wordFrom);
        if (echoCancelRef.current || echoRunIdRef.current !== runId) break;
        const pause = Math.max(ECHO_MIN_PAUSE_MS, Math.floor((unit.endMs - unit.startMs) * 0.9));
        setEchoStatus({
          phase: "student",
          title: tx("Your turn", "دورك"),
          detail: `${tx("Recite the whole ayah out loud:", "اقرأ الآية كاملة بصوت مسموع:")} ${unit.verseNumber}`,
        });
        await sleepMs(pause, runId);
      }
      i += 1;
    }

    if (!echoCancelRef.current && echoRunIdRef.current === runId) {
      setPhraseRange(null);
      setEchoStatus({
        phase: "done",
        title: tx("Repeat complete", "اكتمل الترديد"),
        detail: tx("Ready for Memorise when you are.", "جاهز للحفظ متى شئت."),
      });
      const el = audioRef.current;
      el?.pause();
      setPlaying(false);
    }
  }, [byVerse, playClip, verses]);

  // If playback is outside the lesson window (or finished), start again from the first selected ayah.
  const ensureInWindow = (el: HTMLAudioElement) => {
    if (!lessonWindow) return;
    const t = el.currentTime || 0;
    if (t < lessonWindow.startSec - 0.05 || t >= lessonWindow.endSec - 0.2) {
      el.currentTime = lessonWindow.startSec;
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !cachedSrc) return;
    if (drillMode === "echo") {
      // During echo, play/pause only pauses the current clip; restart via step button.
      if (!el.paused) {
        el.pause();
        return;
      }
      void el.play().catch(() => undefined);
      return;
    }
    stopAtMsRef.current = null; // continuous play/pause
    clipDoneRef.current = null;
    if (el.paused) {
      ensureInWindow(el);
      void el.play();
    } else {
      el.pause();
    }
  };

  // Session steps (Listen / Memorise / …) drive playback directly.
  // Wait until audio element + cached src exist; retry briefly if not ready yet.
  useEffect(() => {
    if (!action) return;
    let cancelled = false;
    let tries = 0;

    const run = () => {
      if (cancelled) return;
      const el = audioRef.current;
      if (!el || !cachedSrc) {
        if (tries++ < 40) window.setTimeout(run, 100);
        return;
      }
      if (el.src !== cachedSrc) {
        el.src = cachedSrc;
        el.load();
      }

      if (drillMode === "echo") {
        if (action.kind === "pause") {
          echoCancelRef.current = true;
          echoRunIdRef.current += 1;
          el.pause();
          setPlaying(false);
          setEchoStatus(null);
          setPhraseRange(null);
          return;
        }
        // restart / play → start (or restart) Mu'allim echo drill
        void runEchoDrill();
        return;
      }

      echoCancelRef.current = true;
      echoRunIdRef.current += 1;
      setEchoStatus(null);
      setPhraseRange(null);
      stopAtMsRef.current = null;
      clipDoneRef.current = null;
      if (action.kind === "pause") {
        el.pause();
        setPlaying(false);
        return;
      }
      if (action.kind === "restart") {
        el.currentTime = lessonWindow?.startSec ?? 0;
        setCurrentSec(0);
        setActive(null);
      } else {
        ensureInWindow(el);
      }
      void el
        .play()
        .then(() => {
          if (!cancelled) setPlaying(true);
        })
        .catch(() => undefined);
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [action?.key, action?.kind, cachedSrc, drillMode, runEchoDrill]);

  // Leaving Repeat cancels the drill.
  useEffect(() => {
    if (drillMode === "echo") return;
    echoCancelRef.current = true;
    echoRunIdRef.current += 1;
    setEchoStatus(null);
    setPhraseRange(null);
  }, [drillMode]);

  const pageWords = pages[page] || [];
  const pageCount = Math.max(1, pages.length);
  const pageAyahs = useMemo(() => {
    const groups = new Map<string, FlatWord[]>();
    for (const word of pages[page] || []) {
      if (word.isEndMarker) continue;
      const words = groups.get(word.verseKey);
      if (words) words.push(word);
      else groups.set(word.verseKey, [word]);
    }
    return [...groups];
  }, [pages, page]);

  const translationMenu = !hideText && (
    <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      {translation.picker}
      {translation.loading && <span role="status" className="text-xs">{tx("Loading translation…", "جارٍ تحميل الترجمة…")}</span>}
      {translation.error && (
        <div role="alert" className="flex items-center gap-2 text-sm">
          {translation.error}
          <Button type="button" size="sm" variant="outline" onClick={translation.retry}>
            {tx("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      )}
    </div>
  );

  const renderWords = (
    wordClass: (on: boolean, tappable: boolean) => string,
    endClass = "ayah-no",
  ) => {
    const wordElement = (w: FlatWord, i: number) => {
      if (w.isEndMarker) {
        return (
          <span key={`${w.verseKey}-end-${i}`} className={endClass}>
            {endClass === "ayah-no" ? w.text : `﴿${w.text}﴾`}
          </span>
        );
      }
      const on =
        active?.verseKey === w.verseKey &&
        active?.wordPos != null &&
        Number(active.wordPos) === Number(w.position);
      const inPhrase =
        Boolean(phraseRange) &&
        phraseRange!.verseKey === w.verseKey &&
        Number(w.position) >= phraseRange!.from &&
        Number(w.position) <= phraseRange!.to;
      const tappable = Boolean(cachedSrc && payload.word_sync_ready);
      return (
        <span
          key={`${w.verseKey}-${w.position}-${i}`}
          role={tappable ? "button" : undefined}
          tabIndex={tappable ? 0 : undefined}
          onClick={() => {
            if (tappable) playWord(w.verseKey, w.position);
          }}
          onKeyDown={(e) => {
            if (!tappable) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              playWord(w.verseKey, w.position);
            }
          }}
          className={`${wordClass(on, tappable)}${inPhrase ? " phrase-on" : ""}`}
        >
          {w.text}
        </span>
      );
    };

    if (!translation.edition) return pageWords.map(wordElement);
    const direction = translationDirection(translation.languageTag, translation.edition.name);
    return (
      <div className="quran-translation-page" lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
        {pageAyahs.map(([key, words]) => {
          const text = translation.data[key];
          return (
            <section key={key} className="qtp-ayah" aria-label={`${tx("Ayah", "الآية")} ${key}`}>
              <div className="qtp-line" dir="ltr">
                <bdi className="qtp-reference">{key}</bdi>
                <p className="qtp-arabic" dir="rtl" lang="ar">
                  {words.map((w, i) => (
                    <Fragment key={`${key}-${w.position}`}>
                      {i > 0 ? " " : null}{wordElement(w, i)}
                    </Fragment>
                  ))}
                </p>
              </div>
              {!translation.loading && !translation.error && (
                <p className="qtp-meaning" lang={text ? translation.languageTag || "" : lang}
                  dir={text ? direction : lang === "ar" ? "rtl" : "ltr"}>
                  {text || tx("No translation available for this ayah.", "لا تتوفر ترجمة لهذه الآية.")}
                </p>
              )}
            </section>
          );
        })}
        <footer className="qtp-credit">
          {tx("Translation:", "ترجمة المعاني:")} <bdi>{translation.edition.name}</bdi>
        </footer>
      </div>
    );
  };

  if (studio) {
    return (
      <div className="studio-player">
        {translationMenu}
        {drillMode === "echo" ? (
          <div
            className={`echo-coach echo-${echoStatus?.phase || "idle"}`}
            role="status"
            aria-live="polite"
          >
            <b>{echoStatus?.title || tx("Talqeen", "التلقين")}</b>
            <span>
              {echoStatus?.detail ||
                tx("Tap Start — phone browsers block autoplay until you press.", "اضغط ابدأ — متصفحات الجوال تمنع التشغيل التلقائي حتى تضغط.")}
            </span>
            <button
              type="button"
              className="echo-start-btn"
              onClick={() => {
                void runEchoDrill();
              }}
            >
              {tx("Start / restart talqeen", "ابدأ / أعد التلقين")}
            </button>
          </div>
        ) : null}
        <div className="player-transport" role="group" aria-label={tx("Playback", "التشغيل")}>
          <button
            type="button"
            className="play-bar-btn"
            aria-label={playing ? tx("Pause", "إيقاف") : tx("Play", "تشغيل")}
            disabled={!cachedSrc}
            onClick={togglePlay}
          >
            {playing ? (
              <svg viewBox="0 0 24 24" aria-hidden>
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
          <span className="play-bar-time">{formatClock(currentSec)}</span>
          <input
            type="range"
            className="play-bar-seek"
            min={0}
            max={Math.max(durationSec, 0.1)}
            step={0.1}
            value={Math.min(currentSec, durationSec || 0)}
            disabled={!cachedSrc || durationSec <= 0}
            aria-label={tx("Seek", "التنقل")}
            onChange={(e) => seekTo(Number(e.target.value))}
          />
          <span className="play-bar-time">{formatClock(durationSec)}</span>
          <div className="speed-mini" role="group" aria-label={tx("Playback speed", "سرعة التشغيل")}>
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={!cachedSrc}
                className={speed === opt.value ? "on" : ""}
                onClick={() => setSpeed(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="self-quran-hero">
          <div className="self-quran-head">
            <h2 className="self-surah" lang="ar" dir="rtl">
              {payload.chapter.name_arabic || payload.chapter.name_simple}
            </h2>
            <p className="muted self-quran-meta">
              {payload.chapter.name_simple}
              {payload.reciter ? ` · ${payload.reciter.name_en}` : ""}
              {sourceUrl ? (cacheReady ? tx(" · ready", " · جاهز") : tx(" · caching…", " · جارٍ التحميل…")) : ""}
            </p>
          </div>

          {hideText ? (
            <p className="muted" style={{ textAlign: "center", marginTop: 16 }}>
              {tx("Text hidden · recite from memory", "النص مخفي · اقرأ من حفظك")}
            </p>
          ) : (
            <>
              <div
                ref={measureRef}
                aria-hidden
                className="pointer-events-none invisible absolute -z-10 self-verse"
                style={{ position: "absolute" }}
                dir="rtl"
              />
              <div ref={pageBoxRef} className={translation.edition ? undefined : "self-verse"} dir="rtl" lang="ar">
                {renderWords((on, tappable) => `qw${on ? " on" : ""}${tappable ? "" : ""}`)}
              </div>
            </>
          )}
        </div>

        <div className="page-nav">
          <button
            type="button"
            className="btn soft"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            {tx("Previous", "السابق")}
          </button>
          <span className="muted" style={{ fontSize: 11 }}>
            {page + 1}/{pageCount} · {tx("tap word", "اضغط الكلمة")}
          </span>
          <button
            type="button"
            className="btn soft"
            disabled={page >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
          >
            {tx("Next", "التالي")}
          </button>
        </div>

        {sourceUrl ? (
          <audio ref={audioRef} preload="auto" className="sr-only" src={cachedSrc || undefined} />
        ) : (
          <p className="muted">{tx("No audio for this selection.", "لا يوجد صوت لهذا الاختيار.")}</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      {translationMenu}
      <div
        className="flex items-center gap-2 rounded-xl border border-emerald-900/10 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 px-2 py-1 shadow-sm"
        role="group"
        aria-label={tx("Playback speed", "سرعة التشغيل")}
      >
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-900/70">
          {tx("Speed", "السرعة")}
        </span>
        <div className="grid flex-1 grid-cols-4 gap-0.5 rounded-lg bg-white/70 p-0.5 ring-1 ring-emerald-900/5 backdrop-blur">
          {SPEED_OPTIONS.map((opt) => {
            const on = speed === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={!cachedSrc}
                onClick={() => setSpeed(opt.value)}
                className={`rounded-md px-1.5 py-0.5 text-xs font-semibold transition ${
                  on
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "text-emerald-950/70 hover:bg-emerald-100/80 disabled:opacity-40"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-lg font-semibold">
            {payload.chapter.chapter_number}. {payload.chapter.name_simple}{" "}
            <span className="font-normal text-muted-foreground" dir="rtl">
              {payload.chapter.name_arabic}
            </span>
          </div>
          <div className="text-xs text-muted-foreground">
            {tx("Mode:", "الوضع:")} {payload.mode.replaceAll("_", " ")}
            {payload.reciter ? ` · ${payload.reciter.name_en}` : tx(" · text only", " · نص فقط")}
            {payload.word_sync_ready ? tx(" · word sync on", " · مزامنة الكلمات مفعّلة") : ""}
            {hideText ? tx(" · text hidden", " · النص مخفي") : ""}
            {sourceUrl ? (cacheReady ? tx(" · audio ready", " · الصوت جاهز") : tx(" · caching audio…", " · جارٍ تحميل الصوت…")) : ""}
            {speed !== 1 ? ` · ${speed}×` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={!cachedSrc} onClick={togglePlay}>
            {playing ? tx("Pause", "إيقاف") : tx("Play", "تشغيل")}
          </Button>
        </div>
      </div>

      {sourceUrl ? (
        <audio ref={audioRef} preload="auto" className="w-full" controls src={cachedSrc || undefined} />
      ) : (
        <p className="text-sm text-muted-foreground">{tx("No audio for this selection. Enable a reciter for listening.", "لا يوجد صوت لهذا الاختيار. فعّل قارئًا للاستماع.")}</p>
      )}

      {hideText ? (
        <p className="rounded-lg border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          {tx("Text hidden — recite from memory. Use Compare later to check against the reciter (no automatic grading).", "النص مخفي — اقرأ من حفظك. استخدم المقارنة لاحقًا للتحقق مع القارئ (دون تقييم آلي).")}
        </p>
      ) : (
        <div className="space-y-3">
          <div
            ref={measureRef}
            aria-hidden
            className="pointer-events-none invisible absolute -z-10 text-2xl leading-[2.1] tracking-wide"
            dir="rtl"
          />

          <div ref={pageBoxRef} className="min-h-[7.5rem] rounded-lg bg-background px-1 py-2" dir="rtl">
            <div lang="ar" className="text-2xl leading-[2.1] tracking-wide">
              {renderWords(
                (on, tappable) =>
                  `mx-0.5 inline rounded px-0.5 transition ${
                    on ? "bg-emerald-200 text-emerald-950" : tappable ? "hover:bg-emerald-50 cursor-pointer" : ""
                  }`,
                "mx-1 inline align-super text-sm text-muted-foreground",
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button size="sm" variant="outline" disabled={page <= 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              {tx("Previous", "السابق")}
            </Button>
            <span className="text-xs text-muted-foreground" dir="ltr">
              {tx("Page", "الصفحة")} {page + 1} / {pageCount}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              {tx("Next", "التالي")}
            </Button>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">
            {tx("Tap a word to hear it · audio caches when the surah opens", "اضغط كلمة لتسمعها · يُحمَّل الصوت عند فتح السورة")}
          </p>
        </div>
      )}
    </div>
  );
}
