import { useEffect, useMemo, useState } from "react";
import { BookOpen, Save } from "lucide-react";
import { toast } from "sonner";
import { GuideButton, GuideDrawer } from "@/components/dash/GuideDrawer";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/lib/admin-api";

type LessonRow = { id: number; external_id?: string | null; title?: string | null; status?: string | null };
type ChapterRow = { chapter_number: number; name_arabic?: string | null; name_simple?: string | null; verses_count?: number | null };
type QuranPick = { chapter: number; from?: number; to?: number };
type Demo = { lessons: string[]; quran: QuranPick[] };

const KEY = "free_app_demo";

function parseDemo(raw: string | null | undefined): Demo {
  try {
    const data = JSON.parse(raw || "{}") as { lessons?: unknown; quran?: unknown };
    const lessons = Array.isArray(data.lessons)
      ? data.lessons.map((item) => String(item)).filter((item) => item.startsWith("MAD-AR-"))
      : [];
    const quran: QuranPick[] = [];
    if (Array.isArray(data.quran)) {
      for (const item of data.quran) {
        if (!item || typeof item !== "object") continue;
        const chapter = Number((item as { chapter?: unknown }).chapter);
        if (!Number.isInteger(chapter) || chapter < 1 || chapter > 114) continue;
        const from = Number((item as { from?: unknown }).from);
        const to = Number((item as { to?: unknown }).to);
        quran.push({
          chapter,
          ...(Number.isInteger(from) && from > 0 ? { from } : {}),
          ...(Number.isInteger(to) && to > 0 ? { to } : {}),
        });
      }
    }
    return { lessons, quran };
  } catch {
    return { lessons: [], quran: [] };
  }
}

/** Platform admin: which Arabic lessons and Quran parts a guest can open, in order. */
export function AdminFreeAppDemo() {
  const [lessons, setLessons] = useState<LessonRow[]>([]);
  const [chapters, setChapters] = useState<ChapterRow[]>([]);
  const [demo, setDemo] = useState<Demo>({ lessons: [], quran: [] });
  const [saved, setSaved] = useState("");
  const [lessonQuery, setLessonQuery] = useState("");
  const [surahQuery, setSurahQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [settings, lessonRows, chapterRows] = await Promise.all([
          adminApi<{ settings: Array<{ key: string; value: string | null }> }>("/admin/settings"),
          adminApi<LessonRow[]>("/modules/study/lessons?status=published&limit=500"),
          adminApi<{ chapters: ChapterRow[] }>("/modules/quran/admin/library/chapters"),
        ]);
        const raw = settings.settings.find((row) => row.key === KEY)?.value || "";
        const parsed = parseDemo(raw);
        const initial = parsed.lessons.length || parsed.quran.length ? parsed : { lessons: ["MAD-AR-0095"], quran: [{ chapter: 1 }] };
        setDemo(initial);
        setSaved(JSON.stringify(initial));
        setLessons(lessonRows.filter((row) => (row.external_id || "").startsWith("MAD-AR-")));
        setChapters(chapterRows.chapters || []);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Could not load the free demo");
      }
    })();
  }, []);

  const dirty = JSON.stringify(demo) !== saved;
  const lessonNeedle = lessonQuery.trim().toLowerCase();
  const shownLessons = useMemo(
    () =>
      lessons.filter((row) => {
        const title = `${row.external_id || ""} ${row.title || ""}`.toLowerCase();
        return !lessonNeedle || title.includes(lessonNeedle);
      }),
    [lessonNeedle, lessons],
  );
  const surahNeedle = surahQuery.trim().toLowerCase();
  const shownChapters = chapters.filter((row) => {
    const title = `${row.chapter_number} ${row.name_simple || ""} ${row.name_arabic || ""}`.toLowerCase();
    return !surahNeedle || title.includes(surahNeedle);
  });

  const toggleLesson = (externalId: string) => {
    setDemo((cur) => ({
      ...cur,
      lessons: cur.lessons.includes(externalId) ? cur.lessons.filter((item) => item !== externalId) : [...cur.lessons, externalId],
    }));
  };

  const quranOf = (chapter: number) => demo.quran.find((item) => item.chapter === chapter);

  const toggleSurah = (chapter: number) => {
    setDemo((cur) => ({
      ...cur,
      quran: quranOf(chapter) ? cur.quran.filter((item) => item.chapter !== chapter) : [...cur.quran, { chapter }].sort((a, b) => a.chapter - b.chapter),
    }));
  };

  const setRange = (chapter: number, field: "from" | "to", value: string) => {
    const number = Number(value);
    setDemo((cur) => ({
      ...cur,
      quran: cur.quran.map((item) => {
        if (item.chapter !== chapter) return item;
        const next = { ...item };
        if (!value.trim() || !Number.isInteger(number) || number < 1) delete next[field];
        else next[field] = number;
        return next;
      }),
    }));
  };

  const save = async () => {
    setBusy(true);
    try {
      const body = JSON.stringify(demo);
      const data = await adminApi<{ settings: Array<{ key: string; value: string | null }> }>("/admin/settings", {
        method: "PUT",
        body: { settings: { [KEY]: body } },
      });
      const stored = parseDemo(data.settings.find((row) => row.key === KEY)?.value);
      setDemo(stored);
      setSaved(JSON.stringify(stored));
      toast.success("Saved. Guests can open these lessons and Quran parts.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold">
          <BookOpen className="h-6 w-6" /> Free app demo
        </h1>
        <div className="flex items-center gap-2">
          <GuideButton onClick={() => setGuideOpen(true)} />
          <Button disabled={busy || !dirty} onClick={() => void save()}>
            <Save className="h-4 w-4" /> {busy ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <GuideDrawer open={guideOpen} onOpenChange={setGuideOpen} title="Free app demo" description="What a guest can open before an account.">
        <p>Turn on the Arabic lessons a guest may read. The order here is the order of Next after the result.</p>
        <p>Turn on a surah for the whole chapter, or type a first and last ayah to open only that range. Next moves to the following surah you turned on.</p>
        <p>
          Guests open these items with no login at{" "}
          <a href="https://madrasti.online/app" className="font-semibold text-primary underline-offset-2 hover:underline">
            https://madrasti.online/app
          </a>
          .
        </p>
      </GuideDrawer>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-2 text-sm font-semibold">Arabic lessons ({demo.lessons.length})</div>
        <input
          className="mb-3 w-full rounded-md border bg-background px-3 py-2 text-sm"
          placeholder="Search a lesson"
          value={lessonQuery}
          onChange={(e) => setLessonQuery(e.target.value)}
        />
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {shownLessons.map((row) => {
            const id = row.external_id || "";
            return (
              <label key={id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Switch checked={demo.lessons.includes(id)} onCheckedChange={() => toggleLesson(id)} />
                <span className="min-w-0 flex-1 truncate">{row.title}</span>
                <span className="text-xs text-muted-foreground">{id}</span>
              </label>
            );
          })}
          {shownLessons.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No matching lesson.</p> : null}
        </div>
      </section>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-2 text-sm font-semibold">Quran ({demo.quran.length})</div>
        <input
          className="mb-3 w-full rounded-md border bg-background px-3 py-2 text-sm"
          placeholder="Search a surah"
          value={surahQuery}
          onChange={(e) => setSurahQuery(e.target.value)}
        />
        <div className="max-h-96 space-y-1 overflow-y-auto">
          {shownChapters.map((row) => {
            const pick = quranOf(row.chapter_number);
            return (
              <div key={row.chapter_number} className="flex flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Switch checked={Boolean(pick)} onCheckedChange={() => toggleSurah(row.chapter_number)} />
                <span className="w-8 text-muted-foreground">{row.chapter_number}</span>
                <span className="min-w-0 flex-1 truncate">{row.name_arabic || row.name_simple}</span>
                {pick ? (
                  <>
                    <input
                      className="w-16 rounded-md border bg-background px-2 py-1 text-xs"
                      inputMode="numeric"
                      placeholder="From"
                      value={pick.from ?? ""}
                      onChange={(e) => setRange(row.chapter_number, "from", e.target.value)}
                      aria-label={`First ayah of ${row.name_simple || row.chapter_number}`}
                    />
                    <input
                      className="w-16 rounded-md border bg-background px-2 py-1 text-xs"
                      inputMode="numeric"
                      placeholder="To"
                      value={pick.to ?? ""}
                      onChange={(e) => setRange(row.chapter_number, "to", e.target.value)}
                      aria-label={`Last ayah of ${row.name_simple || row.chapter_number}`}
                    />
                  </>
                ) : null}
              </div>
            );
          })}
          {shownChapters.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No matching surah.</p> : null}
        </div>
      </section>
    </div>
  );
}
