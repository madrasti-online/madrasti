import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { quranApi } from "@/lib/quran-api";

export const Route = createFileRoute("/study/quran/revision")({
  component: QuranRevisionPage,
});

function QuranRevisionPage() {
  const navigate = useNavigate();
  const [today, setToday] = useState<Record<string, unknown> | null>(null);
  const [revision, setRevision] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([quranApi.me.today(), quranApi.me.revision()])
      .then(([t, r]) => {
        setToday(t);
        setRevision(r);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const queue = (today?.queue || {}) as Record<string, unknown>;
  const session = today?.session as { id?: number } | null;

  const start = async () => {
    setBusy(true);
    setError("");
    try {
      const out = await quranApi.me.startSession();
      const sid = Number((out.session as { id: number }).id);
      void navigate({ to: "/study/quran/session/$id", params: { id: String(sid) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4" dir="ltr">
      <Button asChild size="sm" variant="outline">
        <Link to="/study/quran">Back</Link>
      </Button>
      <h1 className="text-2xl font-extrabold">Today&apos;s revision</h1>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {!today?.programme ? (
        <p className="text-sm text-muted-foreground">
          No programme yet.{" "}
          <Link className="underline" to="/study/quran/plan">
            Create a plan
          </Link>
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["new", "recent", "older"] as const).map((k) => (
              <div key={k} className="rounded-xl border p-4">
                <div className="text-xs uppercase text-muted-foreground">{k}</div>
                <div className="mt-1 font-mono text-sm">
                  {((queue[k] as string[]) || []).join(", ") || "—"}
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void start()}>
              {session?.id ? "Continue today's session" : "Start today's session"}
            </Button>
            {session?.id ? (
              <Button asChild variant="outline">
                <Link to="/study/quran/session/$id" params={{ id: String(session.id) }}>
                  Open session #{session.id}
                </Link>
              </Button>
            ) : null}
          </div>
          {today.note ? <p className="text-xs text-muted-foreground">{String(today.note)}</p> : null}
        </>
      )}
      <div>
        <h2 className="font-semibold">Overdue queue</h2>
        <ul className="mt-2 space-y-1 text-sm font-mono">
          {((revision?.due as Array<Record<string, unknown>>) || []).slice(0, 30).map((d) => (
            <li key={String(d.verse_key)}>
              {String(d.verse_key)} · {String(d.status)} · due {String(d.due_at || "")}
            </li>
          ))}
          {!((revision?.due as unknown[]) || []).length ? (
            <li className="text-muted-foreground">Nothing overdue</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
