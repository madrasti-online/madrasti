import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/plan")({
  component: QuranPlanPage,
});

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function QuranPlanPage() {
  const [programme, setProgramme] = useState<Record<string, unknown> | null>(null);
  const [reciters, setReciters] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    level: "beginner",
    goal_kind: "surah",
    goal_chapter: 1,
    goal_juz: 30,
    days: [0, 1, 2, 3, 4, 5, 6] as number[],
    session_minutes: 15,
    target_ayahs: 5,
    new_limit: 5,
    reciter_id: "" as number | "",
    reminder_time: "17:00",
  });

  const refresh = async () => {
    const [p, r] = await Promise.all([quranApi.me.getProgramme(), quranApi.me.reciters().catch(() => ({ reciters: [] }))]);
    setProgramme(p.programme);
    setReciters(r.reciters || []);
    if (p.programme) {
      const prog = p.programme;
      setForm((f) => ({
        ...f,
        level: String(prog.level || "beginner"),
        goal_kind: String(prog.goal_kind || "surah"),
        goal_chapter: Number(prog.goal_chapter || 1),
        goal_juz: Number(prog.goal_juz || 30),
        days: Array.isArray(prog.days) ? (prog.days as number[]) : f.days,
        session_minutes: Number(prog.session_minutes || 15),
        target_ayahs: Number(prog.target_ayahs || 5),
        new_limit: Number(prog.new_limit || 5),
        reciter_id: (prog.reciter_id as number) || "",
        reminder_time: String(prog.reminder_time || "17:00"),
      }));
    }
  };

  useEffect(() => {
    void refresh().catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await quranApi.me.putProgramme({
        ...form,
        reciter_id: form.reciter_id === "" ? null : form.reciter_id,
        priors: [],
      });
      setProgramme(out.programme);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleDay = (d: number) => {
    setForm((f) => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort(),
    }));
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir="ltr">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Button asChild size="sm" variant="outline">
            <Link to="/study/quran">Back</Link>
          </Button>
          <h1 className="mt-3 text-2xl font-extrabold">Personal memorisation plan</h1>
          <p className="text-sm text-muted-foreground">
            Independent of school homework. Intervals are educational (1/3/7/14/30 days).
          </p>
        </div>
        {programme ? (
          <div className="flex gap-2">
            {String(programme.status) === "paused" ? (
              <Button disabled={busy} onClick={() => void quranApi.me.resume().then(() => refresh())}>
                Resume
              </Button>
            ) : (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => void quranApi.me.pause().then(() => refresh())}
              >
                Pause
              </Button>
            )}
          </div>
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {programme ? (
        <p className="text-sm">
          Status: <strong>{String(programme.status)}</strong> · Goal: {String(programme.goal_kind)}
          {programme.goal_chapter ? ` · Surah ${String(programme.goal_chapter)}` : ""}
          {programme.goal_juz ? ` · Juz ${String(programme.goal_juz)}` : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No plan yet — fill the wizard and save.</p>
      )}

      <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Level</span>
          <select
            className="rounded-md border bg-background px-3 py-2"
            value={form.level}
            onChange={(e) => setForm({ ...form, level: e.target.value })}
          >
            <option value="beginner">Beginner</option>
            <option value="some">Some memorisation</option>
            <option value="advanced">Advanced</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Goal</span>
          <select
            className="rounded-md border bg-background px-3 py-2"
            value={form.goal_kind}
            onChange={(e) => setForm({ ...form, goal_kind: e.target.value })}
          >
            <option value="surah">One Surah</option>
            <option value="juz">One Juz</option>
            <option value="juz_amma">Juz Amma</option>
            <option value="full">Full Quran</option>
          </select>
        </label>
        {form.goal_kind === "surah" ? (
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Surah number</span>
            <input
              type="number"
              min={1}
              max={114}
              className="rounded-md border bg-background px-3 py-2"
              value={form.goal_chapter}
              onChange={(e) => setForm({ ...form, goal_chapter: Number(e.target.value) })}
            />
          </label>
        ) : null}
        {form.goal_kind === "juz" ? (
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Juz number</span>
            <input
              type="number"
              min={1}
              max={30}
              className="rounded-md border bg-background px-3 py-2"
              value={form.goal_juz}
              onChange={(e) => setForm({ ...form, goal_juz: Number(e.target.value) })}
            />
          </label>
        ) : null}
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Session minutes</span>
          <input
            type="number"
            min={5}
            max={120}
            className="rounded-md border bg-background px-3 py-2"
            value={form.session_minutes}
            onChange={(e) => setForm({ ...form, session_minutes: Number(e.target.value) })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">New ayah limit / day</span>
          <input
            type="number"
            min={1}
            max={40}
            className="rounded-md border bg-background px-3 py-2"
            value={form.new_limit}
            onChange={(e) => setForm({ ...form, new_limit: Number(e.target.value) })}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Reciter</span>
          <select
            className="rounded-md border bg-background px-3 py-2"
            value={form.reciter_id}
            onChange={(e) =>
              setForm({ ...form, reciter_id: e.target.value ? Number(e.target.value) : "" })
            }
          >
            <option value="">Default</option>
            {reciters.map((r) => (
              <option key={String(r.id)} value={Number(r.id)}>
                {String(r.name_en)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Reminder time</span>
          <input
            type="time"
            className="rounded-md border bg-background px-3 py-2"
            value={form.reminder_time}
            onChange={(e) => setForm({ ...form, reminder_time: e.target.value })}
          />
        </label>
        <div className="sm:col-span-2">
          <div className="mb-2 text-sm font-medium">Learning days</div>
          <div className="flex flex-wrap gap-2">
            {DAY_LABELS.map((label, i) => (
              <Button
                key={label}
                type="button"
                size="sm"
                variant={form.days.includes(i) ? "default" : "outline"}
                onClick={() => toggleDay(i)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <Button disabled={busy || form.days.length === 0} onClick={() => void save()}>
        Save plan
      </Button>
    </div>
  );
}
