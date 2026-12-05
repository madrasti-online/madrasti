import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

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
  { value: 1, label: "Normal" },
];

function msNow(audio: HTMLAudioElement | null) {
  return Math.floor((audio?.currentTime || 0) * 1000);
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

export function QuranPlayer({
  payload,
  hideText = false,
  ayahFrom,
  ayahTo,
}: {
  payload: PlayerPayload;
  hideText?: boolean;
  ayahFrom?: number;
  ayahTo?: number;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const pageBoxRef = useRef<HTMLDivElement | null>(null);
  const stopAtMsRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState<Active | null>(null);
  const [cachedSrc, setCachedSrc] = useState("");
  const [cacheReady, setCacheReady] = useState(false);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState<FlatWord[][]>([[]]);
  const [speed, setSpeed] = useState(1);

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

    for (const w of flatWords) {
      const span = document.createElement("span");
      span.className = w.isEndMarker
        ? "mx-1 inline align-super text-sm text-muted-foreground"
        : "mx-0.5 inline";
      span.textContent = w.text;
      measure.appendChild(span);
      current.push(w);
      if (measure.scrollHeight > maxH + 2 && current.length > 1) {
        measure.removeChild(span);
        current.pop();
        built.push(current);
        current = [w];
        measure.innerHTML = "";
        const again = document.createElement("span");
        again.className = span.className;
        again.textContent = w.text;
        measure.appendChild(again);
      }
    }
    if (current.length) built.push(current);
    setPages(built.length ? built : [[]]);
    setPage((p) => Math.min(p, Math.max(0, built.length - 1)));
  }, [flatWords, hideText, payload.chapter.chapter_number, ayahFrom, ayahTo]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTime = () => {
      const t = msNow(el);
      const stopAt = stopAtMsRef.current;
      if (stopAt != null && t >= stopAt) {
        el.pause();
        stopAtMsRef.current = null;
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
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
  }, [payload.word_sync_ready, byVerse, verses]);

  const playWord = useCallback(
    (verseKey: string, wordPos: number) => {
      const el = audioRef.current;
      if (!el || !cachedSrc) return;
      const ts = byVerse.get(verseKey);
      const start = wordStartMs(ts, wordPos);
      if (start == null) return;
      const end = wordEndMs(ts, wordPos);
      stopAtMsRef.current = end != null ? end : null;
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

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !cachedSrc) return;
    stopAtMsRef.current = null; // continuous play/pause
    if (el.paused) void el.play();
    else el.pause();
  };

  const pageWords = pages[page] || [];
  const pageCount = Math.max(1, pages.length);

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <div
        className="flex items-center gap-2 rounded-xl border border-emerald-900/10 bg-gradient-to-r from-emerald-50 via-teal-50 to-sky-50 px-2 py-1 shadow-sm"
        role="group"
        aria-label="Playback speed"
      >
        <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-900/70">
          Speed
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
            Mode: {payload.mode.replaceAll("_", " ")}
            {payload.reciter ? ` · ${payload.reciter.name_en}` : " · text only"}
            {payload.word_sync_ready ? " · word sync on" : ""}
            {hideText ? " · text hidden" : ""}
            {sourceUrl ? (cacheReady ? " · audio ready" : " · caching audio…") : ""}
            {speed !== 1 ? ` · ${speed}×` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={!cachedSrc} onClick={togglePlay}>
            {playing ? "Pause" : "Play"}
          </Button>
        </div>
      </div>

      {sourceUrl ? (
        <audio ref={audioRef} preload="auto" className="w-full" controls src={cachedSrc || undefined} />
      ) : (
        <p className="text-sm text-muted-foreground">No audio for this selection. Enable a reciter for listening.</p>
      )}

      {hideText ? (
        <p className="rounded-lg border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
          Text hidden — recite from memory. Use Compare later to check against the reciter (no automatic grading).
        </p>
      ) : (
        <div className="space-y-3">
          {/* Off-screen measurer for ~4-line pages */}
          <div
            ref={measureRef}
            aria-hidden
            className="pointer-events-none invisible absolute -z-10 text-2xl leading-[2.1] tracking-wide"
            dir="rtl"
          />

          <div
            ref={pageBoxRef}
            className="min-h-[7.5rem] rounded-lg bg-background px-1 py-2"
            dir="rtl"
          >
            <div className="text-2xl leading-[2.1] tracking-wide">
              {pageWords.map((w, i) => {
                if (w.isEndMarker) {
                  return (
                    <span
                      key={`${w.verseKey}-end-${i}`}
                      className="mx-1 inline align-super text-sm text-muted-foreground"
                    >
                      ﴿{w.text}﴾
                    </span>
                  );
                }
                const on =
                  active?.verseKey === w.verseKey &&
                  active?.wordPos != null &&
                  Number(active.wordPos) === Number(w.position);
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
                    className={`mx-0.5 inline rounded px-0.5 transition ${
                      on ? "bg-emerald-200 text-emerald-950" : tappable ? "hover:bg-emerald-50 cursor-pointer" : ""
                    }`}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </Button>
            <span className="text-xs text-muted-foreground" dir="ltr">
              Page {page + 1} / {pageCount}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= pageCount - 1}
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
            >
              Next
            </Button>
          </div>
          <p className="text-center text-[11px] text-muted-foreground">
            Tap a word to hear it · audio caches when the surah opens
          </p>
        </div>
      )}
    </div>
  );
}
