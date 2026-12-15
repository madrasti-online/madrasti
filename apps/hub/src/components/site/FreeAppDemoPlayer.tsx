import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronLeft, Sparkles, UserRound, Volume2, VolumeX } from "lucide-react";
import {
  guestDemoApi,
  mediaUrl,
  type GuestLesson,
  type GuestLessonCard,
  type GuestQuran,
  type GuestQuranPart,
  type GuestTask,
  type GuestTranslation,
} from "@/lib/guest-demo-api";

type Tab = "learn" | "quran" | "account";

export function FreeAppDemoPlayer() {
  const [tab, setTab] = useState<Tab>("learn");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 pt-6">
        {tab === "learn" ? <LearnPane /> : null}
        {tab === "quran" ? <QuranPane /> : null}
        {tab === "account" ? <AccountPane /> : null}
      </div>
      <nav className="absolute inset-x-3 bottom-3 flex justify-around rounded-3xl border bg-card/95 px-2 py-2 shadow-xl backdrop-blur">
        {(
          [
            ["learn", BookOpen, "Learn"],
            ["quran", Sparkles, "Quran"],
            ["account", UserRound, "Account"],
          ] as const
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${
              tab === id ? "bg-secondary text-primary" : "text-muted-foreground"
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function AccountPane() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Create a free account</h1>
      <p className="text-sm text-muted-foreground">
        This trial shows the Arabic lessons and Quran parts your school turned on. Sign in to save progress and unlock more.
      </p>
      <Link
        to="/auth"
        className="flex items-center justify-center rounded-2xl bg-primary py-3.5 text-sm font-bold text-primary-foreground"
      >
        Sign in or register
      </Link>
      <Link to="/" className="block text-center text-sm font-semibold text-primary">
        Visit madrasti.online
      </Link>
    </div>
  );
}

function LearnPane() {
  const [cards, setCards] = useState<GuestLessonCard[] | null>(null);
  const [lesson, setLesson] = useState<GuestLesson | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [stage, setStage] = useState<"pages" | "tasks" | "result">("pages");
  const [taskIndex, setTaskIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [order, setOrder] = useState<string[]>([]);
  const [mark, setMark] = useState<"" | "yes" | "no">("");
  const [checking, setChecking] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void guestDemoApi
      .lessons()
      .then((row) => {
        if (!cancelled) setCards(row.lessons || []);
      })
      .catch(() => {
        if (!cancelled) setErr("Could not load free lessons.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      stopAudio(audioRef, setPlaying);
    };
  }, []);

  const openCard = (externalId: string) => {
    stopAudio(audioRef, setPlaying);
    setLoading(true);
    setErr("");
    setPage(0);
    setStage("pages");
    setTaskIndex(0);
    setPicked(null);
    setOrder([]);
    setMark("");
    setMistakes(0);
    setCorrectCount(0);
    void guestDemoApi
      .lesson(externalId)
      .then((row) => setLesson(row))
      .catch(() => setErr("Could not load this lesson."))
      .finally(() => setLoading(false));
  };

  const task: GuestTask | undefined = lesson?.activities[taskIndex];

  const check = async () => {
    if (!task || !lesson) return;
    setChecking(true);
    setMark("");
    try {
      const result = await guestDemoApi.lessonCheck({
        activity_id: task.id,
        question_index: task.question_index,
        option_index: task.kind === "choice" ? picked ?? undefined : undefined,
        token_ids: task.kind === "order" ? order : undefined,
        external_id: lesson.external_id,
      });
      if (result.correct) {
        setMark("yes");
        setCorrectCount((n) => n + 1);
        if (taskIndex >= lesson.activities.length - 1) setStage("result");
      } else {
        setMark("no");
        setMistakes((n) => n + 1);
      }
    } catch {
      setErr("Could not check the answer.");
    } finally {
      setChecking(false);
    }
  };

  if (loading && !lesson) {
    return <p className="text-sm text-muted-foreground">Loading free lessons…</p>;
  }

  if (!lesson) {
    return (
      <div className="space-y-3" dir="rtl">
        <h1 className="text-start text-2xl font-extrabold">تعلّم العربية</h1>
        <p className="text-start text-sm text-muted-foreground">Free Arabic lessons — no login</p>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
        {(cards || []).map((card) => (
          <button
            key={card.external_id}
            type="button"
            onClick={() => openCard(card.external_id)}
            className="w-full rounded-2xl border bg-card px-4 py-3.5 text-start shadow-sm transition hover:border-primary/40"
          >
            <div className="text-[17px] font-extrabold leading-7">{card.title}</div>
            {card.category ? <div className="mt-1 text-sm font-semibold">{card.category}</div> : null}
            <div className="mt-1 text-xs text-muted-foreground">
              {[
                card.minutes ? `${card.minutes} min` : "",
                card.pages ? `${card.pages} pages` : "",
                card.questions ? `${card.questions} questions` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </button>
        ))}
        {!err && cards && cards.length === 0 ? (
          <p className="text-sm text-muted-foreground">No free lessons are turned on yet.</p>
        ) : null}
      </div>
    );
  }

  const current = lesson.pages[page];
  const image = mediaUrl(current?.image_url);
  const audio = mediaUrl(current?.audio_url);

  return (
    <div className="space-y-3" dir="rtl">
      <button
        type="button"
        onClick={() => {
          stopAudio(audioRef, setPlaying);
          setLesson(null);
          setStage("pages");
          setErr("");
        }}
        className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-2 text-xs font-bold text-background"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Back to list
      </button>
      <h1 className="text-xl font-extrabold leading-8">{lesson.title}</h1>
      <p className="text-xs text-muted-foreground">
        {lesson.external_id}
        {lesson.minutes ? ` · about ${lesson.minutes} min` : ""}
      </p>
      {err ? <p className="text-sm text-destructive">{err}</p> : null}

      {stage === "pages" && current ? (
        <div className="space-y-3 rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            Page {page + 1} / {lesson.pages.length}
          </p>
          {image ? <img src={image} alt="" className="h-44 w-full rounded-2xl object-cover" /> : null}
          {current.text ? <p className="text-xl font-semibold leading-9">{current.text}</p> : null}
          {audio ? (
            <button
              type="button"
              onClick={() => toggleAudio(audio, audioRef, playing, setPlaying)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-amber-950"
            >
              {playing ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              {playing ? "Stop" : "Listen"}
            </button>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => {
                stopAudio(audioRef, setPlaying);
                setPage(page - 1);
              }}
              className="rounded-2xl border px-4 py-2.5 text-sm font-bold disabled:opacity-40"
            >
              Previous
            </button>
            {page < lesson.pages.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  stopAudio(audioRef, setPlaying);
                  setPage(page + 1);
                }}
                className="rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-amber-950"
              >
                Next page
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  stopAudio(audioRef, setPlaying);
                  if (!lesson.activities.length) setStage("result");
                  else {
                    setStage("tasks");
                    setTaskIndex(0);
                  }
                }}
                className="rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-amber-950"
              >
                {lesson.activities.length ? "Questions" : "Finish"}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {stage === "tasks" && task ? (
        <div className="space-y-3 rounded-2xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">
            Question {taskIndex + 1} / {lesson.activities.length}
          </p>
          <p className="text-base font-semibold leading-7">{task.prompt}</p>
          {task.kind === "choice"
            ? (task.options || []).map((option, index) => (
                <button
                  key={`${option}-${index}`}
                  type="button"
                  onClick={() => {
                    setPicked(index);
                    setMark("");
                  }}
                  className={`w-full rounded-xl border px-3 py-2.5 text-start text-sm ${
                    picked === index ? "border-primary bg-primary/10" : ""
                  }`}
                >
                  {option}
                </button>
              ))
            : null}
          {task.kind === "order" ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Tap words in the right order</p>
              <div className="flex flex-wrap gap-2">
                {(task.tokens || [])
                  .filter((token) => !order.includes(token.id))
                  .map((token) => (
                    <button
                      key={token.id}
                      type="button"
                      onClick={() => {
                        setOrder([...order, token.id]);
                        setMark("");
                      }}
                      className="rounded-xl border px-3 py-2 text-sm"
                    >
                      {token.text}
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {order.map((id) => {
                  const token = (task.tokens || []).find((item) => item.id === id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setOrder(order.filter((item) => item !== id))}
                      className="rounded-xl border border-primary bg-primary/10 px-3 py-2 text-sm"
                    >
                      {token?.text}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {mark === "yes" ? <p className="text-sm font-bold text-emerald-600">Correct</p> : null}
          {mark === "no" ? <p className="text-sm font-bold text-destructive">Try again</p> : null}
          <button
            type="button"
            disabled={checking || (task.kind === "choice" ? picked == null : order.length === 0)}
            onClick={() => void check()}
            className="w-full rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-amber-950 disabled:opacity-40"
          >
            Check
          </button>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setMark("");
                setPicked(null);
                setOrder([]);
                if (taskIndex === 0) setStage("pages");
                else setTaskIndex(taskIndex - 1);
              }}
              className="rounded-2xl border px-4 py-2.5 text-sm font-bold"
            >
              Previous
            </button>
            {taskIndex < lesson.activities.length - 1 ? (
              <button
                type="button"
                disabled={mark !== "yes" && mark !== "no"}
                onClick={() => {
                  if (mark !== "yes" && mark !== "no") return;
                  setTaskIndex(taskIndex + 1);
                  setPicked(null);
                  setOrder([]);
                  setMark("");
                }}
                className="rounded-2xl border px-4 py-2.5 text-sm font-bold disabled:opacity-40"
              >
                Next
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {stage === "result" ? (
        <div className="space-y-3 rounded-2xl border bg-card p-4">
          <p className="text-lg font-extrabold">{mistakes === 0 ? "Great job" : "Finished"}</p>
          {lesson.activities.length ? (
            <>
              <p className="text-sm text-muted-foreground">
                Correct {correctCount} of {lesson.activities.length}
              </p>
              <p className="text-sm text-muted-foreground">Mistakes: {mistakes}</p>
            </>
          ) : null}
          {lesson.next_external_id ? (
            <button
              type="button"
              onClick={() => openCard(lesson.next_external_id || "")}
              className="w-full rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-amber-950"
            >
              Next lesson
            </button>
          ) : (
            <Link
              to="/auth"
              className="flex w-full items-center justify-center rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-amber-950"
            >
              Register for more
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}

function QuranPane() {
  const [parts, setParts] = useState<GuestQuranPart[] | null>(null);
  const [data, setData] = useState<GuestQuran | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [editions, setEditions] = useState<GuestTranslation[] | null>(null);
  const [edition, setEdition] = useState<GuestTranslation | null>(null);
  const [meanings, setMeanings] = useState<Record<string, string> | null>(null);
  const [langOpen, setLangOpen] = useState(false);
  const [langQuery, setLangQuery] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void guestDemoApi
      .quranParts()
      .then((row) => {
        if (!cancelled) setParts(row.parts || []);
      })
      .catch(() => {
        if (!cancelled) setErr("Could not load free Quran parts.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      stopAudio(audioRef, setPlaying);
    };
  }, []);

  const openPart = (part: GuestQuranPart) => {
    stopAudio(audioRef, setPlaying);
    setOpened(true);
    setLoading(true);
    setErr("");
    setMeanings(null);
    void guestDemoApi
      .quran(part.chapter, part.verse_from, part.verse_to)
      .then((row) => {
        setData(row);
        if (row.edition) setEdition(row.edition);
        if (row.meanings) setMeanings(row.meanings);
      })
      .catch(() => setErr("Could not load this surah."))
      .finally(() => setLoading(false));
  };

  const loadEditions = () => {
    setLangOpen(true);
    if (editions) return;
    void guestDemoApi
      .translations()
      .then((row) => setEditions(row.editions || []))
      .catch(() => setErr("Could not load translations."));
  };

  const pickEdition = (next: GuestTranslation) => {
    if (!data) return;
    setEdition(next);
    setLangOpen(false);
    void guestDemoApi
      .translation(next.id, data.chapter_number)
      .then((row) => setMeanings(row.meanings || {}))
      .catch(() => setErr("Could not load that translation."));
  };

  if (loading && !opened) {
    return <p className="text-sm text-muted-foreground">Loading free Quran…</p>;
  }

  if (!opened) {
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-extrabold">Quran</h1>
        <p className="text-sm text-muted-foreground">Free surahs — no login</p>
        {err ? <p className="text-sm text-destructive">{err}</p> : null}
        {(parts || []).map((part) => (
          <button
            key={`${part.chapter}-${part.verse_from || 0}-${part.verse_to || 0}`}
            type="button"
            onClick={() => openPart(part)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3.5 text-start shadow-sm transition hover:border-primary/40"
          >
            <div>
              <div className="text-sm font-bold">{part.name_simple || `Surah ${part.chapter}`}</div>
              <div className="text-xs text-muted-foreground">
                {[
                  part.verses_count ? `${part.verses_count} ayahs` : "",
                  part.revelation_place || "",
                  part.verse_from || part.verse_to
                    ? `${part.verse_from || "…"}–${part.verse_to || "…"}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <div className="text-lg font-extrabold" dir="rtl">
              {part.name_arabic || part.chapter}
            </div>
          </button>
        ))}
        {!err && parts && parts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No free Quran parts are turned on yet.</p>
        ) : null}
      </div>
    );
  }

  const audio = mediaUrl(data?.audio_url);
  const needle = langQuery.trim().toLowerCase();
  const shownEditions = (editions || []).filter((row) => {
    const hay = `${row.language} ${row.name}`.toLowerCase();
    return !needle || hay.includes(needle);
  });

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => {
          stopAudio(audioRef, setPlaying);
          setOpened(false);
          setData(null);
          setErr("");
        }}
        className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-2 text-xs font-bold text-background"
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Back to list
      </button>
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
      {data ? (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h1 className="text-xl font-extrabold">{data.name_simple || `Surah ${data.chapter_number}`}</h1>
              <p className="text-xs text-muted-foreground">
                {data.verse_from || data.verse_to
                  ? `Ayah ${data.verse_from || 1}–${data.verse_to || "…"}`
                  : "Full surah"}
              </p>
            </div>
            <div className="text-2xl font-extrabold" dir="rtl">
              {data.name_arabic}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {audio ? (
              <button
                type="button"
                onClick={() => toggleAudio(audio, audioRef, playing, setPlaying)}
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-4 py-2.5 text-sm font-extrabold text-amber-950"
              >
                {playing ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                {playing ? "Stop" : "Listen"}
              </button>
            ) : null}
            <button
              type="button"
              onClick={loadEditions}
              className="rounded-2xl border px-4 py-2.5 text-sm font-bold"
            >
              {edition ? edition.language : "Translation"}
            </button>
          </div>
          {langOpen ? (
            <div className="space-y-2 rounded-2xl border bg-card p-3">
              <input
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                placeholder="Search language"
                value={langQuery}
                onChange={(e) => setLangQuery(e.target.value)}
              />
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {shownEditions.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => pickEdition(row)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-start text-sm hover:bg-muted"
                  >
                    <span className="font-semibold">{row.language}</span>
                    <span className="text-xs text-muted-foreground">{row.name}</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setLangOpen(false)} className="text-xs font-semibold text-primary">
                Close
              </button>
            </div>
          ) : null}
          <div className="space-y-3 rounded-2xl border bg-card p-4" dir="rtl">
            {data.verses.map((verse) => (
              <div key={verse.verse_key} className="space-y-1 border-b border-border/60 pb-3 last:border-0 last:pb-0">
                <p className="text-xs text-muted-foreground">{verse.verse_key}</p>
                <p className="text-2xl font-semibold leading-10">{verse.text_uthmani}</p>
                {meanings?.[verse.verse_key] ? (
                  <p className="text-sm leading-6 text-muted-foreground" dir="ltr">
                    {meanings[verse.verse_key]}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
          {data.next_chapter ? (
            <button
              type="button"
              onClick={() =>
                openPart({
                  chapter: data.next_chapter!,
                  verse_from: data.next_verse_from,
                  verse_to: data.next_verse_to,
                })
              }
              className="w-full rounded-2xl bg-amber-400 py-3 text-sm font-extrabold text-amber-950"
            >
              Next surah
            </button>
          ) : (
            <Link
              to="/auth"
              className="flex w-full items-center justify-center rounded-2xl border py-3 text-sm font-bold"
            >
              Login to unlock all Quran
            </Link>
          )}
        </>
      ) : null}
    </div>
  );
}

function stopAudio(
  audioRef: MutableRefObject<HTMLAudioElement | null>,
  setPlaying: (v: boolean) => void,
) {
  const el = audioRef.current;
  if (el) {
    el.pause();
    el.src = "";
    audioRef.current = null;
  }
  setPlaying(false);
}

function toggleAudio(
  url: string,
  audioRef: MutableRefObject<HTMLAudioElement | null>,
  playing: boolean,
  setPlaying: (v: boolean) => void,
) {
  if (playing) {
    stopAudio(audioRef, setPlaying);
    return;
  }
  stopAudio(audioRef, setPlaying);
  const el = new Audio(url);
  el.addEventListener("ended", () => setPlaying(false));
  el.addEventListener("error", () => setPlaying(false));
  audioRef.current = el;
  void el.play().then(
    () => setPlaying(true),
    () => setPlaying(false),
  );
}
